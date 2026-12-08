const express = require('express');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const User = require('../models/User');
const verifyFirebaseToken = require('../middleware/firebaseAuth');
const verifyToken = require('../middleware/auth');
const {
  sendSignupNotification,
  sendLoginNotification,
  sendPasswordResetEmail,
  sendPasswordResetSuccessEmail,
  sendOtpEmail,
  parseDeviceAndBrowser,
  getClientBaseUrl,
  dispatchMailBackground,
  isGuestAccount,
} = require('../utils/mailer');
const { pushNotification } = require('../utils/notificationService');
const { pushAdminNotification } = require('../utils/adminNotificationService');
const { logActivityAndBroadcast } = require("../utils/activityLogger");
const { getJwtSecret } = require('../config/jwtConfig');
const { attachAuthCookies, clearAuthCookies, generateCsrfToken, getCsrfCookieOptions } = require('../utils/authCookies');
const CHALLENGES_CATALOG = require('../data/challengesCatalog');
const router = express.Router();

// Short-lived per-user /me response cache (10s TTL)
const meResponseCache = new Map();
const ME_CACHE_TTL_MS = 10000;
const invalidateMeCache = (userId) => {
  if (!userId) return;
  const prefix = `${String(userId)}:`;
  for (const key of meResponseCache.keys()) {
    if (key.startsWith(prefix)) meResponseCache.delete(key);
  }
};
router.invalidateMeCache = invalidateMeCache;

router.use((req, res, next) => {
  if (req.method !== 'GET') {
    res.on('finish', () => {
      if (req.user && res.statusCode < 400) {
        invalidateMeCache(req.user.userId || req.user.id || req.user._id);
      }
    });
  }
  next();
});

const JWT_SECRET = getJwtSecret();

const getMainAdminEmail = () => (
  process.env.MAIN_ADMIN_EMAIL ||
  process.env.ADMIN_EMAIL ||
  ""
)
  .toLowerCase()
  .trim();

/**
 * Generates an authoritative, properly isolated user JWT token
 * containing consistent identifiers (userId, id, _id) and authorization claims.
 */
function issueUserJwt(user, expiresIn = '12h') {
  const userEmail = (user.email || '').toLowerCase().trim();
  const mainAdminEmail = getMainAdminEmail();
  const isMainAdmin = (mainAdminEmail && userEmail === mainAdminEmail) || user.isMainAdmin === true;
  const role = isMainAdmin ? 'admin' : (user.role || 'user');
  const uid = user._id ? user._id.toString() : String(user.userId || user.id || '');

  return jwt.sign(
    {
      userId: uid,
      id: uid,
      _id: uid,
      email: user.email,
      role,
      isMainAdmin: !!isMainAdmin,
      username: user.username || '',
      fullName: user.fullName || user.username || ''
    },
    JWT_SECRET,
    { expiresIn }
  );
}

const normalizeIndianPhone = (phone) => {
  if (!phone) return null;
  const digits = phone.toString().replace(/\D/g, '');

  if (/^[6-9]\d{9}$/.test(digits)) {
    return `+91${digits}`;
  }

  if (/^0[6-9]\d{9}$/.test(digits)) {
    return `+91${digits.slice(1)}`;
  }

  if (/^91[6-9]\d{9}$/.test(digits)) {
    return `+${digits}`;
  }

  if (/^0091[6-9]\d{9}$/.test(digits)) {
    return `+91${digits.slice(3)}`;
  }

  return null;
};

// Signup & Register Route
router.post(['/signup', '/register'], async (req, res) => {
  const { firstName, lastName, email, phoneNumber, password } = req.body;

  if (!firstName || !lastName || !email || !password) {
    return res.status(400).json({ message: 'All fields except phone number are required' });
  }

  const normalizedPhone = phoneNumber ? normalizeIndianPhone(phoneNumber) : undefined;
  if (phoneNumber && !normalizedPhone) {
    return res.status(400).json({ message: 'Invalid Indian mobile number format' });
  }

  try {
    const mainAdminEmail = getMainAdminEmail();
    if (mainAdminEmail && email.toLowerCase().trim() === mainAdminEmail) {
      return res.status(403).json({ message: 'This email is reserved for platform administration and cannot be registered publicly.' });
    }

    const existingUser = await User.findOne({ email });
    if (existingUser) return res.status(400).json({ message: 'User already exists' });

    if (normalizedPhone) {
      const existingPhone = await User.findOne({ phoneNumber: normalizedPhone });
      if (existingPhone) return res.status(400).json({ message: 'Phone number already in use' });
    }

    // Generate unique username
    const baseUsername = `${firstName}_${lastName}`.toLowerCase().replace(/[^a-z0-9_]/g, "");
    const randomSuffix = Math.floor(100 + Math.random() * 900);
    let username = `${baseUsername}_${randomSuffix}`;
    
    // Safety check for username collision
    const usernameExists = await User.findOne({ username });
    if (usernameExists) {
      username = `${baseUsername}_${Math.floor(1000 + Math.random() * 9000)}`;
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const fullName = (firstName && lastName) ? `${firstName} ${lastName}`.trim() : (firstName || lastName || "");
    const userData = { username, email, password: hashedPassword, fullName, role: 'user', isSuspended: false };
    if (normalizedPhone) {
      userData.phoneNumber = normalizedPhone;
    }

    const newUser = await User.create({ ...userData, notificationsInitialized: true });
    try {
      const adminRouter = require("./adminRoutes");
      if (typeof adminRouter.clearAdminCache === "function") adminRouter.clearAdminCache();
    } catch {}
    try {
      const io = req.app.get("io");
      if (io) {
        io.emit("NEW_USER_REGISTERED", { userId: newUser._id, email: newUser.email, fullName: newUser.fullName });
        io.emit("ADMIN_USERS_UPDATED", { userId: newUser._id, created: true });
      }
    } catch {}

    // Send real-time welcome email notification to the newly registered account
    if (!isGuestAccount(newUser.email, newUser.role)) {
      dispatchMailBackground(async () => {
        return await sendSignupNotification(newUser, req);
      }, { type: 'signup_welcome', recipient: newUser.email });
    }

    await pushNotification(req.app, {
      userId: newUser._id,
      title: "Welcome to Mastery Zone!",
      message: `Hi ${newUser.fullName || newUser.username}, your account is ready. Explore tracks, proctored assessments, and live challenges.`,
      type: "account",
      severity: "success",
      actionUrl: "/home",
      actionLabel: "Explore Hub",
    });

    // Notify Super Admin of new genuine user registration
    pushAdminNotification({
      title: "New Student Registration",
      message: `${newUser.fullName || newUser.username} (${newUser.email}) registered an account on MasteryZone.`,
      type: "registration",
      severity: "info",
      targetId: String(newUser._id),
      targetUser: { fullName: newUser.fullName, email: newUser.email, username: newUser.username },
      actionUrl: "/admin/users",
      io: req.app.get("io"),
    }).catch(() => {});

    logActivityAndBroadcast({
      userId: newUser._id,
      userEmail: newUser.email,
      userName: newUser.fullName || newUser.username,
      type: "USER_REGISTER",
      title: "Account Registered",
      detail: `New student account created with email ${newUser.email}`,
      category: "auth",
      severity: "success",
      io: req.app.get("io"),
    }).catch(() => {});
    const safeUser = {
      username: newUser.username,
      email: newUser.email,
      phoneNumber: newUser.phoneNumber,
      authProvider: newUser.authProvider,
      interests: newUser.interests,
      groups: newUser.groups,
      progress: newUser.progress,
      role: newUser.role,
      _id: newUser._id,
      createdAt: newUser.createdAt,
      updatedAt: newUser.updatedAt,
    };

    res.status(201).json({ message: "User registered successfully!", newUser: safeUser });
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

// Login Route
router.post('/login', async (req, res) => {
  const usernameOrEmail = req.body.usernameOrEmail || req.body.identifier || req.body.email || req.body.username;
  const { password } = req.body;

  if (!usernameOrEmail || !password) {
    return res.status(400).json({ message: 'Username/Email and password are required' });
  }

  try {
    // Find user by either email or username
    const user = await User.findOne({
      $or: [
        { email: usernameOrEmail.toLowerCase().trim() },
        { username: usernameOrEmail.trim() }
      ]
    });

    if (!user) return res.status(400).json({ message: 'Invalid credentials' });

    if (user.isSuspended) {
      return res.status(403).json({
        message: user.suspendedReason || 'Your account has been suspended by the platform administrator.',
      });
    }

    const match = await bcrypt.compare(password, user.password);
    if (!match) return res.status(400).json({ message: 'Invalid credentials' });

    // ── Device & Telemetry Detection ──
    const { browser, os, clientIp, deviceSummary } = parseDeviceAndBrowser(req);
    const hasKnownDevices = Array.isArray(user.knownDevices) && user.knownDevices.length > 0;
    const isRecognized = hasKnownDevices && user.knownDevices.some(d => d.deviceString === deviceSummary || d.ip === clientIp);
    const isNewDevice = hasKnownDevices && !isRecognized;

    const now = new Date();

    // Send login notification: Always alert on new/unrecognized devices and logins.
    // Use a short 15-second debounce to prevent duplicate emails from accidental double-clicks.
    const DEBOUNCE_MS = 15 * 1000;
    const isDebounced = user.lastLoginNotificationSentAt &&
      (now.getTime() - new Date(user.lastLoginNotificationSentAt).getTime() < DEBOUNCE_MS);
    const shouldSendLoginEmail = !isDebounced;

    if (shouldSendLoginEmail && !isGuestAccount(user.email, user.role)) {
      const telemetry = { browser, os, clientIp, deviceSummary, clientUrl: getClientBaseUrl(req) };
      dispatchMailBackground(async () => {
        return await sendLoginNotification(user, telemetry, isNewDevice);
      }, { type: 'login_notification', recipient: user.email });
      user.lastLoginNotificationSentAt = now;
    }

    // In-app real-time notification
    pushNotification(req.app, {
      userId: user._id,
      title: isNewDevice ? "⚠️ New Device Sign-In" : "Session Authenticated",
      message: isNewDevice
        ? `Sign-in detected from ${deviceSummary} (IP: ${clientIp}). If this wasn't you, reset your password immediately.`
        : `Signed in successfully from ${deviceSummary}.`,
      type: "security",
      severity: isNewDevice ? "warning" : "info",
      actionUrl: "/settings",
      actionLabel: "Security",
    }).catch(() => {});

    // Update telemetry on user record
    user.lastLoginAt = now;
    user.lastLoginIp = clientIp;
    user.lastLoginDevice = deviceSummary;
    if (!Array.isArray(user.knownDevices)) {
      user.knownDevices = [];
    }
    const devIdx = user.knownDevices.findIndex(d => d.deviceString === deviceSummary);
    if (devIdx >= 0) {
      user.knownDevices[devIdx].lastSeenAt = now;
      user.knownDevices[devIdx].ip = clientIp;
    } else {
      user.knownDevices.push({
        deviceString: deviceSummary,
        browser,
        os,
        ip: clientIp,
        firstSeenAt: now,
        lastSeenAt: now,
      });
    }
    // Save user telemetry asynchronously without delaying the login response
    user.save().catch(err => console.warn('[Auth Telemetry Save Warning]', err.message));

    const token = issueUserJwt(user, '12h');
    const csrfToken = attachAuthCookies(res, token);

    logActivityAndBroadcast({
      userId: user._id,
      userEmail: user.email,
      userName: user.fullName || user.username,
      type: "USER_LOGIN",
      title: "User Signed In",
      detail: `${user.fullName || user.username} (${user.email}) signed in successfully`,
      category: "auth",
      severity: "info",
      device: deviceSummary || "Desktop / Chrome",
      ipAddress: clientIp || "",
      io: req.app.get("io"),
    }).catch(() => {});

    res.status(200).json({
      message: 'Login successful',
      token,
      csrfToken,
      user: {
        _id: user._id,
        username: user.username,
        email: user.email,
        fullName: user.fullName || user.username,
        role: user.role || 'user',
        isSuspended: !!user.isSuspended
      }
    });
  } catch (err) {
    console.error("Login error:", err);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});



// Guest Login Route — Strict Individual Account Isolation for each guest
router.post('/guest-login', async (req, res) => {
  try {
    const { browser, os, clientIp, deviceSummary } = parseDeviceAndBrowser(req);
    const crypto = require('crypto');
    const guestSuffix = crypto.randomBytes(3).toString('hex');
    const guestEmail = `guest_${Date.now()}_${guestSuffix}@masteryzone.com`;
    const guestUsername = `Guest_${guestSuffix.toUpperCase()}`;
    const hashedPassword = await bcrypt.hash(`GuestPass_${guestSuffix}!`, 10);

    const user = await User.create({
      username: guestUsername,
      email: guestEmail,
      fullName: `Guest Candidate (${guestSuffix.toUpperCase()})`,
      password: hashedPassword,
      role: 'user',
      isSuspended: false
    });

    const token = issueUserJwt(user, '12h');
    const csrfToken = attachAuthCookies(res, token);

    logActivityAndBroadcast({
      userId: user._id,
      userEmail: user.email,
      userName: user.fullName || user.username,
      type: "USER_LOGIN",
      title: "User Signed In",
      detail: `${user.fullName || user.username} (${user.email}) signed in successfully`,
      category: "auth",
      severity: "info",
      device: deviceSummary || "Desktop / Chrome",
      ipAddress: clientIp || "",
      io: req.app.get("io"),
    }).catch(() => {});

    res.status(200).json({
      message: 'Guest login successful',
      token,
      csrfToken,
      user: {
        _id: user._id,
        username: user.username,
        email: user.email,
        fullName: user.fullName || 'Guest User',
        role: 'user'
      }
    });
  } catch (err) {
    console.error("Guest login error:", err);
    res.status(500).json({ message: 'Server error during guest login', error: err.message });
  }
});


// Forgot Password Route (Generates Secure Expiring Token & Sends Branded Email)
router.post('/forgot-password', async (req, res) => {
  const identifier = (req.body.usernameOrEmail || req.body.email || req.body.username || '').trim();
  const { clientOrigin } = req.body;

  if (!identifier) {
    return res.status(400).json({ message: 'Email or Username is required' });
  }

  try {
    const user = await User.findOne({
      $or: [
        { email: identifier.toLowerCase() },
        { username: identifier }
      ]
    });

    if (!user) {
      return res.status(404).json({ message: 'No registered account found with that email or username.' });
    }

    // Generate a cryptographically secure random token (single-use, expires in 1 hour)
    const resetToken = crypto.randomBytes(32).toString('hex');
    const hashedToken = crypto.createHash('sha256').update(resetToken).digest('hex');

    user.resetPasswordToken = hashedToken;
    user.resetPasswordExpires = Date.now() + 3600000; // 1 hour expiration
    await user.save({ validateModifiedOnly: true });

    // Dispatch Branded HTML Password Reset Email in background for instant UI response
    dispatchMailBackground(async () => {
      const mailResult = await sendPasswordResetEmail(user, resetToken, req, clientOrigin);
      if (!mailResult.success && mailResult.status !== 'skipped_guest') {
        console.warn('[Auth Mailer] Reset email dispatch failed:', mailResult.message);
      }
      return mailResult;
    }, { type: 'password_reset', recipient: user.email });

    // In-app security notification
    pushNotification(req.app, {
      userId: user._id,
      title: "Password Reset Requested",
      message: `A password reset request was initiated for your registered account (${user.email}). Link expires in 60 minutes.`,
      type: "security",
      severity: "warning",
      actionUrl: "/settings",
      actionLabel: "Security",
    }).catch(() => {});

    res.status(200).json({ message: 'Password reset link sent to your registered email address.' });
  } catch (err) {
    console.error('Forgot password error:', err);
    res.status(500).json({ message: 'Server error processing password reset', error: err.message });
  }
});

// Reset Password Route (Validates Single-Use Token & Sends Confirmation Email)
router.post(['/reset-password', '/reset-password/:token'], async (req, res) => {
  const { newPassword, email, usernameOrEmail } = req.body;
  const token = req.params.token || req.body.token || req.query.token;

  if (!newPassword || newPassword.length < 6) {
    return res.status(400).json({ message: 'Password must be at least 6 characters long' });
  }

  try {
    let user = null;

    if (token && typeof token === 'string' && token.trim().length > 0) {
      const hashedToken = crypto.createHash('sha256').update(token.trim()).digest('hex');
      user = await User.findOne({
        resetPasswordToken: hashedToken,
        resetPasswordExpires: { $gt: Date.now() } // Ensure token hasn't expired
      });
    }

    if (!user && (email || usernameOrEmail)) {
      const searchIdentifier = (email || usernameOrEmail).toLowerCase().trim();
      user = await User.findOne({
        $or: [
          { email: searchIdentifier },
          { username: (email || usernameOrEmail).trim() }
        ],
        resetPasswordToken: { $exists: true, $ne: null },
        resetPasswordExpires: { $gt: Date.now() }
      });
    }

    if (!user) {
      return res.status(400).json({ message: 'Invalid or expired password reset link/token. Please request a new link.' });
    }

    // Hash the new password with bcrypt
    user.password = await bcrypt.hash(newPassword, 10);
    
    // Clear the reset token fields immediately (strict single-use guarantee)
    user.resetPasswordToken = undefined;
    user.resetPasswordExpires = undefined;
    
    await user.save();

    // Immediately dispatch password reset confirmation email
    if (!isGuestAccount(user.email, user.role)) {
      dispatchMailBackground(async () => {
        return await sendPasswordResetSuccessEmail(user, req);
      }, { type: 'password_reset_success', recipient: user.email });
    }

    // In-app notification
    pushNotification(req.app, {
      userId: user._id,
      title: "Password Changed Successfully",
      message: "Your Mastery Zone account password was successfully updated.",
      type: "security",
      severity: "success",
      actionUrl: "/settings",
      actionLabel: "Security",
    }).catch(() => {});

    res.status(200).json({ message: 'Password has been successfully updated! A confirmation has been sent to your email.' });
  } catch (err) {
    console.error('Reset password error:', err);
    res.status(500).json({ message: 'Server error resetting password', error: err.message });
  }
});

// Send Verification OTP Email
router.post('/send-verification-otp', async (req, res) => {
  try {
    const { email } = req.body;
    const targetEmail = (email || '').toLowerCase().trim();
    if (!targetEmail) {
      return res.status(400).json({ success: false, message: 'Valid email is required.' });
    }

    const user = await User.findOne({ email: targetEmail });
    if (!user) {
      return res.status(404).json({ success: false, message: 'No registered account found with this email.' });
    }

    if (isGuestAccount(user.email, user.role)) {
      return res.status(400).json({ success: false, message: 'Guest accounts cannot receive verification emails.' });
    }

    // Generate 6-digit cryptographic OTP
    const otp = Math.floor(100000 + crypto.randomInt(900000)).toString();
    const hashedOtp = crypto.createHash('sha256').update(otp).digest('hex');

    user.otpCodeHash = hashedOtp;
    user.otpExpires = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes
    await user.save();

    const mailResult = await sendOtpEmail(user.email, otp, req);
    if (!mailResult.success && mailResult.status !== 'skipped_guest') {
      return res.status(500).json({
        success: false,
        message: mailResult.message || 'Failed to dispatch verification OTP email.',
        errorCode: mailResult.errorCode,
      });
    }

    res.status(200).json({
      success: true,
      message: 'Verification code sent to your registered email address.',
    });
  } catch (err) {
    console.error('send-verification-otp error:', err);
    res.status(500).json({ success: false, message: 'Server error generating verification code', error: err.message });
  }
});

// Verify Email OTP
router.post('/verify-email-otp', async (req, res) => {
  try {
    const { email, otp } = req.body;
    const targetEmail = (email || '').toLowerCase().trim();
    if (!targetEmail || !otp) {
      return res.status(400).json({ success: false, message: 'Email and verification code are required.' });
    }

    const hashedOtp = crypto.createHash('sha256').update(String(otp).trim()).digest('hex');
    const user = await User.findOne({
      email: targetEmail,
      otpCodeHash: hashedOtp,
      otpExpires: { $gt: new Date() },
    });

    if (!user) {
      return res.status(400).json({ success: false, message: 'Invalid or expired verification code.' });
    }

    user.otpCodeHash = undefined;
    user.otpExpires = undefined;
    user.isEmailVerified = true;
    await user.save();

    pushNotification(req.app, {
      userId: user._id,
      title: 'Email Verified Successfully',
      message: 'Your email address has been successfully verified.',
      type: 'account',
      severity: 'success',
      actionUrl: '/settings',
      actionLabel: 'Account',
    }).catch(() => {});

    res.status(200).json({
      success: true,
      message: 'Email address verified successfully.',
    });
  } catch (err) {
    console.error('verify-email-otp error:', err);
    res.status(500).json({ success: false, message: 'Server error verifying code', error: err.message });
  }
});

// Authenticated Password Change Route (for Settings)
router.put('/change-password', verifyToken, async (req, res) => {
  const { currentPassword, newPassword } = req.body;

  if (!newPassword || newPassword.length < 6) {
    return res.status(400).json({ message: 'New password must be at least 6 characters long' });
  }

  try {
    const callerId = req.user.userId || req.user.id || req.user._id;
    const user = await User.findById(callerId);
    if (!user) return res.status(404).json({ message: 'User not found' });

    // Strict validation: Require current password for passworded accounts; direct passwordless accounts to email reset
    if (!user.password) {
      return res.status(400).json({
        message: "This account does not have an established password. Please use the Forgot Password flow to securely verify your email address and set a password.",
      });
    }

    if (!currentPassword) {
      return res.status(400).json({ message: 'Current password is required' });
    }
    const match = await bcrypt.compare(currentPassword, user.password);
    if (!match) {
      return res.status(400).json({ message: 'Current password does not match' });
    }

    user.password = await bcrypt.hash(newPassword, 10);
    user.resetPasswordToken = undefined;
    user.resetPasswordExpires = undefined;
    await user.save();

    // Dispatch confirmation email
    if (!isGuestAccount(user.email, user.role)) {
      dispatchMailBackground(async () => {
        return await sendPasswordResetSuccessEmail(user, req);
      }, { type: 'password_reset_success', recipient: user.email });
    }

    // In-app notification
    pushNotification(req.app, {
      userId: user._id,
      title: "Password Updated",
      message: "Your Mastery Zone password was updated successfully.",
      type: "security",
      severity: "success",
      actionUrl: "/settings",
      actionLabel: "Security",
    }).catch(() => {});

    res.status(200).json({ message: 'Password updated successfully! A confirmation email has been dispatched.' });
  } catch (err) {
    console.error('Change password error:', err);
    res.status(500).json({ message: 'Server error updating password', error: err.message });
  }
});

// Firebase Login Route
router.post('/firebase-login', verifyFirebaseToken, async (req, res) => {
  try {
    const rawEmail = req.user?.email || (req.body?.email && String(req.body.email));
    if (!rawEmail) {
      return res.status(400).json({ message: 'No verified email found in Firebase credentials' });
    }
    const email = rawEmail.toLowerCase().trim();
    const name = req.user?.name || req.body?.name || (email ? email.split('@')[0] : 'Google User');
    const uid = req.user?.uid || req.body?.uid || crypto.randomBytes(16).toString('hex');
    
    // Check if user exists in our DB
    let user = await User.findOne({ email });
    let isNew = false;

    if (user && user.isSuspended) {
      return res.status(403).json({
        message: user.suspendedReason || 'Your account has been suspended by the platform administrator.',
      });
    }

    if (!user) {
      isNew = true;
      // Create a new user if they don't exist
      const nameParts = (name || 'user').trim().split(' ');
      const firstName = nameParts[0] || 'user';
      const lastName = nameParts.length > 1 ? nameParts[1] : '';
      
      const cleanBase = `${firstName}_${lastName}`.toLowerCase().replace(/[^a-z0-9_]/g, '') || 'user';
      let username = `${cleanBase}_${Math.floor(100 + Math.random() * 900)}`;
      
      // Ensure unique username without collisions
      let attempts = 0;
      while (await User.exists({ username }) && attempts < 10) {
        username = `${cleanBase}_${crypto.randomBytes(2).toString('hex')}`;
        attempts++;
      }
      if (attempts >= 10) {
        username = `user_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
      }

      // We assign a secure random password because they log in via Firebase Google
      const randomPassword = await bcrypt.hash(uid + crypto.randomBytes(8).toString('hex'), 6);
      try {
        user = await User.create({
          username,
          email,
          fullName: name,
          password: randomPassword,
          authProvider: 'google',
          role: 'user',
          isSuspended: false,
        });
      } catch (createErr) {
        // Handle concurrent registration of the same email gracefully
        if (createErr.code === 11000) {
          user = await User.findOne({ email });
        }
        if (!user) throw createErr;
        isNew = false;
      }
      if (isNew && user) {
        try {
          const adminRouter = require("./adminRoutes");
          if (typeof adminRouter.clearAdminCache === "function") adminRouter.clearAdminCache();
        } catch {}
        try {
          const io = req.app.get("io");
          if (io) {
            io.emit("NEW_USER_REGISTERED", { userId: user._id, email: user.email, fullName: user.fullName });
            io.emit("ADMIN_USERS_UPDATED", { userId: user._id, created: true });
          }
        } catch {}
      }

      // Dispatch welcome email notification for new account in background
      if (isNew && !isGuestAccount(user.email, user.role)) {
        dispatchMailBackground(async () => {
          return await sendSignupNotification(user, req);
        }, { type: 'signup_welcome', recipient: user.email });
      }
    }

    // ── Device & Telemetry Detection (Non-fatal, insulated from core authentication) ──
    try {
      const { browser, os, clientIp, deviceSummary } = parseDeviceAndBrowser(req);
      const hasKnownDevices = Array.isArray(user.knownDevices) && user.knownDevices.length > 0;
      const isRecognized = hasKnownDevices && user.knownDevices.some(d => d.deviceString === deviceSummary || d.ip === clientIp);
      const isNewDevice = hasKnownDevices && !isRecognized;

      const now = new Date();

      // Send login notification: Skip if welcome email was just dispatched for new registration.
      const DEBOUNCE_MS = 15 * 1000;
      const isDebounced = user.lastLoginNotificationSentAt &&
        (now.getTime() - new Date(user.lastLoginNotificationSentAt).getTime() < DEBOUNCE_MS);
      const shouldSendLoginEmail = !isNew && !isDebounced;

      if (shouldSendLoginEmail && !isGuestAccount(user.email, user.role)) {
        const telemetry = { browser, os, clientIp, deviceSummary, clientUrl: getClientBaseUrl(req) };
        dispatchMailBackground(async () => {
          return await sendLoginNotification(user, telemetry, isNewDevice);
        }, { type: 'login_notification', recipient: user.email });
        User.updateOne({ _id: user._id }, { $set: { lastLoginNotificationSentAt: now } }).catch(() => {});
      }

      // In-app real-time notification
      pushNotification(req.app, {
        userId: user._id,
        title: isNewDevice ? "⚠️ New Device Sign-In (Google)" : "Google Session Authenticated",
        message: isNewDevice
          ? `Google sign-in detected from ${deviceSummary} (IP: ${clientIp}).`
          : `Signed in via Google from ${deviceSummary}.`,
        type: "security",
        severity: isNewDevice ? "warning" : "info",
        actionUrl: "/settings",
        actionLabel: "Security",
      }).catch(() => {});

      // Update telemetry
      user.lastLoginAt = now;
      user.lastLoginIp = clientIp;
      user.lastLoginDevice = deviceSummary;
      if (!Array.isArray(user.knownDevices)) {
        user.knownDevices = [];
      }
      const devIdx = user.knownDevices.findIndex(d => d.deviceString === deviceSummary);
      if (devIdx >= 0) {
        user.knownDevices[devIdx].lastSeenAt = now;
        user.knownDevices[devIdx].ip = clientIp;
      } else {
        user.knownDevices.push({
          deviceString: deviceSummary,
          browser,
          os,
          ip: clientIp,
          firstSeenAt: now,
          lastSeenAt: now,
        });
      }
      // Persist telemetry in background so Firebase login response returns immediately
      user.save().catch(async () => {
        await User.updateOne(
          { _id: user._id },
          {
            $set: {
              lastLoginAt: now,
              lastLoginIp: clientIp,
              lastLoginDevice: deviceSummary,
            },
          }
        ).catch(() => {});
      });
    } catch (telemetryErr) {
      console.warn("Telemetry update warning during Firebase login:", telemetryErr.message);
    }

    // Issue standard JWT with complete isolation & authorization claims
    const token = issueUserJwt(user, '12h');
    const csrfToken = attachAuthCookies(res, token);

    return res.status(200).json({
      message: 'Firebase login successful',
      token,
      csrfToken,
      user: {
        _id: user._id,
        username: user.username,
        email: user.email,
        fullName: user.fullName || name,
        role: user.role || 'user',
        isSuspended: !!user.isSuspended
      }
    });

  } catch (err) {
    console.error("Firebase login error:", err);
    return res.status(500).json({ message: 'Server error processing Firebase login', error: err.message });
  }
});

// Profile Routes

// Get current user and calculate real statistics
router.get('/me', verifyToken, async (req, res) => {
  try {
    const targetId = req.user.userId || req.user.id || req.user._id;
    const clientTimezone = req.query.tz || req.headers["x-timezone"] || "Asia/Kolkata";
    const cacheKey = targetId ? `${String(targetId)}:${clientTimezone}` : null;

    if (cacheKey && req.query.fresh !== "1") {
      const cached = meResponseCache.get(cacheKey);
      if (cached && Date.now() - cached.time < ME_CACHE_TTL_MS) {
        return res.status(200).json(cached.payload);
      }
    }

    let user = targetId
      ? await User.findById(targetId)
          .select('-password -knownDevices -resetPasswordToken -resetPasswordExpires -otpCodeHash -otpExpires')
          .lean()
      : null;
    if (!user && req.user.email) {
      user = await User.findOne({ email: req.user.email.toLowerCase().trim() })
        .select('-password -knownDevices -resetPasswordToken -resetPasswordExpires -otpCodeHash -otpExpires')
        .lean();
    }
    if (!user) return res.status(404).json({ message: 'User not found' });

    // Fetch verified LeetCode-style activity streak & calendar, certs, coding progress, and progress records in parallel
    const { getUserCodingActivity } = require("../utils/activityTracker");
    const Certification = require('../models/CertificationSchema');
    const CodingProgress = require('../models/CodingProgress');
    const Progress = require('../models/ProgressSchema');

    const [activityData, certs, codingProg, codingProgressRecords] = await Promise.all([
      getUserCodingActivity(user._id, clientTimezone),
      Certification.find({ userId: user._id }).select('certId title status totalModules currentModule zone completedAt issueDate').lean(),
      CodingProgress.findOne({ userId: user._id }).select('challengesSolved trackLessons').lean(),
      Progress.find({ userId: user._id, track: 'CODING' }).select('xpEarned hoursSpent').lean(),
    ]);

    // Sync calculated genuine streak to user document asynchronously
    if (user.streak !== activityData.currentStreak) {
      user.streak = activityData.currentStreak;
      User.updateOne({ _id: user._id }, { streak: activityData.currentStreak }).catch(() => {});
    }
    
    // Accurately calculate completed modules across enrolled certs
    let completedModules = 0;
    let achievements = 0;
    certs.forEach(c => {
      if (c.status === 'completed') {
        completedModules += (c.totalModules || c.currentModule || 1);
        achievements += 1;
      } else if (c.currentModule > 1) {
        completedModules += (c.currentModule - 1);
      }
    });

    const learningTimeHours = Math.round(((user.learningHours || 0) + (completedModules * 1.5)) * 10) / 10;
    const solvedChallenges = codingProg?.challengesSolved || [];
    const solvedChallengesCount = solvedChallenges.length;

    const totalCodingXp = codingProgressRecords.reduce((sum, r) => sum + (r.xpEarned || 0), 0);
    const codingHours = codingProgressRecords.reduce((sum, r) => sum + (r.hoursSpent || 0), 0);

    const safeUser = { ...user };
    delete safeUser.resetPasswordToken;
    delete safeUser.resetPasswordExpires;
    delete safeUser.otpCodeHash;
    delete safeUser.otpExpires;
    try {
      const adminRouter = require("./adminRoutes");
      if (typeof adminRouter.clearAdminCache === "function") adminRouter.clearAdminCache();
    } catch {}

    // Aggregate explored tracks from user record + actual certifications + coding progress
    const exploredSet = new Set(user.exploredTracks || []);
    if (solvedChallengesCount > 0 || (codingProg && Object.keys(codingProg.trackLessons || {}).length > 0)) {
      exploredSet.add('Coding');
    }
    certs.forEach(c => {
      const z = (c.zone || "").toUpperCase();
      if (z === 'CODING') exploredSet.add('Coding');
      else if (z === 'LANGUAGE') exploredSet.add('Language');
      else if (z === 'VEHICLES' || z === 'DRIVING') exploredSet.add('Vehicles');
      else if (z === 'FITNESS' || z === 'GYM') exploredSet.add('Fitness');
    });
    safeUser.exploredTracks = Array.from(exploredSet);

    const responsePayload = { 
      user: safeUser,
      stats: {
        streak: activityData.currentStreak,
        longestStreak: activityData.longestStreak,
        activeDays: activityData.activeDays,
        totalSubmissions: activityData.totalSubmissions,
        activityCalendar: activityData.calendarData,
        todaySubmissions: activityData.todaySubmissions,
        streakActiveToday: activityData.streakActiveToday,
        learningHours: Math.round((learningTimeHours + codingHours) * 10) / 10,
        achievements,
        completedModules,
        certificationsCount: certs.length,
        certifications: certs,
        exploredTracks: safeUser.exploredTracks,
        solvedChallengesCount: Math.max(solvedChallengesCount, activityData.totalProblemsSolved),
        challengesSolved: solvedChallenges,
        totalCodingXp,
        totalAvailableChallenges: Array.isArray(CHALLENGES_CATALOG) ? CHALLENGES_CATALOG.length : 235,
      }
    };

    if (cacheKey) {
      if (meResponseCache.size > 500) meResponseCache.clear();
      meResponseCache.set(cacheKey, { time: Date.now(), payload: responsePayload });
    }

    res.status(200).json(responsePayload);
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

// Update Avatar
router.put('/avatar', verifyToken, async (req, res) => {
  const { avatarUrl } = req.body;
  if (avatarUrl === undefined) return res.status(400).json({ message: 'Avatar string is required' });

  try {
    const user = await User.findById(req.user.userId);
    if (!user) return res.status(404).json({ message: 'User not found' });
    
    user.avatarUrl = avatarUrl;
    await user.save();
    try {
      const adminRouter = require("./adminRoutes");
      if (typeof adminRouter.clearAdminCache === "function") adminRouter.clearAdminCache();
    } catch {}

    const io = req.app.get("io");
    if (io) {
      io.to(`user_${user._id}`).emit("user_profile_updated", { avatarUrl: user.avatarUrl });
      io.emit("ADMIN_USERS_UPDATED", { userId: user._id, avatarUrl: user.avatarUrl });
    }

    res.status(200).json({ message: 'Avatar updated successfully', avatarUrl: user.avatarUrl });
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

// Delete Avatar
router.delete('/avatar', verifyToken, async (req, res) => {
  try {
    const user = await User.findById(req.user.userId);
    if (!user) return res.status(404).json({ message: 'User not found' });
    
    user.avatarUrl = null;
    await user.save();

    res.status(200).json({ message: 'Avatar deleted successfully' });
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

// Update Banner
router.put('/banner', verifyToken, async (req, res) => {
  const { bannerUrl } = req.body;
  if (bannerUrl === undefined) return res.status(400).json({ message: 'Banner string is required' });

  try {
    const user = await User.findById(req.user.userId);
    if (!user) return res.status(404).json({ message: 'User not found' });
    
    user.bannerUrl = bannerUrl;
    await user.save();

    res.status(200).json({ message: 'Banner updated successfully', bannerUrl: user.bannerUrl });
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

// Delete Banner
router.delete('/banner', verifyToken, async (req, res) => {
  try {
    const user = await User.findById(req.user.userId);
    if (!user) return res.status(404).json({ message: 'User not found' });
    
    user.bannerUrl = null;
    await user.save();

    res.status(200).json({ message: 'Banner deleted successfully' });
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

// Update Profile (Full Name, Username, Location, Occupation, Bio)
router.put('/profile', verifyToken, async (req, res) => {
  const { fullName, username, location, occupation, bio } = req.body;
  
  try {
    const user = await User.findById(req.user.userId);
    if (!user) return res.status(404).json({ message: 'User not found' });
    
    if (username !== undefined) {
      const cleanUsername = String(username).trim();
      if (!cleanUsername || cleanUsername.length < 3) {
        return res.status(400).json({ message: 'Username must be at least 3 characters long' });
      }
      if (!/^[a-zA-Z0-9_]+$/.test(cleanUsername)) {
        return res.status(400).json({ message: 'Username can only contain letters, numbers, and underscores' });
      }
      // Check for uniqueness if username changed
      if (cleanUsername !== user.username) {
        const existing = await User.findOne({ username: cleanUsername });
        if (existing) return res.status(400).json({ message: 'Username is already taken' });
      }
      user.username = cleanUsername;
    }

    if (fullName !== undefined) {
      user.fullName = String(fullName).trim();
    }
    if (location !== undefined) {
      user.location = String(location).trim();
    }
    if (occupation !== undefined) {
      user.occupation = String(occupation).trim();
    }
    if (bio !== undefined) {
      user.bio = String(bio).trim();
    }
    
    await user.save();

    await pushNotification(req.app, {
      userId: user._id,
      title: "Profile Updated",
      message: "Your Mastery Zone profile details have been saved successfully.",
      type: "account",
      severity: "info",
      actionUrl: "/profile",
      actionLabel: "View Profile",
    });

    const safeUser = user.toObject();
    delete safeUser.password;
    delete safeUser.resetPasswordToken;
    delete safeUser.resetPasswordExpires;
    delete safeUser.otpCodeHash;
    delete safeUser.otpExpires;
    try {
      const adminRouter = require("./adminRoutes");
      if (typeof adminRouter.clearAdminCache === "function") adminRouter.clearAdminCache();
    } catch {}

    const io = req.app.get("io");
    if (io) {
      io.to(`user_${user._id}`).emit("user_profile_updated", { user: safeUser });
      io.emit("ADMIN_USERS_UPDATED", { userId: user._id, user: safeUser });
    }

    res.status(200).json({ 
      message: 'Profile updated successfully', 
      user: safeUser 
    });
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

// Record explored track route
router.post('/explore', verifyToken, async (req, res) => {
  const { track } = req.body;
  if (!track || typeof track !== 'string') {
    return res.status(400).json({ message: 'Track name is required' });
  }

  const normalized = track.trim().toLowerCase();
  let canonicalName = "Coding";
  if (normalized.includes("lang")) canonicalName = "Language";
  else if (normalized.includes("veh") || normalized.includes("driv")) canonicalName = "Vehicles";
  else if (normalized.includes("fit") || normalized.includes("gym")) canonicalName = "Fitness";
  else if (normalized.includes("cod")) canonicalName = "Coding";
  else canonicalName = track.trim().charAt(0).toUpperCase() + track.trim().slice(1).toLowerCase();

  try {
    const user = await User.findById(req.user.userId);
    if (!user) return res.status(404).json({ message: 'User not found' });

    if (!user.exploredTracks) {
      user.exploredTracks = [];
    }

    if (!user.exploredTracks.includes(canonicalName)) {
      user.exploredTracks.push(canonicalName);
      await user.save();
    }

    res.status(200).json({
      message: 'Exploration recorded successfully',
      exploredTracks: user.exploredTracks
    });
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

// Delete Account
router.delete('/me', verifyToken, async (req, res) => {
  try {
    const callerId = req.user.userId || req.user.id || req.user._id;
    const user = await User.findById(callerId);
    if (!user) return res.status(404).json({ message: 'User not found' });

    const mainAdminEmail = getMainAdminEmail();
    const userEmail = (user.email || req.user?.email || '').toLowerCase().trim();
    if (req.user?.isMainAdmin || user.isMainAdmin === true || user.role === 'SUPER_ADMIN' || (mainAdminEmail && userEmail === mainAdminEmail)) {
      return res.status(403).json({ message: 'Cannot delete the exclusive Main Admin account.' });
    }

    await User.findByIdAndDelete(callerId);
    res.status(200).json({ message: 'Account deleted successfully' });
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

// Update Preferences
router.put('/preferences', verifyToken, async (req, res) => {
  const { notifications, darkMode } = req.body;
  
  try {
    const user = await User.findById(req.user.userId);
    if (!user) return res.status(404).json({ message: 'User not found' });
    
    if (typeof notifications === 'boolean') {
      user.preferences.notifications = notifications;
    }
    if (typeof darkMode === 'boolean') {
      user.preferences.darkMode = darkMode;
    }
    
    await user.save();
    res.status(200).json({ message: 'Preferences updated successfully', preferences: user.preferences });
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

// Update Interests
router.put('/interests', verifyToken, async (req, res) => {
  const { interests } = req.body;
  try {
    const user = await User.findById(req.user.userId);
    if (!user) return res.status(404).json({ message: 'User not found' });
    
    if (Array.isArray(interests)) {
      user.interests = interests;
    }
    await user.save();
    res.status(200).json({ message: 'Interests updated successfully', interests: user.interests });
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

// Logout Route (Clears HttpOnly JWT and CSRF cookies)
router.post('/logout', (req, res) => {
  clearAuthCookies(res);
  res.status(200).json({ message: 'Logged out successfully' });
});

// Fetch active CSRF Token
router.get('/csrf-token', (req, res) => {
  const existing = req.cookies?.mz_csrf_token;
  if (existing) {
    return res.status(200).json({ csrfToken: existing });
  }
  const csrfToken = generateCsrfToken();
  res.cookie('mz_csrf_token', csrfToken, getCsrfCookieOptions());
  res.status(200).json({ csrfToken });
});

module.exports = router;
