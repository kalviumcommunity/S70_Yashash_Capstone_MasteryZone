/**
 * Mastery Zone — Multiplayer Meeting, Knock Approval, Screen Share & Activity Sync Verification
 *
 * Uses an isolated in-memory Mongoose backing store so it runs deterministically
 * against the REAL Express HTTP routes (`routes/meetingRoutes.js`) and REAL Socket.IO
 * handlers (`server.js`) with zero external database dependency.
 */

const assert = require("assert");
const path = require("path");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const ioClient = require("socket.io-client");

process.env.NODE_ENV = "test";
process.env.TEST_MONGODB_URI = "mongodb://127.0.0.1:27017/masteryzone_e2e_inmemory";
require("dotenv").config({ path: path.join(__dirname, "../.env") });

// --- Lightweight In-Memory Mongoose Harness (must run before requiring ../server) ---
mongoose.connect = async () => mongoose;
mongoose.connection.once = () => mongoose.connection;
mongoose.connection.on = () => mongoose.connection;
mongoose.connection.db = {
  collection: () => ({
    createIndex: async () => ({}),
    indexes: async () => [],
    insertOne: async (doc) => ({ insertedId: doc._id }),
    updateOne: async () => ({ matchedCount: 1, modifiedCount: 1 }),
    findOne: async () => null,
  }),
};
Object.defineProperty(mongoose.connection, "readyState", { get: () => 1, configurable: true });

const collections = new Map();
function getCollection(name) {
  if (!collections.has(name)) collections.set(name, []);
  return collections.get(name);
}

function matchesQuery(doc, query = {}) {
  for (const [k, v] of Object.entries(query)) {
    if (k === "$or" && Array.isArray(v)) {
      if (!v.some((sub) => matchesQuery(doc, sub))) return false;
      continue;
    }
    if (k === "$in" && Array.isArray(v)) {
      if (!v.some((x) => String(x) === String(doc))) return false;
      continue;
    }
    // Support dot notation e.g. "participants.socketId"
    const parts = k.split(".");
    if (parts[0] === "participants" && parts.length === 2 && Array.isArray(doc.participants)) {
      if (!doc.participants.some((p) => String(p?.[parts[1]]) === String(v))) return false;
      continue;
    }
    const val = parts.reduce((acc, p) => (acc == null ? undefined : acc[p]), doc);
    if (v && typeof v === "object" && v.$in) {
      if (!v.$in.some((x) => String(x) === String(val))) return false;
    } else if (String(val) !== String(v)) {
      return false;
    }
  }
  return true;
}

function makeQueryWrapper(executor) {
  const q = {
    _lean: false,
    select() { return q; },
    sort() { return q; },
    limit() { return q; },
    lean() { q._lean = true; return q; },
    setOptions() { return q; },
    populate() { return q; },
    then(resolve, reject) {
      return Promise.resolve().then(() => executor(q._lean)).then(resolve, reject);
    },
    catch(reject) {
      return q.then(undefined, reject);
    },
  };
  return q;
}

function wrapDoc(colName, raw) {
  if (!raw) return null;
  if (raw._isWrapped) return raw;
  const col = getCollection(colName);

  const normalizeParticipants = (parts = []) =>
    parts.map((p) => ({
      ...p,
      toObject() {
        const { toObject, ...rest } = this;
        return { ...rest };
      },
    }));

  raw.participants = normalizeParticipants(raw.participants);
  raw.messages = raw.messages || [];
  raw.workspaceFiles = raw.workspaceFiles || [];
  raw.testCases = raw.testCases || [];
  raw.codeReviews = raw.codeReviews || [];
  raw.sharedTasks = raw.sharedTasks || [];
  raw.inviteAccessTokens = raw.inviteAccessTokens || [];

  Object.defineProperty(raw, "_isWrapped", { value: true, enumerable: false });
  raw.toObject = function () {
    const out = {};
    for (const [k, v] of Object.entries(raw)) {
      if (typeof v !== "function") out[k] = v;
    }
    return out;
  };
  raw.save = async function () {
    raw.participants = normalizeParticipants(raw.participants);
    const idx = col.findIndex((d) => String(d._id) === String(raw._id));
    if (idx === -1) col.push(raw);
    else col[idx] = raw;
    return raw;
  };
  return raw;
}

function installInMemoryModel(Model, name) {
  const col = getCollection(name);
  Model.findOne = (query = {}) =>
    makeQueryWrapper((lean) => {
      const found = col.find((d) => matchesQuery(d, query));
      if (!found) return null;
      return lean ? found.toObject() : found;
    });
  Model.findById = (id) =>
    makeQueryWrapper((lean) => {
      const found = col.find((d) => String(d._id) === String(id));
      if (!found) return null;
      return lean ? found.toObject() : found;
    });
  Model.find = (query = {}) =>
    makeQueryWrapper((lean) => {
      const list = col.filter((d) => matchesQuery(d, query));
      return lean ? list.map((d) => d.toObject()) : list;
    });
  Model.create = async (data) => {
    const doc = wrapDoc(name, {
      _id: new mongoose.Types.ObjectId(),
      createdAt: new Date(),
      ...data,
    });
    col.push(doc);
    return doc;
  };
  Model.findOneAndUpdate = (query, update = {}, opts = {}) =>
    makeQueryWrapper((lean) => {
      let doc = col.find((d) => matchesQuery(d, query));
      if (!doc && opts.upsert) {
        doc = wrapDoc(name, { _id: new mongoose.Types.ObjectId(), ...(update.$set || update) });
        col.push(doc);
      } else if (doc) {
        Object.assign(doc, update.$set || update);
      }
      if (!doc) return null;
      return lean ? doc.toObject() : doc;
    });
  Model.updateOne = async (query, update = {}) => {
    const doc = col.find((d) => matchesQuery(d, query));
    if (!doc) return { matchedCount: 0, modifiedCount: 0 };
    if (update.$set) {
      for (const [k, v] of Object.entries(update.$set)) {
        if (k.startsWith("participants.$.")) {
          const field = k.replace("participants.$.", "");
          const p = (doc.participants || []).find((item) => String(item.socketId) === String(query["participants.socketId"]));
          if (p) p[field] = v;
        } else if (k.includes(".")) {
          const [parent, child] = k.split(".");
          doc[parent] = doc[parent] || {};
          doc[parent][child] = v;
        } else {
          doc[k] = v;
        }
      }
    }
    if (update.$push) {
      for (const [k, v] of Object.entries(update.$push)) {
        doc[k] = doc[k] || [];
        doc[k].push(v);
      }
    }
    return { matchedCount: 1, modifiedCount: 1 };
  };
  Model.deleteOne = async (query = {}) => {
    const idx = col.findIndex((d) => matchesQuery(d, query));
    if (idx >= 0) col.splice(idx, 1);
    return { deletedCount: idx >= 0 ? 1 : 0 };
  };
  Model.deleteMany = async (query = {}) => {
    let deleted = 0;
    for (let i = col.length - 1; i >= 0; i--) {
      if (matchesQuery(col[i], query)) {
        col.splice(i, 1);
        deleted++;
      }
    }
    return { deletedCount: deleted };
  };
  Model.prototype.save = async function () {
    const plain = this.toObject ? this.toObject() : { ...this };
    const doc = wrapDoc(name, {
      ...plain,
      _id: plain._id || new mongoose.Types.ObjectId(),
      createdAt: plain.createdAt || new Date(),
    });
    const idx = col.findIndex((d) => String(d._id) === String(doc._id));
    if (idx === -1) col.push(doc);
    else col[idx] = doc;
    return this;
  };
  Model.countDocuments = async (query = {}) => col.filter((d) => matchesQuery(d, query)).length;
  Model.exists = async (query = {}) => {
    const found = col.find((d) => matchesQuery(d, query));
    return found ? { _id: found._id } : null;
  };
}

const User = require("../models/User");
const Meeting = require("../models/Meeting");
const ActivityLog = require("../models/ActivityLog");
installInMemoryModel(User, "users");
installInMemoryModel(Meeting, "meetings");
installInMemoryModel(ActivityLog, "activitylogs");

const { getJwtSecret } = require("../config/jwtConfig");
const JWT_SECRET = getJwtSecret();
const { server } = require("../server");

let testServer;
let baseUrl;

function signUserToken(user) {
  return jwt.sign(
    {
      userId: String(user._id),
      id: String(user._id),
      email: user.email,
      name: user.fullName,
      role: user.role || "user",
    },
    JWT_SECRET,
    { expiresIn: "1h" }
  );
}

function waitForEvent(socket, eventName, predicate = () => true, timeoutMs = 4000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(eventName, handler);
      reject(new Error(`Timed out waiting for socket event "${eventName}" after ${timeoutMs}ms`));
    }, timeoutMs);

    const handler = (payload) => {
      try {
        if (predicate(payload)) {
          clearTimeout(timer);
          socket.off(eventName, handler);
          resolve(payload);
        }
      } catch (err) {
        clearTimeout(timer);
        socket.off(eventName, handler);
        reject(err);
      }
    };

    socket.on(eventName, handler);
  });
}

async function run() {
  console.log("================================================================================");
  console.log("🎥 Mastery Zone Multiplayer Meeting & Host Approval E2E Test");
  console.log("================================================================================");

  await new Promise((resolve) => {
    testServer = server.listen(0, () => {
      const { port } = testServer.address();
      baseUrl = `http://127.0.0.1:${port}`;
      resolve();
    });
  });

  const stamp = Date.now();
  const hostUser = await User.create({
    fullName: "E2E Host User",
    username: `host_e2e_${stamp}`,
    email: `host_e2e_${stamp}@masteryzone.test`,
    passwordHash: "test_hash_123",
    role: "user",
    isEmailVerified: true,
  });

  const guestPeerUser = await User.create({
    fullName: "E2E Peer Bravo",
    username: `peer_b_e2e_${stamp}`,
    email: `peer_b_e2e_${stamp}@masteryzone.test`,
    passwordHash: "test_hash_123",
    role: "user",
    isEmailVerified: true,
  });

  const rejectedPeerUser = await User.create({
    fullName: "E2E Peer Charlie",
    username: `peer_c_e2e_${stamp}`,
    email: `peer_c_e2e_${stamp}@masteryzone.test`,
    passwordHash: "test_hash_123",
    role: "user",
    isEmailVerified: true,
  });

  const hostToken = signUserToken(hostUser);
  const peerBToken = signUserToken(guestPeerUser);
  const peerCToken = signUserToken(rejectedPeerUser);

  let createdMeetingId = null;
  let socketHost = null;
  let socketB = null;
  let socketC = null;

  try {
    // 1. Host creates meeting
    const createRes = await fetch(`${baseUrl}/api/meetings/create`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${hostToken}`,
      },
      body: JSON.stringify({
        title: "E2E Group Study Sync",
        groupKey: "dsa",
        isPrivate: false,
      }),
    });
    assert.strictEqual(createRes.status, 201, "Expected 201 from POST /api/meetings/create");
    const createData = await createRes.json();
    createdMeetingId = createData.meeting.meetingId;
    assert(createdMeetingId, "Expected valid meetingId");
    console.log(`  ✅ [PASS] Host created meeting ${createdMeetingId}`);

    // 1b. Unauthenticated users MUST be rejected from GET, REST /join, and Socket.IO join_meeting
    const unauthGet = await fetch(`${baseUrl}/api/meetings/${createdMeetingId}`);
    assert.strictEqual(unauthGet.status, 401, "Expected 401 for unauthenticated GET /api/meetings/:id");
    const unauthJoin = await fetch(`${baseUrl}/api/meetings/${createdMeetingId}/join`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fullName: "Guest Intruder" }),
    });
    assert.strictEqual(unauthJoin.status, 401, "Expected 401 for unauthenticated POST /api/meetings/:id/join");

    const unauthSocket = ioClient(baseUrl, { transports: ["websocket"] });
    await waitForEvent(unauthSocket, "connect");
    const unauthSocketErrPromise = waitForEvent(unauthSocket, "meeting_error");
    unauthSocket.emit("join_meeting", {
      meetingId: createdMeetingId,
      user: { fullName: "Guest Intruder" },
    });
    const unauthSocketErr = await unauthSocketErrPromise;
    assert(unauthSocketErr.message.includes("Authentication required"), "Expected auth required socket error");
    unauthSocket.disconnect();
    console.log("  ✅ [PASS] Unauthenticated GET, REST /join, and Socket join_meeting strictly rejected");

    // 2. Peer B hits REST /join before socket join -> must return requiresApproval: true and must NOT pre-admit in DB
    const restJoinB = await fetch(`${baseUrl}/api/meetings/${createdMeetingId}/join`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${peerBToken}`,
      },
      body: JSON.stringify({ fullName: guestPeerUser.fullName }),
    });
    assert.strictEqual(restJoinB.status, 200);
    const restJoinBData = await restJoinB.json();
    assert.strictEqual(restJoinBData.isHost, false);
    assert.strictEqual(restJoinBData.requiresApproval, true);
    const dbAfterRestJoin = await Meeting.findOne({ meetingId: createdMeetingId }).lean();
    assert.strictEqual(
      (dbAfterRestJoin.participants || []).some((p) => String(p.userId) === String(guestPeerUser._id)),
      false,
      "Non-host must NOT be inserted into meeting.participants before host approval"
    );
    console.log("  ✅ [PASS] REST /join requiresApproval=true and leaves peer unadmitted");

    // 3. Host connects and joins Socket.IO meeting room
    socketHost = ioClient(baseUrl, { transports: ["websocket"] });
    await waitForEvent(socketHost, "connect");
    const hostJoinedPromise = waitForEvent(socketHost, "meeting_joined_success");
    socketHost.emit("join_meeting", {
      meetingId: createdMeetingId,
      token: hostToken,
      user: { _id: String(hostUser._id), fullName: hostUser.fullName, email: hostUser.email },
      mediaState: { isMuted: false, isVideoOff: false, isScreenSharing: false },
    });
    const hostJoined = await hostJoinedPromise;
    assert.strictEqual(hostJoined.meetingId, createdMeetingId);
    assert.strictEqual(hostJoined.isHost, true);
    assert.strictEqual(hostJoined.participants.length, 1);
    console.log("  ✅ [PASS] Host joined Socket.IO meeting room");

    // 4. Peer C joins -> knocks -> Host rejects -> blocked from rejoining
    socketC = ioClient(baseUrl, { transports: ["websocket"] });
    await waitForEvent(socketC, "connect");
    const cWaitingPromise = waitForEvent(socketC, "meeting_waiting_approval");
    const hostKnockCPromise = waitForEvent(
      socketHost,
      "meeting_join_request",
      (req) => String(req.userId) === String(rejectedPeerUser._id)
    );
    socketC.emit("join_meeting", {
      meetingId: createdMeetingId,
      token: peerCToken,
      user: { _id: String(rejectedPeerUser._id), fullName: rejectedPeerUser.fullName, email: rejectedPeerUser.email },
      mediaState: { isMuted: true, isVideoOff: true, isScreenSharing: false },
    });
    await cWaitingPromise;
    const knockC = await hostKnockCPromise;
    assert.strictEqual(knockC.fullName, rejectedPeerUser.fullName);
    assert.strictEqual(knockC.email, rejectedPeerUser.email);

    const cRejectedPromise = waitForEvent(socketC, "meeting_join_rejected");
    socketHost.emit("meeting_reject_user", {
      meetingId: createdMeetingId,
      requestSocketId: knockC.socketId,
    });
    await cRejectedPromise;

    const cReRejectedPromise = waitForEvent(socketC, "meeting_join_rejected");
    socketC.emit("join_meeting", {
      meetingId: createdMeetingId,
      token: peerCToken,
      user: { _id: String(rejectedPeerUser._id), fullName: rejectedPeerUser.fullName, email: rejectedPeerUser.email },
    });
    await cReRejectedPromise;
    console.log("  ✅ [PASS] Rejected peer receives meeting_join_rejected and cannot rejoin");

    // 5. Peer B joins -> knocks -> Host admits -> both share SAME meeting room & roster
    socketB = ioClient(baseUrl, { transports: ["websocket"] });
    await waitForEvent(socketB, "connect");
    const bWaitingPromise = waitForEvent(socketB, "meeting_waiting_approval");
    const hostKnockBPromise = waitForEvent(
      socketHost,
      "meeting_join_request",
      (req) => String(req.userId) === String(guestPeerUser._id)
    );
    socketB.emit("join_meeting", {
      meetingId: createdMeetingId,
      token: peerBToken,
      user: { _id: String(guestPeerUser._id), fullName: guestPeerUser.fullName, email: guestPeerUser.email },
      mediaState: { isMuted: false, isVideoOff: false, isScreenSharing: false },
    });
    await bWaitingPromise;
    const knockB = await hostKnockBPromise;

    const bJoinedPromise = waitForEvent(socketB, "meeting_joined_success");
    const hostPeerJoinedPromise = waitForEvent(
      socketHost,
      "meeting_peer_joined",
      (p) => p.socketId === socketB.id
    );
    const hostRosterUpdatedPromise = waitForEvent(
      socketHost,
      "meeting_participants_updated",
      (list) => Array.isArray(list) && list.length === 2
    );

    socketHost.emit("meeting_admit_user", {
      meetingId: createdMeetingId,
      requestSocketId: knockB.socketId,
    });

    const [bJoined, hostPeerJoined, hostRosterUpdated] = await Promise.all([
      bJoinedPromise,
      hostPeerJoinedPromise,
      hostRosterUpdatedPromise,
    ]);
    assert.strictEqual(bJoined.meetingId, createdMeetingId);
    assert.strictEqual(bJoined.isHost, false);
    assert.strictEqual(bJoined.participants.length, 2, "Admitted peer must see both participants");
    assert.strictEqual(hostPeerJoined.user.fullName, guestPeerUser.fullName);
    assert.strictEqual(hostRosterUpdated.length, 2, "Host must see both participants");
    console.log("  ✅ [PASS] Host confirmed Peer B; both users share the exact same meeting room");

    // 6. Verify WebRTC Offer/Answer/ICE + Screen Share Media State + All Collaborative Activities
    const offerPromise = waitForEvent(socketB, "webrtc_offer_received", (p) => p.fromSocketId === socketHost.id);
    socketHost.emit("webrtc_offer", {
      meetingId: createdMeetingId,
      targetSocketId: socketB.id,
      offer: { type: "offer", sdp: "v=0\r\nmock-offer" },
    });
    const receivedOffer = await offerPromise;
    assert.strictEqual(receivedOffer.offer.type, "offer");

    const answerPromise = waitForEvent(socketHost, "webrtc_answer_received", (p) => p.fromSocketId === socketB.id);
    socketB.emit("webrtc_answer", {
      meetingId: createdMeetingId,
      targetSocketId: socketHost.id,
      answer: { type: "answer", sdp: "v=0\r\nmock-answer" },
    });
    const receivedAnswer = await answerPromise;
    assert.strictEqual(receivedAnswer.answer.type, "answer");

    const icePromise = waitForEvent(socketHost, "webrtc_ice_candidate_received", (p) => p.fromSocketId === socketB.id);
    socketB.emit("webrtc_ice_candidate", {
      meetingId: createdMeetingId,
      targetSocketId: socketHost.id,
      candidate: { candidate: "candidate:mock", sdpMLineIndex: 0 },
    });
    await icePromise;

    const screenSharePromise = waitForEvent(
      socketHost,
      "meeting_peer_media_changed",
      (p) => p.socketId === socketB.id && p.mediaState?.isScreenSharing === true
    );
    socketB.emit("meeting_media_toggle", {
      meetingId: createdMeetingId,
      mediaState: { isScreenSharing: true, isVideoOff: true, isMuted: false },
    });
    await screenSharePromise;

    const chatPromise = waitForEvent(socketHost, "meeting_chat_message_received", (m) => m.text === "Hello everyone!");
    socketB.emit("meeting_chat_message", { meetingId: createdMeetingId, text: "Hello everyone!" });
    await chatPromise;

    const reactionPromise = waitForEvent(socketHost, "meeting_reaction_received", (r) => r.emoji === "🎉");
    socketB.emit("meeting_reaction", { meetingId: createdMeetingId, emoji: "🎉" });
    await reactionPromise;

    const codePromise = waitForEvent(socketHost, "meeting_code_updated", (c) => c.code === "console.log('shared');");
    socketB.emit("meeting_code_change", {
      meetingId: createdMeetingId,
      code: "console.log('shared');",
      language: "javascript",
    });
    await codePromise;
    console.log("  ✅ [PASS] WebRTC signaling, screen-share toggle, chat, reaction, and shared code sync verified");

    // 7. Host kicks Peer B
    const kickedPromise = waitForEvent(socketB, "meeting_host_kicked_you");
    socketHost.emit("meeting_host_action", {
      meetingId: createdMeetingId,
      action: "kick_user",
      targetSocketId: socketB.id,
    });
    await kickedPromise;
    console.log("  ✅ [PASS] Host removal (kick_user) works and revokes admission");
  } finally {
    try { socketHost?.disconnect(); } catch {}
    try { socketB?.disconnect(); } catch {}
    try { socketC?.disconnect(); } catch {}
    await new Promise((res) => testServer.close(res));
  }

  console.log("🎉 ALL MULTIPLAYER MEETING TESTS PASSED!");
  process.exit(0);
}

run().catch((err) => {
  console.error("❌ TEST FAILED:", err);
  process.exit(1);
});
