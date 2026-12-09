const express = require("express");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const fs = require("fs");
const path = require("path");
const SupportTicket = require("../models/SupportTicket");
const User = require("../models/User");
const authenticateToken = require("../middleware/authMiddleware");
const { verifyAdmin, recordAdminAudit } = require("../middleware/adminAuth");
const { pushNotification } = require("../utils/notificationService");
const { pushAdminNotification } = require("../utils/adminNotificationService");
const { logActivityAndBroadcast } = require("../utils/activityLogger");
const {
  sendSupportTicketSubmittedEmail,
  sendSupportTicketResponseEmail,
  dispatchMailBackground,
  isGuestAccount,
} = require("../utils/mailer");
const { escapeRegex, safeSearchRegex } = require("../utils/regexUtils");

const router = express.Router();

function resolveReqUserId(req) {
  return String(req.user?.userId || req.user?.id || req.user?._id || "").trim();
}

function generateTicketId() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let suffix = "";
  for (let i = 0; i < 6; i++) {
    suffix += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return `MZ-TKT-${suffix}`;
}

function sanitizeAttachments(rawList) {
  if (!Array.isArray(rawList)) return [];
  return rawList
    .filter((a) => a && (a.fileUrl || a.fileName))
    .map((a) => ({
      fileName: String(a.fileName || "").trim(),
      originalName: String(a.originalName || a.fileName || "attachment").trim(),
      fileUrl: String(a.fileUrl || "").trim(),
      mimeType: String(a.mimeType || "application/octet-stream").trim(),
      fileSize: Number(a.fileSize) || 0,
      uploadedAt: a.uploadedAt ? new Date(a.uploadedAt) : new Date(),
      relativePath: String(a.relativePath || "").trim(),
      isFolderItem: Boolean(a.isFolderItem || (a.relativePath && a.relativePath.includes("/"))),
    }));
}

// ─────────────────────────────────────────────────────────────────────────────
// ATTACHMENT UPLOAD ROUTE (FOR BOTH USERS & ADMINS)
// ─────────────────────────────────────────────────────────────────────────────

// Helper to determine clean inline content-type for previewing all file types in admin/user viewers
function resolveAttachmentContentType(filename, fallbackMime = "application/octet-stream") {
  const ext = (path.extname(filename) || "").toLowerCase();
  const textExtensions = [
    ".txt", ".log", ".md", ".json", ".csv", ".xml", ".yaml", ".yml",
    ".js", ".jsx", ".ts", ".tsx", ".py", ".java", ".c", ".cpp", ".cc", ".cxx", ".h", ".hpp",
    ".cs", ".go", ".rs", ".php", ".rb", ".swift", ".kt", ".dart", ".sql", ".sh", ".bash",
    ".zsh", ".env", ".ini", ".conf", ".cfg", ".dockerfile", ".toml", ".html", ".css", ".scss"
  ];
  if (textExtensions.includes(ext)) {
    if (ext === ".json") return "application/json; charset=utf-8";
    if (ext === ".html") return "text/html; charset=utf-8";
    if (ext === ".xml") return "application/xml; charset=utf-8";
    return "text/plain; charset=utf-8";
  }
  if (ext === ".pdf") return "application/pdf";
  if (ext === ".png") return "image/png";
  if (ext === ".jpg" || ext === ".jpeg") return "image/jpeg";
  if (ext === ".webp") return "image/webp";
  if (ext === ".gif") return "image/gif";
  if (ext === ".svg") return "image/svg+xml";
  if (ext === ".bmp") return "image/bmp";
  if (ext === ".ico") return "image/x-icon";
  if (ext === ".avif") return "image/avif";
  if (ext === ".tiff") return "image/tiff";
  if (ext === ".mp4") return "video/mp4";
  if (ext === ".webm") return "video/webm";
  if (ext === ".mov") return "video/quicktime";
  if (ext === ".mkv") return "video/x-matroska";
  if (ext === ".mp3") return "audio/mpeg";
  if (ext === ".wav") return "audio/wav";
  if (ext === ".ogg") return "audio/ogg";
  if (ext === ".m4a") return "audio/mp4";
  if (ext === ".zip") return "application/zip";
  if (ext === ".tar") return "application/x-tar";
  if (ext === ".gz") return "application/gzip";
  if (ext === ".7z") return "application/x-7z-compressed";
  if (ext === ".rar") return "application/vnd.rar";
  return fallbackMime || "application/octet-stream";
}

/**
 * POST /api/support/upload
 * Securely uploads file attachment (all file types, folders, screenshots, PDFs, images, code, logs)
 */
router.post("/upload", authenticateToken, async (req, res) => {
  try {
    const { originalName, mimeType, base64Data, relativePath, isFolderItem } = req.body;
    if (!base64Data || !originalName) {
      return res.status(400).json({ success: false, message: "Missing file payload or file name." });
    }

    const ext = (path.extname(originalName) || "").toLowerCase();
    // Neutralize dangerous Windows executable payloads by marking as safe text/attachment
    const dangerousExecutables = [".exe", ".msi", ".bat", ".cmd", ".vbs", ".scr", ".pif"];
    const sanitizedExt = dangerousExecutables.includes(ext) ? `${ext}.txt` : ext;

    const cleanBase = path.basename(originalName, ext).replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 40) || "file";
    const uniqueFileName = `tkt_att_${Date.now()}_${Math.random().toString(36).substring(2, 8)}_${cleanBase}${sanitizedExt || ".bin"}`;
    const uploadDir = path.join(__dirname, "../uploads/support_attachments");

    await fs.promises.mkdir(uploadDir, { recursive: true });
    const filePath = path.join(uploadDir, uniqueFileName);

    const rawData = base64Data.includes(";base64,") ? base64Data.split(";base64,").pop() : base64Data;
    const buffer = Buffer.from(rawData, "base64");

    // Max 25MB limit per file
    if (buffer.length > 25 * 1024 * 1024) {
      return res.status(400).json({ success: false, message: "File exceeds 25MB maximum limit." });
    }

    await fs.promises.writeFile(filePath, buffer);

    const detectedMime = resolveAttachmentContentType(originalName, mimeType);

    // Also persist in MongoDB GridFS for resilience across server restarts/redeploys
    try {
      if (mongoose.connection && mongoose.connection.readyState === 1 && mongoose.connection.db) {
        const bucket = new mongoose.mongo.GridFSBucket(mongoose.connection.db, {
          bucketName: "support_attachments",
        });
        const uploadStream = bucket.openUploadStream(uniqueFileName, {
          contentType: detectedMime,
          metadata: {
            originalName,
            relativePath: relativePath || originalName,
            isFolderItem: Boolean(isFolderItem || (relativePath && relativePath.includes("/"))),
            fileSize: buffer.length,
            uploadedAt: new Date(),
          },
        });
        uploadStream.end(buffer);
      }
    } catch (gErr) {
      console.warn("Support attachment GridFS backup notice:", gErr.message);
    }

    const fileUrl = `/api/support/attachments/${uniqueFileName}`;
    res.status(200).json({
      success: true,
      attachment: {
        fileName: uniqueFileName,
        originalName,
        relativePath: relativePath || originalName,
        isFolderItem: Boolean(isFolderItem || (relativePath && relativePath.includes("/"))),
        fileUrl,
        mimeType: detectedMime,
        fileSize: buffer.length,
        uploadedAt: new Date(),
      },
    });
  } catch (err) {
    console.error("Support file upload error:", err);
    res.status(500).json({ success: false, message: "Failed to upload attachment", error: err.message });
  }
});

/**
 * GET /api/support/attachments/:filename
 * Securely stream support attachment files with ownership verification
 */
router.get("/attachments/:filename", async (req, res) => {
  try {
    const rawToken = (req.headers.authorization && req.headers.authorization.split(" ")[1]) ||
                     req.query.token ||
                     req.cookies?.token;
    if (!rawToken) {
      return res.status(401).json({ success: false, message: "Authentication required to access support attachments." });
    }

    let decoded;
    try {
      const { getJwtSecret } = require("../config/jwtConfig");
      decoded = jwt.verify(rawToken, getJwtSecret());
    } catch {
      return res.status(403).json({ success: false, message: "Invalid or expired session token." });
    }

    const safeFilename = path.basename(req.params.filename);
    const uploadDir = path.join(__dirname, "../uploads/support_attachments");
    const filePath = path.join(uploadDir, safeFilename);

    if (!fs.existsSync(filePath)) {
      // Try restoring from MongoDB GridFS
      try {
        if (mongoose.connection && mongoose.connection.readyState === 1 && mongoose.connection.db) {
          const bucket = new mongoose.mongo.GridFSBucket(mongoose.connection.db, {
            bucketName: "support_attachments",
          });
          const fileDoc = await mongoose.connection.db
            .collection("support_attachments.files")
            .findOne({ filename: safeFilename });

          if (fileDoc) {
            await fs.promises.mkdir(uploadDir, { recursive: true });
            await new Promise((resolve, reject) => {
              const readStream = bucket.openDownloadStreamByName(safeFilename);
              const writeStream = fs.createWriteStream(filePath);
              readStream.pipe(writeStream).on("finish", resolve).on("error", reject);
            });
          }
        }
      } catch (gErr) {
        console.warn("GridFS support attachment restore notice:", gErr.message);
      }
    }

    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ success: false, message: "Attachment not found." });
    }

    const currentUserId = String(decoded.userId || decoded.id || decoded._id || "");
    const isAdmin = Boolean(decoded.role === "admin" || decoded.role === "SUPER_ADMIN" || decoded.isMainAdmin);

    // Verify ownership: user must own the ticket or be admin, or be an authenticated user accessing recent upload preview
    if (!isAdmin) {
      const ticket = await SupportTicket.findOne({
        $or: [
          { "attachments.fileName": safeFilename },
          { "messages.attachments.fileName": safeFilename },
          { "attachments.fileUrl": { $regex: safeFilename } },
          { "messages.attachments.fileUrl": { $regex: safeFilename } },
        ],
      }).select("userId").lean();

      if (ticket) {
        if (String(ticket.userId) !== currentUserId) {
          return res.status(403).json({ success: false, message: "Access denied. You do not own this ticket attachment." });
        }
      } else {
        // Allow authenticated candidate to preview freshly uploaded attachment while drafting ticket (within 4 hours)
        try {
          const stat = await fs.promises.stat(filePath);
          const ageHours = (Date.now() - stat.mtimeMs) / (1000 * 60 * 60);
          if (ageHours > 4) {
            return res.status(404).json({ success: false, message: "Support ticket reference for attachment not found." });
          }
        } catch {
          return res.status(404).json({ success: false, message: "Support ticket reference for attachment not found." });
        }
      }
    }

    const contentType = resolveAttachmentContentType(safeFilename);
    res.setHeader("Content-Type", contentType);
    res.setHeader("Content-Disposition", "inline");
    return res.sendFile(filePath);
  } catch (err) {
    res.status(500).json({ success: false, message: "Error retrieving attachment", error: err.message });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// USER SUPPORT ROUTES (AUTHENTICATED USER)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * POST /api/support/tickets
 * Create a new genuine support ticket with optional attachments
 */
router.post("/tickets", authenticateToken, async (req, res) => {
  try {
    const userId = resolveReqUserId(req);
    if (!mongoose.Types.ObjectId.isValid(userId)) {
      return res.status(401).json({ success: false, message: "Invalid user session." });
    }

    const { category, subject, description, priority = "Medium", attachments = [] } = req.body;
    const cleanAttachments = sanitizeAttachments(attachments);

    if (!category || !subject || !description) {
      return res.status(400).json({
        success: false,
        message: "Category, subject, and problem description are required.",
      });
    }

    // Lookup user details
    const user = await User.findById(userId).select("fullName username email").lean();
    if (!user) {
      return res.status(404).json({ success: false, message: "User account not found." });
    }

    const userName = user.fullName || user.username || "Student";
    const userEmail = user.email || "";

    // Generate unique Ticket ID
    let ticketId = generateTicketId();
    let collision = await SupportTicket.findOne({ ticketId });
    while (collision) {
      ticketId = generateTicketId();
      collision = await SupportTicket.findOne({ ticketId });
    }

    const ticket = await SupportTicket.create({
      ticketId,
      userId: user._id,
      userName,
      userEmail,
      category,
      subject: subject.trim(),
      description: description.trim(),
      priority: ["Low", "Medium", "High", "Critical"].includes(priority) ? priority : "Medium",
      status: "Submitted",
      attachments: cleanAttachments,
      messages: [
        {
          senderRole: "USER",
          senderId: user._id,
          senderName: userName,
          message: description.trim(),
          attachments: cleanAttachments,
          createdAt: new Date(),
        },
      ],
      lastUpdatedBy: "USER",
    });

    const io = req.app.get("io");

    // Send confirmation email asynchronously
    if (userEmail && !isGuestAccount(userEmail)) {
      dispatchMailBackground(async () => {
        return await sendSupportTicketSubmittedEmail({
          userEmail,
          userName,
          ticketId,
          category,
          subject,
          description,
          priority,
          req,
        });
      }, { type: "ticket_submitted", recipient: userEmail });
    }

    // Send Admin event notification & broadcast
    pushAdminNotification({
      title: `New Support Ticket [${ticketId}]`,
      message: `${userName} submitted a support ticket: "${subject}" (${category})${cleanAttachments.length ? ` with ${cleanAttachments.length} attachment(s)` : ""}`,
      type: "support",
      severity: priority === "Critical" ? "alert" : "info",
      targetId: ticketId,
      targetUser: user._id,
      actionUrl: `/admin/help?ticket=${ticketId}`,
      io,
    }).catch(() => {});

    logActivityAndBroadcast({
      userId: user._id,
      userEmail,
      userName,
      type: "SUPPORT_TICKET_CREATED",
      title: `Support Ticket: ${category || "General"}`,
      detail: `${userName} opened ticket #${ticketId}: "${subject}"`,
      category: "support",
      severity: priority === "Critical" || priority === "High" ? "warning" : "info",
      metadata: {
        ticketId,
        category,
        priority,
      },
      io,
    }).catch(() => {});

    if (io) {
      const tktObj = ticket.toObject();
      io.to("super_admin_room").emit("NEW_SUPPORT_TICKET", tktObj);
      io.to(`user_${String(user._id)}`).emit("TICKET_CREATED", tktObj);
      io.to(`ticket_${ticketId}`).emit("TICKET_CREATED", tktObj);
    }

    res.status(201).json({
      success: true,
      message: `Support Ticket ${ticketId} created successfully.`,
      ticket,
    });
  } catch (err) {
    console.error("Support ticket creation error:", err);
    res.status(500).json({ success: false, message: "Failed to submit ticket", error: err.message });
  }
});

/**
 * GET /api/support/my-tickets
 * Fetch tickets submitted by current user
 */
router.get("/my-tickets", authenticateToken, async (req, res) => {
  try {
    const userId = resolveReqUserId(req);
    if (!mongoose.Types.ObjectId.isValid(userId)) {
      return res.status(401).json({ success: false, message: "Invalid user session." });
    }

    const tickets = await SupportTicket.find({ userId: new mongoose.Types.ObjectId(userId) })
      .select("-attachments.data -messages.attachments.data")
      .sort({ createdAt: -1 })
      .lean();

    res.status(200).json({
      success: true,
      count: tickets.length,
      tickets,
    });
  } catch (err) {
    console.error("Fetch my-tickets error:", err);
    res.status(500).json({ success: false, message: "Failed to fetch support requests", error: err.message });
  }
});

/**
 * GET /api/support/tickets/:ticketId
 * Fetch single ticket details
 */
router.get("/tickets/:ticketId", authenticateToken, async (req, res) => {
  try {
    const userId = resolveReqUserId(req);
    const { ticketId } = req.params;

    const ticket = await SupportTicket.findOne({
      ticketId,
      userId: new mongoose.Types.ObjectId(userId),
    }).lean();

    if (!ticket) {
      return res.status(404).json({ success: false, message: "Ticket not found or access denied." });
    }

    res.status(200).json({ success: true, ticket });
  } catch (err) {
    console.error("Fetch ticket error:", err);
    res.status(500).json({ success: false, message: "Failed to fetch ticket", error: err.message });
  }
});

/**
 * POST /api/support/tickets/:ticketId/reply
 * User reply in ticket discussion thread with optional attachments
 */
router.post("/tickets/:ticketId/reply", authenticateToken, async (req, res) => {
  try {
    const userId = resolveReqUserId(req);
    if (!userId || !mongoose.Types.ObjectId.isValid(userId)) {
      return res.status(401).json({ success: false, message: "Invalid user session. Please sign in again." });
    }
    const { ticketId } = req.params;
    const { message = "", attachments = [] } = req.body;
    const cleanMessage = String(message || "").trim();
    const cleanAttachments = sanitizeAttachments(attachments);

    if (!cleanMessage && cleanAttachments.length === 0) {
      return res.status(400).json({ success: false, message: "Message content or an attachment is required." });
    }

    const ticket = await SupportTicket.findOne({
      ticketId,
      userId: new mongoose.Types.ObjectId(userId),
    });

    if (!ticket) {
      return res.status(404).json({ success: false, message: "Ticket not found or access denied." });
    }

    const user = await User.findById(userId).select("fullName username").lean();
    const senderName = user?.fullName || user?.username || "Student";

    const replyMsg = {
      senderRole: "USER",
      senderId: new mongoose.Types.ObjectId(userId),
      senderName,
      message: cleanMessage,
      attachments: cleanAttachments,
      createdAt: new Date(),
    };

    ticket.messages.push(replyMsg);
    ticket.lastUpdatedBy = "USER";
    if (ticket.status === "Resolved") {
      ticket.status = "In Progress";
    }
    await ticket.save();

    const io = req.app.get("io");
    if (io) {
      const tktObj = ticket.toObject();
      io.to("super_admin_room").emit("TICKET_UPDATED", tktObj);
      io.to(`user_${String(userId)}`).emit("TICKET_UPDATED", tktObj);
      io.to(`ticket_${ticketId}`).emit("TICKET_UPDATED", tktObj);
      io.to(`ticket_${ticketId}`).emit("TICKET_MESSAGE_ADDED", { ticketId, message: replyMsg });
    }

    res.status(200).json({
      success: true,
      message: "Reply sent successfully.",
      ticket,
    });
  } catch (err) {
    console.error("User reply error:", err);
    res.status(500).json({ success: false, message: "Failed to post reply", error: err.message });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// ADMIN SUPPORT MANAGEMENT ROUTES
// ─────────────────────────────────────────────────────────────────────────────

/**
 * GET /api/support/admin/tickets or /api/admin/support/tickets
 * Admin list all tickets with filters, statistics and real database records
 */
router.get("/admin/tickets", verifyAdmin, async (req, res) => {
  try {
    const { q, status, category } = req.query;

    const filter = {
      userEmail: {
        $not: /(@masteryzone\.com|@example\.com|@test\.com|\.test$|^(guest|candidate|cert_candidate|testuser|host|demo)_)/i,
      },
    };

    if (status && status !== "all") {
      filter.status = status;
    }

    if (category && category !== "all") {
      filter.category = category;
    }

    if (q && q.trim()) {
      const regex = safeSearchRegex(q);
      if (regex) {
        filter.$or = [
          { ticketId: regex },
          { userName: regex },
          { userEmail: regex },
          { subject: regex },
          { description: regex },
        ];
      }
    }

    const [tickets, statusAgg] = await Promise.all([
      SupportTicket.find(filter)
        .select("-attachments.data -messages.attachments.data")
        .sort({ updatedAt: -1, createdAt: -1 })
        .lean(),
      SupportTicket.aggregate([
        { $group: { _id: "$status", count: { $sum: 1 } } },
      ]),
    ]);

    const statusCounts = {};
    let totalCount = 0;
    statusAgg.forEach((s) => {
      statusCounts[s._id] = s.count;
      totalCount += s.count;
    });

    res.status(200).json({
      success: true,
      tickets,
      stats: {
        total: totalCount,
        submitted: statusCounts["Submitted"] || 0,
        underReview: statusCounts["Under Review"] || 0,
        inProgress: statusCounts["In Progress"] || 0,
        resolved: statusCounts["Resolved"] || 0,
      },
    });
  } catch (err) {
    console.error("Admin fetch tickets error:", err);
    res.status(500).json({ success: false, message: "Failed to load support tickets", error: err.message });
  }
});

/**
 * GET /api/support/admin/tickets/:ticketId or /api/admin/support/tickets/:ticketId
 * Admin inspect complete ticket thread
 */
router.get("/admin/tickets/:ticketId", verifyAdmin, async (req, res) => {
  try {
    const { ticketId } = req.params;
    const ticket = await SupportTicket.findOne({ ticketId }).populate("userId", "fullName username email avatar").lean();
    if (!ticket) {
      return res.status(404).json({ success: false, message: "Ticket not found." });
    }
    res.status(200).json({ success: true, ticket });
  } catch (err) {
    console.error("Admin ticket detail error:", err);
    res.status(500).json({ success: false, message: "Failed to load ticket details", error: err.message });
  }
});

/**
 * PUT /api/support/admin/tickets/:ticketId/status or /api/admin/support/tickets/:ticketId/status
 * Admin change ticket status
 */
async function resolveTicketRecipientEmail(ticket) {
  if (ticket?.userEmail) return ticket.userEmail;
  if (ticket?.userId) {
    const u = await User.findById(ticket.userId).select("email").lean().catch(() => null);
    if (u?.email) return u.email;
  }
  return "";
}

router.put("/admin/tickets/:ticketId/status", verifyAdmin, async (req, res) => {
  try {
    const { ticketId } = req.params;
    const { status, adminNotes } = req.body;

    const validStatuses = ["Submitted", "Under Review", "In Progress", "Resolved"];
    if (!status || !validStatuses.includes(status)) {
      return res.status(400).json({ success: false, message: "Invalid status value." });
    }

    const ticket = await SupportTicket.findOne({ ticketId });
    if (!ticket) {
      return res.status(404).json({ success: false, message: "Ticket not found." });
    }

    ticket.status = status;
    ticket.lastUpdatedBy = "ADMIN";
    if (adminNotes !== undefined) ticket.adminNotes = adminNotes;
    if (status === "Resolved") {
      ticket.resolvedAt = new Date();
    }
    await ticket.save();

    const io = req.app.get("io");

    // In-app user notification
    pushNotification(io, {
      userId: ticket.userId,
      title: `Support Ticket ${ticket.ticketId} Status Updated`,
      message: `Your support request has been updated to "${status}".`,
      type: "support",
      severity: status === "Resolved" ? "success" : "info",
      actionUrl: `/help?ticket=${ticket.ticketId}`,
      actionLabel: "View Ticket",
      meta: { ticketId: ticket.ticketId, status },
    }).catch(() => {});

    // Send email notification on status resolution or update
    const recipientEmail = await resolveTicketRecipientEmail(ticket);
    if (recipientEmail && !isGuestAccount(recipientEmail)) {
      dispatchMailBackground(async () => {
        return await sendSupportTicketResponseEmail({
          userEmail: recipientEmail,
          userName: ticket.userName,
          ticketId: ticket.ticketId,
          category: ticket.category,
          subject: ticket.subject,
          adminResponse: `Status updated to ${status}.${adminNotes ? ` Admin Note: ${adminNotes}` : ""}`,
          status,
          respondedBy: req.user?.fullName || "MasteryZone Administrator",
          req,
        });
      }, { type: "ticket_response", recipient: recipientEmail });
    }

    // Broadcast real-time update
    if (io) {
      const tktObj = ticket.toObject();
      io.to(`user_${String(ticket.userId)}`).emit("TICKET_UPDATED", tktObj);
      io.to("super_admin_room").emit("TICKET_UPDATED", tktObj);
      io.to(`ticket_${ticketId}`).emit("TICKET_UPDATED", tktObj);
    }

    recordAdminAudit(
      req,
      "UPDATE_SUPPORT_TICKET_STATUS",
      `Ticket ${ticket.ticketId} status changed to ${status}`,
      ticketId
    ).catch(() => {});

    res.status(200).json({
      success: true,
      message: `Ticket status successfully changed to ${status}.`,
      ticket,
    });
  } catch (err) {
    console.error("Update ticket status error:", err);
    res.status(500).json({ success: false, message: "Failed to update ticket status", error: err.message });
  }
});

/**
 * POST /api/support/admin/tickets/:ticketId/reply or /api/admin/support/tickets/:ticketId/reply
 * Admin writes personalized response with optional attachments and updates ticket status
 */
router.post("/admin/tickets/:ticketId/reply", verifyAdmin, async (req, res) => {
  try {
    const { ticketId } = req.params;
    const { message = "", status, adminNotes, attachments = [] } = req.body;
    const cleanMessage = String(message || "").trim();
    const cleanAttachments = sanitizeAttachments(attachments);

    if (!cleanMessage && cleanAttachments.length === 0) {
      return res.status(400).json({ success: false, message: "Response message or an attachment is required." });
    }

    const ticket = await SupportTicket.findOne({ ticketId });
    if (!ticket) {
      return res.status(404).json({ success: false, message: "Ticket not found." });
    }

    const adminName = req.user?.fullName || req.user?.username || "MasteryZone Support Admin";

    const newStatus = status && ["Submitted", "Under Review", "In Progress", "Resolved"].includes(status)
      ? status
      : "In Progress";

    const adminSenderId = req.user?._id && mongoose.Types.ObjectId.isValid(req.user._id) ? req.user._id : undefined;
    const adminMsg = {
      senderRole: "ADMIN",
      ...(adminSenderId ? { senderId: adminSenderId } : {}),
      senderName: adminName,
      message: cleanMessage,
      attachments: cleanAttachments,
      createdAt: new Date(),
    };

    ticket.messages.push(adminMsg);
    ticket.adminResponse = cleanMessage || (cleanAttachments.length > 0 ? "[Attachment]" : "");
    ticket.respondedBy = adminName;
    ticket.respondedAt = new Date();
    ticket.status = newStatus;
    ticket.lastUpdatedBy = "ADMIN";
    if (adminNotes !== undefined) ticket.adminNotes = adminNotes;
    if (newStatus === "Resolved") {
      ticket.resolvedAt = new Date();
    }
    await ticket.save();

    const io = req.app.get("io");

    // Push in-app user notification with sound chime & link
    const previewText = cleanMessage || `Sent ${cleanAttachments.length} attachment(s)`;
    pushNotification(io, {
      userId: ticket.userId,
      title: `Response Received on Ticket ${ticket.ticketId}`,
      message: `${adminName} replied: "${previewText.slice(0, 120)}${previewText.length > 120 ? "..." : ""}"`,
      type: "support",
      severity: newStatus === "Resolved" ? "success" : "info",
      actionUrl: `/help?ticket=${ticket.ticketId}`,
      actionLabel: "View Support Ticket",
      meta: { ticketId: ticket.ticketId, status: newStatus },
    }).catch(() => {});

    // Send personalized response email to user's registered email
    const recipientEmail = await resolveTicketRecipientEmail(ticket);
    if (recipientEmail && !isGuestAccount(recipientEmail)) {
      dispatchMailBackground(async () => {
        return await sendSupportTicketResponseEmail({
          userEmail: recipientEmail,
          userName: ticket.userName,
          ticketId: ticket.ticketId,
          category: ticket.category,
          subject: ticket.subject,
          adminResponse: message.trim(),
          status: newStatus,
          respondedBy: adminName,
          attachments: cleanAttachments,
          req,
        });
      }, { type: "ticket_response", recipient: recipientEmail });
    }

    // Real-time broadcast
    if (io) {
      const tktObj = ticket.toObject();
      io.to(`user_${String(ticket.userId)}`).emit("TICKET_UPDATED", tktObj);
      io.to("super_admin_room").emit("TICKET_UPDATED", tktObj);
      io.to(`ticket_${ticketId}`).emit("TICKET_UPDATED", tktObj);
      io.to(`ticket_${ticketId}`).emit("TICKET_MESSAGE_ADDED", { ticketId, message: adminMsg });
    }

    recordAdminAudit(
      req,
      "REPLIED_SUPPORT_TICKET",
      `Replied to ticket ${ticket.ticketId} with status ${newStatus}${cleanAttachments.length ? ` with ${cleanAttachments.length} attachment(s)` : ""}`,
      ticketId
    ).catch(() => {});

    res.status(200).json({
      success: true,
      message: "Response sent to user and ticket updated.",
      ticket,
    });
  } catch (err) {
    console.error("Admin reply error:", err);
    res.status(500).json({ success: false, message: "Failed to post response", error: err.message });
  }
});

module.exports = router;
