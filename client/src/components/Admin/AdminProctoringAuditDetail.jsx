import React, { useState, useEffect, useMemo } from "react";
import { AdminCardGridSkeleton } from "./AdminSyncLoader.jsx";
import { useParams, useNavigate } from "react-router-dom";
import {
  LuShield,
  LuShieldAlert,
  LuCamera,
  LuMic,
  LuMonitor,
  LuTriangleAlert,
  LuCircleCheck,
  LuClock,
  LuUser,
  LuMail,
  LuPlay,
  LuFileText,
  LuCode,
  LuArrowLeft,
  LuExternalLink,
  LuSave,
  LuRefreshCw,
  LuHistory,
  LuSparkles,
  LuMaximize,
  LuEye,
  LuSend,
  LuRadio,
} from "react-icons/lu";
import { toast } from "react-toastify";
import RecordingVideo from "../RecordingVideo.jsx";
import { invalidateCachePattern } from "../../utils/apiClient";
import { getSharedSocket, releaseSharedSocket } from "../../utils/socketClient";

const API_BASE = import.meta.env.VITE_API_URL || "";

const AdminProctoringAuditDetail = () => {
  const { sessionId } = useParams();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [data, setData] = useState(null);
  const [activeTab, setActiveTab] = useState("overview"); // "overview" | "video" | "camera" | "violations" | "submission" | "marks"
  const [lightboxImg, setLightboxImg] = useState(null);

  // Marks Editing State
  const [editableScore, setEditableScore] = useState(0);
  const [editableStatus, setEditableStatus] = useState("submitted");
  const [adminComment, setAdminComment] = useState("");
  const [savingMarks, setSavingMarks] = useState(false);
  const [savingTests, setSavingTests] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState(1);

  const fetchSessionDetails = async () => {
    try {
      const token = localStorage.getItem("token");
      const res = await fetch(`${API_BASE}/api/admin/proctoring/session/${sessionId}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const json = await res.json();
        if (json.success) {
          setData(json);
          setEditableScore(json.session?.score ?? 0);
          setEditableStatus(json.session?.status || "submitted");
          setAdminComment(json.session?.adminNote || "");
        } else {
          toast.error(json.message || "Failed to load session audit");
        }
      } else {
        toast.error("Proctored session not found");
      }
    } catch (err) {
      console.error("Error fetching proctoring audit:", err);
      toast.error("Error loading session data");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const recStatus = data?.recording?.status;
    if (recStatus !== "uploading" && recStatus !== "processing" && recStatus !== "recording") {
      return undefined;
    }
    const timer = setInterval(() => {
      fetchSessionDetails();
    }, 3000);
    return () => clearInterval(timer);
  }, [data?.recording?.status, sessionId]);

  useEffect(() => {
    if (!sessionId) return;
    fetchSessionDetails();

    const socket = getSharedSocket();
    if (!socket) return;

    const handleConnect = () => {
      socket.emit("join_proctoring_audit", { sessionId });
      fetchSessionDetails();
    };
    const handleSessionUpdate = (payload) => {
      if (!payload || payload.sessionId === sessionId) {
        if (payload?.screenshotUrl && payload?.eventId) {
          setData((prev) => {
            if (!prev?.session?.violationsLog) return prev;
            return {
              ...prev,
              session: {
                ...prev.session,
                violationsLog: prev.session.violationsLog.map((v) =>
                  v.eventId === payload.eventId
                    ? { ...v, screenshotUrl: payload.screenshotUrl, screenshotCaptured: true, screenshotReason: "Captured" }
                    : v
                ),
              },
            };
          });
        }
        fetchSessionDetails();
      }
    };

    if (socket.connected) {
      socket.emit("join_proctoring_audit", { sessionId });
    }
    socket.on("connect", handleConnect);
    socket.on("proctoring_session_updated", handleSessionUpdate);
    socket.on("PROCTORING_SESSION_UPDATED", handleSessionUpdate);
    socket.on("PROCTORING_EVIDENCE_UPLOADED", handleSessionUpdate);

    return () => {
      socket.emit("leave_proctoring_audit", { sessionId });
      socket.off("connect", handleConnect);
      socket.off("proctoring_session_updated", handleSessionUpdate);
      socket.off("PROCTORING_SESSION_UPDATED", handleSessionUpdate);
      socket.off("PROCTORING_EVIDENCE_UPLOADED", handleSessionUpdate);
      releaseSharedSocket(socket);
    };
  }, [sessionId]);

  const session = data?.session || {};
  const candidate = data?.candidate || {};
  const hardware = data?.hardware || {};
  const recording = data?.recording || {};
  const cameraRecording = data?.cameraRecording || {};
  const violationsLog = session?.violationsLog || [];
  const lifecycleEvents = session?.lifecycleEvents || [];
  const questionsBreakdown = data?.questionsBreakdown || [];
  const marksHistory = data?.marksHistory || [];
  const authToken = typeof localStorage !== "undefined" ? localStorage.getItem("token") : null;

  const maxScore = session?.maxScore || 100;
  const currentPct = Math.round((Number(editableScore || 0) / maxScore) * 100);

  const handleQuickAdd = (pts) => {
    setEditableScore((prev) => Math.min(maxScore, Math.max(0, Number(prev) + pts)));
  };

  const handleSaveMarks = async () => {
    if (editableScore < 0 || editableScore > maxScore) {
      toast.error(`Score must be between 0 and ${maxScore}`);
      return;
    }

    setSavingMarks(true);
    try {
      const token = localStorage.getItem("token");
      const res = await fetch(`${API_BASE}/api/admin/modify-marks`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          itemType: "proctoring",
          itemId: session.sessionId || session._id,
          newScore: Number(editableScore),
          maxScore: maxScore,
          newStatus: editableStatus,
          adminNote: adminComment.trim() || `Marks updated by Super Admin to ${editableScore}/${maxScore}`,
        }),
      });

      const json = await res.json();
      if (json.success) {
        setData((prev) =>
          prev
            ? {
                ...prev,
                session: {
                  ...(prev.session || {}),
                  score: Number(editableScore),
                  status: editableStatus,
                  adminComment: adminComment.trim(),
                },
              }
            : prev
        );
        invalidateCachePattern("/api/admin");
        setAdminComment("");
        toast.success("Marks updated, synced, and candidate notified!");
        fetchSessionDetails();
      } else {
        toast.error(json.message || "Failed to save marks");
      }
    } catch (err) {
      console.error("Save marks error:", err);
      toast.error("Failed to update marks");
    } finally {
      setSavingMarks(false);
    }
  };

  const handleMarkViewed = async () => {
    setData((prev) =>
      prev ? { ...prev, session: { ...(prev.session || {}), viewedByAdmin: true } } : prev
    );
    try {
      const token = localStorage.getItem("token");
      const res = await fetch(`${API_BASE}/api/admin/proctoring/session/${sessionId}/mark-viewed`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json();
      if (json.success) {
        invalidateCachePattern("/api/admin");
        toast.success("Notification delivery confirmed & marked viewed");
        fetchSessionDetails();
      }
    } catch (e) {
      toast.error("Failed to update read status");
    }
  };

  const ensureTestResultsList = (q, fallbackSess = session) => {
    if (Array.isArray(q?.testResults) && q.testResults.length > 0) {
      return q.testResults;
    }
    const total = Math.max(1, Number(q?.totalTests || fallbackSess?.submissionResult?.totalTests || 10));
    const passed = Math.max(0, Math.min(total, Number(q?.passedTests ?? fallbackSess?.submissionResult?.passedTests ?? 0)));
    return Array.from({ length: total }, (_, i) => ({
      testIndex: i + 1,
      testNumber: i + 1,
      passed: i < passed,
      actual: i < passed ? "[Passed]" : "[Failed]",
    }));
  };

  const updateQuestionTestResults = (qIdx, updater) => {
    setData((prev) => {
      if (!prev) return prev;
      const sourceList =
        Array.isArray(prev.questionsBreakdown) && prev.questionsBreakdown.length > 0
          ? prev.questionsBreakdown
          : [
              {
                title: prev.session?.assessmentTitle || "Proctored Assessment",
                passedTests: prev.session?.submissionResult?.passedTests ?? 0,
                totalTests: prev.session?.submissionResult?.totalTests || 10,
                testResults: prev.session?.submissionResult?.testResults || [],
              },
            ];
      const nextBreakdown = sourceList.map((q, qi) => {
        if (qi !== qIdx) return q;
        const currentList = ensureTestResultsList(q, prev.session);
        const nextResults = updater(currentList);
        const passedCount = nextResults.filter((r) => r.passed).length;
        return {
          ...q,
          testResults: nextResults,
          passedTests: passedCount,
          totalTests: nextResults.length,
        };
      });
      return { ...prev, questionsBreakdown: nextBreakdown };
    });
  };

  const handleToggleTestCase = (qIdx, tIdx) => {
    updateQuestionTestResults(qIdx, (list) =>
      list.map((tr, ti) => (ti === tIdx ? { ...tr, passed: !tr.passed } : tr))
    );
  };

  const handleSetPassedCount = (qIdx, targetPassed) => {
    updateQuestionTestResults(qIdx, (list) => {
      const clamped = Math.max(0, Math.min(list.length, Math.round(Number(targetPassed) || 0)));
      const next = list.map((tr) => ({ ...tr }));
      let currentPassed = next.filter((r) => r.passed).length;
      if (clamped > currentPassed) {
        let need = clamped - currentPassed;
        for (let i = 0; i < next.length && need > 0; i++) {
          if (!next[i].passed) {
            next[i].passed = true;
            next[i].actual = next[i].expected || "[Passed]";
            next[i].error = null;
            need -= 1;
          }
        }
      } else if (clamped < currentPassed) {
        let drop = currentPassed - clamped;
        for (let i = next.length - 1; i >= 0 && drop > 0; i--) {
          if (next[i].passed) {
            next[i].passed = false;
            next[i].actual = "[Failed]";
            next[i].error = "Marked Failed by Admin";
            drop -= 1;
          }
        }
      }
      return next;
    });
  };

  const handleSetTotalTests = (qIdx, targetTotal) => {
    updateQuestionTestResults(qIdx, (list) => {
      const clampedTotal = Math.max(1, Math.min(100, Math.round(Number(targetTotal) || 1)));
      if (clampedTotal === list.length) return list;
      if (clampedTotal > list.length) {
        const extra = Array.from({ length: clampedTotal - list.length }, (_, k) => ({
          testIndex: list.length + k + 1,
          testNumber: list.length + k + 1,
          passed: true,
          actual: "[Passed]",
          error: null,
        }));
        return [...list, ...extra];
      }
      return list.slice(0, clampedTotal);
    });
  };

  const handleSaveTestCases = async (qIdx, rawResults) => {
    const testResults = ensureTestResultsList(
      { testResults: rawResults },
      session
    );
    const passedTests = testResults.filter((r) => r.passed).length;
    const totalTests = testResults.length;
    setSavingTests(true);
    try {
      const token = localStorage.getItem("token");
      const res = await fetch(`${API_BASE}/api/admin/proctoring/session/${sessionId}/test-cases`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          questionIndex: qIdx,
          testResults,
          passedTests,
          totalTests,
          adminNote: adminComment.trim(),
        }),
      });
      const json = await res.json();
      if (json.success) {
        invalidateCachePattern("/api/admin");
        setEditableScore(json.newScore ?? editableScore);
        setEditableStatus(json.newStatus ?? editableStatus);
        toast.success(json.message || "Test cases updated & synced everywhere!");
        fetchSessionDetails();
      } else {
        toast.error(json.message || "Failed to save test case updates");
      }
    } catch (err) {
      toast.error("Network error saving test case updates");
    } finally {
      setSavingTests(false);
    }
  };

  const renderTestCaseEditor = (q, qIdx, { showHeaderTitle = false } = {}) => {
    const list = ensureTestResultsList(q, session);
    const passedCnt = list.filter((r) => r.passed).length;
    const pctPreview = Math.round((passedCnt / (list.length || 1)) * 100);
    const marksPreview = Math.round((pctPreview / 100) * maxScore);
    const gradePreview =
      pctPreview >= 90 ? "A+" : pctPreview >= 80 ? "A" : pctPreview >= 70 ? "B" : pctPreview >= 60 ? "C" : "F";

    return (
      <div
        key={qIdx}
        style={{
          marginTop: showHeaderTitle ? 0 : 14,
          padding: 16,
          borderRadius: 10,
          background: "var(--mz-surface-subtle)",
          border: "1px solid var(--mz-border)",
          marginBottom: showHeaderTitle && qIdx < questionsBreakdown.length - 1 ? 14 : 0,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12, marginBottom: 12 }}>
          <div>
            <div style={{ fontSize: 13, fontWeight: 700, color: "var(--mz-text-primary)" }}>
              {showHeaderTitle
                ? (q.title || `Question ${qIdx + 1}`)
                : `Test Cases (${passedCnt}/${list.length} Passed • ${pctPreview}%)`}
            </div>
            <div style={{ fontSize: 12, color: "var(--mz-text-muted)", marginTop: 2 }}>
              Passed: <strong>{passedCnt}/{list.length}</strong> • Score Preview:{" "}
              <strong>{marksPreview}/{maxScore} ({pctPreview}%)</strong> • Grade:{" "}
              <strong>{gradePreview}</strong>
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <label style={{ fontSize: 12, fontWeight: 600, color: "var(--mz-text-secondary)", display: "inline-flex", alignItems: "center", gap: 6 }}>
              Passed:
              <input
                type="number"
                min={0}
                max={list.length}
                value={passedCnt}
                onChange={(e) => handleSetPassedCount(qIdx, e.target.value)}
                style={{ width: 60, padding: "4px 6px", borderRadius: 6, border: "1px solid var(--mz-border-strong)", fontSize: 12.5, fontWeight: 700, textAlign: "center" }}
              />
            </label>
            <button
              type="button"
              onClick={() => handleSetPassedCount(qIdx, passedCnt - 1)}
              style={{ padding: "5px 9px", borderRadius: 6, border: "1px solid var(--mz-border-strong)", background: "var(--mz-surface)", fontSize: 12, fontWeight: 700, cursor: "pointer" }}
            >
              -1
            </button>
            <button
              type="button"
              onClick={() => handleSetPassedCount(qIdx, passedCnt + 1)}
              style={{ padding: "5px 9px", borderRadius: 6, border: "1px solid var(--mz-border-strong)", background: "var(--mz-surface)", fontSize: 12, fontWeight: 700, cursor: "pointer" }}
            >
              +1
            </button>
            <label style={{ fontSize: 12, fontWeight: 600, color: "var(--mz-text-secondary)", display: "inline-flex", alignItems: "center", gap: 6 }}>
              Total:
              <input
                type="number"
                min={1}
                max={100}
                value={list.length}
                onChange={(e) => handleSetTotalTests(qIdx, e.target.value)}
                style={{ width: 60, padding: "4px 6px", borderRadius: 6, border: "1px solid var(--mz-border-strong)", fontSize: 12.5, fontWeight: 700, textAlign: "center" }}
              />
            </label>
            <button
              type="button"
              onClick={() => handleSetPassedCount(qIdx, list.length)}
              style={{ padding: "5px 10px", borderRadius: 6, border: "1px solid var(--mz-indigo-border)", background: "var(--mz-indigo-border)", color: "#4338ca", fontSize: 12, fontWeight: 700, cursor: "pointer" }}
            >
              Pass All
            </button>
            <button
              type="button"
              disabled={savingTests}
              onClick={() => handleSaveTestCases(qIdx, list)}
              style={{
                padding: "6px 14px",
                borderRadius: 7,
                border: "none",
                background: "#4f46e5",
                color: "#ffffff",
                fontSize: 12.5,
                fontWeight: 700,
                cursor: savingTests ? "wait" : "pointer",
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
              }}
            >
              <LuSave size={13} />
              <span>{savingTests ? "Syncing..." : "Save & Sync Test Cases"}</span>
            </button>
          </div>
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          {list.map((tr, tIdx) => (
            <button
              key={tIdx}
              type="button"
              onClick={() => handleToggleTestCase(qIdx, tIdx)}
              title="Click to toggle Pass / Fail"
              style={{
                padding: "5px 11px",
                borderRadius: 6,
                fontSize: 11.5,
                fontWeight: 700,
                border: `1px solid ${tr.passed ? "#86efac" : "#fca5a5"}`,
                background: tr.passed ? "var(--mz-green-bg)" : "var(--mz-red-bg)",
                color: tr.passed ? "#059669" : "#dc2626",
                cursor: "pointer",
              }}
            >
              Case {tIdx + 1}: {tr.passed ? "Passed" : "Failed"}
            </button>
          ))}
        </div>
      </div>
    );
  };

  const buildVideoSrc = (url) => {
    if (!url) return "";
    let fullUrl = url.startsWith("http") ? url : `${API_BASE}${url.startsWith("/") ? url : `/${url}`}`;
    const token = typeof localStorage !== "undefined" ? localStorage.getItem("token") : null;
    if (token && !fullUrl.includes("token=")) {
      const sep = fullUrl.includes("?") ? "&" : "?";
      fullUrl = `${fullUrl}${sep}token=${encodeURIComponent(token)}`;
    }
    return fullUrl;
  };

  const videoSrc = useMemo(() => buildVideoSrc(recording?.url), [recording?.url]);
  const cameraVideoSrc = useMemo(() => buildVideoSrc(cameraRecording?.url), [cameraRecording?.url]);

  if (loading) {
    return (
      <div className="mz-admin-view-container" style={{ padding: "24px 0" }}>
        <AdminCardGridSkeleton
          title="Syncing Proctoring Telemetry & Security Audit..."
          subtitle={`Loading session ${sessionId} evidence, violations, and recording metadata`}
          cards={4}
        />
      </div>
    );
  }

  if (!data?.success) {
    return (
      <div className="mz-admin-view-container" style={{ textAlign: "center", padding: "80px 20px" }}>
        <LuShieldAlert style={{ width: 44, height: 44, color: "#ef4444", margin: "0 auto 16px" }} />
        <h2 style={{ fontSize: 20, color: "var(--mz-text-primary)" }}>Proctored Session Not Found</h2>
        <p style={{ color: "var(--mz-text-muted)", marginBottom: 24 }}>Session ID "{sessionId}" does not exist in the database.</p>
        <button onClick={() => navigate("/admin/proctoring")} className="mz-admin-btn-primary">
          <LuArrowLeft /> Back to Proctoring
        </button>
      </div>
    );
  }

  return (
    <div className="mz-admin-view-container" style={{ maxWidth: 1300, margin: "0 auto", paddingBottom: 60 }}>
      {/* Top Breadcrumb & Action Row */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 20, flexWrap: "wrap", gap: 12 }}>
        <button
          onClick={() => navigate("/admin/proctoring")}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            background: "var(--mz-surface)",
            border: "1px solid var(--mz-border)",
            padding: "8px 14px",
            borderRadius: 8,
            fontSize: 13,
            fontWeight: 600,
            color: "var(--mz-text-secondary)",
            cursor: "pointer",
          }}
        >
          <LuArrowLeft style={{ width: 15, height: 15 }} />
          <span>Back to Proctoring</span>
        </button>

        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          {data?.linkedAttemptId && (
            <button
              onClick={() => window.open(`/admin/report/${sessionId}`, "_blank", "noopener,noreferrer")}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                background: "var(--mz-surface-subtle)",
                border: "1px solid var(--mz-border-strong)",
                padding: "8px 14px",
                borderRadius: 8,
                fontSize: 13,
                fontWeight: 600,
                color: "var(--mz-text-secondary)",
                cursor: "pointer",
              }}
            >
              <LuFileText style={{ width: 14, height: 14 }} />
              <span>Open Student Report</span>
              <LuExternalLink style={{ width: 11, height: 11, opacity: 0.7 }} />
            </button>
          )}

          <button
            onClick={fetchSessionDetails}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              background: "#4f46e5",
              color: "#ffffff",
              border: "none",
              padding: "8px 16px",
              borderRadius: 8,
              fontSize: 13,
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            <LuRefreshCw style={{ width: 13, height: 13 }} />
            <span>Sync Audit</span>
          </button>
        </div>
      </div>

      {/* Main Candidate & Session Info Card */}
      <div
        className="mz-admin-card"
        style={{
          padding: 24,
          marginBottom: 24,
          background: "linear-gradient(135deg, var(--mz-surface) 0%, var(--mz-surface-subtle) 100%)",
          border: "1px solid var(--mz-border)",
          boxShadow: "0 4px 12px rgba(15, 23, 42, 0.03)",
        }}
      >
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", flexWrap: "wrap", gap: 16 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
            <div
              style={{
                width: 54,
                height: 54,
                borderRadius: "50%",
                background: "var(--mz-indigo-border)",
                color: "#4338ca",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: 20,
                fontWeight: 800,
                border: "2px solid var(--mz-indigo-border)",
              }}
            >
              {(candidate.fullName || "C")[0].toUpperCase()}
            </div>
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <h2 style={{ margin: 0, fontSize: 20, fontWeight: 800, color: "var(--mz-text-primary)" }}>
                  {candidate.fullName || "Candidate"}
                </h2>
                <span
                  style={{
                    padding: "3px 8px",
                    borderRadius: 6,
                    fontSize: 11,
                    fontWeight: 700,
                    textTransform: "uppercase",
                    background:
                      session.status === "active"
                        ? "var(--mz-green-bg)"
                        : session.status === "submitted"
                        ? "var(--mz-blue-bg)"
                        : "var(--mz-red-bg)",
                    color:
                      session.status === "active"
                        ? "#059669"
                        : session.status === "submitted"
                        ? "#1d4ed8"
                        : "#dc2626",
                    border: `1px solid ${
                      session.status === "active"
                        ? "var(--mz-green-border)"
                        : session.status === "submitted"
                        ? "var(--mz-blue-border)"
                        : "var(--mz-red-border)"
                    }`,
                  }}
                >
                  ● {session.status}
                </span>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 12, marginTop: 4, fontSize: 13, color: "var(--mz-text-muted)" }}>
                <span style={{ display: "flex", alignItems: "center", gap: 4 }}>
                  <LuMail style={{ width: 13, height: 13 }} />
                  {candidate.email}
                </span>
                <span>•</span>
                <span>
                  Track: <strong style={{ color: "var(--mz-text-secondary)" }}>{session.trackId?.toUpperCase() || "CORE"}</strong>
                </span>
                <span>•</span>
                <span>
                  Session:{" "}
                  <code style={{ fontFamily: "monospace", fontSize: 12, background: "var(--mz-surface-muted)", padding: "2px 6px", borderRadius: 4 }}>
                    {session.sessionId}
                  </code>
                </span>
              </div>
            </div>
          </div>

          {/* Quick Metrics */}
          <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
            <div style={{ textAlign: "right" }}>
              <span style={{ fontSize: 11, fontWeight: 700, color: "var(--mz-text-subtle)", textTransform: "uppercase" }}>
                Score Awarded
              </span>
              <div style={{ fontSize: 24, fontWeight: 800, color: "var(--mz-text-primary)" }}>
                {session.score ?? 0}
                <span style={{ fontSize: 14, color: "var(--mz-text-subtle)", fontWeight: 500 }}> / {maxScore}</span>
              </div>
            </div>

            <div
              style={{
                padding: "8px 14px",
                borderRadius: 10,
                background: (session.violationsCount || 0) > 0 ? "var(--mz-red-bg)" : "var(--mz-green-bg)",
                border: `1px solid ${(session.violationsCount || 0) > 0 ? "var(--mz-red-border)" : "var(--mz-green-border)"}`,
                textAlign: "center",
              }}
            >
              <div style={{ fontSize: 11, fontWeight: 700, color: (session.violationsCount || 0) > 0 ? "#991b1b" : "#166534" }}>
                SECURITY VIOLATIONS
              </div>
              <div style={{ fontSize: 20, fontWeight: 800, color: (session.violationsCount || 0) > 0 ? "#dc2626" : "#15803d" }}>
                {session.violationsCount || 0} Events
              </div>
            </div>
          </div>
        </div>

        {/* Exam Title & Timing Sub-bar */}
        <div
          style={{
            marginTop: 18,
            paddingTop: 16,
            borderTop: "1px solid var(--mz-surface-muted)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 12,
            fontSize: 12.5,
            color: "var(--mz-text-secondary)",
          }}
        >
          <div>
            <strong>Assessment:</strong> {session.assessmentTitle || "Proctored Credential Examination"}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
            <span>
              <strong>Started:</strong> {new Date(session.createdAt || Date.now()).toLocaleString()}
            </span>
            <span>
              <strong>Duration:</strong>{" "}
              {session.durationSeconds > 0
                ? `${Math.floor(session.durationSeconds / 60)}m ${session.durationSeconds % 60}s`
                : recording.durationSeconds > 0
                ? `${Math.floor(recording.durationSeconds / 60)}m ${recording.durationSeconds % 60}s`
                : session.status === "active"
                ? "In Progress"
                : "Not Recorded"}
            </span>
          </div>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div style={{ display: "flex", gap: 8, marginBottom: 20, borderBottom: "1px solid var(--mz-border)", paddingBottom: 10, flexWrap: "wrap" }}>
        {[
          { key: "overview", label: "Telemetry & Overview", icon: LuShield },
          { key: "video", label: "Proctoring Stream Video", icon: LuPlay },
          { key: "camera", label: "Camera & Mic Recording", icon: LuCamera },
          { key: "violations", label: `Violations & Evidence (${violationsLog.length})`, icon: LuTriangleAlert },
          { key: "submission", label: "Submitted Code & Answers", icon: LuCode },
          { key: "marks", label: "Marks & Notifications Audit", icon: LuSparkles },
        ].map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                padding: "8px 16px",
                borderRadius: 8,
                border: "none",
                fontSize: 13,
                fontWeight: isActive ? 700 : 600,
                background: isActive ? "#4f46e5" : "var(--mz-surface-subtle)",
                color: isActive ? "#ffffff" : "var(--mz-text-muted)",
                cursor: "pointer",
                transition: "all 0.15s ease",
              }}
            >
              <Icon style={{ width: 15, height: 15 }} />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: TELEMETRY & HARDWARE OVERVIEW */}
      {activeTab === "overview" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          {/* Genuine Hardware & Environment Telemetry Grid */}
          <div className="mz-admin-grid-3">
            <div className="mz-admin-card" style={{ padding: 20 }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <div style={{ padding: 8, borderRadius: 8, background: "var(--mz-purple-bg)", color: "#6366f1" }}>
                    <LuCamera style={{ width: 18, height: 18 }} />
                  </div>
                  <div>
                    <h4 style={{ margin: 0, fontSize: 14, fontWeight: 700, color: "var(--mz-text-primary)" }}>Webcam Telemetry</h4>
                    <span style={{ fontSize: 11, color: "var(--mz-text-subtle)" }}>
                      {hardware.cameraLabel || "Device not captured"}
                    </span>
                  </div>
                </div>
                <span className={hardware.cameraStreamStatus === "Active" ? "mz-admin-badge-active" : "mz-admin-badge-muted"}>
                  {hardware.cameraStreamStatus || "Not Recorded"}
                </span>
              </div>
              <div style={{ fontSize: 12.5, color: "var(--mz-text-secondary)", lineHeight: 1.7 }}>
                <div>• Permission: <strong>{hardware.cameraPermission || "Not Captured"}</strong></div>
                <div>• Stream Status: <strong>{hardware.cameraStreamStatus || "Not Captured"}</strong></div>
                <div>• Disconnections: <strong>{hardware.cameraDisconnections !== undefined && hardware.cameraDisconnections !== null ? hardware.cameraDisconnections : "Not Captured"}</strong></div>
              </div>
            </div>

            <div className="mz-admin-card" style={{ padding: 20 }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <div style={{ padding: 8, borderRadius: 8, background: "var(--mz-blue-bg)", color: "#2563eb" }}>
                    <LuMic style={{ width: 18, height: 18 }} />
                  </div>
                  <div>
                    <h4 style={{ margin: 0, fontSize: 14, fontWeight: 700, color: "var(--mz-text-primary)" }}>Audio Telemetry</h4>
                    <span style={{ fontSize: 11, color: "var(--mz-text-subtle)" }}>
                      {hardware.microphoneLabel || "Device not captured"}
                    </span>
                  </div>
                </div>
                <span className={hardware.microphoneStreamStatus === "Active" ? "mz-admin-badge-active" : "mz-admin-badge-muted"}>
                  {hardware.microphoneStreamStatus || "Not Recorded"}
                </span>
              </div>
              <div style={{ fontSize: 12.5, color: "var(--mz-text-secondary)", lineHeight: 1.7 }}>
                <div>• Permission: <strong>{hardware.microphonePermission || "Not Captured"}</strong></div>
                <div>• Stream Status: <strong>{hardware.microphoneStreamStatus || "Not Captured"}</strong></div>
                <div>• Disconnections: <strong>{hardware.microphoneDisconnections !== undefined && hardware.microphoneDisconnections !== null ? hardware.microphoneDisconnections : "Not Captured"}</strong></div>
              </div>
            </div>

            <div className="mz-admin-card" style={{ padding: 20 }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <div style={{ padding: 8, borderRadius: 8, background: "var(--mz-green-bg)", color: "#059669" }}>
                    <LuMonitor style={{ width: 18, height: 18 }} />
                  </div>
                  <div>
                    <h4 style={{ margin: 0, fontSize: 14, fontWeight: 700, color: "var(--mz-text-primary)" }}>Display & Screen Lock</h4>
                    <span style={{ fontSize: 11, color: "var(--mz-text-subtle)" }}>
                      {hardware.displaySurface || "Surface not captured"}
                    </span>
                  </div>
                </div>
                <span className={hardware.fullscreen === "Enforced" || hardware.fullscreen === "Active" ? "mz-admin-badge-active" : "mz-admin-badge-muted"}>
                  {hardware.fullscreen || "Not Recorded"}
                </span>
              </div>
              <div style={{ fontSize: 12.5, color: "var(--mz-text-secondary)", lineHeight: 1.7 }}>
                <div>• Screen Share: <strong>{hardware.screenSharePermission || "Not Captured"} ({hardware.screenShareStreamStatus || "Not Recorded"})</strong></div>
                <div>• Window Focus: <strong>{hardware.windowFocused || "Not Captured"}</strong></div>
                <div>• Fullscreen Exits: <strong>{hardware.fullscreenExitsCount ?? hardware.fullscreenExits ?? "Not Captured"}</strong></div>
                <div>• Focus Losses: <strong>{hardware.focusLossCount ?? "Not Captured"}</strong></div>
              </div>
            </div>
          </div>

          {/* Captured Environment Metadata */}
          <div className="mz-admin-card" style={{ padding: 16 }}>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 20, fontSize: 12.5, color: "var(--mz-text-secondary)" }}>
              <span><strong>Browser:</strong> {hardware.browser || "Not Captured"}</span>
              <span><strong>Platform:</strong> {hardware.platform || "Not Captured"}</span>
              <span><strong>Screen Resolution:</strong> {hardware.screenResolution || "Not Captured"}</span>
              <span><strong>Viewport:</strong> {hardware.viewportResolution || "Not Captured"}{hardware.devicePixelRatio ? ` (${hardware.devicePixelRatio}x DPR)` : ""}</span>
              <span><strong>Connection:</strong> {hardware.connectionType || "Not Captured"}</span>
              <span><strong>Timezone:</strong> {hardware.timezone || "Not Captured"}</span>
              <span><strong>Battery:</strong> {hardware.batteryPercentage !== null && hardware.batteryPercentage !== undefined ? `${hardware.batteryPercentage}%${hardware.batteryCharging ? " (Charging)" : ""}` : "Not Captured"}</span>
              <span><strong>Recording State:</strong> {recording.status || "not_recorded"}</span>
              <span><strong>Last Telemetry Sync:</strong> {hardware.telemetryUpdatedAt ? new Date(hardware.telemetryUpdatedAt).toLocaleString() : "Not Captured"}</span>
            </div>
          </div>

          {/* Complete User Tab, Window & App-Switch Audit */}
          <div className="mz-admin-card" style={{ padding: 20 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12, flexWrap: "wrap", gap: 8 }}>
              <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: "var(--mz-text-primary)" }}>
                User Tab, Window &amp; Environment Telemetry
              </h3>
              <span style={{ fontSize: 11.5, color: "var(--mz-text-subtle)" }}>
                Verified Browser &amp; Screen-Share Telemetry
              </span>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 12, fontSize: 12.5, color: "var(--mz-text-secondary)" }}>
              <div style={{ padding: "10px 12px", borderRadius: 8, background: "var(--mz-surface-subtle)", border: "1px solid var(--mz-border)" }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: "var(--mz-text-subtle)", textTransform: "uppercase", marginBottom: 4 }}>Active Exam Tab</div>
                <div style={{ fontWeight: 700, color: "var(--mz-text-primary)" }}>{hardware.tabTitle || session.assessmentTitle || "Mastery Zone Assessment"}</div>
                <div style={{ fontSize: 11.5, color: "var(--mz-text-muted)", wordBreak: "break-all", marginTop: 2 }}>{hardware.tabUrl || hardware.tabPath || "Not Captured"}</div>
              </div>
              <div style={{ padding: "10px 12px", borderRadius: 8, background: "var(--mz-surface-subtle)", border: "1px solid var(--mz-border)" }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: "var(--mz-text-subtle)", textTransform: "uppercase", marginBottom: 4 }}>Shared Screen / Window Target</div>
                <div style={{ fontWeight: 700, color: "var(--mz-text-primary)" }}>Surface: {hardware.displaySurface || "Not Captured"}</div>
                <div style={{ fontSize: 11.5, color: "var(--mz-text-muted)", wordBreak: "break-all", marginTop: 2 }}>
                  Source Label: {hardware.screenShareLabel || "Not Captured"} • Multi-Monitor: {hardware.multiMonitorDetected === true ? "Yes (Extended)" : hardware.multiMonitorDetected === false ? "Single Display" : "Unknown"}
                </div>
              </div>
              <div style={{ padding: "10px 12px", borderRadius: 8, background: "var(--mz-surface-subtle)", border: "1px solid var(--mz-border)" }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: "var(--mz-text-subtle)", textTransform: "uppercase", marginBottom: 4 }}>Tab Visibility &amp; Navigation</div>
                <div style={{ fontWeight: 700, color: "var(--mz-text-primary)" }}>
                  Visibility: {hardware.visibilityState || "Not Captured"} • Focus: {hardware.windowFocused || "Not Captured"}
                </div>
                <div style={{ fontSize: 11.5, color: "var(--mz-text-muted)", marginTop: 2 }}>
                  Tab History Depth: {hardware.historyLength ?? "Not Captured"} • Language: {hardware.language || "Not Captured"}
                </div>
              </div>
            </div>
            <p style={{ margin: "10px 0 0", fontSize: 11.5, color: "var(--mz-text-subtle)" }}>
              Note: Web browsers restrict reading OS-level external application names or URLs of other tabs for security; every tab/app switch is logged below with timestamps and captured visually in the Violation Screenshots &amp; Continuous Screen Recording.
            </p>
          </div>

          {/* Quick Violations Preview */}
          <div className="mz-admin-card" style={{ padding: 20 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
              <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: "var(--mz-text-primary)" }}>
                Security Incident Summary
              </h3>
              <button
                onClick={() => setActiveTab("violations")}
                style={{ background: "none", border: "none", color: "#4f46e5", fontSize: 12.5, fontWeight: 700, cursor: "pointer" }}
              >
                View Full Timeline ({violationsLog.length}) →
              </button>
            </div>

            {violationsLog.length === 0 ? (
              hardware.telemetryUpdatedAt || hardware.monitoringActive ? (
                <div style={{ padding: 24, textAlign: "center", background: "var(--mz-green-bg)", borderRadius: 8, border: "1px solid var(--mz-green-border)", color: "#166534" }}>
                  <LuCircleCheck style={{ width: 24, height: 24, margin: "0 auto 8px" }} />
                  <p style={{ margin: 0, fontWeight: 700 }}>Zero Security Violations Recorded</p>
                  <span style={{ fontSize: 12 }}>Monitoring telemetry was captured during this session with no flagged infractions.</span>
                </div>
              ) : (
                <div style={{ padding: 24, textAlign: "center", background: "var(--mz-surface-subtle)", borderRadius: 8, border: "1px dashed var(--mz-border-strong)", color: "var(--mz-text-muted)" }}>
                  <LuShieldAlert style={{ width: 24, height: 24, margin: "0 auto 8px" }} />
                  <p style={{ margin: 0, fontWeight: 700, color: "var(--mz-text-primary)" }}>Monitoring Telemetry Not Captured</p>
                  <span style={{ fontSize: 12 }}>Zero violations are logged, and live hardware telemetry was not recorded for this session.</span>
                </div>
              )
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {violationsLog.slice(0, 3).map((v, i) => (
                  <div
                    key={v.eventId || i}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      padding: "10px 14px",
                      background: "var(--mz-red-bg)",
                      border: "1px solid var(--mz-red-border)",
                      borderRadius: 8,
                      fontSize: 12.5,
                      color: "#991b1b",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      <LuTriangleAlert style={{ width: 16, height: 16, color: "#dc2626" }} />
                      <div>
                        <strong>{v.type}:</strong> {v.detail || "No additional details recorded"}
                      </div>
                    </div>
                    <span style={{ fontSize: 11, color: "#b91c1c" }}>
                      {v.timestamp ? new Date(v.timestamp).toLocaleTimeString() : "Timestamp not recorded"}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2 & TAB 2B: PROCTORING STREAM VIDEO & SEPARATE CAMERA & MIC RECORDING */}
      {(activeTab === "video" || activeTab === "camera") && (() => {
        const isCameraTab = activeTab === "camera";
        const activeRec = isCameraTab ? cameraRecording : recording;
        const activeSrc = isCameraTab ? cameraVideoSrc : videoSrc;
        const playerId = isCameraTab ? "proctoring-camera-player" : "proctoring-video-player";
        const sectionTitle = isCameraTab
          ? "Candidate Camera & Microphone Recording"
          : "Continuous Proctoring Stream Recording";
        const sectionSubtitle = isCameraTab
          ? "Isolated webcam video and microphone audio stream captured separately from screen sharing."
          : "Full synchronized video of authorized screen, camera, and ambient audio capture.";
        const EmptyIcon = isCameraTab ? LuCamera : LuPlay;

        return (
          <div className="mz-admin-card" style={{ padding: 24 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16, flexWrap: "wrap", gap: 12 }}>
              <div>
                <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: "var(--mz-text-primary)" }}>
                  {sectionTitle}
                </h3>
                <p style={{ margin: "2px 0 0", fontSize: 12, color: "var(--mz-text-muted)" }}>
                  {sectionSubtitle}
                </p>
              </div>

              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span style={{ fontSize: 12, color: "var(--mz-text-muted)", fontWeight: 600 }}>Playback Speed:</span>
                {[1, 1.25, 1.5, 2].map((spd) => (
                  <button
                    key={spd}
                    onClick={() => {
                      setPlaybackSpeed(spd);
                      const vid = document.getElementById(playerId);
                      if (vid) vid.playbackRate = spd;
                    }}
                    style={{
                      padding: "3px 8px",
                      borderRadius: 6,
                      border: "1px solid var(--mz-border-strong)",
                      fontSize: 11.5,
                      fontWeight: playbackSpeed === spd ? 700 : 500,
                      background: playbackSpeed === spd ? "#4f46e5" : "var(--mz-surface)",
                      color: playbackSpeed === spd ? "#ffffff" : "var(--mz-text-secondary)",
                      cursor: "pointer",
                    }}
                  >
                    {spd}x
                  </button>
                ))}
              </div>
            </div>

            {activeSrc && activeRec.status === "available" ? (
              <div style={{ background: "#0f172a", borderRadius: 12, overflow: "hidden", position: "relative" }}>
                <RecordingVideo
                  key={playerId}
                  id={playerId}
                  recording={{
                    url: activeRec.url,
                    recordingId: activeRec.recordingId || sessionId,
                    durationSeconds: activeRec.durationSeconds || session?.durationSeconds || 0,
                    mimeType: activeRec.mimeType || "video/webm",
                    title: `${isCameraTab ? "Camera & Mic" : "Proctoring Stream"} - ${session?.assessmentTitle || "Session"}`,
                    candidateName: session?.candidate?.fullName || "",
                  }}
                  controls
                  playsInline
                  style={{ width: "100%", maxHeight: 520, display: "block" }}
                />
                <div
                  style={{
                    padding: "10px 16px",
                    background: "#1e293b",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    flexWrap: "wrap",
                    gap: 10,
                    fontSize: 12,
                    color: "var(--mz-text-subtle)",
                  }}
                >
                  <span>
                    Stream: <strong style={{ color: "#e2e8f0" }}>{isCameraTab ? "Camera + Microphone" : "Screen + Proctoring"}</strong> • MIME:{" "}
                    <code style={{ color: "#38bdf8" }}>{(activeRec.mimeType && activeRec.mimeType.startsWith("video/")) ? activeRec.mimeType : "video/webm"}</code> • Size:{" "}
                    <strong style={{ color: "#e2e8f0" }}>
                      {activeRec.fileSize ? `${(activeRec.fileSize / (1024 * 1024)).toFixed(2)} MB` : "Unknown"}
                    </strong> • Duration:{" "}
                    <strong style={{ color: "#e2e8f0" }}>
                      {activeRec.durationSeconds ? `${activeRec.durationSeconds}s` : "Not Recorded"}
                    </strong>
                  </span>
                  <span>Recording Status: <strong style={{ color: "#34d399" }}>Available (Verified)</strong></span>
                </div>
              </div>
            ) : (
              <div
                style={{
                  padding: "56px 20px",
                  textAlign: "center",
                  background: "var(--mz-surface-subtle)",
                  borderRadius: 12,
                  border: "2px dashed var(--mz-border-strong)",
                  color: "var(--mz-text-muted)",
                }}
              >
                <EmptyIcon style={{ width: 40, height: 40, color: "var(--mz-text-subtle)", margin: "0 auto 12px" }} />
                <h4 style={{ margin: 0, fontSize: 15, color: "var(--mz-text-primary)", textTransform: "capitalize" }}>
                  {isCameraTab ? "Camera & Mic Status" : "Recording Status"}: {String(activeRec.status || "not_recorded").replace(/_/g, " ")}
                </h4>
                <p style={{ margin: "6px 0 0", fontSize: 13 }}>
                  {activeRec.status === "recording"
                    ? `Live ${isCameraTab ? "camera & mic" : "session"} recording is currently in progress and will upload upon completion.`
                    : activeRec.status === "uploading" || activeRec.status === "processing"
                    ? `${isCameraTab ? "Camera & mic stream" : "Recorded stream"} is currently uploading/processing into persistent storage.`
                    : activeRec.status === "failed"
                    ? activeRec.error || `${isCameraTab ? "Camera & mic recording" : "Recording"} upload or verification failed for this session.`
                    : `No ${isCameraTab ? "camera & mic" : "proctoring"} video recording was captured or stored for this session.`}
                </p>
                {(activeRec.startedAt || activeRec.completedAt) && (
                  <p style={{ margin: "8px 0 0", fontSize: 11.5, color: "var(--mz-text-subtle)" }}>
                    {activeRec.startedAt ? `Started: ${new Date(activeRec.startedAt).toLocaleString()}` : ""}{" "}
                    {activeRec.completedAt ? `• Completed: ${new Date(activeRec.completedAt).toLocaleString()}` : ""}
                  </p>
                )}
              </div>
            )}
          </div>
        );
      })()}

      {/* TAB 3: CHRONOLOGICAL VIOLATIONS & EVIDENCE */}
      {activeTab === "violations" && (
        <div className="mz-admin-card" style={{ padding: 24 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 20 }}>
            <div>
              <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: "var(--mz-text-primary)" }}>
                Chronological Security Violation Timeline
              </h3>
              <p style={{ margin: "2px 0 0", fontSize: 12, color: "var(--mz-text-muted)" }}>
                Verified events logged with timestamps, severity classification, and captured screen evidence.
              </p>
            </div>
            <span
              style={{
                padding: "4px 10px",
                borderRadius: 8,
                fontSize: 12,
                fontWeight: 700,
                background: violationsLog.length > 0 ? "var(--mz-red-bg)" : "var(--mz-green-bg)",
                color: violationsLog.length > 0 ? "#b91c1c" : "#166534",
              }}
            >
              {violationsLog.length} Incidents Recorded
            </span>
          </div>

          {violationsLog.length === 0 ? (
            <div style={{ padding: 40, textAlign: "center", background: "var(--mz-surface-subtle)", borderRadius: 10, color: "var(--mz-text-muted)" }}>
              <LuCircleCheck style={{ width: 32, height: 32, color: "#10b981", margin: "0 auto 8px" }} />
              <h4 style={{ margin: 0, color: "var(--mz-text-primary)" }}>Clean Examination Session</h4>
              <p style={{ margin: "4px 0 0", fontSize: 13 }}>No violations or anomalies were detected during this attempt.</p>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              {violationsLog.map((v, idx) => {
                const isCritical = String(v.severity).toLowerCase() === "critical";
                const rawUrl = v.screenshotUrl
                  ? v.screenshotUrl.startsWith("http")
                    ? v.screenshotUrl
                    : `${API_BASE}${v.screenshotUrl}`
                  : null;
                const evidenceUrl =
                  rawUrl && authToken && !rawUrl.includes("token=")
                    ? `${rawUrl}${rawUrl.includes("?") ? "&" : "?"}token=${encodeURIComponent(authToken)}`
                    : rawUrl;

                return (
                  <div
                    key={v.eventId || idx}
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      padding: 16,
                      borderRadius: 10,
                      background: isCritical ? "var(--mz-red-bg)" : "var(--mz-amber-bg)",
                      border: `1px solid ${isCritical ? "var(--mz-red-border)" : "var(--mz-amber-bg)"}`,
                      gap: 12,
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                        <span
                          style={{
                            padding: "3px 8px",
                            borderRadius: 6,
                            fontSize: 11,
                            fontWeight: 800,
                            textTransform: "uppercase",
                            background: isCritical ? "#e11d48" : "#d97706",
                            color: "#ffffff",
                          }}
                        >
                          {v.severity || "WARNING"}
                        </span>
                        <strong style={{ fontSize: 14, color: "var(--mz-text-primary)" }}>{v.type}</strong>
                      </div>
                      <div style={{ display: "flex", alignItems: "center", gap: 12, fontSize: 12, color: "var(--mz-text-muted)" }}>
                        <span style={{ display: "flex", alignItems: "center", gap: 4 }}>
                          <LuClock style={{ width: 13, height: 13 }} />
                          {v.timestamp ? new Date(v.timestamp).toLocaleString() : "Timestamp not recorded"}
                        </span>
                        {v.durationSeconds ? (
                          <>
                            <span>•</span>
                            <span>Duration: {v.durationSeconds}s</span>
                          </>
                        ) : null}
                      </div>
                    </div>

                    <p style={{ margin: 0, fontSize: 13, color: "var(--mz-text-secondary)", lineHeight: 1.5 }}>
                      {v.detail || "No event description recorded."}
                    </p>

                    {/* Screenshot Evidence Container */}
                    <div>
                      {evidenceUrl ? (
                        <div style={{ display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap" }}>
                          <div
                            onClick={() => setLightboxImg(evidenceUrl)}
                            style={{
                              position: "relative",
                              width: 280,
                              height: 165,
                              borderRadius: 10,
                              overflow: "hidden",
                              border: "1px solid var(--mz-border-strong)",
                              cursor: "zoom-in",
                              boxShadow: "0 4px 14px rgba(0,0,0,0.12)",
                              background: "#0f172a",
                              flexShrink: 0,
                            }}
                            title="Click to inspect full-resolution evidence"
                          >
                            <img
                              src={evidenceUrl}
                              alt={`Evidence capture for ${v.type}`}
                              style={{ width: "100%", height: "100%", objectFit: "contain", display: "block" }}
                            />
                            <div
                              style={{
                                position: "absolute",
                                bottom: 8,
                                right: 8,
                                background: "rgba(15, 23, 42, 0.8)",
                                color: "#ffffff",
                                fontSize: 11,
                                fontWeight: 700,
                                padding: "4px 9px",
                                borderRadius: 6,
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 4,
                              }}
                            >
                              <LuMaximize size={11} />
                              <span>Expand</span>
                            </div>
                          </div>
                          <div style={{ fontSize: 12.5, color: "var(--mz-text-muted)", lineHeight: 1.6 }}>
                            <div style={{ fontWeight: 700, color: "var(--mz-text-primary)", fontSize: 13.5 }}>
                              Captured Screen / Camera Evidence
                            </div>
                            <div>Automatically captured at the exact moment of the violation.</div>
                            <button
                              type="button"
                              onClick={() => setLightboxImg(evidenceUrl)}
                              style={{
                                marginTop: 8,
                                padding: "5px 12px",
                                borderRadius: 7,
                                border: "1px solid var(--mz-indigo-border)",
                                background: "var(--mz-surface)",
                                color: "#4f46e5",
                                fontSize: 12,
                                fontWeight: 700,
                                cursor: "pointer",
                              }}
                            >
                              View Clear Full Picture
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div
                          style={{
                            padding: "8px 12px",
                            background: "rgba(0,0,0,0.03)",
                            borderRadius: 6,
                            fontSize: 12,
                            color: "var(--mz-text-muted)",
                            fontStyle: "italic",
                          }}
                        >
                          {v.screenshotReason || "No screenshot captured for this event"}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {lifecycleEvents.length > 0 && (
            <div style={{ marginTop: 24, paddingTop: 18, borderTop: "1px solid var(--mz-border)" }}>
              <h4 style={{ margin: "0 0 10px", fontSize: 13.5, fontWeight: 700, color: "var(--mz-text-secondary)" }}>
                Session Lifecycle Log ({lifecycleEvents.length})
              </h4>
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {lifecycleEvents.map((ev, i) => (
                  <div
                    key={ev.eventId || i}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      padding: "8px 12px",
                      borderRadius: 8,
                      background: "var(--mz-surface-subtle)",
                      fontSize: 12,
                      color: "var(--mz-text-secondary)",
                    }}
                  >
                    <span>
                      <strong>{ev.type}:</strong> {ev.detail || "Session event"}
                    </span>
                    <span style={{ color: "var(--mz-text-subtle)" }}>
                      {ev.timestamp ? new Date(ev.timestamp).toLocaleTimeString() : ""}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: SUBMITTED CODE & ANSWERS */}
      {activeTab === "submission" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          {questionsBreakdown.length === 0 ? (
            <div className="mz-admin-card" style={{ padding: 48, textAlign: "center", color: "var(--mz-text-muted)" }}>
              <LuCode style={{ width: 32, height: 32, margin: "0 auto 10px", color: "var(--mz-text-subtle)" }} />
              <h4 style={{ margin: 0, fontSize: 15, color: "var(--mz-text-primary)" }}>No submission recorded for this session</h4>
              <p style={{ margin: "6px 0 0", fontSize: 13 }}>
                The candidate has not submitted final code or answers yet, or no question breakdown was persisted.
              </p>
            </div>
          ) : (
            questionsBreakdown.map((q, idx) => (
              <div key={q.questionId || idx} className="mz-admin-card" style={{ padding: 24 }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
                  <div>
                    <span style={{ fontSize: 12, fontWeight: 700, color: "#4f46e5", textTransform: "uppercase" }}>
                      Question {idx + 1}
                    </span>
                    <h3 style={{ margin: "2px 0 0", fontSize: 16, fontWeight: 800, color: "var(--mz-text-primary)" }}>
                      {q.title || "Untitled Assessment Question"}
                    </h3>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span
                      style={{
                        padding: "4px 10px",
                        borderRadius: 6,
                        fontSize: 12,
                        fontWeight: 700,
                        background: q.status === "PASSED" ? "var(--mz-green-bg)" : q.status === "FAILED" ? "var(--mz-red-bg)" : "var(--mz-surface-subtle)",
                        color: q.status === "PASSED" ? "#059669" : q.status === "FAILED" ? "#dc2626" : "var(--mz-text-secondary)",
                      }}
                    >
                      {q.status || "NOT EVALUATED"}
                    </span>
                    <span style={{ fontSize: 13, fontWeight: 700, color: "var(--mz-text-primary)" }}>
                      {q.marksObtained !== undefined && q.marksObtained !== null ? `${q.marksObtained} / ${q.totalMarks ?? maxScore} pts` : "Marks not recorded"}
                    </span>
                  </div>
                </div>

                {q.description && (
                  <p style={{ fontSize: 13, color: "var(--mz-text-secondary)", marginBottom: 16, lineHeight: 1.6 }}>
                    {q.description}
                  </p>
                )}

                {q.submittedCode ? (
                  <div>
                    <div
                      style={{
                        padding: "8px 14px",
                        background: "#1e293b",
                        borderTopLeftRadius: 8,
                        borderTopRightRadius: 8,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        color: "var(--mz-text-subtle)",
                        fontSize: 12,
                      }}
                    >
                      <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
                        <LuCode style={{ width: 14, height: 14, color: "#38bdf8" }} />
                        Language: <strong style={{ color: "var(--mz-surface-subtle)" }}>{q.language || "Not Recorded"}</strong>
                      </span>
                      <span>
                        {q.totalTests !== null && q.totalTests !== undefined
                          ? `Test Cases: ${q.passedTests ?? 0}/${q.totalTests} Passed`
                          : "Test case results not recorded"}
                      </span>
                    </div>
                    <pre
                      style={{
                        margin: 0,
                        padding: 16,
                        background: "#0f172a",
                        color: "var(--mz-border)",
                        fontFamily: "monospace",
                        fontSize: 13,
                        lineHeight: 1.5,
                        borderBottomLeftRadius: 8,
                        borderBottomRightRadius: 8,
                        overflowX: "auto",
                        maxHeight: 320,
                      }}
                    >
                      <code>{q.submittedCode}</code>
                    </pre>
                  </div>
                ) : (
                  <div style={{ padding: 14, borderRadius: 8, background: "var(--mz-surface-subtle)", fontSize: 12.5, color: "var(--mz-text-muted)" }}>
                    No code submitted for this question.
                  </div>
                )}

                {renderTestCaseEditor(q, idx)}
              </div>
            ))
          )}
        </div>
      )}

      {/* TAB 5: MARKS & NOTIFICATIONS AUDIT */}
      {activeTab === "marks" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
          {/* Marks Editor Card */}
          <div className="mz-admin-card" style={{ padding: 24 }}>
            <h3 style={{ margin: "0 0 6px", fontSize: 16, fontWeight: 800, color: "var(--mz-text-primary)" }}>
              Evaluation Marks & Candidate Feedback
            </h3>
            <p style={{ margin: "0 0 20px", fontSize: 13, color: "var(--mz-text-muted)" }}>
              Modifying marks updates the student's report, progress records, and triggers multi-channel notification with read tracking.
            </p>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 20, marginBottom: 20 }}>
              <div>
                <label style={{ display: "block", fontSize: 12.5, fontWeight: 700, color: "var(--mz-text-secondary)", marginBottom: 6 }}>
                  Total Marks Awarded (Max: {maxScore})
                </label>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <input
                    type="number"
                    min="0"
                    max={maxScore}
                    value={editableScore}
                    onChange={(e) => setEditableScore(Math.min(maxScore, Math.max(0, Number(e.target.value))))}
                    style={{
                      width: 120,
                      padding: "8px 12px",
                      borderRadius: 8,
                      border: "1px solid var(--mz-border-strong)",
                      fontSize: 16,
                      fontWeight: 700,
                      outline: "none",
                    }}
                  />
                  <div style={{ display: "flex", gap: 6 }}>
                    <button
                      onClick={() => handleQuickAdd(5)}
                      style={{ padding: "6px 10px", borderRadius: 6, border: "1px solid var(--mz-border-strong)", background: "var(--mz-surface-subtle)", fontSize: 12, fontWeight: 600, cursor: "pointer" }}
                    >
                      +5
                    </button>
                    <button
                      onClick={() => handleQuickAdd(10)}
                      style={{ padding: "6px 10px", borderRadius: 6, border: "1px solid var(--mz-border-strong)", background: "var(--mz-surface-subtle)", fontSize: 12, fontWeight: 600, cursor: "pointer" }}
                    >
                      +10
                    </button>
                    <button
                      onClick={() => setEditableScore(maxScore)}
                      style={{ padding: "6px 10px", borderRadius: 6, border: "1px solid var(--mz-indigo-border)", background: "var(--mz-indigo-border)", color: "#4338ca", fontSize: 12, fontWeight: 700, cursor: "pointer" }}
                    >
                      Max
                    </button>
                  </div>
                </div>
                <div style={{ marginTop: 6, fontSize: 12, color: "var(--mz-text-muted)" }}>
                  Percentage: <strong>{currentPct}%</strong> • Grade: <strong>{currentPct >= 70 ? "Pass (Verified)" : "Failed"}</strong>
                </div>
              </div>

              <div>
                <label style={{ display: "block", fontSize: 12.5, fontWeight: 700, color: "var(--mz-text-secondary)", marginBottom: 6 }}>
                  Evaluation Status
                </label>
                <select
                  value={editableStatus}
                  onChange={(e) => setEditableStatus(e.target.value)}
                  style={{
                    width: "100%",
                    maxWidth: 240,
                    padding: "8px 12px",
                    borderRadius: 8,
                    border: "1px solid var(--mz-border-strong)",
                    fontSize: 13,
                    fontWeight: 600,
                    background: "var(--mz-surface)",
                    outline: "none",
                  }}
                >
                  <option value="submitted">Submitted & Passed</option>
                  <option value="terminated">Terminated (Disqualified)</option>
                  <option value="active">Active Monitoring</option>
                </select>
              </div>
            </div>

            <div style={{ marginBottom: 20 }}>
              <label style={{ display: "block", fontSize: 12.5, fontWeight: 700, color: "var(--mz-text-secondary)", marginBottom: 6 }}>
                Admin Feedback & Comment (Sent via Email & In-App Pop-up)
              </label>
              <textarea
                rows={3}
                value={adminComment}
                onChange={(e) => setAdminComment(e.target.value)}
                placeholder="Enter detailed feedback on the candidate's code, algorithmic complexity, or security integrity..."
                style={{
                  width: "100%",
                  padding: 12,
                  borderRadius: 8,
                  border: "1px solid var(--mz-border-strong)",
                  fontSize: 13,
                  outline: "none",
                  boxSizing: "border-box",
                  fontFamily: "inherit",
                }}
              />
            </div>

            <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 12 }}>
              <button
                onClick={handleSaveMarks}
                disabled={savingMarks}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 8,
                  padding: "10px 20px",
                  borderRadius: 8,
                  border: "none",
                  background: "#4f46e5",
                  color: "#ffffff",
                  fontSize: 13.5,
                  fontWeight: 700,
                  cursor: savingMarks ? "not-allowed" : "pointer",
                }}
              >
                <LuSave style={{ width: 16, height: 16 }} />
                <span>{savingMarks ? "Saving & Notifying..." : "Save Marks & Dispatch Notification"}</span>
              </button>
            </div>
          </div>

          {/* Test Cases Editor Card (Synced Everywhere) */}
          <div className="mz-admin-card" style={{ padding: 24 }}>
            <h3 style={{ margin: "0 0 6px", fontSize: 16, fontWeight: 800, color: "var(--mz-text-primary)" }}>
              Test Cases Editor
            </h3>
            <p style={{ margin: "0 0 18px", fontSize: 13, color: "var(--mz-text-muted)" }}>
              Edit passed/total test cases or toggle individual cases. Increasing the passed count automatically marks extra cases as Passed and syncs across the student report, cover page, and admin records.
            </p>
            {(questionsBreakdown.length > 0
              ? questionsBreakdown
              : [
                  {
                    title: session?.assessmentTitle || "Proctored Assessment",
                    passedTests: session?.submissionResult?.passedTests ?? 0,
                    totalTests: session?.submissionResult?.totalTests || 10,
                    testResults: session?.submissionResult?.testResults || [],
                  },
                ]
            ).map((q, qIdx) => renderTestCaseEditor(q, qIdx, { showHeaderTitle: true }))}
          </div>

          {/* Multi-Channel Notification Read Tracker Card */}
          <div className="mz-admin-card" style={{ padding: 24 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
              <div>
                <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: "var(--mz-text-primary)" }}>
                  Notification Delivery & Read Tracking
                </h3>
                <span style={{ fontSize: 12, color: "var(--mz-text-muted)" }}>
                  Real-time status of candidate email and in-app alert receipt.
                </span>
              </div>
              <button
                onClick={handleMarkViewed}
                style={{
                  padding: "5px 12px",
                  borderRadius: 6,
                  border: "1px solid var(--mz-border-strong)",
                  background: "var(--mz-surface)",
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                Mark Viewed by Student
              </button>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 16 }}>
              <div style={{ padding: 14, borderRadius: 8, background: "var(--mz-surface-subtle)", border: "1px solid var(--mz-border)" }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: "var(--mz-text-secondary)", marginBottom: 4 }}>
                  SMTP EMAIL DISPATCH
                </div>
                {session.notificationEmailSent ? (
                  <div style={{ display: "flex", alignItems: "center", gap: 6, color: "#059669", fontWeight: 700, fontSize: 13 }}>
                    <LuCircleCheck style={{ width: 16, height: 16 }} />
                    <span>Delivered to {candidate.email}</span>
                  </div>
                ) : (
                  <div style={{ display: "flex", alignItems: "center", gap: 6, color: "var(--mz-text-subtle)", fontSize: 13 }}>
                    <span>Pending Mark Update</span>
                  </div>
                )}
              </div>

              <div style={{ padding: 14, borderRadius: 8, background: "var(--mz-surface-subtle)", border: "1px solid var(--mz-border)" }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: "var(--mz-text-secondary)", marginBottom: 4 }}>
                  IN-APP POP-UP READ RECEIPT
                </div>
                {session.notificationViewed ? (
                  <div style={{ display: "flex", alignItems: "center", gap: 6, color: "#059669", fontWeight: 700, fontSize: 13 }}>
                    <LuCircleCheck style={{ width: 16, height: 16 }} />
                    <span>Viewed by candidate on {new Date(session.notificationViewedAt || Date.now()).toLocaleTimeString()}</span>
                  </div>
                ) : session.notificationSent ? (
                  <div style={{ display: "flex", alignItems: "center", gap: 6, color: "#d97706", fontWeight: 700, fontSize: 13 }}>
                    <LuClock style={{ width: 16, height: 16 }} />
                    <span>Delivered • Unread by candidate</span>
                  </div>
                ) : (
                  <div style={{ color: "var(--mz-text-subtle)", fontSize: 13 }}>
                    <span>No notifications dispatched yet</span>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Audit History Log */}
          <div className="mz-admin-card" style={{ padding: 24 }}>
            <h3 style={{ margin: "0 0 16px", fontSize: 15, fontWeight: 700, color: "var(--mz-text-primary)" }}>
              Marks Modification Audit History
            </h3>

            {marksHistory.length === 0 ? (
              <p style={{ color: "var(--mz-text-subtle)", fontSize: 13, margin: 0 }}>
                No prior revisions recorded. Current score is the initial evaluation.
              </p>
            ) : (
              <table className="mz-admin-table">
                <thead>
                  <tr>
                    <th>Revision Timestamp</th>
                    <th>Previous Score</th>
                    <th>Updated Score</th>
                    <th>Modified By</th>
                    <th>Admin Feedback Note</th>
                  </tr>
                </thead>
                <tbody>
                  {marksHistory.map((h, i) => (
                    <tr key={i}>
                      <td>{new Date(h.modifiedAt).toLocaleString()}</td>
                      <td>{h.oldScore ?? 0} pts</td>
                      <td style={{ fontWeight: 700, color: "#4f46e5" }}>{h.newScore} pts</td>
                      <td>{h.modifiedBy || "Super Admin"}</td>
                      <td style={{ color: "var(--mz-text-secondary)" }}>{h.adminNote || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* Lightbox Modal for Screenshots */}
      {lightboxImg && (
        <div
          onClick={() => setLightboxImg(null)}
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.85)",
            zIndex: 9999,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 24,
            cursor: "zoom-out",
          }}
        >
          <div style={{ maxWidth: "94vw", maxHeight: "90vh", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <img
              src={lightboxImg}
              alt="Violation evidence high resolution"
              style={{ maxWidth: "94vw", maxHeight: "90vh", width: "auto", height: "auto", objectFit: "contain", display: "block", borderRadius: 8, boxShadow: "0 10px 40px rgba(0,0,0,0.5)" }}
            />
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminProctoringAuditDetail;
