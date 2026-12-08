const assert = require("assert");
const path = require("path");
const { pathToFileURL } = require("url");
const http = require("http");
const express = require("express");
const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");

require("dotenv").config({ path: path.join(__dirname, "../.env") });

async function runClientEngineUnitTests() {
  console.log("\n--- Part 1: Client Navigation & Proctoring Engine Unit Tests ---");
  const modUrl = pathToFileURL(
    path.join(__dirname, "../../client/src/utils/proctoringRecorder.js")
  ).href;
  const engine = await import(modUrl);

  // 1. Dynamic bounded question navigation (no hardcoded 21 limit)
  assert.strictEqual(engine.resolveNextQuestionIndex(0, -1, 22), 0, "Should clamp below 0");
  assert.strictEqual(engine.resolveNextQuestionIndex(21, 22, 22), 21, "Should clamp at maxIndex 21 for 22 Qs");
  assert.strictEqual(engine.resolveNextQuestionIndex(21, (c) => c + 1, 30), 22, "Should advance past 21 when total=30");
  assert.strictEqual(engine.resolveNextQuestionIndex(9, 10, 10), 9, "Should clamp at 9 when total=10");
  assert.strictEqual(engine.resolveNextQuestionIndex(19, 20, 22), 20, "Should transition MCQ -> Coding Q21");
  assert.strictEqual(engine.resolveNextQuestionIndex(20, (c) => c - 1, 22), 19, "Should transition Coding Q21 -> MCQ Q20");

  // 2. Cross-OS keyboard ArrowLeft / ArrowRight filtering
  assert.strictEqual(
    engine.getQuestionArrowDirection({ key: "ArrowRight", code: "ArrowRight", target: { tagName: "DIV" } }),
    1
  );
  assert.strictEqual(
    engine.getQuestionArrowDirection({ key: "ArrowLeft", code: "ArrowLeft", target: { tagName: "BODY" } }),
    -1
  );
  assert.strictEqual(
    engine.getQuestionArrowDirection({ keyCode: 39, target: { tagName: "BUTTON" } }),
    1,
    "Should support keyCode fallback"
  );
  assert.strictEqual(
    engine.getQuestionArrowDirection({ key: "ArrowRight", metaKey: true, target: { tagName: "DIV" } }),
    0,
    "Should ignore Cmd+Arrow"
  );
  assert.strictEqual(
    engine.getQuestionArrowDirection({ key: "ArrowLeft", ctrlKey: true, target: { tagName: "DIV" } }),
    0,
    "Should ignore Ctrl+Arrow"
  );
  assert.strictEqual(
    engine.getQuestionArrowDirection({
      key: "ArrowRight",
      target: { tagName: "INPUT", type: "text" },
    }),
    0,
    "Should ignore text input"
  );
  assert.strictEqual(
    engine.getQuestionArrowDirection({
      key: "ArrowLeft",
      target: { tagName: "TEXTAREA" },
    }),
    0,
    "Should ignore textarea"
  );
  assert.strictEqual(
    engine.getQuestionArrowDirection({
      key: "ArrowRight",
      target: { tagName: "DIV", closest: (sel) => (sel === ".monaco-editor" ? {} : null) },
    }),
    0,
    "Should ignore Monaco editor"
  );
  assert.strictEqual(
    engine.getQuestionArrowDirection({
      key: "ArrowRight",
      target: { tagName: "INPUT", type: "radio" },
    }),
    1,
    "Should allow ArrowRight on radio button"
  );

  // 3. Global interruption-cycle deduplication & restoration
  const mgr = engine.createProctoringIncidentManager();
  const tab1 = mgr.beginIncident("TAB_FOCUS");
  assert.strictEqual(tab1.isNew, true);
  assert.strictEqual(mgr.isCycleActive(), true);

  const tab1Dup = mgr.beginIncident("TAB_FOCUS");
  assert.strictEqual(tab1Dup.isNew, false, "Continuous disruption must deduplicate");
  assert.strictEqual(tab1Dup.incidentId, tab1.incidentId);

  const fsDuringSameCycle = mgr.beginIncident("FULLSCREEN");
  assert.strictEqual(fsDuringSameCycle.isNew, false, "Related event in same interruption cycle must collapse into one incident");
  assert.strictEqual(fsDuringSameCycle.incidentId, tab1.incidentId);

  const camDuringSameCycle = mgr.beginIncident("CAMERA");
  assert.strictEqual(camDuringSameCycle.isNew, false, "Camera event in same interruption cycle must not deduct another chance");
  assert.strictEqual(camDuringSameCycle.incidentId, tab1.incidentId);

  // Only Verify Terminal recovery (clearAll) ends the interruption cycle
  mgr.clearAll();
  assert.strictEqual(mgr.isCycleActive(), false);
  const nextIndependent = mgr.beginIncident("TAB_FOCUS");
  assert.strictEqual(nextIndependent.isNew, true, "After recovery, a new independent interruption must issue a new incidentId");
  assert.notStrictEqual(nextIndependent.incidentId, tab1.incidentId);

  // 3b. Shared Verify Terminal controller rejects missing permissions and succeeds when all 4 are healthy
  const healthyVideo = { active: true, getVideoTracks: () => [{ readyState: "live", enabled: true }] };
  const healthyAudio = { active: true, getAudioTracks: () => [{ readyState: "live", enabled: true }] };
  const missingResult = await engine.verifyAndRestoreProctoringTerminal({
    cameraStream: healthyVideo,
    micStream: healthyAudio,
    screenStream: null,
    doc: { fullscreenElement: {} },
  });
  assert.strictEqual(missingResult.ok, false, "Cannot resume when screen share is missing");
  assert.ok(missingResult.missing.includes("Screen Sharing"));

  const okResult = await engine.verifyAndRestoreProctoringTerminal({
    cameraStream: healthyVideo,
    micStream: healthyAudio,
    screenStream: healthyVideo,
    doc: { fullscreenElement: {} },
  });
  assert.strictEqual(okResult.ok, true, "Should pass when all 4 checks are healthy");
  assert.strictEqual(okResult.missing.length, 0);

  // 4. Media stream health & fullscreen checks
  assert.strictEqual(engine.inspectMediaTrackHealth(null, "video").live, false);
  assert.strictEqual(
    engine.inspectMediaTrackHealth(
      { active: true, getVideoTracks: () => [{ readyState: "live", enabled: true, muted: true }] },
      "video"
    ).live,
    true,
    "Temporary mute should still report live readyState"
  );
  assert.strictEqual(
    engine.inspectMediaTrackHealth(
      { active: true, getVideoTracks: () => [{ readyState: "ended", enabled: true }] },
      "video"
    ).live,
    false
  );
  assert.strictEqual(
    engine.inspectMediaTrackHealth(
      { active: true, getAudioTracks: () => [{ readyState: "live", enabled: false }] },
      "audio"
    ).healthy,
    false,
    "Disabled audio track must not report healthy"
  );
  assert.strictEqual(
    engine.inspectMediaTrackHealth(
      { active: true, getAudioTracks: () => [{ readyState: "live", enabled: true }] },
      "audio"
    ).healthy,
    true
  );
  assert.strictEqual(engine.isFullscreenActive({ webkitFullscreenElement: {} }), true);
  assert.strictEqual(engine.isFullscreenActive({}), false);

  console.log("✅ Part 1 passed: all client navigation & proctoring engine unit checks succeeded.");
}

async function requestJson(baseUrl, method, urlPath, token, body = null, headers = {}) {
  const res = await fetch(`${baseUrl}${urlPath}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

function createInMemoryCollectionHarness() {
  const attempts = [];
  const users = [];
  const certs = [];

  const matchesQuery = (doc, query = {}) => {
    for (const [k, v] of Object.entries(query)) {
      if (k === "$or") {
        if (!v.some((sub) => matchesQuery(doc, sub))) return false;
        continue;
      }
      const parts = k.split(".");
      let cur = doc;
      for (const p of parts) cur = cur ? cur[p] : undefined;

      if (v && typeof v === "object" && !Array.isArray(v) && !(v instanceof Date) && !(v instanceof mongoose.Types.ObjectId)) {
        if ("$ne" in v) {
          if (Array.isArray(cur) ? cur.includes(v.$ne) : cur === v.$ne) return false;
        }
        if ("$in" in v) {
          if (!v.$in.includes(cur)) return false;
        }
        if ("$lt" in v) {
          if (cur === null || cur === undefined || new Date(cur) >= new Date(v.$lt)) return false;
        }
      } else if (String(cur) !== String(v)) {
        return false;
      }
    }
    return true;
  };

  const setNested = (obj, dotPath, val) => {
    const parts = dotPath.split(".");
    let cur = obj;
    for (let i = 0; i < parts.length - 1; i++) {
      if (!cur[parts[i]] || typeof cur[parts[i]] !== "object") cur[parts[i]] = {};
      cur = cur[parts[i]];
    }
    cur[parts[parts.length - 1]] = val;
  };

  const getNested = (obj, dotPath) => {
    return dotPath.split(".").reduce((acc, p) => (acc ? acc[p] : undefined), obj);
  };

  const wrapDoc = (collection, raw) => {
    if (!raw) return null;
    raw.markModified = () => {};
    raw.save = async () => {
      const idx = collection.findIndex((d) => String(d._id) === String(raw._id));
      if (idx >= 0) collection[idx] = raw;
      else collection.push(raw);
      return raw;
    };
    raw.toObject = () => ({ ...raw });
    return raw;
  };

  const makeQuery = (resultPromise) => {
    const q = {
      lean: () => resultPromise.then((r) => (Array.isArray(r) ? r.map((x) => ({ ...x })) : r ? { ...r } : null)),
      select: () => q,
      sort: () => q,
      limit: () => q,
      then: (res, rej) => resultPromise.then(res, rej),
    };
    return q;
  };

  return { attempts, users, certs, matchesQuery, setNested, getNested, wrapDoc, makeQuery };
}

function installInMemoryMongooseModels(User, CertificationAttempt, IssuedCertificate, Certification, Progress) {
  mongoose.set("bufferCommands", false);
  const h = createInMemoryCollectionHarness();

  const wireModel = (Model, col) => {
    Model.countDocuments = async (query = {}) => col.filter((d) => h.matchesQuery(d, query)).length;
    Model.findOne = (query) =>
      h.makeQuery(Promise.resolve(h.wrapDoc(col, col.find((d) => h.matchesQuery(d, query)) || null)));
    Model.find = (query) =>
      h.makeQuery(Promise.resolve(col.filter((d) => h.matchesQuery(d, query)).map((d) => h.wrapDoc(col, d))));
    Model.findById = (id) =>
      h.makeQuery(Promise.resolve(h.wrapDoc(col, col.find((d) => String(d._id) === String(id)) || null)));
    Model.create = async (data) => {
      const doc = h.wrapDoc(col, { _id: new mongoose.Types.ObjectId(), ...structuredClone(data) });
      col.push(doc);
      return doc;
    };
    Model.deleteMany = async (query) => {
      for (let i = col.length - 1; i >= 0; i--) {
        if (h.matchesQuery(col[i], query)) col.splice(i, 1);
      }
      return { deletedCount: 1 };
    };
    Model.deleteOne = async (query) => {
      const idx = col.findIndex((d) => h.matchesQuery(d, query));
      if (idx >= 0) col.splice(idx, 1);
      return { deletedCount: idx >= 0 ? 1 : 0 };
    };
    Model.updateOne = async (query, update) => {
      const doc = col.find((d) => h.matchesQuery(d, query));
      if (!doc) return { modifiedCount: 0 };
      if (update.$set) {
        Object.entries(update.$set).forEach(([k, v]) => h.setNested(doc, k, v));
      }
      return { modifiedCount: 1 };
    };
    Model.updateMany = async (query, update) => {
      let count = 0;
      for (const doc of col) {
        if (h.matchesQuery(doc, query)) {
          if (update.$set) {
            Object.entries(update.$set).forEach(([k, v]) => h.setNested(doc, k, v));
          }
          count++;
        }
      }
      return { modifiedCount: count };
    };
    Model.findOneAndUpdate = async (query, update, opts = {}) => {
      let doc = col.find((d) => h.matchesQuery(d, query));
      if (!doc && opts.upsert) {
        doc = h.wrapDoc(col, { _id: new mongoose.Types.ObjectId(), ...query });
        col.push(doc);
      }
      if (!doc) return null;
      if (update.$set) {
        Object.entries(update.$set).forEach(([k, v]) => h.setNested(doc, k, v));
      }
      if (update.$inc) {
        Object.entries(update.$inc).forEach(([k, v]) => {
          const cur = Number(h.getNested(doc, k) || 0);
          h.setNested(doc, k, cur + Number(v));
        });
      }
      if (update.$push) {
        Object.entries(update.$push).forEach(([k, v]) => {
          const cur = h.getNested(doc, k);
          const arr = Array.isArray(cur) ? cur : [];
          arr.push(v);
          h.setNested(doc, k, arr);
        });
      }
      return h.wrapDoc(col, doc);
    };
  };

  wireModel(User, h.users);
  wireModel(CertificationAttempt, h.attempts);
  wireModel(IssuedCertificate, h.certs);
  wireModel(Certification, []);
  wireModel(Progress, []);

  // Patch save() on CertificationAttempt instances constructed with `new CertificationAttempt(...)`
  const origSave = CertificationAttempt.prototype.save;
  CertificationAttempt.prototype.save = async function () {
    const plain = typeof this.toObject === "function" ? this.toObject() : { ...this };
    if (!plain._id) plain._id = new mongoose.Types.ObjectId();
    const idx = h.attempts.findIndex((d) => d.attemptId === plain.attemptId);
    if (idx >= 0) h.attempts[idx] = h.wrapDoc(h.attempts, plain);
    else h.attempts.push(h.wrapDoc(h.attempts, plain));
    return this;
  };
  return () => {
    CertificationAttempt.prototype.save = origSave;
  };
}

async function runBackendProctoringIntegrationTests() {
  console.log("\n--- Part 2: Backend Proctoring & Auto-Submit Integration Tests ---");
  const mongoUri = process.env.TEST_MONGODB_URI || process.env.MONGODB_URI;
  let usingInMemoryFallback = false;

  if (mongoUri) {
    try {
      await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 3000 });
    } catch (connErr) {
      console.warn(`⚠️ MongoDB unavailable (${connErr.message}); switching Part 2 to in-memory Mongoose model harness.`);
      usingInMemoryFallback = true;
    }
  } else {
    usingInMemoryFallback = true;
  }

  const User = require("../models/User");
  const CertificationAttempt = require("../models/CertificationAttempt");
  const IssuedCertificate = require("../models/IssuedCertificate");
  const Certification = require("../models/CertificationSchema");
  const Progress = require("../models/ProgressSchema");
  let restoreModels = null;
  if (usingInMemoryFallback) {
    restoreModels = installInMemoryMongooseModels(
      User,
      CertificationAttempt,
      IssuedCertificate,
      Certification,
      Progress
    );
  }
  const certificationRoutes = require("../routes/certificationRoutes");

  const app = express();
  app.use(express.json({ limit: "2mb" }));
  const emittedEvents = [];
  app.set("io", {
    emit: (event, payload) => emittedEvents.push({ event, payload }),
  });
  app.use("/api/certifications", certificationRoutes);

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  const testEmail = `test_proctor_${Date.now()}@masteryzone.test`;
  const testUser = await User.create({
    fullName: "Proctor Test Candidate",
    username: `proctor_user_${Date.now()}`,
    email: testEmail,
    password: "TestPassword123!",
    role: "user",
  });

  const jwtSecret = process.env.JWT_SECRET || "default_secret_key_for_dev";
  const token = jwt.sign(
    { id: testUser._id, userId: testUser._id, email: testEmail, role: "user" },
    jwtSecret,
    { expiresIn: "1h" }
  );

  const createdAttemptIds = [];

  try {
    // 1. Start attempt & verify session token
    const startRes = await requestJson(baseUrl, "POST", "/api/certifications/attempt/start", token, {
      certId: "dsa-mastery",
      certTitle: "DSA Mastery Certification",
      forceNew: true,
      clientSessionToken: "tab_test_token_1",
    });
    assert.ok(startRes.status === 200 || startRes.status === 201, `Start failed: ${JSON.stringify(startRes.data)}`);
    const attemptId = startRes.data.attemptId;
    createdAttemptIds.push(attemptId);
    const sessionToken = startRes.data.sessionToken;
    const sessionHeaders = { "x-exam-session-token": sessionToken };

    // 2. Heartbeat saves question position, remaining time & MCQ answers
    const storedAttempt = await CertificationAttempt.findOne({ attemptId }).lean();
    const firstMcq = storedAttempt.selectedMcqs[0];
    const firstMcqId = String(firstMcq.id);
    const hbRes = await requestJson(
      baseUrl,
      "POST",
      `/api/certifications/attempt/${attemptId}/heartbeat`,
      token,
      {
        sessionToken,
        currentQuestionIndex: 14,
        remainingSeconds: 4123,
        mcqAnswers: { [firstMcqId]: firstMcq.correctAnswer },
      },
      sessionHeaders
    );
    assert.strictEqual(hbRes.status, 200);
    assert.strictEqual(hbRes.data.success, true);

    const getRes = await requestJson(
      baseUrl,
      "GET",
      `/api/certifications/attempt/${attemptId}`,
      token
    );
    assert.strictEqual(getRes.status, 200);
    assert.strictEqual(getRes.data.lastQuestionIndex, 14);
    assert.strictEqual(getRes.data.chancesRemaining, 5);

    // 3. Rapid back-to-back distinct incidents (< 5s apart) MUST ALL COUNT (no global 5s cooldown)
    const p1 = await requestJson(
      baseUrl,
      "POST",
      `/api/certifications/attempt/${attemptId}/proctoring-event`,
      token,
      { type: "CAMERA_DISCONNECTED", details: "Camera unplugged", incidentId: "inc_cam_1", sessionToken },
      sessionHeaders
    );
    assert.strictEqual(p1.status, 200);
    assert.strictEqual(p1.data.violationsCount, 1);
    assert.strictEqual(p1.data.chancesRemaining, 4);

    const p2 = await requestJson(
      baseUrl,
      "POST",
      `/api/certifications/attempt/${attemptId}/proctoring-event`,
      token,
      { type: "FULLSCREEN_EXIT", details: "Esc pressed", incidentId: "inc_fs_1", sessionToken },
      sessionHeaders
    );
    assert.strictEqual(p2.status, 200);
    assert.strictEqual(p2.data.violationsCount, 2, "Second interruption <5s later must not be suppressed");
    assert.strictEqual(p2.data.chancesRemaining, 3);

    // 4. Duplicate incidentId MUST be deduplicated
    const p2Dup = await requestJson(
      baseUrl,
      "POST",
      `/api/certifications/attempt/${attemptId}/proctoring-event`,
      token,
      { type: "FULLSCREEN_EXIT", details: "Esc poll", incidentId: "inc_fs_1", sessionToken },
      sessionHeaders
    );
    assert.strictEqual(p2Dup.status, 200);
    assert.strictEqual(p2Dup.data.duplicateIgnored, true);
    assert.strictEqual(p2Dup.data.violationsCount, 2);

    // 5. Strike 3 & 4
    const p3 = await requestJson(
      baseUrl,
      "POST",
      `/api/certifications/attempt/${attemptId}/proctoring-event`,
      token,
      { type: "MIC_DISCONNECTED", details: "Mic lost", incidentId: "inc_mic_1", sessionToken },
      sessionHeaders
    );
    assert.strictEqual(p3.data.violationsCount, 3);

    const p4 = await requestJson(
      baseUrl,
      "POST",
      `/api/certifications/attempt/${attemptId}/proctoring-event`,
      token,
      { type: "TAB_SWITCH", details: "Tab switched", incidentId: "inc_tab_1", sessionToken },
      sessionHeaders
    );
    assert.strictEqual(p4.data.violationsCount, 4);
    assert.strictEqual(p4.data.chancesRemaining, 1);
    assert.strictEqual(p4.data.autoSubmitted, false);

    // 6. Concurrent 5th interruption must auto-submit & grade atomically once
    const [p5a, p5b] = await Promise.all([
      requestJson(
        baseUrl,
        "POST",
        `/api/certifications/attempt/${attemptId}/proctoring-event`,
        token,
        { type: "PAGE_RELOAD", details: "Reload detected", incidentId: "inc_reload_1", sessionToken },
        sessionHeaders
      ),
      requestJson(
        baseUrl,
        "POST",
        `/api/certifications/attempt/${attemptId}/proctoring-event`,
        token,
        { type: "SCREEN_SHARE_STOPPED", details: "Screen stopped", incidentId: "inc_screen_1", sessionToken },
        sessionHeaders
      ),
    ]);

    assert.strictEqual(p5a.status, 200);
    assert.strictEqual(p5b.status, 200);
    assert.ok(p5a.data.autoSubmitted || p5b.data.autoSubmitted, "5th interruption must trigger auto-submit");

    const updatedAttempt = await CertificationAttempt.findOne({ attemptId }).lean();
    assert.strictEqual(updatedAttempt.status, "FAILED", "5-violation attempt must be finalized as FAILED");
    assert.strictEqual(updatedAttempt.autoSubmissionReason, "MAX_INTERRUPTION_LIMIT_REACHED");
    assert.strictEqual(updatedAttempt.finalizationLock, false, "Lock must be released after completion");
    assert.strictEqual(updatedAttempt.mcqScore, 1, "Saved MCQ answer must be graded on auto-submit");
    assert.ok(
      emittedEvents.some((e) => e.event === "CERTIFICATION_AUTO_SUBMITTED" && e.payload.attemptId === attemptId),
      "Should emit CERTIFICATION_AUTO_SUBMITTED socket event"
    );

    // 7. Re-finalizing must be idempotent and never trust client violationsCount
    const refinalize = await requestJson(
      baseUrl,
      "POST",
      `/api/certifications/attempt/${attemptId}/finalize`,
      token,
      { violationsCount: 0, sessionToken },
      sessionHeaders
    );
    assert.strictEqual(refinalize.status, 200);
    assert.strictEqual(refinalize.data.alreadyFinalized, true);
    assert.strictEqual(refinalize.data.finalVerdict, "FAILED");
    assert.strictEqual(refinalize.data.proctoringPassed, false);

    // 8. Exited / abandoned attempt must never reopen automatically or accept events
    const exitCertId = "python_cert";
    const startExitRes = await requestJson(baseUrl, "POST", "/api/certifications/attempt/start", token, {
      certId: exitCertId,
      certTitle: "Python Certified Professional",
      candidateName: "Test Candidate",
      forceNewAttempt: true,
    });
    assert.strictEqual(startExitRes.status, 201);
    const exitAttemptId = startExitRes.data.attemptId;
    const exitSessionToken = startExitRes.data.sessionToken;
    createdAttemptIds.push(exitAttemptId);

    const abandonRes = await requestJson(
      baseUrl,
      "POST",
      `/api/certifications/attempt/${exitAttemptId}/abandon`,
      token,
      { reason: "CANDIDATE_EXITED" }
    );
    assert.strictEqual(abandonRes.status, 200);
    assert.strictEqual(abandonRes.data.status, "ABANDONED");

    const checkAfterExit = await requestJson(
      baseUrl,
      "GET",
      `/api/certifications/check/${exitCertId}`,
      token
    );
    assert.strictEqual(checkAfterExit.status, 200);
    assert.strictEqual(checkAfterExit.data.hasActiveAttempt, false, "Abandoned attempt must not report hasActiveAttempt");

    const eventOnAbandoned = await requestJson(
      baseUrl,
      "POST",
      `/api/certifications/attempt/${exitAttemptId}/proctoring-event`,
      token,
      { type: "TAB_SWITCH", incidentId: "inc_after_exit", sessionToken: exitSessionToken },
      { "x-exam-session-token": exitSessionToken }
    );
    assert.ok(
      eventOnAbandoned.status === 404 || eventOnAbandoned.status === 409 || eventOnAbandoned.data.alreadyFinalized,
      "Abandoned attempt must reject proctoring events"
    );

    // 9. Certification report must sync marks, overall percentage, and attempted counts with real-time attempt data
    const reportAttemptId = `cert_att_report_sync_${Date.now()}`;
    createdAttemptIds.push(reportAttemptId);
    const reportMcqs = Array.from({ length: 20 }, (_, i) => ({
      id: `q_${i + 1}`,
      question: `Question ${i + 1}`,
      options: ["A", "B", "C", "D"],
      correctAnswer: 0,
    }));
    const reportMcqAnswers = {};
    reportMcqs.forEach((m, i) => {
      reportMcqAnswers[m.id] = i < 19 ? 0 : 1; // 19 correct, 1 wrong
    });
    await CertificationAttempt.create({
      attemptId: reportAttemptId,
      userId: testUser._id,
      certId: "python_cert",
      certTitle: "Python Certified Professional",
      candidateName: "Test Candidate",
      candidateEmail: testEmail,
      attemptNumber: 1,
      status: "FAILED",
      finalVerdict: "FAILED",
      selectedMcqs: reportMcqs,
      mcqAnswers: reportMcqAnswers,
      mcqScore: 19,
      selectedCodingQuestions: [
        { questionId: "cq_1", title: "Coding 1", difficulty: "Easy" },
        { questionId: "cq_2", title: "Coding 2", difficulty: "Medium" },
      ],
      codingSubmissions: [
        { questionId: "cq_1", code: "", passedTests: 0, totalTests: 10, solved: false, submittedAt: new Date() },
        { questionId: "cq_2", code: "", passedTests: 0, totalTests: 10, solved: false, submittedAt: new Date() },
      ],
      score: 19,
      percentage: 48,
      totalMarksObtained: 0,
      finalScorePercentage: 48,
      submittedAt: new Date(),
    });

    const reportRes = await requestJson(
      baseUrl,
      "GET",
      `/api/certifications/attempt/${reportAttemptId}/report`,
      token
    );
    assert.strictEqual(reportRes.status, 200);
    const rep = reportRes.data.report;
    assert.strictEqual(rep.scorecard.marksObtained, 19, "Marks obtained must be 19/40, never 8/40");
    assert.strictEqual(rep.scorecard.totalMarks, 40, "Total marks must be 40");
    assert.strictEqual(rep.scorecard.overallPercentage, 48, "Overall percentage must be 48%");
    assert.strictEqual(rep.scorecard.questionsAttempted, 20, "Unanswered coding questions must not inflate attempted count");
    assert.strictEqual(rep.scorecard.questionsUnanswered, 2, "2 unanswered coding questions must be counted as unanswered");
    assert.strictEqual(rep.questions[0].status, "unanswered");
    assert.strictEqual(rep.questions[1].status, "unanswered");
    assert.strictEqual(rep.performance.marksObtained, 19);
    assert.strictEqual(rep.performance.mcqScore, 19);

    // 10. Combined MCQ + Coding marks clearing 80% cutoff (32/40) must pass & issue certificate
    const passAttemptId = `cert_att_pass_cutoff_${Date.now()}`;
    createdAttemptIds.push(passAttemptId);
    const passMcqs = Array.from({ length: 20 }, (_, i) => ({
      id: `pm_${i + 1}`,
      question: `Pass Question ${i + 1}`,
      options: ["A", "B", "C", "D"],
      correctAnswer: 0,
    }));
    const passMcqAnswers = {};
    passMcqs.forEach((m, i) => {
      passMcqAnswers[m.id] = i < 19 ? 0 : 1; // 19/20 MCQ
    });
    const echoTests = Array.from({ length: 10 }, (_, i) => ({
      input: String(i + 1),
      expectedOutput: String(i + 1),
      isHidden: i >= 3,
    }));
    const partialTests = Array.from({ length: 10 }, (_, i) => ({
      input: String(i + 1),
      expectedOutput: i < 3 ? String(i + 1) : String(i + 100),
      isHidden: i >= 3,
    }));
    await CertificationAttempt.create({
      attemptId: passAttemptId,
      userId: testUser._id,
      certId: "python_cert",
      certTitle: "Python Certified Professional",
      candidateName: "Test Candidate",
      candidateEmail: testEmail,
      attemptNumber: 2,
      status: "IN_PROGRESS",
      selectedMcqs: passMcqs,
      mcqAnswers: passMcqAnswers,
      selectedCodingQuestions: [
        { questionId: "pcq_1", title: "Echo 1", difficulty: "Easy", publicTests: echoTests.slice(0, 3), hiddenTests: echoTests.slice(3) },
        { questionId: "pcq_2", title: "Echo 2", difficulty: "Medium", publicTests: partialTests.slice(0, 3), hiddenTests: partialTests.slice(3) },
      ],
      codingSubmissions: [
        { questionId: "pcq_1", code: "", language: "python", passedTests: 0, totalTests: 10, solved: false },
        { questionId: "pcq_2", code: "", language: "python", passedTests: 0, totalTests: 10, solved: false },
      ],
      activeSessionToken: "pass_tok_1",
      startTime: new Date(),
    });

    const passFinalizeRes = await requestJson(
      baseUrl,
      "POST",
      `/api/certifications/attempt/${passAttemptId}/finalize`,
      token,
      {
        mcqAnswers: passMcqAnswers,
        codingSubmissions: [
          { questionId: "pcq_1", code: "print(input().strip())", language: "python" },
          { questionId: "pcq_2", code: "print(input().strip())", language: "python" },
        ],
        sessionToken: "pass_tok_1",
      },
      { "x-exam-session-token": "pass_tok_1" }
    );
    assert.strictEqual(passFinalizeRes.status, 200);
    assert.strictEqual(
      passFinalizeRes.data.finalVerdict,
      "PASSED",
      `32/40 (80%) combined must pass (got: ${JSON.stringify({
        finalVerdict: passFinalizeRes.data.finalVerdict,
        score: passFinalizeRes.data.score,
        percentage: passFinalizeRes.data.percentage,
        mcqScore: passFinalizeRes.data.mcqScore,
        passedCodingTests: passFinalizeRes.data.passedCodingTests,
        proctoringPassed: passFinalizeRes.data.proctoringPassed,
      })})`
    );
    assert.strictEqual(passFinalizeRes.data.score, 32, "Combined score must include coding tests (19+13=32)");
    assert.strictEqual(passFinalizeRes.data.percentage, 80);
    assert.ok(passFinalizeRes.data.certificate && passFinalizeRes.data.certificate.certificateId, "Certificate must be generated on 80% cutoff");

    const passReportRes = await requestJson(
      baseUrl,
      "GET",
      `/api/certifications/attempt/${passAttemptId}/report`,
      token
    );
    assert.strictEqual(passReportRes.status, 200);
    const passRep = passReportRes.data.report;
    assert.strictEqual(passRep.scorecard.marksObtained, 32);
    assert.strictEqual(passRep.scorecard.overallPercentage, 80);
    assert.strictEqual(passRep.scorecard.totalPassedTests, 13);
    assert.strictEqual(passRep.questions[0].status, "passed");
    assert.strictEqual(passRep.questions[0].passedTests, 10);
    assert.strictEqual(passRep.questions[1].status, "partial");
    assert.strictEqual(passRep.questions[1].passedTests, 3);

    console.log("✅ Part 2 passed: all backend incident-dedup, concurrency, auto-submit, abandon, and grading checks succeeded.");
  } finally {
    await CertificationAttempt.deleteMany({ attemptId: { $in: createdAttemptIds } }).catch(() => {});
    await IssuedCertificate.deleteMany({ attemptId: { $in: createdAttemptIds } }).catch(() => {});
    await User.deleteOne({ _id: testUser._id }).catch(() => {});
    server.close();
    await mongoose.disconnect().catch(() => {});
  }
}

(async () => {
  await runClientEngineUnitTests();
  await runBackendProctoringIntegrationTests();
  console.log("\n🎉 ALL CERTIFICATION PROCTORING & NAVIGATION REGRESSION TESTS PASSED!\n");
  process.exit(0);
})().catch((err) => {
  console.error("\n❌ TEST SUITE FAILED:", err);
  process.exit(1);
});
