const express = require("express");
const router = express.Router();
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const mongoose = require("mongoose");
const Certification = require("../models/CertificationSchema");
const CertificationAttempt = require("../models/CertificationAttempt");
const IssuedCertificate = require("../models/IssuedCertificate");
const User = require("../models/User");
const Progress = require("../models/ProgressSchema");
const authenticateToken = require("../middleware/authMiddleware");
const { optionalAuthenticateToken } = require("../middleware/authMiddleware");
const { pushNotification } = require("../utils/notificationService");
const { pushAdminNotification } = require("../utils/adminNotificationService");
const { logActivityAndBroadcast } = require("../utils/activityLogger");
const { sendCertificateAwardedEmail, sendSubmissionEvaluationEmail, dispatchMailBackground, isGuestAccount } = require("../utils/mailer");
const { DSA_MCQ_BANK } = require("../data/dsaQuestionsBank");
const CHALLENGES_CATALOG = require("../data/challengesCatalog");
const { CURRICULUM } = require("../data/codingCurriculum");
const { escapeRegex, safeSearchRegex } = require("../utils/regexUtils");
const { generateCertificatePDF, CERTIFICATES_DIR } = require("../utils/certificateGenerator");
const codingRoutes = require("./codingRoutes");
const evaluateSingleTestCase = codingRoutes.evaluateSingleTestCase;
const runSandboxedProcess = codingRoutes.runSandboxedProcess;
const { PDFDocument } = require("pdf-lib");
const { getProblemExecutionConfig } = require("../data/problemExecutionConfig");
const { isValidEtag, setEtag, invalidateEtag } = require("../utils/etagCache");

// Supported Coding Binaries
const PYTHON_BIN = fs.existsSync("/usr/bin/python3") ? "/usr/bin/python3" : "python3";
const NODE_BIN = fs.existsSync("/usr/local/bin/node") ? "/usr/local/bin/node" : "node";

async function parseAndValidatePdfStructure(filePath) {
  if (!filePath || typeof filePath !== "string") return false;
  try {
    if (!fs.existsSync(filePath)) return false;
    const stat = fs.statSync(filePath);
    if (!stat.isFile() || stat.size < 500) return false;

    const buffer = fs.readFileSync(filePath);
    const pdfDoc = await PDFDocument.load(buffer, { ignoreEncryption: false });
    const pageCount = pdfDoc.getPageCount();
    if (pageCount < 1) return false;

    const pages = pdfDoc.getPages();
    if (!Array.isArray(pages) || pages.length === 0) return false;
    const firstPage = pages[0];
    if (!firstPage) return false;

    const { width, height } = firstPage.getSize();
    if (typeof width !== "number" || typeof height !== "number" || width <= 0 || height <= 0) {
      return false;
    }

    return true;
  } catch {
    return false;
  }
}

const isValidPdfFile = parseAndValidatePdfStructure;
const userResolutionCache = new Map();

/**
 * Ensures any candidate token identity (MongoDB ObjectId, custom string, guest ID, email)
 * safely maps to a valid 24-character Mongoose ObjectId, preventing CastErrors.
 */
async function resolveSafeUserId(userPayload) {
  if (!userPayload) {
    const hex = crypto.createHash("md5").update("anonymous_candidate").digest("hex").slice(0, 24);
    return new mongoose.Types.ObjectId(hex);
  }
  const rawId = userPayload.userId || userPayload.id || userPayload._id;
  if (rawId && mongoose.Types.ObjectId.isValid(rawId)) {
    return new mongoose.Types.ObjectId(rawId);
  }
  const emailKey = (userPayload.email || "").toLowerCase().trim();
  if (emailKey) {
    if (userResolutionCache.has(emailKey)) {
      return userResolutionCache.get(emailKey);
    }
    try {
      const dbUser = await User.findOne({ email: emailKey }).select("_id").lean();
      if (dbUser && dbUser._id) {
        if (userResolutionCache.size > 1000) userResolutionCache.clear();
        userResolutionCache.set(emailKey, dbUser._id);
        return dbUser._id;
      }
    } catch {}
  }
  const str = String(rawId || userPayload.email || "guest_cert_candidate");
  const hex = crypto.createHash("md5").update(str).digest("hex").slice(0, 24);
  return new mongoose.Types.ObjectId(hex);
}

function calculateCertificationVerdict(attempt) {
  let mcqScore = 0;
  const totalMcqs = attempt.selectedMcqs?.length || 20;
  const mcqAnswersMap = attempt.mcqAnswers || new Map();

  (attempt.selectedMcqs || []).forEach((q) => {
    const candidateAns = mcqAnswersMap.get ? mcqAnswersMap.get(String(q.id)) : mcqAnswersMap[String(q.id)];
    if (candidateAns !== undefined && candidateAns !== null && Number(candidateAns) === Number(q.correctAnswer)) {
      mcqScore++;
    }
  });

  const mcqPercentage = Math.round((mcqScore / totalMcqs) * 100);

  const codingSubmissions = attempt.codingSubmissions || [];
  let passedCodingTests = 0;
  codingSubmissions.forEach((s) => {
    passedCodingTests += Number(s.passedTests || 0);
  });

  const totalMaxMarks = 40;
  const totalMarksObtained = mcqScore + passedCodingTests;
  const finalScorePercentage = Math.round((totalMarksObtained / totalMaxMarks) * 100);

  const mcqPassed = mcqScore >= 16;
  const codingPassed = passedCodingTests >= 16;
  const violationsCount = attempt.proctoring?.violationsCount || 0;
  const proctoringPassed = attempt.proctoring?.status !== "FLAGGED" && violationsCount <= 5;
  const passed = finalScorePercentage >= 80 && proctoringPassed;
  const finalVerdict = passed ? "PASSED" : "FAILED";

  return {
    mcqScore,
    mcqPercentage,
    passedCodingTests,
    totalMaxMarks,
    totalMarksObtained,
    finalScorePercentage,
    mcqPassed,
    codingPassed,
    proctoringPassed,
    passed,
    finalVerdict,
  };
}

// -------------------------------------------------------------
// HELPER: Shuffle array without replacement (Fisher-Yates)
// -------------------------------------------------------------
function shuffleArray(array) {
  const arr = [...array];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

// -------------------------------------------------------------
// 1. GET /api/certifications
// Returns certification catalog with dynamic module counts and user progress
// -------------------------------------------------------------
router.get("/", authenticateToken, async (req, res) => {
  try {
    const userId = req.user.userId || req.user.id;
    const [userCerts, issuedCerts, passedAttempts] = await Promise.all([
      Certification.find({ userId }).select("certId progress currentModule createdAt updatedAt").lean(),
      IssuedCertificate.find({ userId, status: "VALID" }).select("certificationId updatedAt").lean(),
      CertificationAttempt.find({ userId, status: "PASSED", finalVerdict: "PASSED" }).select("certId updatedAt").lean(),
    ]);

    // Fast Conditional ETag validation before catalog enrichment and serialization
    let maxUpdate = 0;
    for (const c of userCerts) {
      const t = c.updatedAt ? new Date(c.updatedAt).getTime() : 0;
      if (t > maxUpdate) maxUpdate = t;
    }
    for (const ic of issuedCerts) {
      const t = ic.updatedAt ? new Date(ic.updatedAt).getTime() : 0;
      if (t > maxUpdate) maxUpdate = t;
    }
    for (const pa of passedAttempts) {
      const t = pa.updatedAt ? new Date(pa.updatedAt).getTime() : 0;
      if (t > maxUpdate) maxUpdate = t;
    }

    const rawVersion = `${userId}_${userCerts.length}_${issuedCerts.length}_${passedAttempts.length}_${maxUpdate}`;
    const certEtag = `W/"cert_${crypto.createHash("md5").update(rawVersion).digest("hex").slice(0, 16)}"`;

    res.setHeader("ETag", certEtag);
    res.setHeader("Cache-Control", "private, no-cache, must-revalidate");

    if (req.headers["if-none-match"] === certEtag) {
      return res.status(304).end();
    }

    const userCertMap = new Map(userCerts.map((c) => [c.certId, c]));
    const issuedCertIds = new Set(issuedCerts.map((ic) => (ic.certificationId || "").toLowerCase()));
    const passedAttemptIds = new Set(passedAttempts.map((pa) => (pa.certId || "").toLowerCase()));

    const catalog = [
      {
        id: "dsa_cert",
        name: "Data Structures & Algorithms (DSA)",
        desc: "Comprehensive assessment of problem-solving skills, data structures, algorithms, complexity analysis, and competitive programming.",
        modules: CURRICULUM.dsa ? CURRICULUM.dsa.length : 5,
        icon: "dsa",
        zone: "CODING",
        passingThreshold: "80% (16/20 MCQs + 2/2 Coding Questions Solved)",
        examFormat: "20 MCQs • 2 Practical Coding Challenges • Proctored",
      },
      {
        id: "fullstack_cert",
        name: "Full-Stack Web Development Mastery",
        desc: "Comprehensive assessment covering HTML5, CSS3, React component architectures, Node.js REST APIs, and database modeling.",
        modules: CURRICULUM.webdev ? CURRICULUM.webdev.length : 4,
        icon: "webdev",
        zone: "CODING",
        passingThreshold: "80% Minimum",
        examFormat: "Curriculum Practical Assessment",
      },
      {
        id: "python_cert",
        name: "Python Systems & Automation Pro",
        desc: "Advanced certification in Pythonic architecture, concurrency, algorithmic pipelines, and automated script engineering.",
        modules: CURRICULUM.python ? CURRICULUM.python.length : 5,
        icon: "python",
        zone: "CODING",
        passingThreshold: "80% Minimum",
        examFormat: "Curriculum Practical Assessment",
      },
      {
        id: "java_cert",
        name: "Java Enterprise Architecture Specialist",
        desc: "Enterprise verification covering OOP design patterns, multithreaded concurrency, JVM optimization, and robust APIs.",
        modules: CURRICULUM.java ? CURRICULUM.java.length : 5,
        icon: "java",
        zone: "CODING",
        passingThreshold: "80% Minimum",
        examFormat: "Curriculum Practical Assessment",
      },
      {
        id: "cpp_cert",
        name: "Modern C++ Systems Architecture",
        desc: "High-performance verification covering memory safety, RAII, STL algorithms, move semantics, and systems compilation.",
        modules: CURRICULUM.cpp ? CURRICULUM.cpp.length : 4,
        icon: "cpp",
        zone: "CODING",
        passingThreshold: "80% Minimum",
        examFormat: "Curriculum Practical Assessment",
      },
    ];

    const enriched = catalog.map((cert) => {
      const userState = userCertMap.get(cert.id);
      const cIdLower = cert.id.toLowerCase();
      const isCompleted =
        issuedCertIds.has(cIdLower) ||
        passedAttemptIds.has(cIdLower) ||
        (cIdLower === "fullstack_cert" && (issuedCertIds.has("js_cert") || passedAttemptIds.has("js_cert"))) ||
        (cIdLower === "js_cert" && (issuedCertIds.has("fullstack_cert") || passedAttemptIds.has("fullstack_cert")));

      return {
        ...cert,
        status: isCompleted ? "completed" : (userState ? "active" : "not_started"),
        progress: isCompleted ? 100 : (userState ? Math.min(userState.progress || 0, 90) : 0),
        currentModule: isCompleted ? cert.modules : (userState ? userState.currentModule : 0),
        enrolledAt: userState ? userState.createdAt : null,
      };
    });

    res.json(enriched);
  } catch (err) {
    res.status(500).json({ message: "Server Error", error: err.message });
  }
});

function validateExamSessionToken(attempt, req) {
  const incomingToken = String(
    req.headers["x-exam-session-token"] || req.body?.sessionToken || ""
  ).trim();
  const storedToken = String(attempt?.proctoring?.activeSessionToken || "").trim();
  if (!incomingToken || !storedToken) return true;
  return incomingToken === storedToken;
}

// -------------------------------------------------------------
// 2. POST /api/certifications/attempt/start
// Initiates or resumes a real proctored certification attempt
// -------------------------------------------------------------
router.post("/attempt/start", authenticateToken, async (req, res) => {
  try {
    const userId = await resolveSafeUserId(req.user);
    invalidateEtag("certHistory", String(userId));
    const { certId = "dsa_cert", forceNew, candidatePhoto, clientSessionToken, takeOver } = req.body;
    const resolvedSessionToken = String(
      clientSessionToken || `sess_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`
    ).trim();

    // Fetch user profile for candidate identity
    let user = null;
    if (userId) {
      user = await User.findById(userId);
    }
    if (!user && req.user.email) {
      user = await User.findOne({ email: req.user.email.toLowerCase().trim() });
    }
    const candidateName = user ? (user.fullName || user.name || "Candidate") : (req.user.fullName || req.user.name || req.user.username || "Candidate");
    const candidateEmail = user ? (user.email || "") : (req.user.email || "");

    // Dynamic title mapping
    const certTitleMap = {
      python_cert: "Python Certified Professional",
      js_cert: "JavaScript Full-Stack Developer",
      fullstack_cert: "JavaScript Full-Stack Developer",
      java_cert: "Enterprise Java Specialist",
      cpp_cert: "Modern C++ Systems Engineer",
      dsa_cert: "Data Structures & Algorithms (DSA)",
    };
    const resolvedCertTitle =
      req.body.certTitle || certTitleMap[certId] || "Data Structures & Algorithms (DSA)";

    // 0. Check if candidate has already cleared the cutoff and earned a certificate (disallow retaking or attending completed exam)
    const earnedCert = await IssuedCertificate.findOne({
      userId,
      $or: [
        { certificationId: certId },
        { certificationId: new RegExp(`^${escapeRegex(certId)}$`, "i") },
      ],
      status: "VALID",
    });

    const passedAttempt = await CertificationAttempt.findOne({
      userId,
      certId,
      status: "PASSED",
    }).sort({ submittedAt: -1, createdAt: -1 });

    if (earnedCert || passedAttempt) {
      const certIdToUse = earnedCert ? earnedCert.certificateId : (passedAttempt?.certificateId || "");
      const attemptIdToUse = passedAttempt ? passedAttempt.attemptId : (earnedCert?.attemptId || "");
      return res.status(403).json({
        success: false,
        alreadyCertified: true,
        isCompleted: true,
        isPassed: true,
        certId,
        certificateId: certIdToUse,
        attemptId: attemptIdToUse,
        reportUrl: `/assessment-report/${attemptIdToUse}`,
        verificationUrl: `/verify/${certIdToUse}`,
        message: "You have already passed this certification examination and earned your verified certificate. Completed certifications cannot be attended again.",
      });
    }

    // 1. Handle attempt starting / resuming
    if (forceNew) {
      // User is starting an entirely fresh attempt.
      // Mark any prior IN_PROGRESS attempts for this user and certId as ABANDONED.
      await CertificationAttempt.updateMany(
        { userId, certId, status: "IN_PROGRESS" },
        { status: "ABANDONED", abandonedAt: new Date() }
      );
    } else {
      // Check if candidate already has an active, unexpired IN_PROGRESS attempt
      const activeAttempt = await CertificationAttempt.findOne({
        userId,
        certId,
        status: "IN_PROGRESS",
      });

      if (activeAttempt) {
        const elapsedMinutes = (Date.now() - new Date(activeAttempt.startTime).getTime()) / (60 * 1000);
        const durationMinutes = activeAttempt.durationMinutes || 90;

        if (elapsedMinutes < durationMinutes) {
          const existingToken = activeAttempt.proctoring?.activeSessionToken;
          const lastBeat = activeAttempt.proctoring?.activeSessionUpdatedAt
            ? new Date(activeAttempt.proctoring.activeSessionUpdatedAt).getTime()
            : 0;
          const isRecentOtherSession =
            existingToken &&
            clientSessionToken &&
            existingToken !== clientSessionToken &&
            Date.now() - lastBeat < 45000 &&
            takeOver !== true;

          if (isRecentOtherSession) {
            return res.status(409).json({
              success: false,
              code: "DUPLICATE_SESSION",
              error: "This certification examination is already active in another tab or browser session.",
            });
          }

          activeAttempt.proctoring = activeAttempt.proctoring || {};
          activeAttempt.proctoring.activeSessionToken = resolvedSessionToken;
          activeAttempt.proctoring.activeSessionUpdatedAt = new Date();
          activeAttempt.markModified("proctoring");
          await activeAttempt.save();

          // Return existing attempt state (resumed during active test)
          const sanitizedMcqs = (activeAttempt.selectedMcqs || []).map((q) => ({
            id: q.id,
            question: q.question,
            options: q.options,
            topic: q.topic,
            difficulty: q.difficulty,
          }));

          const sanitizedCoding = (activeAttempt.selectedCodingQuestions || []).map((q) => {
            const allTests = [
              ...(q.publicTests || []),
              ...(q.hiddenTests || []),
            ];
            const testCases = (allTests.length > 0 ? allTests : (q.testCases || [])).map((t, idx) => {
              const hidden = Boolean(t.isHidden);
              const expVal = t.expectedOutput !== undefined ? t.expectedOutput : (t.expected !== undefined ? t.expected : "");
              return {
                index: idx + 1,
                input: hidden ? "[Hidden Test Case]" : t.input,
                expectedOutput: hidden ? "[Hidden Expected Output]" : expVal,
                isHidden: hidden,
              };
            });

            return {
              questionId: q.questionId,
              id: q.questionId,
              title: q.title,
              difficulty: q.difficulty,
              category: q.category,
              description: q.description,
              inputFormat: q.inputFormat,
              outputFormat: q.outputFormat,
              constraints: q.constraints,
              examples: q.examples,
              hints: q.hints || [],
              objective: q.objective || "",
              starterCode: q.starterCode,
              publicTests: testCases,
              testCases,
            };
          });

          const totalAllowedSecs = (activeAttempt.durationMinutes || 90) * 60;
          const elapsedSecs = activeAttempt.startTime
            ? Math.max(0, Math.floor((Date.now() - new Date(activeAttempt.startTime).getTime()) / 1000))
            : 0;
          const computedRemaining = Math.max(1, totalAllowedSecs - elapsedSecs);
          const restoredRemaining =
            activeAttempt.remainingSeconds > 0
              ? Math.min(computedRemaining, activeAttempt.remainingSeconds)
              : computedRemaining;
          const vCount = activeAttempt.proctoring?.violationsCount || 0;

          return res.json({
            success: true,
            resumed: true,
            attemptId: activeAttempt.attemptId,
            sessionToken: resolvedSessionToken,
            certId: activeAttempt.certId,
            certTitle: activeAttempt.certTitle || resolvedCertTitle,
            attemptNumber: activeAttempt.attemptNumber,
            status: activeAttempt.status,
            startTime: activeAttempt.startTime,
            durationMinutes: activeAttempt.durationMinutes,
            remainingSeconds: restoredRemaining,
            lastQuestionIndex: activeAttempt.lastQuestionIndex || 0,
            chancesRemaining: Math.max(0, 5 - vCount),
            autoSubmissionReason: activeAttempt.autoSubmissionReason || "",
            candidateName: activeAttempt.candidateName,
            selectedMcqs: sanitizedMcqs,
            mcqAnswers: Object.fromEntries(activeAttempt.mcqAnswers || new Map()),
            selectedCodingQuestions: sanitizedCoding,
            codingSubmissions: activeAttempt.codingSubmissions,
            proctoring: activeAttempt.proctoring,
          });
        } else {
          // Attempt expired, mark as evaluated/abandoned so fresh attempt starts
          activeAttempt.status = "EVALUATED";
          await activeAttempt.save();
        }
      }
    }

    // 2. Determine accurate attempt number for entirely new attempt
    const pastAttemptsCount = await CertificationAttempt.countDocuments({
      userId,
      certId,
    });
    const attemptNumber = pastAttemptsCount + 1;

    // 3. Select 20 MCQs randomly without replacement
    if (DSA_MCQ_BANK.length < 20) {
      return res.status(500).json({ error: "Insufficient MCQs in question bank" });
    }
    const shuffledMcqs = shuffleArray(DSA_MCQ_BANK).slice(0, 20);

    // 4. Select 2 Coding Challenges randomly without replacement from CHALLENGES_CATALOG
    const eligibleChallenges = CHALLENGES_CATALOG.filter(
      (c) => c.testCases && c.testCases.length >= 5
    );
    if (eligibleChallenges.length < 2) {
      return res.status(500).json({ error: "Insufficient coding questions available" });
    }
    const selectedTwoChallenges = shuffleArray(eligibleChallenges).slice(0, 2);

    const formattedCodingQuestions = selectedTwoChallenges.map((c) => {
      const allTestCases = Array.isArray(c.testCases) ? c.testCases : [];
      const mappedTests = allTestCases.map((tc, idx) => ({
        index: idx + 1,
        input: tc.input,
        expectedOutput: tc.expectedOutput !== undefined ? tc.expectedOutput : (tc.expected !== undefined ? tc.expected : ""),
        isHidden: Boolean(tc.isHidden),
      }));
      const publicTests = mappedTests.filter((t) => !t.isHidden);
      const hiddenTests = mappedTests.filter((t) => t.isHidden);
      const execConfig = getProblemExecutionConfig(c);

      // Default starter code if missing
      const starterCode = c.starterCode || {
        python: `# Enter your solution below\ndef solve():\n    pass\n`,
        javascript: `// Enter your solution below\nfunction solve() {\n}\n`,
      };

      return {
        questionId: c.id,
        functionName: c.functionName || execConfig.functionName || "",
        title: c.title,
        difficulty: c.difficulty || "Medium",
        category: c.category || "Algorithms",
        description: c.description || "",
        inputFormat: c.inputFormat || "",
        outputFormat: c.outputFormat || "",
        constraints: c.constraints || [],
        examples: c.examples || [],
        hints: c.hints || [],
        objective: c.objective || "",
        starterCode,
        publicTests,
        hiddenTests,
        testCases: publicTests,
      };
    });

    const attemptId = `cert_att_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;

    // Create 100% clean attempt with zero carryover from past attempts
    const newAttempt = new CertificationAttempt({
      attemptId,
      userId,
      candidateName,
      candidateEmail,
      certId,
      certTitle: resolvedCertTitle,
      attemptNumber,
      status: "IN_PROGRESS",
      startTime: new Date(),
      durationMinutes: 90,
      selectedMcqs: shuffledMcqs,
      mcqAnswers: {},
      selectedCodingQuestions: formattedCodingQuestions,
      codingSubmissions: formattedCodingQuestions.map((q) => ({
        questionId: q.questionId,
        code: q.starterCode?.python || "# Enter your solution below\n",
        language: "python",
        solved: false,
        passedTests: 0,
        totalTests: (q.publicTests.length + q.hiddenTests.length),
        testResults: [],
        runtimeMs: 0,
      })),
      proctoring: {
        status: "COMPLIANT",
        violationsCount: 0,
        tabSwitches: 0,
        fullscreenExits: 0,
        candidatePhoto: candidatePhoto || null,
        events: [],
        activeSessionToken: resolvedSessionToken,
        activeSessionUpdatedAt: new Date(),
      },
    });

    await newAttempt.save();

    // Sanitize for response (never reveal correctAnswer or hiddenTests)
    const sanitizedMcqs = newAttempt.selectedMcqs.map((q) => ({
      id: q.id,
      question: q.question,
      options: q.options,
      topic: q.topic,
      difficulty: q.difficulty,
    }));

    const sanitizedCoding = newAttempt.selectedCodingQuestions.map((q) => {
      const allTests = [
        ...(q.publicTests || []),
        ...(q.hiddenTests || []),
      ];
      const testCases = (allTests.length > 0 ? allTests : (q.testCases || [])).map((t, idx) => {
        const hidden = Boolean(t.isHidden);
        const expVal = t.expectedOutput !== undefined ? t.expectedOutput : (t.expected !== undefined ? t.expected : "");
        return {
          index: idx + 1,
          input: hidden ? "[Hidden Test Case]" : t.input,
          expectedOutput: hidden ? "[Hidden Expected Output]" : expVal,
          isHidden: hidden,
        };
      });

      return {
        questionId: q.questionId,
        id: q.questionId,
        title: q.title,
        difficulty: q.difficulty,
        category: q.category,
        description: q.description,
        inputFormat: q.inputFormat,
        outputFormat: q.outputFormat,
        constraints: q.constraints,
        examples: q.examples,
        hints: q.hints || [],
        objective: q.objective || "",
        starterCode: q.starterCode,
        publicTests: testCases,
        testCases,
      };
    });

    res.status(201).json({
      success: true,
      resumed: false,
      attemptId: newAttempt.attemptId,
      sessionToken: resolvedSessionToken,
      certId: newAttempt.certId,
      certTitle: newAttempt.certTitle,
      attemptNumber: newAttempt.attemptNumber,
      status: newAttempt.status,
      startTime: newAttempt.startTime,
      durationMinutes: newAttempt.durationMinutes,
      candidateName: newAttempt.candidateName,
      selectedMcqs: sanitizedMcqs,
      mcqAnswers: {},
      selectedCodingQuestions: sanitizedCoding,
      codingSubmissions: newAttempt.codingSubmissions,
      proctoring: newAttempt.proctoring,
    });
  } catch (err) {
    console.error("Attempt start error:", err);
    res.status(500).json({ error: err.message || "Failed to start certification attempt" });
  }
});

// -------------------------------------------------------------
// 2b. GET /api/certifications/check/:certId
// Read-only check: verifies certification status without starting an attempt
// -------------------------------------------------------------
router.get("/check/:certId", authenticateToken, async (req, res) => {
  try {
    const userId = await resolveSafeUserId(req.user);
    const { certId } = req.params;

    // Check if already certified
    const cert = await IssuedCertificate.findOne({
      userId,
      $or: [
        { certificationId: certId },
        { certificationId: new RegExp(`^${escapeRegex(certId)}$`, "i") },
      ],
      status: "VALID",
    });

    if (cert) {
      return res.json({
        alreadyCertified: true,
        isCompleted: true,
        isPassed: true,
        certificateId: cert.certificateId,
        attemptId: cert.attemptId,
        reportUrl: `/assessment-report/${cert.attemptId}`,
        verificationUrl: `/verify/${cert.certificateId}`,
        message: "You have already passed this certification examination and earned your verified certificate.",
      });
    }

    const passedAttempt = await CertificationAttempt.findOne({
      userId,
      certId,
      status: "PASSED",
    }).sort({ submittedAt: -1, createdAt: -1 });

    if (passedAttempt) {
      return res.json({
        alreadyCertified: true,
        isCompleted: true,
        isPassed: true,
        certificateId: passedAttempt.certificateId,
        attemptId: passedAttempt.attemptId,
        reportUrl: `/assessment-report/${passedAttempt.attemptId}`,
        verificationUrl: `/verify/${passedAttempt.certificateId}`,
        message: "You have already passed this certification examination and earned your verified certificate.",
      });
    }

    const pastAttemptsCount = await CertificationAttempt.countDocuments({ userId, certId });

    // Check if active IN_PROGRESS attempt exists and is not expired
    const activeAttempt = await CertificationAttempt.findOne({
      userId,
      certId,
      status: "IN_PROGRESS",
    });

    if (activeAttempt) {
      const elapsedMinutes = (Date.now() - new Date(activeAttempt.startTime).getTime()) / (60 * 1000);
      const durationMinutes = activeAttempt.durationMinutes || 90;
      if (elapsedMinutes < durationMinutes) {
        return res.json({
          alreadyCertified: false,
          hasActiveAttempt: true,
          attemptId: activeAttempt.attemptId,
          attemptNumber: activeAttempt.attemptNumber,
          secondsRemaining: Math.max(60, Math.floor((durationMinutes * 60) - (elapsedMinutes * 60))),
          pastAttemptsCount,
        });
      } else {
        activeAttempt.status = "EXPIRED";
        activeAttempt.abandonedAt = new Date();
        await activeAttempt.save();
      }
    }

    return res.json({
      alreadyCertified: false,
      hasActiveAttempt: false,
      attemptNumber: pastAttemptsCount + 1,
      pastAttemptsCount,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// -------------------------------------------------------------
// 2b. POST /api/certifications/attempt/:attemptId/abandon
// Authoritatively marks an IN_PROGRESS attempt as ABANDONED on candidate exit
// -------------------------------------------------------------
router.post(["/attempt/:attemptId/abandon", "/attempt/:attemptId/exit"], authenticateToken, async (req, res) => {
  try {
    const userId = await resolveSafeUserId(req.user);
    const { attemptId } = req.params;
    const reason = String(req.body?.reason || "CANDIDATE_EXITED").slice(0, 120);

    const updated = await CertificationAttempt.findOneAndUpdate(
      {
        attemptId,
        userId,
        status: "IN_PROGRESS",
      },
      {
        $set: {
          status: "ABANDONED",
          abandonedAt: new Date(),
          autoSubmissionReason: reason,
        },
      },
      { new: true }
    );

    if (updated) {
      return res.json({
        success: true,
        attemptId: updated.attemptId,
        status: updated.status,
      });
    }

    const existing = await CertificationAttempt.findOne({ attemptId, userId }).select("attemptId status");
    if (!existing) {
      return res.status(404).json({ error: "Attempt not found" });
    }
    return res.json({
      success: true,
      attemptId: existing.attemptId,
      status: existing.status,
      alreadyFinalized: true,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// -------------------------------------------------------------
// 3. GET /api/certifications/attempt/:attemptId
// Retrieves candidate's active or submitted attempt
// -------------------------------------------------------------
router.get("/attempt/:attemptId", authenticateToken, async (req, res) => {
  try {
    const userId = await resolveSafeUserId(req.user);
    const attempt = await CertificationAttempt.findOne({
      attemptId: req.params.attemptId,
      userId,
    });

    if (!attempt) {
      return res.status(404).json({ error: "Certification attempt not found" });
    }

    const sanitizedMcqs = attempt.selectedMcqs.map((q) => ({
      id: q.id,
      question: q.question,
      options: q.options,
      topic: q.topic,
      difficulty: q.difficulty,
    }));

    const sanitizedCoding = attempt.selectedCodingQuestions.map((q) => {
      const allTests = [
        ...(q.publicTests || []),
        ...(q.hiddenTests || []),
      ];
      const testCases = (allTests.length > 0 ? allTests : (q.testCases || [])).map((t, idx) => {
        const hidden = Boolean(t.isHidden);
        const expVal = t.expectedOutput !== undefined ? t.expectedOutput : (t.expected !== undefined ? t.expected : "");
        return {
          index: idx + 1,
          input: hidden ? "[Hidden Test Case]" : t.input,
          expectedOutput: hidden ? "[Hidden Expected Output]" : expVal,
          isHidden: hidden,
        };
      });

      return {
        questionId: q.questionId,
        id: q.questionId,
        title: q.title,
        difficulty: q.difficulty,
        category: q.category,
        description: q.description,
        inputFormat: q.inputFormat,
        outputFormat: q.outputFormat,
        constraints: q.constraints,
        examples: q.examples,
        hints: q.hints || [],
        objective: q.objective || "",
        starterCode: q.starterCode,
        publicTests: testCases,
        testCases,
      };
    });

    const totalAllowedSecs = (attempt.durationMinutes || 90) * 60;
    const elapsedSecs = attempt.startTime
      ? Math.max(0, Math.floor((Date.now() - new Date(attempt.startTime).getTime()) / 1000))
      : 0;
    const computedRemaining = Math.max(0, totalAllowedSecs - elapsedSecs);
    const restoredRemaining =
      attempt.remainingSeconds > 0
        ? Math.min(computedRemaining, attempt.remainingSeconds)
        : computedRemaining;
    const vCount = attempt.proctoring?.violationsCount || 0;

    res.json({
      success: true,
      attemptId: attempt.attemptId,
      certId: attempt.certId,
      certTitle: attempt.certTitle,
      attemptNumber: attempt.attemptNumber,
      status: attempt.status,
      startTime: attempt.startTime,
      submittedAt: attempt.submittedAt,
      durationMinutes: attempt.durationMinutes,
      remainingSeconds: restoredRemaining,
      lastQuestionIndex: attempt.lastQuestionIndex || 0,
      chancesRemaining: Math.max(0, 5 - vCount),
      autoSubmissionReason: attempt.autoSubmissionReason || "",
      candidateName: attempt.candidateName,
      selectedMcqs: sanitizedMcqs,
      mcqAnswers: Object.fromEntries(attempt.mcqAnswers || new Map()),
      selectedCodingQuestions: sanitizedCoding,
      codingSubmissions: attempt.codingSubmissions,
      proctoring: attempt.proctoring,
      mcqScore: attempt.status !== "IN_PROGRESS" ? attempt.mcqScore : undefined,
      finalVerdict: attempt.finalVerdict,
      certificateId: attempt.certificateId,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// -------------------------------------------------------------
// 4. POST /api/certifications/attempt/:attemptId/save-mcq
// Autosaves candidate's MCQ responses
// -------------------------------------------------------------
router.post("/attempt/:attemptId/save-mcq", authenticateToken, async (req, res) => {
  try {
    const userId = await resolveSafeUserId(req.user);
    const { questionId, selectedOptionIndex } = req.body;

    const attempt = await CertificationAttempt.findOne({
      attemptId: req.params.attemptId,
      userId,
      status: "IN_PROGRESS",
    });

    if (!attempt) {
      return res.status(404).json({ error: "Active attempt not found or already finalized" });
    }

    if (!validateExamSessionToken(attempt, req)) {
      return res.status(409).json({
        code: "DUPLICATE_SESSION",
        error: "This examination attempt is active in another tab or browser session.",
      });
    }

    if (!attempt.mcqAnswers) {
      attempt.mcqAnswers = new Map();
    }

    attempt.mcqAnswers.set(String(questionId), Number(selectedOptionIndex));
    await attempt.save();
    invalidateEtag("certHistory", String(userId));

    res.json({
      success: true,
      answeredCount: attempt.mcqAnswers.size,
      totalCount: attempt.selectedMcqs.length,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// -------------------------------------------------------------
// 5. POST /api/certifications/attempt/:attemptId/run-code
// Executes code in sandbox against sample tests or custom stdin
// -------------------------------------------------------------
router.post("/attempt/:attemptId/run-code", authenticateToken, async (req, res) => {
  try {
    const userId = await resolveSafeUserId(req.user);
    const { questionIndex = 0, code, language = "python", stdin = "", customInput } = req.body;

    const attempt = await CertificationAttempt.findOne({
      attemptId: req.params.attemptId,
      userId,
    });

    if (!attempt) {
      return res.status(404).json({ error: "Attempt not found" });
    }

    if (!validateExamSessionToken(attempt, req)) {
      return res.status(409).json({
        code: "DUPLICATE_SESSION",
        error: "This examination attempt is active in another tab or browser session.",
      });
    }

    const question = attempt.selectedCodingQuestions[questionIndex];
    if (!question) {
      return res.status(400).json({ error: "Invalid question index" });
    }

    const activeStdin = (customInput !== undefined && customInput !== null && customInput.trim() !== "")
      ? customInput
      : stdin;

    if (activeStdin) {
      const outcome = await evaluateSingleTestCase(language, code, activeStdin, "");
      return res.json({
        isCustom: true,
        output: outcome.actual || "",
        error: outcome.error || null,
        duration: outcome.duration || 0,
      });
    }

    // Evaluate against all test cases for this question
    const allTests = [
      ...(question.publicTests || []),
      ...(question.hiddenTests || []),
    ];
    const testCasesToRun = allTests.length > 0 ? allTests : (question.testCases || []);
    const testResults = [];
    const qExecConfig = getProblemExecutionConfig(question);
    const qFunctionName = question.functionName || qExecConfig.functionName || "";

    const evaluateTestCasesBatch = codingRoutes.evaluateTestCasesBatch;
    const outcomes =
      typeof evaluateTestCasesBatch === "function" && testCasesToRun.length > 0
        ? await evaluateTestCasesBatch(language, code, testCasesToRun, {
            functionName: qFunctionName,
            problemId: question.questionId,
          })
        : await Promise.all(
            testCasesToRun.map((tc) => {
              const expVal = tc.expectedOutput !== undefined ? tc.expectedOutput : (tc.expected !== undefined ? tc.expected : "");
              return evaluateSingleTestCase(language, code, tc.input, expVal, {
                functionName: qFunctionName,
                problemId: question.questionId,
              });
            })
          );

    for (let i = 0; i < testCasesToRun.length; i++) {
      const tc = testCasesToRun[i];
      const expVal = tc.expectedOutput !== undefined ? tc.expectedOutput : (tc.expected !== undefined ? tc.expected : "");
      const outcome = outcomes[i] || { passed: false, actual: "", error: "Evaluation failed", duration: 0 };
      const isHidden = Boolean(tc.isHidden);
      testResults.push({
        testIndex: i + 1,
        index: i + 1,
        input: isHidden ? `[Hidden Test Case #${i + 1}]` : tc.input,
        expected: isHidden ? `[Hidden Expected Output #${i + 1}]` : expVal,
        expectedOutput: isHidden ? `[Hidden Expected Output #${i + 1}]` : expVal,
        actual: isHidden && !outcome.passed ? "[Hidden Result]" : outcome.actual,
        actualOutput: isHidden && !outcome.passed ? "[Hidden Result]" : outcome.actual,
        passed: outcome.passed,
        duration: outcome.duration,
        durationMs: outcome.duration,
        error: outcome.error,
        isHidden,
      });
    }

    const allPassed = testResults.length > 0 && testResults.every((r) => r.passed);

    res.json({
      success: true,
      status: allPassed ? "ACCEPTED" : "WRONG_ANSWER",
      results: testResults,
      testResults,
      total: testResults.length,
      passedCount: testResults.filter((r) => r.passed).length,
      allPublicPassed: allPassed,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// -------------------------------------------------------------
// 6. POST /api/certifications/attempt/:attemptId/submit-code
// Evaluates code against ALL tests (public + hidden) on server
// -------------------------------------------------------------
router.post("/attempt/:attemptId/submit-code", authenticateToken, async (req, res) => {
  try {
    const userId = await resolveSafeUserId(req.user);
    const { questionIndex = 0, code, language = "python" } = req.body;

    const attempt = await CertificationAttempt.findOne({
      attemptId: req.params.attemptId,
      userId,
      status: "IN_PROGRESS",
    });

    if (!attempt) {
      return res.status(404).json({ error: "Active attempt not found" });
    }

    if (!validateExamSessionToken(attempt, req)) {
      return res.status(409).json({
        code: "DUPLICATE_SESSION",
        error: "This examination attempt is active in another tab or browser session.",
      });
    }

    const question = attempt.selectedCodingQuestions[questionIndex];
    if (!question) {
      return res.status(400).json({ error: "Invalid question index" });
    }

    // Combine all test cases
    const allTests = [
      ...(question.publicTests || []),
      ...(question.hiddenTests || []),
    ];
    const testCasesToRun = allTests.length > 0 ? allTests : (question.testCases || []);
    const testResults = [];
    let passedCount = 0;
    const startTime = Date.now();
    const qExecConfig = getProblemExecutionConfig(question);
    const qFunctionName = question.functionName || qExecConfig.functionName || "";

    const evaluateTestCasesBatch = codingRoutes.evaluateTestCasesBatch;
    const outcomes =
      typeof evaluateTestCasesBatch === "function" && testCasesToRun.length > 0
        ? await evaluateTestCasesBatch(language, code, testCasesToRun, {
            functionName: qFunctionName,
            problemId: question.questionId,
          })
        : await Promise.all(
            testCasesToRun.map((tc) => {
              const expVal = tc.expectedOutput !== undefined ? tc.expectedOutput : (tc.expected !== undefined ? tc.expected : "");
              return evaluateSingleTestCase(language, code, tc.input, expVal, {
                functionName: qFunctionName,
                problemId: question.questionId,
              });
            })
          );

    for (let i = 0; i < testCasesToRun.length; i++) {
      const tc = testCasesToRun[i];
      const expVal = tc.expectedOutput !== undefined ? tc.expectedOutput : (tc.expected !== undefined ? tc.expected : "");
      const outcome = outcomes[i] || { passed: false, actual: "", error: "Evaluation failed", duration: 0 };

      if (outcome.passed) passedCount++;
      const isHidden = Boolean(tc.isHidden);

      testResults.push({
        testIndex: i + 1,
        index: i + 1,
        isHidden,
        passed: outcome.passed,
        duration: outcome.duration,
        durationMs: outcome.duration,
        error: outcome.passed ? null : outcome.error,
        input: isHidden ? `[Hidden Test Case #${i + 1}]` : tc.input,
        expected: isHidden ? `[Hidden Expected Output #${i + 1}]` : expVal,
        expectedOutput: isHidden ? `[Hidden Expected Output #${i + 1}]` : expVal,
        actual: isHidden && !outcome.passed ? "[Hidden Result]" : outcome.actual,
        actualOutput: isHidden && !outcome.passed ? "[Hidden Result]" : outcome.actual,
      });
    }

    const totalTests = testCasesToRun.length;
    const isSolved = passedCount === totalTests && totalTests > 0;
    const totalRuntimeMs = Date.now() - startTime;

    // Persist code and submission in attempt
    if (!attempt.codingSubmissions[questionIndex]) {
      attempt.codingSubmissions[questionIndex] = {};
    }

    attempt.codingSubmissions[questionIndex] = {
      questionId: question.questionId,
      code,
      language,
      solved: isSolved,
      passedTests: passedCount,
      totalTests,
      testResults,
      runtimeMs: totalRuntimeMs,
      submittedAt: new Date(),
    };

    attempt.markModified("codingSubmissions");
    await attempt.save();
    invalidateEtag("certHistory", String(userId));

    res.json({
      success: true,
      status: isSolved ? "ACCEPTED" : "WRONG_ANSWER",
      isSolved,
      solved: isSolved,
      results: testResults,
      testResults,
      passedCount,
      passedTests: passedCount,
      total: totalTests,
      totalTests,
      questionIndex,
      message: isSolved
        ? `🎉 Question ${questionIndex + 1} solved! All ${totalTests}/${totalTests} tests passed.`
        : `${passedCount}/${totalTests} tests passed. You must pass every test to satisfy the certification requirement.`,
    });
  } catch (err) {
    console.error("Code submission error:", err);
    res.status(500).json({ error: err.message });
  }
});

// -------------------------------------------------------------
// 6b. POST /api/certifications/attempt/:attemptId/heartbeat
// Validates and refreshes single-session lock for an active attempt
// -------------------------------------------------------------
router.post("/attempt/:attemptId/heartbeat", authenticateToken, async (req, res) => {
  try {
    const userId = await resolveSafeUserId(req.user);
    const attempt = await CertificationAttempt.findOne({
      attemptId: req.params.attemptId,
      userId,
      status: "IN_PROGRESS",
    });

    if (!attempt) {
      return res.status(404).json({ error: "Active attempt not found" });
    }

    if (!validateExamSessionToken(attempt, req)) {
      return res.status(409).json({
        code: "DUPLICATE_SESSION",
        error: "This examination attempt is active in another tab or browser session.",
      });
    }

    attempt.proctoring = attempt.proctoring || {};
    attempt.proctoring.activeSessionUpdatedAt = new Date();
    attempt.markModified("proctoring");

    const { currentQuestionIndex, remainingSeconds, mcqAnswers, codingSubmissions } = req.body || {};
    if (currentQuestionIndex !== undefined && Number.isFinite(Number(currentQuestionIndex))) {
      attempt.lastQuestionIndex = Math.max(0, Number(currentQuestionIndex));
    }
    if (remainingSeconds !== undefined && Number.isFinite(Number(remainingSeconds))) {
      attempt.remainingSeconds = Math.max(0, Number(remainingSeconds));
    }
    if (mcqAnswers && typeof mcqAnswers === "object") {
      if (!attempt.mcqAnswers) attempt.mcqAnswers = new Map();
      Object.entries(mcqAnswers).forEach(([k, v]) => {
        if (v !== undefined && v !== null && v !== -1) {
          if (typeof attempt.mcqAnswers.set === "function") {
            attempt.mcqAnswers.set(String(k), Number(v));
          } else {
            attempt.mcqAnswers[String(k)] = Number(v);
          }
        }
      });
      attempt.markModified("mcqAnswers");
    }
    if (Array.isArray(codingSubmissions) && codingSubmissions.length > 0) {
      codingSubmissions.forEach((sub, idx) => {
        if (sub && sub.code !== undefined) {
          if (!attempt.codingSubmissions[idx]) {
            attempt.codingSubmissions[idx] = {
              questionId: attempt.selectedCodingQuestions[idx]?.questionId || sub.questionId || `q_${idx}`,
              code: sub.code,
              language: sub.language || "python",
              solved: false,
              passedTests: 0,
              totalTests: 10,
              testResults: [],
            };
          } else {
            attempt.codingSubmissions[idx].code = sub.code;
            if (sub.language) attempt.codingSubmissions[idx].language = sub.language;
          }
        }
      });
      attempt.markModified("codingSubmissions");
    }

    await attempt.save();
    invalidateEtag("certHistory", String(userId));

    res.json({
      success: true,
      active: true,
      violationsCount: attempt.proctoring?.violationsCount || 0,
      chancesRemaining: Math.max(0, 5 - (attempt.proctoring?.violationsCount || 0)),
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

const ALLOWED_PROCTORING_EVENT_TYPES = new Set([
  "CAMERA_DISCONNECTED",
  "MIC_DISCONNECTED",
  "SCREEN_SHARE_STOPPED",
  "FULLSCREEN_EXIT",
  "TAB_SWITCH",
  "VISIBILITY_LOST",
  "WINDOW_BLUR",
  "FOCUS_LOST",
  "PAGE_RELOAD",
  "PAGE_RELOAD_ATTEMPT",
  "NAVIGATION_ATTEMPT",
  "PERMISSION_REVOKED",
  "DEVICE_DISCONNECTED",
  "STREAM_INACTIVE",
  "VIOLATION",
]);

function getAlreadyFinalizedPayload(attempt, verdict, existingCert = null) {
  return {
    success: true,
    alreadyFinalized: true,
    attemptId: attempt.attemptId,
    finalVerdict: attempt.status === "PASSED" ? "PASSED" : "FAILED",
    autoSubmissionReason: attempt.autoSubmissionReason || "",
    score: verdict.totalMarksObtained,
    percentage: verdict.finalScorePercentage,
    totalMarksObtained: verdict.totalMarksObtained,
    totalMaxMarks: verdict.totalMaxMarks,
    finalScorePercentage: verdict.finalScorePercentage,
    mcqScore: verdict.mcqScore,
    mcqPercentage: verdict.mcqPercentage,
    mcqPassed: verdict.mcqPassed,
    codingPassed: verdict.codingPassed,
    proctoringPassed: verdict.proctoringPassed,
    proctoringAudit: attempt.proctoring,
    certificate: existingCert,
  };
}

async function finalizeCertificationAttempt({
  attemptId,
  userId,
  req,
  autoSubmissionReason = "",
  mcqAnswers,
  codingSubmissions,
  skipTokenCheck = false,
}) {
  invalidateEtag("certHistory", String(userId));

  const existing = await CertificationAttempt.findOne({ attemptId, userId });
  if (!existing) {
    return { httpStatus: 404, payload: { error: "Attempt not found" } };
  }

  if (!skipTokenCheck && existing.status === "IN_PROGRESS" && !validateExamSessionToken(existing, req)) {
    return {
      httpStatus: 409,
      payload: {
        code: "DUPLICATE_SESSION",
        error: "This examination attempt is active in another tab or browser session.",
      },
    };
  }

  // Idempotency check if already finalized
  if (existing.status === "PASSED" || existing.status === "FAILED") {
    const existingVerdict = calculateCertificationVerdict(existing);
    let existingCert = existing.certificateId
      ? await IssuedCertificate.findOne({ certificateId: existing.certificateId })
      : await IssuedCertificate.findOne({ attemptId: existing.attemptId });

    let certPdfValid = false;
    if (existingCert) {
      const userScopedDir = existing.userId ? path.join(CERTIFICATES_DIR, String(existing.userId)) : null;
      const userScopedPath = userScopedDir ? path.join(userScopedDir, `${existingCert.certificateId}.pdf`) : null;
      const flatPath = path.join(CERTIFICATES_DIR, `${existingCert.certificateId}.pdf`);
      certPdfValid = (userScopedPath && await isValidPdfFile(userScopedPath)) || (await isValidPdfFile(flatPath));
    }

    if (existing.status === "FAILED" || (existing.finalVerdict === "FAILED" && !existingVerdict.passed)) {
      return {
        httpStatus: 200,
        payload: getAlreadyFinalizedPayload(existing, existingVerdict, null),
      };
    }

    if (existing.status === "PASSED" && existingCert && certPdfValid) {
      return {
        httpStatus: 200,
        payload: getAlreadyFinalizedPayload(existing, existingVerdict, existingCert),
      };
    }
    // Passed assessment without valid generated PDF remains retryable below
  }

  // Acquire atomic finalization lock so duplicate concurrent finalizations do not race
  const staleLockCutoff = new Date(Date.now() - 60000);
  const lockFilter =
    existing.status === "PASSED"
      ? { attemptId, userId, status: "PASSED" }
      : {
          attemptId,
          userId,
          status: { $in: ["IN_PROGRESS", "FINALIZING"] },
          $or: [
            { finalizationLock: { $ne: true } },
            { finalizingAt: null },
            { finalizingAt: { $lt: staleLockCutoff } },
          ],
        };

  const attempt = await CertificationAttempt.findOneAndUpdate(
    lockFilter,
    {
      $set: {
        status: "FINALIZING",
        finalizationLock: true,
        finalizingAt: new Date(),
        ...(autoSubmissionReason ? { autoSubmissionReason } : {}),
      },
    },
    { new: true }
  );

  if (!attempt) {
    const latest = await CertificationAttempt.findOne({ attemptId, userId });
    if (latest && (latest.status === "PASSED" || latest.status === "FAILED")) {
      const latestVerdict = calculateCertificationVerdict(latest);
      const cert =
        latest.status === "PASSED"
          ? await IssuedCertificate.findOne(
              latest.certificateId ? { certificateId: latest.certificateId } : { attemptId: latest.attemptId }
            )
          : null;
      return { httpStatus: 200, payload: getAlreadyFinalizedPayload(latest, latestVerdict, cert) };
    }
    return {
      httpStatus: 202,
      payload: {
        success: true,
        finalizing: true,
        attemptId,
        status: "FINALIZING",
        message: "Assessment evaluation and submission are already in progress.",
      },
    };
  }

  try {
    // Merge any latest client-side submitted MCQ answers if provided in payload
    if (mcqAnswers && typeof mcqAnswers === "object") {
      Object.entries(mcqAnswers).forEach(([k, v]) => {
        if (v !== undefined && v !== null && v !== -1) {
          if (attempt.mcqAnswers && typeof attempt.mcqAnswers.set === "function") {
            attempt.mcqAnswers.set(String(k), Number(v));
          } else {
            if (!attempt.mcqAnswers) attempt.mcqAnswers = {};
            attempt.mcqAnswers[String(k)] = Number(v);
          }
        }
      });
      attempt.markModified("mcqAnswers");
    }

    // Merge any latest coding code/language updates, strictly deriving grading from server execution
    if (Array.isArray(codingSubmissions) && codingSubmissions.length > 0) {
      for (let idx = 0; idx < codingSubmissions.length; idx++) {
        const sub = codingSubmissions[idx];
        if (sub && typeof sub.code === "string" && sub.code.trim().length > 0) {
          if (!attempt.codingSubmissions[idx]) attempt.codingSubmissions[idx] = {};
          const prevCode = attempt.codingSubmissions[idx]?.code;
          const isCodeChanged = prevCode !== undefined && prevCode !== sub.code;

          const question = attempt.selectedCodingQuestions[idx];
          const rawTests = question ? [...(question.publicTests || []), ...(question.hiddenTests || [])] : [];
          const allTests = rawTests.length > 0 ? rawTests : (question?.testCases || []);

          let solved = Boolean(attempt.codingSubmissions[idx]?.solved);
          let passedTests = Number(attempt.codingSubmissions[idx]?.passedTests || 0);
          let testResults = Array.isArray(attempt.codingSubmissions[idx]?.testResults)
            ? attempt.codingSubmissions[idx].testResults
            : [];

          const needsReeval =
            isCodeChanged ||
            !attempt.codingSubmissions[idx]?.submittedAt ||
            testResults.length === 0;

          if (needsReeval && allTests.length > 0) {
            const evaluateTestCasesBatch = codingRoutes.evaluateTestCasesBatch;
            if (typeof evaluateTestCasesBatch === "function") {
              const qExecConfig = getProblemExecutionConfig(question);
              const qFunctionName = question?.functionName || qExecConfig.functionName || "";
              const outcomes = await evaluateTestCasesBatch(sub.language || "python", sub.code, allTests, {
                functionName: qFunctionName,
                problemId: question?.questionId,
              });
              passedTests = outcomes.filter((o) => o.passed).length;
              solved = passedTests === allTests.length && allTests.length > 0;
              testResults = allTests.map((tc, i) => {
                const expVal = tc.expectedOutput !== undefined ? tc.expectedOutput : (tc.expected !== undefined ? tc.expected : "");
                const outcome = outcomes[i] || { passed: false, actual: "", error: "Evaluation failed", duration: 0 };
                const isHidden = Boolean(tc.isHidden);
                return {
                  testIndex: i + 1,
                  index: i + 1,
                  isHidden,
                  passed: Boolean(outcome.passed),
                  duration: outcome.duration,
                  durationMs: outcome.duration,
                  error: outcome.passed ? null : outcome.error,
                  input: isHidden ? `[Hidden Test Case #${i + 1}]` : tc.input,
                  expected: isHidden ? `[Hidden Expected Output #${i + 1}]` : expVal,
                  expectedOutput: isHidden ? `[Hidden Expected Output #${i + 1}]` : expVal,
                  actual: isHidden && !outcome.passed ? "[Hidden Result]" : outcome.actual,
                  actualOutput: isHidden && !outcome.passed ? "[Hidden Result]" : outcome.actual,
                };
              });
            } else {
              solved = false;
              passedTests = 0;
              testResults = [];
            }
          }

          attempt.codingSubmissions[idx] = {
            questionId: attempt.selectedCodingQuestions[idx]?.questionId || sub.questionId,
            code: sub.code,
            language: sub.language || attempt.codingSubmissions[idx]?.language || "python",
            solved,
            passedTests,
            totalTests: allTests.length || Number(attempt.codingSubmissions[idx]?.totalTests || 10),
            testResults,
            submittedAt: attempt.codingSubmissions[idx]?.submittedAt || new Date(),
          };
        }
      }
      attempt.markModified("codingSubmissions");
    }

    // Server-authoritative proctoring status check (never trust client-submitted violationsCount)
    if ((attempt.proctoring?.violationsCount || 0) >= 5 || attempt.autoSubmissionReason === "MAX_INTERRUPTION_LIMIT_REACHED") {
      if (!attempt.proctoring) attempt.proctoring = {};
      attempt.proctoring.status = "FLAGGED";
    }

    const verdict = calculateCertificationVerdict(attempt);
    const mcqScore = verdict.mcqScore;
    const mcqPercentage = verdict.mcqPercentage;
    const passedCodingTests = verdict.passedCodingTests;
    const totalMaxMarks = verdict.totalMaxMarks;
    const totalMarksObtained = verdict.totalMarksObtained;
    const finalScorePercentage = verdict.finalScorePercentage;
    const mcqPassed = verdict.mcqPassed;
    const codingPassed = verdict.codingPassed;
    const proctoringPassed = verdict.proctoringPassed;
    const passed = verdict.passed;
    const finalVerdict = verdict.finalVerdict;

    attempt.status = finalVerdict;
    attempt.finalVerdict = finalVerdict;
    attempt.finalizationLock = false;
    attempt.finalizingAt = null;
    attempt.mcqScore = mcqScore;
    attempt.mcqPassed = mcqPassed;
    attempt.codingPassed = codingPassed;
    attempt.score = totalMarksObtained;
    attempt.percentage = finalScorePercentage;
    attempt.totalMarksObtained = totalMarksObtained;
    attempt.totalMaxMarks = totalMaxMarks;
    attempt.finalScorePercentage = finalScorePercentage;
    attempt.submittedAt = attempt.submittedAt || new Date();

    let issuedCert = null;

    if (passed) {
      let certificate = await IssuedCertificate.findOne({ attemptId: attempt.attemptId });
      let certificateId = certificate?.certificateId;
      if (!certificateId) {
        const uniqueSuffix = Math.random().toString(36).substring(2, 8).toUpperCase();
        certificateId = `MZ-DSA-2026-${uniqueSuffix}`;
      }
      const verificationUrl = `${req.protocol}://${req.get("host")}/verify/${certificateId}`;

      const userScopedDir = attempt.userId ? path.join(CERTIFICATES_DIR, String(attempt.userId)) : null;
      const userScopedPath = userScopedDir ? path.join(userScopedDir, `${certificateId}.pdf`) : null;
      const flatPath = path.join(CERTIFICATES_DIR, `${certificateId}.pdf`);

      let fileWritten = (userScopedPath && await isValidPdfFile(userScopedPath)) || (await isValidPdfFile(flatPath));

      if (!fileWritten) {
        try {
          await generateCertificatePDF({
            certificateId,
            userId: attempt.userId,
            recipientName: attempt.candidateName,
            certificationTitle: attempt.certTitle,
            issueDate: certificate?.issueDate || new Date(),
            mcqScore,
            mcqPercentage,
            codingScore: `${passedCodingTests}/20 Tests Passed`,
            finalGradePercentage: finalScorePercentage,
            verificationUrl,
          });
          fileWritten = (userScopedPath && await isValidPdfFile(userScopedPath)) || (await isValidPdfFile(flatPath));
        } catch (pdfErr) {
          console.warn("PDF generation error:", pdfErr.message);
          fileWritten = false;
        }
      }

      if (!fileWritten) {
        attempt.status = "IN_PROGRESS";
        attempt.finalizationLock = false;
        attempt.finalizingAt = null;
        await attempt.save();
    invalidateEtag("certHistory", String(userId));
        return {
          httpStatus: 500,
          payload: {
            success: false,
            error: "Certificate PDF generation failed. Your assessment score has been saved; please retry finalization to issue your certificate.",
            retryable: true,
            finalVerdict,
            score: totalMarksObtained,
            percentage: finalScorePercentage,
          },
        };
      }

      if (!certificate) {
        certificate = new IssuedCertificate({
          certificateId,
          attemptId: attempt.attemptId,
          userId,
          recipientName: attempt.candidateName,
          certificationId: attempt.certId,
          certificationTitle: attempt.certTitle,
          issueDate: new Date(),
          mcqScore,
          mcqScorePercentage: mcqPercentage,
          codingScore: `${passedCodingTests}/20 Tests Passed`,
          finalGradePercentage: finalScorePercentage,
          verificationUrl,
          pdfGenerated: true,
          status: "VALID",
        });
        await certificate.save();
      } else {
        certificate.pdfGenerated = true;
        await certificate.save();
      }

      attempt.certificateId = certificate.certificateId;
      issuedCert = certificate;

      await Certification.findOneAndUpdate(
        { userId, certId: attempt.certId },
        {
          zone: "CODING",
          name: attempt.certTitle,
          totalModules: CURRICULUM.dsa ? CURRICULUM.dsa.length : 5,
          currentModule: CURRICULUM.dsa ? CURRICULUM.dsa.length : 5,
          progress: 100,
          status: "completed",
        },
        { upsert: true, new: true }
      );

      try {
        await Progress.create({
          userId,
          track: "CODING",
          task: `Earned Credential: ${attempt.certTitle}`,
          moduleName: "Credential Assessment",
          hoursSpent: 2.5,
          xpEarned: 350,
          score: mcqPercentage,
          status: "completed",
          date: new Date(),
        });
      } catch (progErr) {
        console.warn("Progress log note:", progErr.message);
      }

      await pushNotification(req.app, {
        userId,
        title: "Official Certification Achieved!",
        message: `Congratulations! You scored ${mcqScore}/20 on MCQs and solved 2/2 coding challenges to earn the verified ${attempt.certTitle} credential.`,
        type: "certification",
        severity: "success",
        actionUrl: `/verify/${certificate.certificateId}`,
        actionLabel: "View Verified Certificate",
        meta: { certificateId: certificate.certificateId },
      });

      try {
        const userObj = await User.findById(userId).select("fullName username email role").lean();
        const recipientEmail = attempt.candidateEmail || userObj?.email || req.user?.email;
        const recipientName = attempt.candidateName || userObj?.fullName || userObj?.username || "Candidate";
        const targetPdf = (userScopedPath && await isValidPdfFile(userScopedPath)) ? userScopedPath : ((await isValidPdfFile(flatPath)) ? flatPath : null);

        if (recipientEmail && !isGuestAccount(recipientEmail)) {
          dispatchMailBackground(async () => {
            return await sendCertificateAwardedEmail({
              candidateEmail: recipientEmail,
              candidateName: recipientName,
              certTitle: attempt.certTitle,
              certificateId: certificate.certificateId,
              score: finalScorePercentage,
              pdfPath: targetPdf,
              req,
            });
          }, { type: "certificate_awarded", recipient: recipientEmail });
        }
      } catch (userErr) {
        console.warn("User lookup note for email:", userErr.message);
      }
    } else {
      try {
        const userObj = await User.findById(userId).select("fullName username email role").lean();
        const recipientEmail = attempt.candidateEmail || userObj?.email || req.user?.email;
        const recipientName = attempt.candidateName || userObj?.fullName || userObj?.username || "Candidate";
        if (recipientEmail && !isGuestAccount(recipientEmail)) {
          dispatchMailBackground(async () => {
            return await sendSubmissionEvaluationEmail({
              userEmail: recipientEmail,
              userName: recipientName,
              assessmentTitle: attempt.certTitle,
              assessmentType: "certification",
              score: totalMarksObtained,
              maxScore: totalMaxMarks,
              percentage: finalScorePercentage,
              verdict: finalVerdict,
              reportUrl: `/assessment-report/${attempt.attemptId}`,
              req,
            });
          }, { type: "certification_evaluated", recipient: recipientEmail });
        }
      } catch (userErr) {
        console.warn("User lookup note for non-passing certification email:", userErr.message);
      }
    }

    await attempt.save();
    invalidateEtag("certHistory", String(userId));

    void require("../utils/activityTracker").recordDailyCodingActivity({
      userId: attempt.userId,
      activityType: "certification",
      targetId: attempt.certId || attempt.attemptId,
      title: attempt.certTitle || "Certification Exam",
      status: passed ? "PASSED" : "FAILED",
      language: attempt.track || "certification",
      score: totalMarksObtained,
      passedTests: passedCodingTests,
      totalTests: 20,
      timeZone: req.headers["x-timezone"] || req.body?.timeZone,
      app: req.app,
    }).catch(() => {});

    pushAdminNotification({
      title: passed
        ? "Certification Exam Passed"
        : attempt.autoSubmissionReason === "MAX_INTERRUPTION_LIMIT_REACHED"
        ? "Certification Auto-Submitted (5 Interruptions)"
        : "Certification Exam Completed",
      message: `${attempt.candidateName || "Candidate"} (${attempt.candidateEmail || "Student"}) completed ${attempt.certTitle} — Verdict: ${finalVerdict} (MCQ: ${mcqScore}/20, Coding: ${passedCodingTests}/20 tests).`,
      type: "certification",
      severity: passed ? "success" : "warning",
      targetId: String(attempt._id),
      actionUrl: "/admin/assessments",
      io: req.app?.get("io"),
    }).catch(() => {});

    logActivityAndBroadcast({
      userId: attempt.userId,
      userEmail: attempt.candidateEmail,
      userName: attempt.candidateName,
      type: passed ? "CERTIFICATION_ISSUED" : "ASSESSMENT_COMPLETED",
      title: passed
        ? "Certification Exam Passed"
        : attempt.autoSubmissionReason === "MAX_INTERRUPTION_LIMIT_REACHED"
        ? "Certification Auto-Submitted (5 Interruptions)"
        : "Certification Exam Completed",
      detail: `${attempt.candidateName || "Candidate"} completed ${attempt.certTitle} — Verdict: ${finalVerdict} (MCQ: ${mcqScore}/20, Coding: ${passedCodingTests}/20 tests).`,
      category: "assessment",
      severity: passed ? "low" : "medium",
      metadata: {
        attemptId: String(attempt._id),
        passed,
        finalVerdict,
        autoSubmissionReason: attempt.autoSubmissionReason || "",
      },
      io: req.app?.get("io"),
    }).catch(() => {});

    try {
      const adminRouter = require("./adminRoutes");
      if (typeof adminRouter.clearAdminCache === "function") adminRouter.clearAdminCache();
    } catch {}

    try {
      const io = req.app?.get("io");
      if (io) {
        const adminCertReport = {
          id: attempt._id,
          rawId: attempt._id,
          itemType: "certification",
          attemptId: attempt.attemptId,
          title: `${attempt.certTitle || "Professional Certification"} — Assessment Scorecard`,
          type: "Assessment Report",
          recipient: attempt.candidateName || "Candidate",
          email: attempt.candidateEmail || "",
          score: `${finalScorePercentage}%`,
          rawScore: finalScorePercentage,
          grade: passed ? "Qualified" : "Not Qualified",
          verificationCode: attempt.certificateId || String(attempt.attemptId || attempt._id).slice(-8).toUpperCase(),
          date: new Date(),
          status: finalVerdict,
          autoSubmissionReason: attempt.autoSubmissionReason || "",
          reportUrl: `/assessment-report/${attempt.attemptId}`,
        };
        io.emit("NEW_REPORT", adminCertReport);
        io.emit("NEW_SUBMISSION", {
          type: "certification",
          attemptId: attempt.attemptId,
          userId: String(userId),
          passed,
          autoSubmissionReason: attempt.autoSubmissionReason || "",
        });
        if (attempt.autoSubmissionReason === "MAX_INTERRUPTION_LIMIT_REACHED") {
          io.emit("CERTIFICATION_AUTO_SUBMITTED", {
            attemptId: attempt.attemptId,
            userId: String(userId),
            finalVerdict,
            score: totalMarksObtained,
            percentage: finalScorePercentage,
            autoSubmissionReason: attempt.autoSubmissionReason,
          });
        }
        if (issuedCert) {
          io.emit("NEW_CERTIFICATE", {
            certificateId: issuedCert.certificateId,
            attemptId: attempt.attemptId,
            userId: String(userId),
            email: attempt.candidateEmail || "",
            recipient: attempt.candidateName,
          });
        }
      }
    } catch (socketErr) {
      console.warn("Socket notification warning for certification:", socketErr.message);
    }

    return {
      httpStatus: 200,
      payload: {
        success: true,
        alreadyFinalized: false,
        attemptId: attempt.attemptId,
        finalVerdict,
        autoSubmissionReason: attempt.autoSubmissionReason || "",
        score: totalMarksObtained,
        percentage: finalScorePercentage,
        totalMarksObtained,
        totalMaxMarks,
        finalScorePercentage,
        mcqScore,
        mcqPercentage,
        mcqPassed,
        codingPassed,
        proctoringPassed,
        scores: {
          mcqScore,
          mcqTotal: 20,
          mcqPercentage,
          mcqPassed,
          codingSolvedCount: (attempt.codingSubmissions || []).filter((s) => s.solved).length,
          codingPassed,
          passedAll: passed,
        },
        proctoringAudit: attempt.proctoring,
        codingSubmissions: (attempt.codingSubmissions || []).map((s) => ({
          questionId: s.questionId,
          solved: s.solved,
          passedTests: s.passedTests,
          totalTests: s.totalTests,
        })),
        certificate: issuedCert,
        message: passed
          ? `Congratulations ${attempt.candidateName}! You have successfully earned your official ${attempt.certTitle} credential.`
          : attempt.autoSubmissionReason === "MAX_INTERRUPTION_LIMIT_REACHED"
          ? `Examination automatically submitted due to reaching 5/5 proctoring interruptions. MCQ score: ${mcqScore}/20, Coding: ${(attempt.codingSubmissions || []).filter((s) => s.solved).length}/2 challenges.`
          : `Assessment not passed. You scored ${mcqScore}/20 on MCQs (min 16 required) and solved ${(attempt.codingSubmissions || []).filter((s) => s.solved).length}/2 coding challenges. Review the syllabus and try again.`,
      },
    };
  } catch (err) {
    try {
      await CertificationAttempt.updateOne(
        { attemptId, userId, status: "FINALIZING" },
        { $set: { status: "IN_PROGRESS", finalizationLock: false, finalizingAt: null } }
      );
    } catch {}
    throw err;
  }
}

// -------------------------------------------------------------
// 7. POST /api/certifications/attempt/:attemptId/proctoring-event
// Records telemetry violations atomically using incidentId deduplication
// -------------------------------------------------------------
router.post("/attempt/:attemptId/proctoring-event", authenticateToken, async (req, res) => {
  try {
    const userId = await resolveSafeUserId(req.user);
    const {
      type,
      details,
      timestamp,
      sessionId,
      incidentId,
      mcqAnswers,
      codingSubmissions,
    } = req.body || {};

    const normalizedType = ALLOWED_PROCTORING_EVENT_TYPES.has(String(type || "").toUpperCase())
      ? String(type).toUpperCase()
      : "VIOLATION";

    const existing = await CertificationAttempt.findOne({
      attemptId: req.params.attemptId,
      userId,
    });

    if (!existing) {
      return res.status(404).json({ error: "Active attempt not found" });
    }

    if (existing.status === "ABANDONED" || existing.status === "EXPIRED") {
      return res.status(409).json({
        error: "Attempt has already been exited or expired",
        status: existing.status,
        alreadyFinalized: true,
      });
    }

    if (
      existing.status === "PASSED" ||
      existing.status === "FAILED" ||
      existing.status === "FINALIZING"
    ) {
      const vCount = existing.proctoring?.violationsCount || 5;
      return res.json({
        success: true,
        autoSubmitted: true,
        finalized: existing.status === "PASSED" || existing.status === "FAILED",
        finalizing: existing.status === "FINALIZING",
        attemptId: existing.attemptId,
        status: existing.proctoring?.status || "FLAGGED",
        attemptStatus: existing.status,
        violationsCount: vCount,
        chancesRemaining: Math.max(0, 5 - vCount),
        autoSubmissionReason: existing.autoSubmissionReason || "MAX_INTERRUPTION_LIMIT_REACHED",
      });
    }

    if (!validateExamSessionToken(existing, req)) {
      return res.status(409).json({
        code: "DUPLICATE_SESSION",
        error: "This examination attempt is active in another tab or browser session.",
      });
    }

    const parsedEventTime = timestamp ? new Date(timestamp) : new Date();
    const now = Number.isNaN(parsedEventTime.getTime()) ? new Date() : parsedEventTime;
    const safeIncidentId =
      typeof incidentId === "string" && incidentId.trim().length > 0
        ? incidentId.trim().slice(0, 128)
        : `inc_${normalizedType}_${now.getTime()}_${crypto.randomBytes(4).toString("hex")}`;

    const isTabFocusOrReload =
      normalizedType === "TAB_SWITCH" ||
      normalizedType === "VISIBILITY_LOST" ||
      normalizedType === "WINDOW_BLUR" ||
      normalizedType === "FOCUS_LOST" ||
      normalizedType === "PAGE_RELOAD" ||
      normalizedType === "PAGE_RELOAD_ATTEMPT" ||
      normalizedType === "NAVIGATION_ATTEMPT";
    const isFullscreenExit = normalizedType === "FULLSCREEN_EXIT";

    const incFields = {
      "proctoring.violationsCount": 1,
      ...(isTabFocusOrReload ? { "proctoring.tabSwitches": 1 } : {}),
      ...(isFullscreenExit ? { "proctoring.fullscreenExits": 1 } : {}),
    };

    const eventRecord = {
      type: normalizedType,
      details: details || "Proctoring anomaly recorded",
      timestamp: now,
      sessionId: sessionId || existing.attemptId,
      incidentId: safeIncidentId,
    };

    const updatedAttempt = await CertificationAttempt.findOneAndUpdate(
      {
        attemptId: req.params.attemptId,
        userId,
        status: "IN_PROGRESS",
        "proctoring.incidentIds": { $ne: safeIncidentId },
      },
      {
        $inc: incFields,
        $push: {
          "proctoring.incidentIds": safeIncidentId,
          "proctoring.events": eventRecord,
        },
      },
      { new: true }
    );

    if (!updatedAttempt) {
      const latestAttempt = await CertificationAttempt.findOne({
        attemptId: req.params.attemptId,
        userId,
      });

      if (!latestAttempt) {
        return res.status(404).json({ error: "Active attempt not found" });
      }

      const vCount = latestAttempt.proctoring?.violationsCount || 0;
      if (latestAttempt.status !== "IN_PROGRESS") {
        return res.json({
          success: true,
          autoSubmitted: true,
          finalized: latestAttempt.status === "PASSED" || latestAttempt.status === "FAILED",
          finalizing: latestAttempt.status === "FINALIZING",
          attemptId: latestAttempt.attemptId,
          status: latestAttempt.proctoring?.status || "FLAGGED",
          attemptStatus: latestAttempt.status,
          violationsCount: vCount,
          chancesRemaining: Math.max(0, 5 - vCount),
          autoSubmissionReason: latestAttempt.autoSubmissionReason || "MAX_INTERRUPTION_LIMIT_REACHED",
        });
      }

      return res.json({
        success: true,
        duplicateIgnored: true,
        deduplicated: true,
        incidentId: safeIncidentId,
        violationsCount: vCount,
        chancesRemaining: Math.max(0, 5 - vCount),
        status: latestAttempt.proctoring?.status || "ACTIVE",
        autoSubmitted: false,
      });
    }

    const newViolationsCount = updatedAttempt.proctoring?.violationsCount || 0;
    const chancesRemaining = Math.max(0, 5 - newViolationsCount);

    if (newViolationsCount >= 5) {
      await CertificationAttempt.updateOne(
        { attemptId: updatedAttempt.attemptId, userId },
        { $set: { "proctoring.status": "FLAGGED" } }
      );

      pushAdminNotification({
        title: "Proctoring Integrity Flagged — 5 Violations",
        message: `${updatedAttempt.candidateName || "Candidate"} (${updatedAttempt.candidateEmail || "Student"}) exhausted all 5 recovery chances during ${updatedAttempt.certTitle || "Certification Exam"}. Examination auto-submitted.`,
        type: "certification",
        severity: "warning",
        targetId: String(updatedAttempt._id),
        actionUrl: "/admin/assessments",
        io: req.app.get("io"),
      }).catch(() => {});

      logActivityAndBroadcast({
        userId: updatedAttempt.userId,
        userEmail: updatedAttempt.candidateEmail,
        userName: updatedAttempt.candidateName,
        type: "PROCTORING_VIOLATION",
        title: "Proctoring Integrity Flagged — 5 Violations",
        detail: `${updatedAttempt.candidateName || "Candidate"} exhausted all 5 recovery chances during ${updatedAttempt.certTitle || "Certification Exam"}. Examination auto-submitted.`,
        category: "proctoring",
        severity: "high",
        metadata: { attemptId: String(updatedAttempt._id), violationsCount: newViolationsCount },
        io: req.app.get("io"),
      }).catch(() => {});

      const finalizeOutcome = await finalizeCertificationAttempt({
        attemptId: updatedAttempt.attemptId,
        userId,
        req,
        autoSubmissionReason: "MAX_INTERRUPTION_LIMIT_REACHED",
        mcqAnswers,
        codingSubmissions,
        skipTokenCheck: true,
      });

      const finalPayload = finalizeOutcome?.payload || {};
      return res.json({
        success: true,
        incidentId: safeIncidentId,
        violationsCount: newViolationsCount,
        chancesRemaining: 0,
        status: "FLAGGED",
        autoSubmitted: true,
        autoSubmissionReason: "MAX_INTERRUPTION_LIMIT_REACHED",
        finalized: finalizeOutcome.httpStatus === 200 && Boolean(finalPayload.finalVerdict),
        finalResult: finalPayload,
      });
    }

    return res.json({
      success: true,
      incidentId: safeIncidentId,
      violationsCount: newViolationsCount,
      chancesRemaining,
      status: updatedAttempt.proctoring?.status || "ACTIVE",
      autoSubmitted: false,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// -------------------------------------------------------------
// 8. POST /api/certifications/attempt/:attemptId/finalize
// Evaluates entire assessment, determines pass/fail, and issues certificate
// -------------------------------------------------------------
router.post("/attempt/:attemptId/finalize", authenticateToken, async (req, res) => {
  try {
    const userId = await resolveSafeUserId(req.user);
    const { mcqAnswers, codingSubmissions, autoSubmissionReason } = req.body || {};
    const outcome = await finalizeCertificationAttempt({
      attemptId: req.params.attemptId,
      userId,
      req,
      autoSubmissionReason:
        typeof autoSubmissionReason === "string" ? autoSubmissionReason.trim().slice(0, 64) : "",
      mcqAnswers,
      codingSubmissions,
      skipTokenCheck: false,
    });
    return res.status(outcome.httpStatus).json(outcome.payload);
  } catch (err) {
    console.error("Finalization error:", err);
    res.status(500).json({ error: err.message || "Failed to finalize certification attempt" });
  }
});

async function buildCertificationReportPayload(attempt, reqUser = null) {
  let resolvedCandidateName = attempt.candidateName || "Verified Candidate";
  let resolvedCandidateEmail = attempt.candidateEmail || "candidate@masteryzone.edu";
  let targetUid = attempt.userId;
  if (!targetUid && reqUser) {
    targetUid = reqUser.userId || reqUser.id || reqUser._id;
  }

  if (targetUid && mongoose.Types.ObjectId.isValid(targetUid)) {
    const u = await User.findById(targetUid).select("fullName username email").lean();
    if (u) {
      resolvedCandidateName = u.fullName || u.username || resolvedCandidateName;
      resolvedCandidateEmail = u.email || resolvedCandidateEmail;
    }
  }

  const certificate = attempt.certificateId
    ? await IssuedCertificate.findOne({ certificateId: attempt.certificateId })
    : null;

  const selectedCodingQuestions = Array.isArray(attempt.selectedCodingQuestions) ? attempt.selectedCodingQuestions : [];
  const codingSubmissions = Array.isArray(attempt.codingSubmissions) ? attempt.codingSubmissions : [];
  const selectedMcqs = Array.isArray(attempt.selectedMcqs) ? attempt.selectedMcqs : [];

  // Rich coding questions list for AssessmentReportPage
  const codingQuestionsReport = selectedCodingQuestions.map((q, idx) => {
    const sub = codingSubmissions[idx] || {};
    const tResults = Array.isArray(sub.testResults) ? sub.testResults : [];
    const passedTests = Number(sub.passedTests || 0);
    const totalTests = Number(sub.totalTests || 10);
    const hasSubmittedCode = typeof sub.code === "string" && sub.code.trim().length > 0;
    const codingStatus = sub.solved
      ? "passed"
      : passedTests > 0
      ? "partial"
      : hasSubmittedCode
      ? "failed"
      : "unanswered";
    return {
      questionId: q.questionId,
      title: q.title,
      difficulty: q.difficulty || "Medium",
      category: q.category || "Algorithms",
      description: q.description || "",
      inputFormat: q.inputFormat || "",
      outputFormat: q.outputFormat || "",
      constraints: q.constraints || [],
      examples: q.examples || [],
      submittedCode: sub.code || "",
      language: sub.language || "python",
      status: codingStatus,
      score: Math.round((passedTests / Math.max(1, totalTests)) * 100),
      marksObtained: Math.round((passedTests / Math.max(1, totalTests)) * 10),
      totalMarks: 10,
      passedTests,
      totalTests,
      testResults: tResults.map((tr, tIdx) => ({
        testIndex: tr.testIndex || tIdx + 1,
        passed: Boolean(tr.passed),
        input: tr.input ?? q.testCases?.[tIdx]?.input ?? q.publicTests?.[tIdx]?.input ?? "",
        expectedOutput: tr.expectedOutput ?? tr.expected ?? q.testCases?.[tIdx]?.expectedOutput ?? q.publicTests?.[tIdx]?.expectedOutput ?? "",
        actualOutput: tr.actualOutput ?? tr.actual ?? "",
        durationMs: Number(tr.durationMs ?? tr.duration ?? 0),
        error: tr.error || null,
        isHidden: Boolean(tr.isHidden),
      })),
      submittedAt: sub.submittedAt || attempt.submittedAt || null,
    };
  });

  // Rich MCQ breakdown for AssessmentReportPage
  const reviewBreakdown = selectedMcqs.map((mcq, idx) => {
    const answersMap = attempt.mcqAnswers;
    const selected =
      answersMap instanceof Map
        ? answersMap.get(String(mcq.id))
        : answersMap
        ? answersMap[String(mcq.id)]
        : undefined;
    const isUnanswered = selected === undefined || selected === null || selected === -1;
    const isCorrect = !isUnanswered && Number(selected) === Number(mcq.correctAnswer);
    return {
      questionId: mcq.id,
      question: mcq.question,
      options: mcq.options,
      userSelected: isUnanswered ? null : Number(selected),
      selectedOption: isUnanswered ? null : Number(selected),
      correctIndex: Number(mcq.correctAnswer),
      correctOption: Number(mcq.correctAnswer),
      isCorrect: Boolean(isCorrect),
      topic: mcq.topic || "Algorithm & Complexity",
      explanation: mcq.explanation || "Review fundamental concepts of algorithm analysis and data structures.",
      codeSnippet: mcq.codeSnippet || "",
      marksAwarded: isCorrect ? 1 : 0,
      maxMarks: 1,
    };
  });

  const verdict = calculateCertificationVerdict(attempt);
  const isTerminated = attempt.status === "TERMINATED" || attempt.finalVerdict === "TERMINATED";
  const isAdminModified = Boolean(attempt.adminModifiedAt);
  const isPassed = isTerminated
    ? false
    : isAdminModified
    ? attempt.status === "PASSED" || attempt.finalVerdict === "PASSED"
    : attempt.status === "PASSED" || attempt.finalVerdict === "PASSED" || verdict.passed;
  const totalMaxMarks = verdict.totalMaxMarks || 40;
  const marksObtainedFinal = isAdminModified
    ? (attempt.totalMarksObtained != null
        ? Number(attempt.totalMarksObtained)
        : Math.round(((attempt.finalScorePercentage ?? attempt.percentage ?? 0) / 100) * totalMaxMarks))
    : verdict.totalMarksObtained;
  const overallPercentage = isAdminModified
    ? (attempt.finalScorePercentage != null
        ? Number(attempt.finalScorePercentage)
        : attempt.percentage != null
        ? Number(attempt.percentage)
        : verdict.finalScorePercentage)
    : verdict.finalScorePercentage;

  const totalPassedCodingTests = codingSubmissions.reduce((acc, s) => acc + (s.passedTests || 0), 0);
  const totalCodingTests = codingSubmissions.reduce((acc, s) => acc + (s.totalTests || 10), 0);

  const answeredMcqsCount = selectedMcqs.filter((m) => {
    const answersMap = attempt.mcqAnswers;
    const sel =
      answersMap instanceof Map
        ? answersMap.get(String(m.id))
        : answersMap
        ? answersMap[String(m.id)]
        : undefined;
    return sel !== undefined && sel !== null && sel !== -1;
  }).length;
  const answeredCodingCount = codingSubmissions.filter(
    (s) => s.solved || (s.passedTests || 0) > 0 || (typeof s.code === "string" && s.code.trim().length > 0)
  ).length;
  const totalAttemptedQuestions = answeredMcqsCount + answeredCodingCount;
  const totalQuestionsCount = selectedMcqs.length + selectedCodingQuestions.length;

  const endTimestamp = attempt.submittedAt || attempt.updatedAt || new Date();
  const actualDurationSeconds = attempt.startTime
    ? Math.max(1, Math.round((new Date(endTimestamp).getTime() - new Date(attempt.startTime).getTime()) / 1000))
    : (attempt.durationMinutes || 90) * 60;

  return {
    sessionId: attempt.attemptId,
    attemptId: attempt.attemptId,
    certId: attempt.certId,
    assessmentTitle: `${attempt.certTitle} — Proctored Credential Examination`,
    certTitle: attempt.certTitle,
    attemptNumber: attempt.attemptNumber,
    candidateName: resolvedCandidateName,
    candidateEmail: resolvedCandidateEmail,
    candidateDetails: {
      fullName: resolvedCandidateName,
      email: resolvedCandidateEmail,
      candidateId: attempt.userId ? `CAND-${attempt.userId.toString().slice(-6).toUpperCase()}` : "CAND-CERT",
    },
    startTime: attempt.startTime,
    submissionTime: attempt.submittedAt || attempt.updatedAt || null,
    submittedAt: attempt.submittedAt || null,
    durationSeconds: actualDurationSeconds,
    timeLimitMinutes: attempt.durationMinutes || 90,
    status: isTerminated ? "terminated" : isPassed ? "passed" : "failed",
    terminated: isTerminated,
    finalVerdict: attempt.finalVerdict,
    scorecard: {
      totalQuestions: totalQuestionsCount,
      questionsAttempted: totalAttemptedQuestions,
      questionsUnanswered: Math.max(0, totalQuestionsCount - totalAttemptedQuestions),
      totalMarks: totalMaxMarks,
      marksObtained: marksObtainedFinal,
      overallPercentage,
      totalTestCases: totalCodingTests,
      totalPassedTests: totalPassedCodingTests,
      passed: isPassed,
      grade:
        overallPercentage >= 90
          ? "A+"
          : overallPercentage >= 80
          ? "A"
          : overallPercentage >= 70
          ? "B"
          : overallPercentage >= 60
          ? "C"
          : "F",
    },
    performance: {
      score: overallPercentage,
      passed: isPassed,
      passedTests: totalPassedCodingTests,
      totalTests: totalCodingTests,
      marksObtained: marksObtainedFinal,
      totalMarks: totalMaxMarks,
      mcqScore: isAdminModified ? (attempt.mcqScore ?? verdict.mcqScore) : verdict.mcqScore,
      mcqTotal: selectedMcqs.length,
      codingSolvedCount: codingSubmissions.filter((s) => s.solved).length,
      passingThreshold: 80,
    },
    adminNote: attempt.adminNote || "",
    adminModifiedAt: attempt.adminModifiedAt || null,
    adminModifiedBy: attempt.adminModifiedBy || "",
    isMcq: false,
    questions: codingQuestionsReport,
    reviewBreakdown,
    proctoring: {
      status: (attempt.proctoring?.violationsCount || 0) === 0 ? "Compliant" : "Audit Flagged",
      violationsCount: attempt.proctoring?.violationsCount || 0,
      tabSwitches: attempt.proctoring?.tabSwitches || 0,
      fullscreenExits: attempt.proctoring?.fullscreenExits || 0,
      events: Array.isArray(attempt.proctoring?.events) ? attempt.proctoring.events : [],
      candidatePhoto: attempt.proctoring?.candidatePhoto || null,
      recordingId: attempt.proctoring?.recordingId || "",
      recordingUrl: attempt.proctoring?.recordingUrl || "",
      recordingStatus: attempt.proctoring?.recordingStatus || "not_recorded",
      recordingDurationSeconds: attempt.proctoring?.recordingDurationSeconds || 0,
      deviceInfo: attempt.proctoring?.deviceInfo || null,
      deviceVerified: Boolean(attempt.proctoring?.deviceInfo || attempt.proctoring?.candidatePhoto),
      integrityRating: Math.max(0, 100 - (attempt.proctoring?.violationsCount || 0) * 10),
    },
    certificate: certificate
      ? {
          certificateId: certificate.certificateId,
          issueDate: certificate.issueDate,
          verificationUrl: certificate.verificationUrl,
          downloadUrl: `/api/certifications/certificate/${certificate.certificateId}/download`,
          status: certificate.status,
        }
      : null,
  };
}

// -------------------------------------------------------------
// 9. GET /api/certifications/attempt/:attemptId/report
// Returns complete verified assessment report
// -------------------------------------------------------------
router.get("/attempt/:attemptId/report", authenticateToken, async (req, res) => {
  try {
    const mongoose = require("mongoose");
    const rawAttemptId = (req.params.attemptId || "").trim();
    let attempt = await CertificationAttempt.findOne({
      $or: [
        { attemptId: rawAttemptId },
        { certificateId: rawAttemptId },
      ],
    });

    if (!attempt && mongoose.Types.ObjectId.isValid(rawAttemptId)) {
      attempt = await CertificationAttempt.findById(rawAttemptId);
    }

    if (!attempt) {
      return res.status(404).json({ error: "Assessment report not found" });
    }

    // Strict account isolation: verify candidate ownership or admin privileges
    const callerUserId = req.user ? String(req.user.userId || req.user.id || req.user._id || "") : null;
    let isPrivileged = false;
    if (callerUserId && mongoose.Types.ObjectId.isValid(callerUserId)) {
      try {
        const User = require("../models/User");
        const { getMainAdminEmail } = require("../middleware/adminAuth");
        const dbCaller = await User.findById(callerUserId).select("role isMainAdmin email isSuspended").lean();
        if (dbCaller && !dbCaller.isSuspended) {
          const userEmail = (dbCaller.email || "").toLowerCase().trim();
          const mainAdminEmail = getMainAdminEmail();
          const isMainAdmin = (mainAdminEmail && userEmail === mainAdminEmail) || dbCaller.isMainAdmin === true;
          const isDbAdmin = dbCaller.role === "admin" || dbCaller.role === "SUPER_ADMIN";
          isPrivileged = Boolean(isMainAdmin || isDbAdmin);
        }
      } catch {}
    }

    const ownerId = attempt.userId ? String(attempt.userId) : null;
    const ownerEmail = (attempt.candidateEmail || "").toLowerCase().trim();
    const callerEmail = (req.user?.email || "").toLowerCase().trim();
    const isOwner = ownerId
      ? Boolean(callerUserId && callerUserId === ownerId)
      : Boolean(ownerEmail && callerEmail && callerEmail === ownerEmail);

    if (!isPrivileged && !isOwner) {
      return res.status(403).json({ error: "Access denied. You do not have permission to view this certification report." });
    }

    const report = await buildCertificationReportPayload(attempt, req.user);
    res.json({
      success: true,
      report,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// -------------------------------------------------------------
// 10. GET /api/certifications/my-history
// Returns authenticated user's attempts and earned certificates (optimized lean & paginated summary)
// -------------------------------------------------------------
router.get("/my-history", authenticateToken, async (req, res) => {
  try {
    const userId = await resolveSafeUserId(req.user);
    const userIdStr = String(userId);
    const clientEtag = req.headers["if-none-match"];

    // Fast sub-millisecond 304 validation without executing 4 database queries
    if (clientEtag && isValidEtag("certHistory", userIdStr, clientEtag)) {
      res.setHeader("ETag", clientEtag);
      res.setHeader("Cache-Control", "private, no-cache, must-revalidate");
      return res.status(304).end();
    }

    const page = Math.max(1, parseInt(req.query.page) || 1);
    const limit = req.query.all === "true" ? 0 : Math.min(100, Math.max(1, parseInt(req.query.limit) || 20));

    const totalAttemptsPromise = CertificationAttempt.countDocuments({ userId });

    let attemptsQuery = CertificationAttempt.find({ userId })
      .sort({ createdAt: -1 })
      .select("attemptId certId certTitle attemptNumber status percentage finalScorePercentage score totalMarksObtained adminNote mcqScore mcqPassed finalVerdict certificateId startTime submittedAt codingSubmissions.solved proctoring.status proctoring.violationsCount")
      .lean();

    if (limit > 0) {
      attemptsQuery = attemptsQuery.skip((page - 1) * limit).limit(limit);
    }

    const certificatesQuery = IssuedCertificate.find({ userId, status: "VALID" })
      .sort({ createdAt: -1 })
      .select("certificateId attemptId userId recipientName certificationId certificationTitle issueDate mcqScore mcqScorePercentage codingScore issuingOrganization verificationUrl status createdAt")
      .lean();

    const [totalAttempts, attempts, certificates] = await Promise.all([
      totalAttemptsPromise,
      attemptsQuery,
      certificatesQuery,
    ]);

    const totalCertificates = certificates.length;

    const latestAttemptId = attempts[0]?.attemptId || "none";
    const latestAttemptTime = attempts[0]?.submittedAt ? new Date(attempts[0].submittedAt).getTime() : 0;
    const latestModifiedSig = attempts.reduce(
      (acc, a) => acc + (a.adminModifiedAt ? new Date(a.adminModifiedAt).getTime() : 0) + (a.finalScorePercentage || 0),
      0
    );
    const latestCertId = certificates[0]?.certificateId || "none";
    const etag = `W/"cert-history-${userId}-${totalAttempts}-${totalCertificates}-${latestAttemptId}-${latestAttemptTime}-${latestModifiedSig}-${latestCertId}"`;

    setEtag("certHistory", userIdStr, etag);
    res.setHeader("ETag", etag);
    res.setHeader("Cache-Control", "private, no-cache, must-revalidate");

    if (clientEtag === etag) {
      return res.status(304).end();
    }

    const formattedAttempts = attempts.map((att) => {
      const mcqCount = Array.isArray(att.selectedMcqs) && att.selectedMcqs.length > 0 ? att.selectedMcqs.length : 20;
      const computedMcqPct = att.mcqScore != null
        ? Math.round((att.mcqScore / mcqCount) * 100)
        : (att.percentage != null ? att.percentage : 0);
      const overallPct = att.finalScorePercentage != null
        ? att.finalScorePercentage
        : (att.percentage != null ? att.percentage : computedMcqPct);
      return {
        attemptId: att.attemptId,
        certId: att.certId,
        certTitle: att.certTitle,
        attemptNumber: att.attemptNumber,
        status: att.status,
        finalVerdict: att.finalVerdict,
        mcqScore: att.mcqScore,
        mcqPercentage: computedMcqPct,
        percentage: overallPct,
        score: {
          mcqScore: att.mcqScore ?? 0,
          mcqTotal: mcqCount,
          mcqPercentage: computedMcqPct,
          mcqPassed: att.mcqPassed != null ? Boolean(att.mcqPassed) : (att.mcqScore || 0) >= 16,
          codingPassed: (att.codingSubmissions || []).some((s) => s.solved),
          codingQ1Solved: Boolean(att.codingSubmissions?.[0]?.solved),
          codingQ2Solved: Boolean(att.codingSubmissions?.[1]?.solved),
        },
        adminNote: att.adminNote || "",
        codingQuestion1Solved: Boolean(att.codingSubmissions?.[0]?.solved),
        codingQuestion2Solved: Boolean(att.codingSubmissions?.[1]?.solved),
        proctoringStatus: att.proctoring?.status || "COMPLIANT",
        violationsCount: att.proctoring?.violationsCount || 0,
        certificateId: att.certificateId,
        startTime: att.startTime,
        submittedAt: att.submittedAt,
      };
    });

    res.json({
      success: true,
      attempts: formattedAttempts,
      certificates,
      pagination: {
        page,
        limit: limit || totalAttempts,
        totalAttempts,
        totalCertificates,
        hasMore: limit > 0 && (page * limit) < totalAttempts,
      },
      totalAttempts,
      totalCertificates,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// -------------------------------------------------------------
// 11. GET /api/certifications/verify/:certificateId
// Public verification endpoint with fallback resolution for attemptId & demo
// -------------------------------------------------------------
router.get("/verify/:certificateId", async (req, res) => {
  try {
    const rawCertId = (req.params.certificateId || "").trim();
    if (!rawCertId) {
      return res.status(400).json({ valid: false, message: "Certificate ID is required." });
    }

    // Special handler for demo certificate preview
    if (rawCertId.toLowerCase() === "demo") {
      return res.json({
        valid: true,
        certificateId: "MZ-DEMO-2026-VERIFIED",
        attemptId: "demo_attempt_id",
        recipientName: "Mastery Zone Demo Scholar",
        certificationId: "fullstack_cert",
        certificationTitle: "Full-Stack Software Engineering & Algorithms",
        issueDate: new Date(),
        issuingOrganization: "Mastery Zone Academy of Computer Science",
        mcqScore: "20 / 20",
        mcqScorePercentage: 100,
        codingScore: "2/2 Challenges Passed",
        finalGradePercentage: 100,
        status: "VALID",
        verificationUrl: `/verify/demo`,
      });
    }

    const regexCertId = new RegExp(`^${escapeRegex(rawCertId)}$`, "i");

    // 1. Search in IssuedCertificate by certificateId, case-insensitive, or attemptId
    let cert = await IssuedCertificate.findOne({
      $or: [
        { certificateId: rawCertId },
        { certificateId: regexCertId },
        { attemptId: rawCertId },
      ],
    });

    // 2. Fallback: Search in CertificationAttempt if passed
    if (!cert) {
      const attempt = await CertificationAttempt.findOne({
        $or: [
          { certificateId: rawCertId },
          { certificateId: regexCertId },
          { attemptId: rawCertId },
        ],
        status: "PASSED",
      });

      if (attempt) {
        cert = await IssuedCertificate.findOne({ attemptId: attempt.attemptId });

        if (!cert) {
          const uniqueSuffix = Math.random().toString(36).substring(2, 8).toUpperCase();
          const generatedCertId = attempt.certificateId || `MZ-DSA-2026-${uniqueSuffix}`;
          cert = new IssuedCertificate({
            certificateId: generatedCertId,
            attemptId: attempt.attemptId,
            userId: attempt.userId,
            recipientName: attempt.candidateName || "Candidate",
            certificationId: attempt.certId,
            certificationTitle: attempt.certTitle || "Professional Certification",
            issueDate: attempt.submittedAt || new Date(),
            mcqScore: attempt.mcqScore !== undefined ? `${attempt.mcqScore}/20` : "20/20",
            mcqScorePercentage: attempt.mcqScorePercentage || 100,
            codingScore: "2/2 Challenges Passed",
            finalGradePercentage: attempt.finalScorePercentage || 100,
            verificationUrl: `/verify/${generatedCertId}`,
            status: "VALID",
          });
          await cert.save();
          if (!attempt.certificateId) {
            attempt.certificateId = generatedCertId;
            await attempt.save();
            if (attempt.userId) invalidateEtag("certHistory", String(attempt.userId));
          }
        }
      }
    }

    if (!cert) {
      return res.status(404).json({
        valid: false,
        message: "No credential found with this ID. Verification failed.",
      });
    }

    res.json({
      valid: cert.status === "VALID",
      certificateId: cert.certificateId,
      attemptId: cert.attemptId,
      recipientName: cert.recipientName,
      certificationId: cert.certificationId,
      certificationTitle: cert.certificationTitle,
      issueDate: cert.issueDate,
      issuingOrganization: cert.issuingOrganization || "Mastery Zone Academy of Computer Science",
      mcqScore: cert.mcqScore,
      mcqScorePercentage: cert.mcqScorePercentage,
      codingScore: cert.codingScore,
      finalGradePercentage: cert.finalGradePercentage || 100,
      status: cert.status,
      verificationUrl: cert.verificationUrl || `/verify/${cert.certificateId}`,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// -------------------------------------------------------------
// 12. GET /api/certifications/certificate/:certificateId/download (and alias /download/:certificateId)
// Downloads the high-resolution vector PDF certificate
// -------------------------------------------------------------
router.get(["/certificate/:certificateId/download", "/download/:certificateId"], async (req, res) => {
  try {
    const rawCertId = (req.params.certificateId || "").trim();
    if (!rawCertId) {
      return res.status(400).send("Certificate ID is required.");
    }

    // Strict Authentication: Token required via Authorization header or ?token= query parameter
    const authHeader = req.headers["authorization"];
    const rawToken = (authHeader && authHeader.split(" ")[1]) || req.query.token;
    if (!rawToken) {
      return res.status(401).send("Authentication required to download certificate.");
    }

    let decoded;
    try {
      const jwt = require("jsonwebtoken");
      const { getJwtSecret } = require("../config/jwtConfig");
      decoded = jwt.verify(rawToken, getJwtSecret());
    } catch {
      return res.status(401).send("Invalid or expired session token.");
    }

    const currentUserId = String(decoded.userId || decoded.id || decoded._id || "");
    const isAdmin = Boolean(decoded.role === "admin" || decoded.role === "SUPER_ADMIN" || decoded.isMainAdmin);

    const regexCertId = new RegExp(`^${escapeRegex(rawCertId)}$`, "i");

    let cert = await IssuedCertificate.findOne({
      $or: [
        { certificateId: rawCertId },
        { certificateId: regexCertId },
        { attemptId: rawCertId },
      ],
      status: "VALID",
    });

    if (!cert) {
      const attempt = await CertificationAttempt.findOne({
        $or: [
          { certificateId: rawCertId },
          { certificateId: regexCertId },
          { attemptId: rawCertId },
        ],
        status: "PASSED",
      });

      if (attempt) {
        cert = await IssuedCertificate.findOne({ attemptId: attempt.attemptId });
        if (!cert) {
          const uniqueSuffix = Math.random().toString(36).substring(2, 8).toUpperCase();
          const generatedCertId = attempt.certificateId || `MZ-DSA-2026-${uniqueSuffix}`;
          cert = new IssuedCertificate({
            certificateId: generatedCertId,
            attemptId: attempt.attemptId,
            userId: attempt.userId,
            recipientName: attempt.candidateName || "Candidate",
            certificationId: attempt.certId,
            certificationTitle: attempt.certTitle || "Professional Certification",
            issueDate: attempt.submittedAt || new Date(),
            mcqScore: attempt.mcqScore !== undefined ? `${attempt.mcqScore}/20` : "20/20",
            mcqScorePercentage: attempt.mcqScorePercentage || 100,
            codingScore: "2/2 Challenges Passed",
            finalGradePercentage: attempt.finalScorePercentage || 100,
            verificationUrl: `/verify/${generatedCertId}`,
            status: "VALID",
          });
          await cert.save();
        }
      }
    }

    if (!cert) {
      return res.status(404).send("Valid certificate record not found.");
    }

    // Strict Ownership Verification: requester must be certificate owner or administrator
    if (!isAdmin && cert.userId && String(cert.userId) !== currentUserId) {
      return res.status(403).send("Forbidden: You do not have permission to download this certificate.");
    }

    const userScopedDir = cert.userId ? path.join(CERTIFICATES_DIR, String(cert.userId)) : null;
    const userScopedPath = userScopedDir ? path.join(userScopedDir, `${cert.certificateId}.pdf`) : null;
    const flatPath = path.join(CERTIFICATES_DIR, `${cert.certificateId}.pdf`);

    let pdfPath = (userScopedPath && fs.existsSync(userScopedPath))
      ? userScopedPath
      : flatPath;

    // If PDF file does not exist on disk, regenerate it on the fly
    if (!fs.existsSync(pdfPath)) {
      await generateCertificatePDF({
        certificateId: cert.certificateId,
        userId: cert.userId,
        recipientName: cert.recipientName,
        certificationTitle: cert.certificationTitle,
        issueDate: cert.issueDate,
        mcqScore: cert.mcqScore,
        mcqPercentage: cert.mcqScorePercentage,
        codingScore: cert.codingScore,
        verificationUrl: cert.verificationUrl,
      });
      pdfPath = (userScopedPath && fs.existsSync(userScopedPath)) ? userScopedPath : flatPath;
    }

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="MasteryZone_${cert.certificationId || "CERT"}_${cert.certificateId}.pdf"`
    );

    const stream = fs.createReadStream(pdfPath);
    stream.pipe(res);
  } catch (err) {
    console.error("PDF download error:", err);
    res.status(500).send("Error generating certificate download.");
  }
});

// -------------------------------------------------------------
// LEGACY COMPATIBILITY: Enroll & Progress for Fitness, Language, Driving
// -------------------------------------------------------------
router.post("/enroll", authenticateToken, async (req, res) => {
  try {
    const { zone, certId, name, totalModules, isTrial } = req.body;
    const existing = await Certification.findOne({ userId: req.user.userId, certId });
    if (existing) {
      return res.status(400).json({ message: "Already enrolled in this certification" });
    }

    const trialExpiresAt = isTrial ? new Date(Date.now() + 7 * 24 * 60 * 60 * 1000) : null;
    const status = "active";
    const progress = 0;
    const currentModule = 1;

    const newCert = new Certification({
      userId: req.user.userId,
      zone: zone || "CODING",
      certId,
      name,
      totalModules: totalModules || 5,
      isTrial: Boolean(isTrial),
      trialExpiresAt,
      status: "active",
      progress: 0,
      currentModule: 1,
    });

    await newCert.save();
    res.status(201).json({ message: "Successfully enrolled", certification: newCert });
  } catch (err) {
    res.status(500).json({ message: "Server Error", error: err.message });
  }
});

router.put("/progress", authenticateToken, async (req, res) => {
  try {
    const { certId } = req.body;
    const cert = await Certification.findOne({ userId: req.user.userId, certId });
    if (!cert) return res.status(404).json({ message: "Certification not found" });

    cert.currentModule = Math.min(cert.currentModule + 1, cert.totalModules);
    cert.progress = Math.min(Math.round((cert.currentModule / cert.totalModules) * 90), 90);
    // Completion status is strictly guarded and awarded ONLY upon passing the proctored certification exam with cutoff met
    cert.status = "active";
    await cert.save();

    res.json({ message: "Progress updated", certification: cert });
  } catch (err) {
    res.status(500).json({ message: "Server Error", error: err.message });
  }
});

// -------------------------------------------------------------
// 12. POST /api/certifications/reset-all
// Authoritative Admin Reset: Wipes all attempts, certificates, and generated files
// -------------------------------------------------------------
router.post("/reset-all", authenticateToken, async (req, res) => {
  try {
    const userId = req.user.userId || req.user.id;
    const user = await User.findById(userId).lean();
    const mainAdminEmail = (process.env.MAIN_ADMIN_EMAIL || process.env.ADMIN_EMAIL || "").toLowerCase().trim();
    const isAdmin = user && (user.role === "admin" || user.role === "SUPER_ADMIN" || user.isMainAdmin === true || (mainAdminEmail && (user.email || "").toLowerCase().trim() === mainAdminEmail));
    if (!isAdmin) {
      return res.status(403).json({ error: "Only platform administrators can perform a global certifications reset." });
    }

    const [delAttempts, delIssued, delCerts, delProgress] = await Promise.all([
      CertificationAttempt.deleteMany({}),
      IssuedCertificate.deleteMany({}),
      Certification.deleteMany({}),
      Progress.deleteMany({
        $or: [
          { task: { $regex: /Credential|Certification/i } },
          { moduleName: "Credential Assessment" }
        ]
      }),
    ]);

    // Clean generated PDF certificate files from CERTIFICATES_DIR
    let deletedFiles = 0;
    if (fs.existsSync(CERTIFICATES_DIR)) {
      const entries = fs.readdirSync(CERTIFICATES_DIR, { withFileTypes: true });
      for (const ent of entries) {
        const fullPath = path.join(CERTIFICATES_DIR, ent.name);
        if (ent.isFile() && ent.name.endsWith(".pdf")) {
          try {
            fs.unlinkSync(fullPath);
            deletedFiles++;
          } catch {}
        } else if (ent.isDirectory()) {
          try {
            const subEntries = fs.readdirSync(fullPath);
            for (const sub of subEntries) {
              if (sub.endsWith(".pdf")) {
                try {
                  fs.unlinkSync(path.join(fullPath, sub));
                  deletedFiles++;
                } catch {}
              }
            }
            if (fs.readdirSync(fullPath).length === 0) {
              fs.rmdirSync(fullPath);
            }
          } catch {}
        }
      }
    }

    res.json({
      success: true,
      message: "Successfully reset all certification records, attempts, issued certificates, and storage files across all accounts.",
      deleted: {
        attempts: delAttempts.deletedCount,
        issuedCertificates: delIssued.deletedCount,
        certifications: delCerts.deletedCount,
        progressRecords: delProgress.deletedCount,
        pdfFiles: deletedFiles,
      },
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.calculateCertificationVerdict = calculateCertificationVerdict;
router.parseAndValidatePdfStructure = parseAndValidatePdfStructure;
router.buildCertificationReportPayload = buildCertificationReportPayload;

module.exports = router;
module.exports.buildCertificationReportPayload = buildCertificationReportPayload;
