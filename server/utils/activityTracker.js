const mongoose = require("mongoose");
const DailyCodingActivity = require("../models/DailyCodingActivity");
const ChallengeSubmission = require("../models/ChallengeSubmission");
const ProctoredCodingSession = require("../models/ProctoredCodingSession");
const ProjectSubmission = require("../models/ProjectSubmission");
const ModuleAssessmentAttempt = require("../models/ModuleAssessmentAttempt");
const CertificationAttempt = require("../models/CertificationAttempt");
const User = require("../models/User");

/**
 * Returns normalized YYYY-MM-DD date string in target timezone
 */
function getDateString(date = new Date(), timeZone) {
  try {
    if (timeZone) {
      const formatter = new Intl.DateTimeFormat("en-CA", {
        timeZone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      });
      return formatter.format(new Date(date));
    }
  } catch {
    // If timezone string is invalid, fallback to UTC or system date
  }
  const d = new Date(date);
  const year = d.getUTCFullYear();
  const month = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * Calculates absolute difference in days between two YYYY-MM-DD strings
 */
function daysBetween(dateStrA, dateStrB) {
  const [yA, mA, dA] = dateStrA.split("-").map(Number);
  const [yB, mB, dB] = dateStrB.split("-").map(Number);
  const dtA = Date.UTC(yA, mA - 1, dA);
  const dtB = Date.UTC(yB, mB - 1, dB);
  return Math.round((dtB - dtA) / (1000 * 60 * 60 * 24));
}

/**
 * Generates date string offset by N days from a base date
 */
function offsetDateString(baseDateStr, offsetDays) {
  const [y, m, d] = baseDateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + offsetDays));
  const year = dt.getUTCFullYear();
  const month = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const day = String(dt.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * Computes consecutive streaks (current streak & longest streak)
 */
function calculateStreaks(activeDateStrings = [], clientTimezone) {
  if (!Array.isArray(activeDateStrings) || activeDateStrings.length === 0) {
    return { currentStreak: 0, longestStreak: 0, streakActiveToday: false };
  }

  // Deduplicate and sort chronologically
  const sortedDates = Array.from(new Set(activeDateStrings)).sort();
  const activeDateSet = new Set(sortedDates);

  const todayStr = getDateString(new Date(), clientTimezone);
  const yesterdayStr = offsetDateString(todayStr, -1);

  // 1. Current Streak calculation (LeetCode convention)
  let currentStreak = 0;
  const streakActiveToday = activeDateSet.has(todayStr);

  if (streakActiveToday) {
    // Streak includes today and counts backward
    let checkDate = todayStr;
    while (activeDateSet.has(checkDate)) {
      currentStreak++;
      checkDate = offsetDateString(checkDate, -1);
    }
  } else if (activeDateSet.has(yesterdayStr)) {
    // Streak is still active from yesterday (not yet broken today)
    let checkDate = yesterdayStr;
    while (activeDateSet.has(checkDate)) {
      currentStreak++;
      checkDate = offsetDateString(checkDate, -1);
    }
  } else {
    // No activity today or yesterday -> streak is 0
    currentStreak = 0;
  }

  // 2. Longest Streak calculation
  let longestStreak = sortedDates.length > 0 ? 1 : 0;
  let currentRun = 1;

  for (let i = 1; i < sortedDates.length; i++) {
    const diff = daysBetween(sortedDates[i - 1], sortedDates[i]);
    if (diff === 1) {
      currentRun++;
    } else if (diff > 1) {
      currentRun = 1;
    }
    if (currentRun > longestStreak) {
      longestStreak = currentRun;
    }
  }

  return { currentStreak, longestStreak, streakActiveToday };
}

/**
 * Assigns color intensity level 0-4 based on submission count (GitHub/LeetCode standard)
 */
function getIntensityLevel(count = 0) {
  if (count <= 0) return 0;
  if (count <= 2) return 1;
  if (count <= 4) return 2;
  if (count <= 7) return 3;
  return 4;
}

/**
 * Records a verified coding activity in the database.
 * Prevents duplicates, updates streaks, and synchronizes real-time sockets.
 */
async function recordDailyCodingActivity({
  userId,
  activityType = "challenge",
  targetId = "",
  title = "",
  status = "ACCEPTED",
  language = "python",
  score = 100,
  passedTests = 0,
  totalTests = 0,
  timeZone,
  app = null,
}) {
  if (!userId || userId === "guest" || !mongoose.Types.ObjectId.isValid(userId)) {
    return null;
  }

  const dateStr = getDateString(new Date(), timeZone);
  const isAccepted = status === "ACCEPTED" || status === "PASSED" || (passedTests === totalTests && totalTests > 0);

  const newActivityItem = {
    activityType,
    targetId: String(targetId || ""),
    title: String(title || targetId || "Coding Activity"),
    status,
    language,
    score: Number(score || 0),
    passedTests: Number(passedTests || 0),
    totalTests: Number(totalTests || 0),
    timestamp: new Date(),
  };

  try {
    const updateOps = {
      $inc: { submissionsCount: 1 },
      $push: {
        validActivities: {
          $each: [newActivityItem],
          $position: 0,
          $slice: 50, // MongoDB-native bounded array: caps at newest 50 entries
        },
      },
    };

    if (isAccepted && targetId) {
      updateOps.$addToSet = { solvedChallengeIds: String(targetId) };
    }

    const record = await DailyCodingActivity.findOneAndUpdate(
      { userId, date: dateStr },
      updateOps,
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    // Sync problemsSolved count if newly solved challenges were added
    if (record.solvedChallengeIds && record.problemsSolved !== record.solvedChallengeIds.length) {
      record.problemsSolved = record.solvedChallengeIds.length;
      await DailyCodingActivity.updateOne(
        { _id: record._id },
        { problemsSolved: record.problemsSolved }
      ).catch(() => {});
    }

    // Direct index-covered distinct query for active dates
    const activeDates = await DailyCodingActivity.distinct("date", {
      userId,
      submissionsCount: { $gt: 0 },
    });
    const { currentStreak, longestStreak, streakActiveToday } = calculateStreaks(activeDates, timeZone);

    // Update User model with verified streak
    await User.updateOne(
      { _id: userId },
      { streak: currentStreak, lastActiveDate: new Date() }
    ).catch(() => {});

    // Real-time broadcast
    if (app) {
      try {
        const io = app.get("io");
        if (io) {
          const payload = {
            userId: String(userId),
            date: dateStr,
            currentStreak,
            longestStreak,
            streakActiveToday,
            todaySubmissions: record.submissionsCount,
            problemsSolved: record.problemsSolved,
            title,
            status,
            language,
            activityType,
          };
          io.to(`user_${userId}`).emit("daily_activity_updated", payload);
          // Also broadcast directly to admin room so Admin User Detail heatmaps update in real time
          io.to("super_admin_room").emit("daily_activity_updated", payload);
          io.to("super_admin_room").emit("admin_activity_stream", {
            userId: String(userId),
            date: dateStr,
            currentStreak,
            submissionsCount: record.submissionsCount,
            title,
            status,
            language,
          });
        }
      } catch (e) {
        console.warn("Could not emit activity socket event:", e.message);
      }
    }

    return {
      record,
      currentStreak,
      longestStreak,
      streakActiveToday,
    };
  } catch (err) {
    console.error("Error in recordDailyCodingActivity:", err);
    return null;
  }
}

/**
 * Retrieves the full activity calendar, streak stats, and heatmap data for a user.
 * Seamlessly merges existing ChallengeSubmission records with DailyCodingActivity.
 */
async function getUserCodingActivity(userId, clientTimezone) {
  if (!userId || !mongoose.Types.ObjectId.isValid(userId)) {
    return {
      calendarData: {},
      currentStreak: 0,
      longestStreak: 0,
      totalProblemsSolved: 0,
      totalSubmissions: 0,
      activeDays: 0,
      todaySubmissions: 0,
      streakActiveToday: false,
      year: new Date().getFullYear(),
      recentActivities: [],
    };
  }

  // 1. Fetch DailyCodingActivity documents and all historical submission sources in parallel
  const [
    dailyRecords,
    historicalSubmissions,
    proctoredSessions,
    projectSubmissions,
    moduleAttempts,
    certAttempts,
  ] = await Promise.all([
    DailyCodingActivity.find({ userId }).sort({ date: 1 }).lean(),
    ChallengeSubmission.find({ userId })
      .select("challengeId challengeTitle language status score passedTests totalTests createdAt")
      .sort({ createdAt: -1 })
      .limit(200)
      .lean(),
    ProctoredCodingSession.find({
      userId,
      $or: [{ submittedAt: { $ne: null } }, { status: { $in: ["submitted", "passed", "terminated"] } }],
    })
      .select("sessionId questionId assessmentTitle trackId status score evaluationVerdict submissionResult submittedAt updatedAt createdAt")
      .sort({ createdAt: -1 })
      .limit(100)
      .lean(),
    ProjectSubmission.find({ userId })
      .select("projectId projectTitle starterLanguage passed totalTests passedTests marksObtained submittedAt createdAt")
      .sort({ createdAt: -1 })
      .limit(100)
      .lean(),
    ModuleAssessmentAttempt.find({ userId })
      .select("subjectKey trackId moduleIndex moduleTitle passed percentage submittedAt createdAt")
      .sort({ createdAt: -1 })
      .limit(100)
      .lean(),
    CertificationAttempt.find({ userId, status: { $in: ["submitted", "completed", "passed", "failed", "evaluated"] } })
      .select("certId certTitle track passed finalScorePercentage submittedAt updatedAt createdAt")
      .sort({ createdAt: -1 })
      .limit(100)
      .lean(),
  ]);

  // Build calendar map: key = YYYY-MM-DD
  const calendarMap = new Map();
  const allSolvedSet = new Set();
  let totalSubmissionsCount = 0;
  const recentActivitiesList = [];

  // Index daily records
  for (const dr of dailyRecords) {
    const dStr = dr.date;
    const existing = calendarMap.get(dStr) || {
      date: dStr,
      count: 0,
      solvedCount: 0,
      solvedIds: new Set(),
      activities: [],
    };

    existing.count += dr.submissionsCount || 0;
    (dr.solvedChallengeIds || []).forEach((id) => {
      existing.solvedIds.add(id);
      allSolvedSet.add(id);
    });
    existing.solvedCount = existing.solvedIds.size;

    if (Array.isArray(dr.validActivities)) {
      dr.validActivities.forEach((act) => {
        existing.activities.push({
          type: act.activityType || "challenge",
          targetId: act.targetId,
          title: act.title || act.targetId,
          status: act.status,
          language: act.language,
          score: act.score,
          timestamp: act.timestamp,
        });
      });
    }

    calendarMap.set(dStr, existing);
  }

  // Helper to merge any historical submission source without double-counting DailyCodingActivity entries
  const mergeHistoricalEntry = ({ ts, type, targetId, title, status, language, score, isSolved }) => {
    if (!ts) return;
    const subDateStr = getDateString(ts, clientTimezone);
    const existing = calendarMap.get(subDateStr) || {
      date: subDateStr,
      count: 0,
      solvedCount: 0,
      solvedIds: new Set(),
      activities: [],
    };
    const alreadyLogged = (existing.activities || []).some(
      (a) =>
        String(a.targetId || "") === String(targetId || "") &&
        Math.abs(new Date(a.timestamp || 0) - new Date(ts)) < 5000
    );
    if (!alreadyLogged) {
      existing.count += 1;
      existing.activities.push({
        type,
        targetId: String(targetId || ""),
        title: title || targetId || "Activity",
        status,
        language,
        score,
        timestamp: ts,
      });
    }
    if (isSolved && targetId) {
      existing.solvedIds.add(String(targetId));
      allSolvedSet.add(String(targetId));
    }
    existing.solvedCount = existing.solvedIds.size;
    calendarMap.set(subDateStr, existing);
  };

  // Merge historical challenge submissions
  for (const sub of historicalSubmissions) {
    const isAccepted = sub.status === "ACCEPTED" || (sub.passedTests === sub.totalTests && (sub.totalTests || 0) > 0);
    mergeHistoricalEntry({
      ts: sub.createdAt,
      type: "challenge",
      targetId: sub.challengeId,
      title: sub.challengeTitle || sub.challengeId,
      status: sub.status,
      language: sub.language,
      score: sub.score,
      isSolved: isAccepted,
    });

    if (recentActivitiesList.length < 25) {
      recentActivitiesList.push({
        challengeId: sub.challengeId,
        title: sub.challengeTitle || sub.challengeId,
        language: sub.language,
        status: sub.status,
        score: sub.score,
        timestamp: sub.createdAt,
      });
    }
  }

  for (const sess of proctoredSessions) {
    const isSolved = sess.status === "passed" || sess.evaluationVerdict === "PASSED" || Boolean(sess.submissionResult?.passed);
    mergeHistoricalEntry({
      ts: sess.submittedAt || sess.updatedAt || sess.createdAt,
      type: "assessment_session",
      targetId: sess.questionId || sess.sessionId,
      title: sess.assessmentTitle || "Proctored Coding Assessment",
      status: isSolved ? "PASSED" : String(sess.status || "SUBMITTED").toUpperCase(),
      language: sess.trackId || "coding",
      score: sess.score || 0,
      isSolved,
    });
  }

  for (const proj of projectSubmissions) {
    mergeHistoricalEntry({
      ts: proj.submittedAt || proj.createdAt,
      type: "project",
      targetId: proj.projectId,
      title: proj.projectTitle || proj.projectId,
      status: proj.passed ? "PASSED" : "FAILED",
      language: proj.starterLanguage || "javascript",
      score: proj.marksObtained || 0,
      isSolved: Boolean(proj.passed),
    });
  }

  for (const mod of moduleAttempts) {
    mergeHistoricalEntry({
      ts: mod.submittedAt || mod.createdAt,
      type: "module_assessment",
      targetId: `${mod.subjectKey}_${mod.trackId}_${mod.moduleIndex}`,
      title: mod.moduleTitle || "Module Assessment",
      status: mod.passed ? "PASSED" : "FAILED",
      language: mod.subjectKey || "assessment",
      score: mod.percentage || 0,
      isSolved: Boolean(mod.passed),
    });
  }

  for (const cert of certAttempts) {
    mergeHistoricalEntry({
      ts: cert.submittedAt || cert.updatedAt || cert.createdAt,
      type: "certification",
      targetId: cert.certId || String(cert._id),
      title: cert.certTitle || "Certification Exam",
      status: cert.passed ? "PASSED" : "FAILED",
      language: cert.track || "certification",
      score: cert.finalScorePercentage || 0,
      isSolved: Boolean(cert.passed),
    });
  }

  // Format final calendar object
  const calendarData = {};
  const activeDates = [];

  for (const [dStr, entry] of calendarMap.entries()) {
    if (entry.count > 0) {
      activeDates.push(dStr);
      totalSubmissionsCount += entry.count;
    }
    calendarData[dStr] = {
      date: dStr,
      count: entry.count,
      solvedCount: entry.solvedCount,
      level: getIntensityLevel(entry.count),
      details: (entry.activities || []).slice(0, 10),
    };
  }

  // Calculate streaks
  const { currentStreak, longestStreak, streakActiveToday } = calculateStreaks(activeDates, clientTimezone);

  const todayStr = getDateString(new Date(), clientTimezone);
  const todayEntry = calendarData[todayStr];
  const todaySubmissions = todayEntry ? todayEntry.count : 0;

  return {
    calendarData,
    currentStreak,
    longestStreak,
    totalProblemsSolved: allSolvedSet.size,
    totalSubmissions: totalSubmissionsCount,
    activeDays: activeDates.length,
    todaySubmissions,
    streakActiveToday,
    year: new Date().getFullYear(),
    recentActivities: recentActivitiesList,
  };
}

module.exports = {
  getDateString,
  daysBetween,
  calculateStreaks,
  getIntensityLevel,
  recordDailyCodingActivity,
  getUserCodingActivity,
};
