import React, { useState, useEffect, useMemo, useRef, useCallback } from "react";
import Editor from "@monaco-editor/react";
import { useNavigate, useParams } from "react-router-dom";
import {
  FiArrowLeft,
  FiCode,
  FiClock,
  FiSend,
  FiGrid,
  FiCheckSquare,
  FiEdit3,
  FiFileText,
  FiCheck,
  FiCopy,
  FiMaximize2,
  FiMinimize2,
  FiDownload,
  FiRotateCcw,
  FiRefreshCw,
  FiPlay,
  FiTerminal,
  FiAward,
  FiAlertTriangle,
  FiExternalLink,
  FiPlus,
  FiZap,
} from "react-icons/fi";
import "./projectWorkspace.css";
import AssessmentSubmissionFlow from "./AssessmentSubmissionFlow";
import ThemeToggle from "./ThemeToggle.jsx";
import { deduplicatedFetch } from "../utils/apiClient";
import { useTheme } from "../context/ThemeContext.jsx";
import { getProjectById } from "../data/projectsCatalog";
import TestCaseExecutionPanel from "./TestCaseExecutionPanel";

const API_BASE_URL = import.meta.env.VITE_API_URL || "";

function getEditorLanguage(fileName = "", fallback = "javascript") {
  const lower = String(fileName).toLowerCase();
  if (lower.endsWith(".py")) return "python";
  if (lower.endsWith(".java")) return "java";
  if (lower.endsWith(".cpp") || lower.endsWith(".cc") || lower.endsWith(".h")) return "cpp";
  if (lower.endsWith(".html")) return "html";
  if (lower.endsWith(".css")) return "css";
  if (lower.endsWith(".json")) return "json";
  return fallback || "javascript";
}

function formatLanguageDisplay(lang = "javascript") {
  const lower = String(lang || "javascript").toLowerCase();
  if (lower === "javascript" || lower === "js") return "JavaScript";
  if (lower === "python" || lower === "py") return "Python";
  if (lower === "java") return "Java";
  if (lower === "cpp" || lower === "c++") return "C++";
  return String(lang).charAt(0).toUpperCase() + String(lang).slice(1);
}

function formatCountdown(seconds) {
  const s = Math.max(0, Math.floor(Number(seconds) || 0));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function getProjectProTip(project) {
  if (project?.proTip) return project.proTip;
  const lang = String(project?.starterLanguage || "javascript").toLowerCase();
  const title = String(project?.title || "").toLowerCase();
  if (title.includes("portfolio")) {
    return "Use clean modular functions and structured JSON output for a resilient portfolio architecture.";
  }
  if (lang === "python") {
    return "Keep your Python modules pure, handle edge-case inputs defensively, and emit valid JSON to stdout.";
  }
  if (lang === "java") {
    return "Ensure your Main entry class and service classes handle null/invalid payloads without uncaught exceptions.";
  }
  return "Modularize your business logic across workspace files and verify edge cases with Run Project before submitting.";
}

export function ProjectWorkspaceModal({ project: initialProject, onClose, onProjectStateUpdated, isStandalone = false }) {
  const navigate = useNavigate();
  const { projectId: routeProjectId } = useParams();
  const { isDark } = useTheme();
  const token = localStorage.getItem("token");
  const projectId = initialProject?.id || initialProject?._id || routeProjectId;
  const fallbackSpec = useMemo(() => getProjectById(projectId), [projectId]);

  const currentUserId = (() => {
    try {
      const rawUser = localStorage.getItem("user");
      if (rawUser) {
        const u = JSON.parse(rawUser);
        const uid = u._id || u.id || u.userId || "";
        return uid !== "guest" ? uid : "";
      }
    } catch {}
    return "";
  })();

  const [projectSpec, setProjectSpec] = useState(() => {
    if (initialProject && initialProject.problemStatement) return initialProject;
    return fallbackSpec || initialProject || null;
  });
  const [files, setFiles] = useState(() => {
    // Check user-scoped localStorage backup first if available
    try {
      if (currentUserId) {
        const localKey = `mz_${currentUserId}_proj_draft_${initialProject?.id || routeProjectId}`;
        const savedDraft = localStorage.getItem(localKey);
        if (savedDraft) {
          const parsed = JSON.parse(savedDraft);
          if (Array.isArray(parsed?.files) && parsed.files.length > 0) {
            return parsed.files;
          }
        }
      }
    } catch {}
    const candidateFiles =
      Array.isArray(initialProject?.files) && initialProject.files.length > 0 && initialProject.files.some((f) => f.content)
        ? initialProject.files
        : Array.isArray(fallbackSpec?.files) && fallbackSpec.files.length > 0
        ? fallbackSpec.files
        : Array.isArray(initialProject?.files) && initialProject.files.length > 0
        ? initialProject.files
        : [];
    return candidateFiles.length > 0
      ? candidateFiles.map((f, idx) => ({
          id: f.id || `file_${idx}`,
          name: f.name,
          language: f.language || getEditorLanguage(f.name, initialProject?.starterLanguage || fallbackSpec?.starterLanguage),
          content: f.content || "",
        }))
      : [{ id: "file_0", name: "main.js", language: "javascript", content: "" }];
  });

  const [activeFileIdx, setActiveFileIdx] = useState(0);
  const [checkedTasks, setCheckedTasks] = useState(initialProject?.userState?.checkedTasks || []);
  const [userState, setUserState] = useState(initialProject?.userState || {});

  // Navigation & View Tabs (Strictly NO Evaluation or Report tabs during active assessment)
  const [topNavTab, setTopNavTab] = useState("problem"); // "overview" | "problem" | "editor" | "testcases"
  const [bottomTab, setBottomTab] = useState("testcases"); // "testcases" | "console" | "output"
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Lock underlying page scroll while Project Workspace is open & exit browser fullscreen on close
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
      const fsEl =
        document.fullscreenElement ||
        document.webkitFullscreenElement ||
        document.mozFullScreenElement ||
        document.msFullscreenElement;
      if (fsEl) {
        const exit =
          document.exitFullscreen ||
          document.webkitExitFullscreen ||
          document.mozCancelFullScreen ||
          document.msExitFullscreen;
        if (exit) {
          Promise.resolve(exit.call(document)).catch(() => {});
        }
      }
    };
  }, []);

  // Sync Escape / native browser fullscreen exit with local fullscreen state
  useEffect(() => {
    const handleFsChange = () => {
      const fsEl =
        document.fullscreenElement ||
        document.webkitFullscreenElement ||
        document.mozFullScreenElement ||
        document.msFullscreenElement;
      if (!fsEl) {
        setIsFullscreen(false);
      }
    };
    document.addEventListener("fullscreenchange", handleFsChange);
    document.addEventListener("webkitfullscreenchange", handleFsChange);
    return () => {
      document.removeEventListener("fullscreenchange", handleFsChange);
      document.removeEventListener("webkitfullscreenchange", handleFsChange);
    };
  }, []);

  const toggleWorkspaceFullscreen = () => {
    const next = !isFullscreen;
    setIsFullscreen(next);
    const rootEl = document.documentElement;
    if (next) {
      const req =
        rootEl.requestFullscreen ||
        rootEl.webkitRequestFullscreen ||
        rootEl.mozRequestFullScreen ||
        rootEl.msRequestFullscreen;
      if (req) {
        Promise.resolve(req.call(rootEl)).catch(() => {});
      }
    } else {
      const fsEl =
        document.fullscreenElement ||
        document.webkitFullscreenElement ||
        document.mozFullScreenElement ||
        document.msFullscreenElement;
      if (fsEl) {
        const exit =
          document.exitFullscreen ||
          document.webkitExitFullscreen ||
          document.mozCancelFullScreen ||
          document.msExitFullscreen;
        if (exit) {
          Promise.resolve(exit.call(document)).catch(() => {});
        }
      }
    }
  };

  // Timer & Auto-Save Telemetry
  const [timeLeftSeconds, setTimeLeftSeconds] = useState(6312); // 01:45:12 matching blueprint
  const [startTimeMs] = useState(() => Date.now());
  const [isLoadingWorkspace, setIsLoadingWorkspace] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [lastSavedAt, setLastSavedAt] = useState(() => Date.now());
  const [secondsSinceSave, setSecondsSinceSave] = useState(2);
  const [copiedCode, setCopiedCode] = useState(false);

  // Real-Time Execution & Test Case States
  const [customInput, setCustomInput] = useState(
    initialProject?.testCases?.[0]?.input && !initialProject?.testCases?.[0]?.isHidden
      ? initialProject.testCases[0].input
      : ""
  );
  const [liveOutputData, setLiveOutputData] = useState(null);
  const [testSuiteResults, setTestSuiteResults] = useState(null);
  const [isRunningProject, setIsRunningProject] = useState(false);
  const [isRunningTests, setIsRunningTests] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showSubmitConfirmModal, setShowSubmitConfirmModal] = useState(false);
  const [showPartyBlaster, setShowPartyBlaster] = useState(false);
  const [statusToast, setStatusToast] = useState(null);
  const partyTimerRef = useRef(null);

  const triggerPartyBlaster = useCallback(() => {
    setShowPartyBlaster(false);
    requestAnimationFrame(() => {
      setShowPartyBlaster(true);
    });
    if (partyTimerRef.current) clearTimeout(partyTimerRef.current);
    partyTimerRef.current = setTimeout(() => {
      setShowPartyBlaster(false);
    }, 2900);
  }, []);

  // Post-Submission Result Screen State (Shown ONLY after Submit Project)
  const [submissionResultModal, setSubmissionResultModal] = useState(null);
  const [projectReportReadyData, setProjectReportReadyData] = useState(null);

  const editorSectionRef = useRef(null);
  const bottomPanelRef = useRef(null);
  const hasMountedRef = useRef(false);
  const autoSaveTimerRef = useRef(null);
  const autoRunTimerRef = useRef(null);

  // Countdown clock (ticks every second) & "Auto Saved • Xs ago" ticker
  useEffect(() => {
    const interval = setInterval(() => {
      setTimeLeftSeconds((prev) => (prev > 0 ? prev - 1 : 0));
      setSecondsSinceSave(Math.max(1, Math.floor((Date.now() - lastSavedAt) / 1000)));
    }, 1000);
    return () => clearInterval(interval);
  }, [lastSavedAt]);

  // Security guard against backward swipe/navigation during or after project submission
  useEffect(() => {
    window.history.pushState(null, "", window.location.href);
    const handlePopState = () => {
      const pId = projectSpec?.id || projectId;
      const isEnded =
        sessionStorage.getItem(`mz_proj_submitted_${pId}`) === "true" ||
        (currentUserId && sessionStorage.getItem(`mz_${currentUserId}_proj_submitted_${pId}`) === "true");
      if (isEnded || submissionResultModal) {
        navigate("/coding?tab=projects", { replace: true });
      }
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [projectSpec, projectId, currentUserId, submissionResultModal, navigate]);

  // Fetch full project workspace state from backend on mount
  useEffect(() => {
    if (!projectId) return;
    let cancelled = false;
    setIsLoadingWorkspace(true);

    deduplicatedFetch(`${API_BASE_URL}/api/projects/${projectId}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      cacheTtlMs: 5000,
    })
      .then((r) => r.json())
      .then((data) => {
        if (cancelled || !data?.success) return;
        if (data.project) {
          setProjectSpec((prev) => ({
            ...(fallbackSpec || {}),
            ...data.project,
            problemStatement: data.project.problemStatement || fallbackSpec?.problemStatement || prev?.problemStatement,
            objectives: (data.project.objectives?.length ? data.project.objectives : fallbackSpec?.objectives) || prev?.objectives || [],
            milestones: (data.project.milestones?.length ? data.project.milestones : fallbackSpec?.milestones) || prev?.milestones || [],
            testCases: (data.project.testCases?.length ? data.project.testCases : fallbackSpec?.testCases) || prev?.testCases || [],
            files: (data.project.files?.length ? data.project.files : fallbackSpec?.files) || prev?.files || [],
            ioSpecification: data.project.ioSpecification || fallbackSpec?.ioSpecification || prev?.ioSpecification || {},
          }));
          if (!customInput && (data.project.testCases?.[0]?.input || fallbackSpec?.testCases?.[0]?.input)) {
            const firstInput = data.project.testCases?.[0]?.input || fallbackSpec?.testCases?.[0]?.input;
            if (firstInput && !firstInput.includes("[Hidden")) {
              setCustomInput(firstInput);
            }
          }
        }
        if (Array.isArray(data.workspace?.files) && data.workspace.files.length > 0) {
          const loadedFiles = data.workspace.files.map((f, idx) => ({
            id: f.id || `file_${idx}`,
            name: f.name,
            language: f.language || getEditorLanguage(f.name, data.project?.starterLanguage),
            content: f.content ?? "",
          }));
          setFiles(loadedFiles);
          setActiveFileIdx(0);
          try {
            if (currentUserId) {
              localStorage.setItem(
                `mz_${currentUserId}_proj_draft_${projectId}`,
                JSON.stringify({ files: loadedFiles, updatedAt: Date.now() })
              );
            }
          } catch {}
        }
        if (Array.isArray(data.workspace?.checkedTasks)) {
          setCheckedTasks(data.workspace.checkedTasks);
        }
        if (data.workspace) {
          setUserState((prev) => ({
            ...prev,
            status: String(data.workspace.status || prev.status || "in_progress").toLowerCase(),
            passed: Boolean(data.workspace.passed && data.workspace.badgeAwarded),
            badgeAwarded: Boolean(data.workspace.passed && data.workspace.badgeAwarded),
            attemptsCount: data.workspace.attemptsCount || 0,
            bestScore: data.workspace.bestScore || 0,
            bestGrade: data.workspace.bestGrade || "",
            latestReportSessionId: data.workspace.latestReportSessionId || "",
          }));
        }
        hasMountedRef.current = true;
      })
      .catch((err) => {
        console.error("Failed to load project workspace:", err);
        hasMountedRef.current = true;
      })
      .finally(() => {
        if (!cancelled) setIsLoadingWorkspace(false);
      });

    return () => {
      cancelled = true;
    };
  }, [projectId, token]);

  const activeFile = files[activeFileIdx] || files[0] || {
    name: "main.js",
    language: "javascript",
    content: "",
  };

  // Persist workspace to backend + localStorage
  const persistWorkspace = useCallback(
    async (filesToSave, tasksToSave, silent = true) => {
      if (!projectId) return;
      try {
        if (currentUserId) {
          localStorage.setItem(
            `mz_${currentUserId}_proj_draft_${projectId}`,
            JSON.stringify({ files: filesToSave, checkedTasks: tasksToSave, updatedAt: Date.now() })
          );
        }
      } catch {}

      if (!token) return;
      setIsSaving(true);
      try {
        const elapsed = Math.max(5, Math.round((Date.now() - startTimeMs) / 1000));
        const res = await fetch(`${API_BASE_URL}/api/projects/${projectId}/save`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            files: filesToSave,
            checkedTasks: tasksToSave,
            timeSpentSeconds: elapsed,
          }),
        });
        const data = await res.json();
        if (data?.success) {
          setLastSavedAt(Date.now());
          setSecondsSinceSave(1);
          if (!silent) {
            setStatusToast({ type: "success", text: "Workspace saved." });
          }
          if (onProjectStateUpdated) onProjectStateUpdated();
      try {
        window.dispatchEvent(new CustomEvent("mz_reports_updated", { detail: { sessionId: sub.sessionId, report: reportEntry } }));
        window.dispatchEvent(new CustomEvent("mz_submission_updated", { detail: { sessionId: sub.sessionId, type: "project" } }));
      } catch {}
        }
      } catch (err) {
        if (!silent) {
          setStatusToast({ type: "error", text: `Auto-save error: ${err.message}` });
        }
      } finally {
        setIsSaving(false);
      }
    },
    [projectId, token, startTimeMs, onProjectStateUpdated]
  );

  // Execute custom/default input in real sandbox (used for live debounced execution & Console)
  const executeLiveSandbox = useCallback(
    async (currentFiles, inputPayload, switchTab = false) => {
      if (!token || !projectId) return;
      setIsRunningProject(true);
      if (switchTab) {
        setBottomTab("output");
      }
      try {
        const res = await fetch(`${API_BASE_URL}/api/projects/${projectId}/run`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            mode: "custom",
            files: currentFiles,
            customInput:
              inputPayload !== undefined
                ? inputPayload
                : customInput || projectSpec?.testCases?.[0]?.input || "",
          }),
        });
        const data = await res.json();
        setLiveOutputData({
          ok: Boolean(data.ok ?? data.success),
          output: data.output || "",
          error: data.error || "",
          durationMs: data.durationMs || 1,
          inputUsed: data.inputUsed || customInput || "",
          timestamp: new Date().toLocaleTimeString(),
        });
      } catch (err) {
        setLiveOutputData({
          ok: false,
          output: "",
          error: err.message,
          durationMs: 0,
          timestamp: new Date().toLocaleTimeString(),
        });
      } finally {
        setIsRunningProject(false);
      }
    },
    [token, projectId, customInput, projectSpec]
  );

  // Handle code edits with debounced Auto-Save AND debounced Live Output Execution
  const handleCodeChange = (val) => {
    const updatedContent = val ?? "";
    const nextFiles = files.map((f, idx) =>
      idx === activeFileIdx ? { ...f, content: updatedContent } : f
    );
    setFiles(nextFiles);

    // Save immediately to localStorage for instant crash recovery
    try {
      if (currentUserId) {
        localStorage.setItem(
          `mz_${currentUserId}_proj_draft_${projectId}`,
          JSON.stringify({ files: nextFiles, checkedTasks, updatedAt: Date.now() })
        );
      }
    } catch {}

    // Debounced backend auto-save (750ms)
    if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
    autoSaveTimerRef.current = setTimeout(() => {
      persistWorkspace(nextFiles, checkedTasks, true);
    }, 750);

    // Debounced live execution output update (1150ms)
    if (autoRunTimerRef.current) clearTimeout(autoRunTimerRef.current);
    autoRunTimerRef.current = setTimeout(() => {
      executeLiveSandbox(nextFiles, customInput, false);
    }, 1150);
  };

  useEffect(() => {
    return () => {
      if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
      if (autoRunTimerRef.current) clearTimeout(autoRunTimerRef.current);
    };
  }, []);

  // Run Project (Executes both live output AND test cases so Output, Console, and Test Cases all update)
  const handleRunProject = async () => {
    if (!projectId) return;
    setIsRunningProject(true);
    setIsRunningTests(true);
    setStatusToast(null);

    const activeAuthToken = localStorage.getItem("token") || localStorage.getItem("Step2Dev_token") || token || "";
    try {
      const authHeaders = {
        "Content-Type": "application/json",
        ...(activeAuthToken ? { Authorization: `Bearer ${activeAuthToken}` } : {}),
      };
      const [customRes, testsRes] = await Promise.all([
        fetch(`${API_BASE_URL}/api/projects/${projectId}/run`, {
          method: "POST",
          headers: authHeaders,
          body: JSON.stringify({
            mode: "custom",
            files,
            customInput: customInput || projectSpec?.testCases?.[0]?.input || "",
          }),
        }).then((r) => r.json()),
        fetch(`${API_BASE_URL}/api/projects/${projectId}/run`, {
          method: "POST",
          headers: authHeaders,
          body: JSON.stringify({
            mode: "tests",
            files,
            checkedTasks,
          }),
        }).then((r) => r.json()),
      ]);

      if (customRes?.isUnavailable || testsRes?.isUnavailable) {
        setStatusToast({
          type: "error",
          text: customRes?.error || testsRes?.error || "Isolated execution service is currently unavailable.",
        });
      }

      setLiveOutputData({
        ok: Boolean((customRes.ok ?? customRes.success) && !customRes.isUnavailable),
        output: customRes.output || "",
        error: customRes.error || testsRes?.error || "",
        durationMs: customRes.durationMs || 1,
        inputUsed: customRes.inputUsed || customInput || "",
        timestamp: new Date().toLocaleTimeString(),
      });

      const testResults = testsRes?.testResults || testsRes?.evaluation?.testResults || [];
      const passedCount = testsRes?.passedTests ?? testsRes?.evaluation?.passedTests ?? 0;
      const totalCount = testsRes?.totalTests ?? testsRes?.evaluation?.totalTests ?? testResults.length;

      setTestSuiteResults({
        testResults,
        passedTests: passedCount,
        totalTests: totalCount,
        timestamp: new Date().toLocaleTimeString(),
      });
      if (totalCount > 0 && passedCount === totalCount) {
        triggerPartyBlaster();
      }

      setLastSavedAt(Date.now());
      setSecondsSinceSave(1);
      if (onProjectStateUpdated) onProjectStateUpdated();
      try {
        window.dispatchEvent(new CustomEvent("mz_reports_updated", { detail: { sessionId: sub.sessionId, report: reportEntry } }));
        window.dispatchEvent(new CustomEvent("mz_submission_updated", { detail: { sessionId: sub.sessionId, type: "project" } }));
      } catch {}
    } catch (err) {
      setStatusToast({ type: "error", text: `Execution failed: ${err.message}` });
    } finally {
      setIsRunningProject(false);
      setIsRunningTests(false);
    }
  };

  // Run Tests specifically and focus Test Cases tab
  const handleRunTests = async () => {
    if (!projectId) return;
    setIsRunningTests(true);
    setBottomTab("testcases");
    setStatusToast(null);
    const activeAuthToken = localStorage.getItem("token") || localStorage.getItem("Step2Dev_token") || token || "";
    try {
      const res = await fetch(`${API_BASE_URL}/api/projects/${projectId}/run`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(activeAuthToken ? { Authorization: `Bearer ${activeAuthToken}` } : {}),
        },
        body: JSON.stringify({
          mode: "tests",
          files,
          checkedTasks,
        }),
      });
      const data = await res.json();
      if (data?.isUnavailable || (!res.ok && data?.error)) {
        setStatusToast({
          type: "error",
          text: data.error || "Isolated execution service is currently unavailable.",
        });
      }
      const testResults = data?.testResults || data?.evaluation?.testResults || [];
      const passedCount = data?.passedTests ?? data?.evaluation?.passedTests ?? 0;
      const totalCount = data?.totalTests ?? data?.evaluation?.totalTests ?? testResults.length;

      setTestSuiteResults({
        testResults,
        passedTests: passedCount,
        totalTests: totalCount,
        timestamp: new Date().toLocaleTimeString(),
      });
      if (totalCount > 0 && passedCount === totalCount) {
        triggerPartyBlaster();
      }

      if (testResults[0]) {
        setLiveOutputData({
          ok: !testResults[0].error || testResults[0].passed,
          output: testResults[0].actualOutput || "",
          error: testResults[0].passed ? "" : testResults[0].error || "",
          durationMs: testResults[0].durationMs || 1,
          inputUsed: testResults[0].input || "",
          timestamp: new Date().toLocaleTimeString(),
        });
      }

      setLastSavedAt(Date.now());
      setSecondsSinceSave(1);
      if (onProjectStateUpdated) onProjectStateUpdated();
      try {
        window.dispatchEvent(new CustomEvent("mz_reports_updated", { detail: { sessionId: sub.sessionId, report: reportEntry } }));
        window.dispatchEvent(new CustomEvent("mz_submission_updated", { detail: { sessionId: sub.sessionId, type: "project" } }));
      } catch {}
    } catch (err) {
      setStatusToast({ type: "error", text: `Test execution error: ${err.message}` });
    } finally {
      setIsRunningTests(false);
    }
  };

  const effectiveTestCases = useMemo(() => {
    if (testSuiteResults && Array.isArray(testSuiteResults.testResults) && testSuiteResults.testResults.length > 0) {
      return testSuiteResults.testResults;
    }
    const rawCases = projectSpec?.testCases || fallbackSpec?.testCases || [];
    return rawCases.map((tc, idx) => ({
      testIndex: tc.testIndex || idx + 1,
      name: tc.name || `Test Case #${idx + 1}`,
      input: tc.input || "",
      expectedOutput: tc.expectedOutput || "",
      actualOutput: "",
      passed: undefined,
      durationMs: 0,
      isHidden: Boolean(tc.isHidden),
    }));
  }, [testSuiteResults, projectSpec, fallbackSpec]);

  // Copy active file code
  const handleCopyCode = () => {
    const content = activeFile?.content || "";
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(content);
    }
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1800);
  };

  // Download active file code
  const handleDownloadCode = () => {
    const content = activeFile?.content || "";
    const filename = activeFile?.name || "solution.js";
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  // Reset workspace to starter template
  const handleResetStarter = async () => {
    const starterList = (projectSpec?.files || initialProject?.files || []).map((f, idx) => ({
      id: f.id || `file_${idx}`,
      name: f.name,
      language: f.language || getEditorLanguage(f.name, projectSpec?.starterLanguage),
      content: f.content || "",
    }));
    setFiles(starterList);
    setActiveFileIdx(0);
    setCheckedTasks([]);
    setTestSuiteResults(null);
    setLiveOutputData(null);
    setSubmissionResultModal(null);
    await persistWorkspace(starterList, [], false);
  };

  // Load verified multi-file reference solution
  const handleLoadReferenceSolution = async () => {
    const solFiles = projectSpec?.solutionFiles || initialProject?.solutionFiles || [];
    if (!Array.isArray(solFiles) || solFiles.length === 0) return;
    const mapped = solFiles.map((f, idx) => ({
      id: f.id || `file_${idx}`,
      name: f.name,
      language: f.language || getEditorLanguage(f.name, projectSpec?.starterLanguage),
      content: f.content || "",
    }));
    const allTaskIds = (projectSpec?.milestones || []).map((m) => m.id);
    setFiles(mapped);
    setActiveFileIdx(0);
    setCheckedTasks(allTaskIds);
    await persistWorkspace(mapped, allTaskIds, true);
    executeLiveSandbox(mapped, customInput, false);
  };

  // Add a new helper file
  const handleAddFile = () => {
    const ext =
      projectSpec?.starterLanguage === "python"
        ? ".py"
        : projectSpec?.starterLanguage === "java"
        ? ".java"
        : ".js";
    const defaultName = `module_${files.length + 1}${ext}`;
    const name = window.prompt("Enter new module filename:", defaultName);
    if (!name || !name.trim()) return;
    const cleanName = name.trim();
    if (files.some((f) => f.name.toLowerCase() === cleanName.toLowerCase())) return;
    const newFile = {
      id: `file_${Date.now()}`,
      name: cleanName,
      language: getEditorLanguage(cleanName, projectSpec?.starterLanguage),
      content: `// ${cleanName}\n`,
    };
    const nextFiles = [...files, newFile];
    setFiles(nextFiles);
    setActiveFileIdx(nextFiles.length - 1);
    persistWorkspace(nextFiles, checkedTasks, true);
  };

  // Submit Project for Official Server-Side Grading & Permanent Report Generation
  const handleSubmitProject = async () => {
    if (!token || !projectId || isSubmitting) return;
    setShowSubmitConfirmModal(false);
    setIsSubmitting(true);
    setStatusToast(null);
    const elapsedSeconds = Math.max(15, Math.round((Date.now() - startTimeMs) / 1000));

    try {
      const res = await fetch(`${API_BASE_URL}/api/projects/${projectId}/submit`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          files,
          checkedTasks,
          durationSeconds: elapsedSeconds,
          timeSpentSeconds: elapsedSeconds,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to evaluate project submission");
      }

      const sub = data.submission || {
        ...(data.evaluation || {}),
        sessionId: data.sessionId,
        reportUrl: data.reportUrl || `/assessment-report/${data.sessionId}`,
        attemptNumber: data.attemptNumber,
        xpAwarded: data.xpAwarded,
        submittedAt: new Date().toISOString(),
      };

      // Update Test Cases table with actual evaluated test results
      if (Array.isArray(sub.testResults)) {
        setTestSuiteResults({
          testResults: sub.testResults,
          passedTests: sub.passedTests || 0,
          totalTests: sub.totalTests || sub.testResults.length,
          timestamp: new Date().toLocaleTimeString(),
        });
      }
      const subTotalT = sub.totalTests || sub.testResults?.length || 0;
      const subPassedT = sub.passedTests || 0;
      if (subTotalT > 0 && subPassedT === subTotalT) {
        triggerPartyBlaster();
      }

      // Update local userState
      setUserState((prev) => ({
        ...prev,
        status: sub.passed ? "passed" : prev.passed ? "passed" : "needs_improvement",
        passed: Boolean(prev.passed || sub.passed),
        badgeAwarded: Boolean(prev.badgeAwarded || (sub.passed && sub.badgeAwarded)),
        attemptsCount: sub.attemptNumber || (prev.attemptsCount || 0) + 1,
        bestScore: Math.max(prev.bestScore || 0, sub.marksObtained || 0),
        bestGrade: sub.passed ? sub.grade : prev.bestGrade || sub.grade,
        latestReportSessionId: sub.sessionId,
      }));

      const reportEntry = {
        id: sub.sessionId,
        sessionId: sub.sessionId,
        userId: currentUserId || undefined,
        projectId: projectSpec?.id,
        subjectKey: "coding",
        type: "project_assessment",
        typeLabel: "Project Assessment",
        assessmentTitle: `${projectSpec?.title} — Project Evaluation`,
        questionTitle: projectSpec?.title,
        difficulty: projectSpec?.difficulty || "Intermediate",
        category: projectSpec?.category || "Project Assessment",
        submittedAt: sub.submittedAt || new Date().toISOString(),
        score: sub.marksObtained || 0,
        marksObtained: sub.marksObtained || 0,
        totalMarks: sub.totalMarks || 100,
        percentage: sub.percentage || 0,
        passingMarks: sub.passingMarks || projectSpec?.passingMarks || 80,
        grade: sub.grade || "F",
        passedTests: sub.passedTests || 0,
        totalTests: sub.totalTests || 6,
        durationSeconds: elapsedSeconds,
        language: projectSpec?.starterLanguage || "javascript",
        passed: Boolean(sub.passed),
        status: sub.passed ? "passed" : "failed",
        badgeAwarded: Boolean(sub.passed && sub.badgeAwarded),
        reportUrl: `/assessment-report/${sub.sessionId}`,
        testResults: sub.testResults || [],
        files: sub.files || files,
        evaluationFeedback: sub.evaluationFeedback || null,
        submittedCode: (files?.[0]?.content || ""),
        questions: [
          {
            questionId: projectSpec?.id,
            title: projectSpec?.title,
            difficulty: projectSpec?.difficulty || "Intermediate",
            language: projectSpec?.starterLanguage || "javascript",
            submittedCode: (files?.[0]?.content || ""),
            testResults: sub.testResults || [],
            passedTests: sub.passedTests || 0,
            totalTests: sub.totalTests || 6,
            score: sub.percentage || 0,
            marksObtained: sub.marksObtained || 0,
            totalMarks: sub.totalMarks || 100,
            attempted: true,
          },
        ],
      };

      // Save report summary: strictly isolated per-user, or session-isolated for guests
      try {
        localStorage.removeItem("mz_assessment_reports");

        if (currentUserId) {
          const reportsKey = `mz_${currentUserId}_assessment_reports`;
          const existingReports = JSON.parse(localStorage.getItem(reportsKey) || "[]");
          const filtered = existingReports.filter((r) => r.sessionId !== sub.sessionId);
          localStorage.setItem(
            reportsKey,
            JSON.stringify([reportEntry, ...filtered].slice(0, 50))
          );
        } else {
          // Guest assessment persistence: stored in sessionStorage to prevent cross-user leakage
          const guestKey = "mz_guest_assessment_reports";
          const existingReports = JSON.parse(sessionStorage.getItem(guestKey) || "[]");
          const filtered = existingReports.filter((r) => r.sessionId !== sub.sessionId);
          sessionStorage.setItem(
            guestKey,
            JSON.stringify([reportEntry, ...filtered].slice(0, 50))
          );
        }
      } catch {}

      const passingThreshold = projectSpec?.passingMarks || 80;
      const scoredMarks = sub.marksObtained !== undefined ? sub.marksObtained : 0;
      const isMetRequiredMarks = Boolean(sub.passed && scoredMarks >= passingThreshold);

      if (isMetRequiredMarks) {
        try {
          const pId = projectSpec?.id || projectId;
          sessionStorage.setItem(`mz_proj_submitted_${pId}`, "true");
          localStorage.setItem(`mz_proj_passed_${pId}`, "true");
          if (sub.sessionId) {
            localStorage.setItem(`mz_report_sid_${pId}`, sub.sessionId);
          }
          if (currentUserId) {
            sessionStorage.setItem(`mz_${currentUserId}_proj_submitted_${pId}`, "true");
            localStorage.setItem(`mz_${currentUserId}_proj_passed_${pId}`, "true");
          }
          window.dispatchEvent(new CustomEvent("mz_project_passed", { detail: { projectId: pId } }));
        } catch {}
      } else {
        try {
          const pId = projectSpec?.id || projectId;
          if (currentUserId) {
            localStorage.removeItem(`mz_${currentUserId}_proj_passed_${pId}`);
            sessionStorage.removeItem(`mz_${currentUserId}_proj_submitted_${pId}`);
          }
          localStorage.removeItem(`mz_proj_passed_${pId}`);
          sessionStorage.removeItem(`mz_proj_submitted_${pId}`);
        } catch {}
      }

      if (onProjectStateUpdated) onProjectStateUpdated();
      try {
        window.dispatchEvent(new CustomEvent("mz_reports_updated", { detail: { sessionId: sub.sessionId, report: reportEntry } }));
        window.dispatchEvent(new CustomEvent("mz_submission_updated", { detail: { sessionId: sub.sessionId, type: "project" } }));
      } catch {}

      // Set report ready data to trigger "Your Report Is Ready!" screen
      const reportTarget = sub.reportUrl || `/assessment-report/${sub.sessionId}`;
      setProjectReportReadyData({
        sessionId: sub.sessionId,
        reportUrl: reportTarget,
        report: data.report || reportEntry,
        summary: {
          score: sub.marksObtained || 0,
          totalMarks: sub.totalMarks || 100,
          percentage: sub.percentage || 0,
          grade: sub.grade || (sub.passed ? "A" : "F"),
          status: sub.passed ? "PASSED" : "EVALUATED",
          passedTests: sub.passedTests || 0,
          totalTests: sub.totalTests || 6,
          attemptNumber: sub.attemptNumber || (userState?.attemptsCount || 0) + 1,
        },
      });
      return;
    } catch (err) {
      setStatusToast({ type: "error", text: `Submission failed: ${err.message}` });
    } finally {
      setIsSubmitting(false);
    }
  };

  // Build Requirements list for Left Column
  const requirementsList = useMemo(() => {
    const funcReqs = projectSpec?.functionalRequirements || [];
    if (funcReqs.length > 0) {
      return funcReqs.map((r) => r.title);
    }
    const milestones = projectSpec?.milestones || [];
    if (milestones.length > 0) {
      return milestones.map((m) => m.title);
    }
    return ["Responsive layout", "Include projects section", "Add contact form"];
  }, [projectSpec]);

  const diffLower = String(
    projectSpec?.difficulty || projectSpec?.level || "Beginner"
  ).toLowerCase();

  const statusNormalized = String(userState?.status || "in_progress").toLowerCase();
  const passingThreshold = projectSpec?.passingMarks || 80;
  const bestScore = userState?.bestScore ?? userState?.lastScore ?? 0;
  const isAlreadyCompleted = Boolean(userState?.passed && userState?.badgeAwarded && bestScore >= passingThreshold);

  const handleClose = () => {
    if (onClose) {
      onClose();
    } else if (window.opener) {
      window.close();
    } else {
      navigate("/coding?tab=projects", { replace: true });
    }
  };

  if (isSubmitting) {
    return (
      <AssessmentSubmissionFlow
        stage="preparing"
        title={projectSpec?.title}
        assignmentType="Project Assessment"
        attemptNumber={userState?.attemptsCount || 1}
      />
    );
  }

  if (projectReportReadyData) {
    return (
      <AssessmentSubmissionFlow
        stage="ready"
        title={projectSpec?.title}
        assignmentType="Project Assessment"
        attemptNumber={projectReportReadyData.summary.attemptNumber}
        reportUrl={projectReportReadyData.reportUrl}
        sessionId={projectReportReadyData.sessionId}
        summaryData={projectReportReadyData.summary}
        autoNavigate={true}
        onViewReport={() => {
          navigate(projectReportReadyData.reportUrl, {
            replace: true,
            state: { report: projectReportReadyData.report },
          });
        }}
        onRetake={() => {
          setProjectReportReadyData(null);
        }}
      />
    );
  }

  return (
    <div className="mz-pw-overlay" data-testid="project-workspace-modal">
      <div className="mz-pw-container">
        {/* =================================================================
            1. TOP PURPLE-INDIGO PROJECT HERO BANNER (Matches Reference Image)
            ================================================================= */}
        <header className="mz-pw-hero-banner" data-testid="pw-hero-banner">
          <div className="mz-pw-hero-left">
            <button
              type="button"
              className="mz-pw-back-btn"
              onClick={handleClose}
              data-testid="pw-back-btn"
            >
              <FiArrowLeft size={16} />
              <span>Back to Platform</span>
            </button>

            <div className="mz-pw-hero-icon-box" aria-hidden="true">
              <FiCode size={25} strokeWidth={2.5} />
            </div>

            <div className="mz-pw-hero-title-group">
              <div className="mz-pw-hero-title-row">
                <h1 className="mz-pw-hero-title">{projectSpec?.title}</h1>

                <span
                  className={`mz-pw-hero-pill ${
                    diffLower === "beginner"
                      ? "diff-beginner"
                      : diffLower === "advanced"
                      ? "diff-advanced"
                      : "diff-intermediate"
                  }`}
                >
                  {projectSpec?.difficulty || projectSpec?.level || "Beginner"}
                </span>

                {isAlreadyCompleted ? (
                  <span
                    className="mz-pw-hero-pill status-completed"
                    data-testid="pw-completed-badge"
                  >
                    <FiCheck size={13} strokeWidth={3} /> Completed
                  </span>
                ) : statusNormalized === "needs_improvement" ? (
                  <span
                    className="mz-pw-hero-pill status-needs-improvement"
                    data-testid="pw-status-pill"
                  >
                    Needs Improvement
                  </span>
                ) : (
                  <span
                    className="mz-pw-hero-pill status-in-progress"
                    data-testid="pw-status-pill"
                  >
                    In Progress
                  </span>
                )}
              </div>

              <div className="mz-pw-hero-subtitle">
                <span>
                  Language: <strong>{formatLanguageDisplay(projectSpec?.starterLanguage)}</strong>
                </span>
                <span>|</span>
                <span>
                  Total Marks: <strong>{projectSpec?.totalMarks || 100}</strong>
                </span>
                <span>|</span>
                <span>
                  Passing Cutoff: <strong>{projectSpec?.passingMarks || 80}%</strong>
                </span>
              </div>
            </div>
          </div>

          <div className="mz-pw-hero-right">
            <ThemeToggle />
            <div className="mz-pw-timer-pill" data-testid="pw-countdown-timer">
              <div className="mz-pw-timer-icon">
                <FiClock size={16} />
              </div>
              <div className="mz-pw-timer-text">
                <span className="mz-pw-timer-lbl">Time Left</span>
                <span className="mz-pw-timer-val">{formatCountdown(timeLeftSeconds)}</span>
              </div>
            </div>

            <button
              type="button"
              className="mz-pw-submit-hero-btn"
              onClick={() => !isSubmitting && setShowSubmitConfirmModal(true)}
              disabled={isSubmitting}
              data-testid="pw-submit-project-btn"
            >
              <FiSend size={15} />
              <span>{isSubmitting ? "Evaluating..." : "Submit Project"}</span>
            </button>
          </div>
        </header>

        {/* =================================================================
            2. SECONDARY WORKSPACE NAVIGATION BAR
            (Strictly NO Evaluation or Report tabs during active assessment)
            ================================================================= */}
        <nav className="mz-pw-nav-tabs-bar" aria-label="Project Workspace Sections">
          <div className="mz-pw-nav-tabs-left">
            <button
              type="button"
              className={`mz-pw-nav-tab ${topNavTab === "overview" ? "active" : ""}`}
              onClick={() => setTopNavTab("overview")}
              data-testid="pw-nav-overview"
            >
              <FiGrid size={15} />
              <span>Overview</span>
            </button>

            <button
              type="button"
              className={`mz-pw-nav-tab ${topNavTab === "problem" ? "active" : ""}`}
              onClick={() => setTopNavTab("problem")}
              data-testid="pw-nav-problem"
            >
              <FiCheckSquare size={15} />
              <span>Problem Statement</span>
            </button>

            <button
              type="button"
              className={`mz-pw-nav-tab ${topNavTab === "editor" ? "active" : ""}`}
              onClick={() => {
                setTopNavTab("editor");
                editorSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
              }}
              data-testid="pw-nav-editor"
            >
              <FiEdit3 size={15} />
              <span>Code Editor</span>
            </button>

            <button
              type="button"
              className={`mz-pw-nav-tab ${topNavTab === "testcases" ? "active" : ""}`}
              onClick={() => {
                setTopNavTab("testcases");
                setBottomTab("testcases");
                bottomPanelRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
              }}
              data-testid="pw-nav-testcases"
            >
              <FiCode size={15} />
              <span>Test Cases</span>
            </button>
          </div>

          {statusToast && (
            <div
              style={{
                fontSize: 12.5,
                fontWeight: 700,
                padding: "5px 12px",
                borderRadius: 8,
                background: statusToast.type === "error" ? "#fee2e2" : "#dcfce7",
                color: statusToast.type === "error" ? "#b91c1c" : "#15803d",
              }}
              data-testid="pw-status-toast"
            >
              {statusToast.text}
            </div>
          )}
        </nav>

        {/* =================================================================
            3. THREE-COLUMN WORKSPACE GRID (Matches Reference Image)
            ================================================================= */}
        <div className="mz-pw-main-grid">
          {/* LEFT COLUMN: PROJECT DETAILS CARD */}
          <aside className="mz-pw-details-card" data-testid="pw-details-card">
            <div className="mz-pw-details-top">
              <div className="mz-pw-details-header">
                <div className="mz-pw-details-icon">
                  <FiFileText size={17} />
                </div>
                <h2 className="mz-pw-details-title">
                  {topNavTab === "overview" ? "Project Overview" : "Problem Statement & Question Tasks"}
                </h2>
              </div>

              {/* Problem Statement / Description */}
              <div className="mz-pw-detail-block">
                <h3 className="mz-pw-detail-heading">
                  {projectSpec?.problemStatement ? "Problem Statement" : "Description"}
                </h3>
                <p className="mz-pw-detail-desc" style={{ fontWeight: 500, color: "var(--mz-text-primary)" }}>
                  {projectSpec?.problemStatement || projectSpec?.description}
                </p>

                {projectSpec?.realWorldScenario && (
                  <div
                    style={{
                      marginTop: 8,
                      padding: "10px 12px",
                      borderRadius: 8,
                      background: "rgba(37, 99, 235, 0.06)",
                      border: "1px solid rgba(37, 99, 235, 0.18)",
                      fontSize: 12.5,
                      color: "var(--mz-text-secondary)",
                      lineHeight: 1.5,
                    }}
                  >
                    <strong style={{ color: "#2563eb" }}>Engineering Context: </strong>
                    {projectSpec.realWorldScenario}
                  </div>
                )}
              </div>

              {/* Questions & Milestone Tasks (Step-by-Step Question Breakdown) */}
              {Array.isArray(projectSpec?.milestones) && projectSpec.milestones.length > 0 && (
                <div className="mz-pw-detail-block">
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <h3 className="mz-pw-detail-heading">
                      Project Tasks ({projectSpec.milestones.length} Questions)
                    </h3>
                    <span style={{ fontSize: 11.5, fontWeight: 700, color: "#2563eb", background: "rgba(37, 99, 235, 0.1)", padding: "2px 8px", borderRadius: 6 }}>
                      {checkedTasks.length} / {projectSpec.milestones.length} Done
                    </span>
                  </div>

                  <div style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 6 }}>
                    {projectSpec.milestones.map((m, idx) => {
                      const taskId = m.id || `task_${idx}`;
                      const isTaskChecked = checkedTasks.includes(taskId);
                      return (
                        <div
                          key={taskId}
                          style={{
                            padding: "12px",
                            borderRadius: 10,
                            background: "var(--mz-surface-subtle)",
                            border: isTaskChecked ? "1px solid var(--mz-green-border, #86efac)" : "1px solid var(--mz-border)",
                            display: "flex",
                            flexDirection: "column",
                            gap: 6,
                          }}
                        >
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                            <span style={{ fontSize: 12.5, fontWeight: 800, color: "var(--mz-text-primary)", display: "flex", alignItems: "center", gap: 6 }}>
                              <span style={{
                                width: 22,
                                height: 22,
                                borderRadius: "50%",
                                background: isTaskChecked ? "#10b981" : "#2563eb",
                                color: "#ffffff",
                                display: "inline-flex",
                                alignItems: "center",
                                justifyContent: "center",
                                fontSize: 11,
                                fontWeight: 800,
                                flexShrink: 0,
                              }}>
                                {m.stepNumber || idx + 1}
                              </span>
                              {m.title}
                            </span>
                            <span style={{ fontSize: 11, fontWeight: 700, color: "var(--mz-text-muted)" }}>
                              {m.marksAllocated ? `${m.marksAllocated} Marks` : ""}
                            </span>
                          </div>

                          {m.question && (
                            <div style={{
                              fontSize: 12.5,
                              color: "var(--mz-text-primary)",
                              fontWeight: 600,
                              background: "var(--mz-card-bg, #ffffff)",
                              padding: "8px 10px",
                              borderRadius: 6,
                              border: "1px solid var(--mz-border)",
                              lineHeight: 1.45,
                            }}>
                              <span style={{ color: "#2563eb", fontWeight: 800 }}>Question: </span>
                              {m.question}
                            </div>
                          )}

                          {m.expectedFunctionality && (
                            <div style={{ fontSize: 11.8, color: "var(--mz-text-secondary)", lineHeight: 1.4 }}>
                              <strong>Expected: </strong>{m.expectedFunctionality}
                            </div>
                          )}

                          {m.acceptanceCriteria && (
                            <div style={{ fontSize: 11.5, color: "#059669", fontWeight: 600 }}>
                              <strong>Validation Criteria: </strong>{m.acceptanceCriteria}
                            </div>
                          )}

                          {m.targetFile && (
                            <div style={{ fontSize: 11, color: "var(--mz-text-muted)", marginTop: 2 }}>
                              Target: <code style={{ padding: "1px 5px", borderRadius: 4, background: "rgba(0,0,0,0.06)", fontWeight: 600 }}>{m.targetFile}</code>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* I/O Specification */}
              {projectSpec?.ioSpecification?.inputFormat && (
                <div className="mz-pw-detail-block">
                  <h3 className="mz-pw-detail-heading">Input & Output Specification</h3>
                  <div
                    style={{
                      padding: "10px 12px",
                      borderRadius: 8,
                      background: "var(--mz-surface-subtle)",
                      border: "1px solid var(--mz-border)",
                      fontSize: 12,
                      color: "var(--mz-text-secondary)",
                      display: "flex",
                      flexDirection: "column",
                      gap: 6,
                    }}
                  >
                    <div>
                      <strong style={{ color: "var(--mz-text-primary)" }}>Input Format:</strong>
                      <div style={{ marginTop: 2, fontFamily: "monospace", fontSize: 11.5 }}>
                        {projectSpec.ioSpecification.inputFormat}
                      </div>
                    </div>
                    {projectSpec.ioSpecification.outputFormat && (
                      <div style={{ marginTop: 4 }}>
                        <strong style={{ color: "var(--mz-text-primary)" }}>Output Format:</strong>
                        <div style={{ marginTop: 2, fontFamily: "monospace", fontSize: 11.5 }}>
                          {projectSpec.ioSpecification.outputFormat}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Objectives List (if available) */}
              {Array.isArray(projectSpec?.objectives) && projectSpec.objectives.length > 0 && (
                <div className="mz-pw-detail-block">
                  <h3 className="mz-pw-detail-heading">Key Objectives</h3>
                  <ul className="mz-pw-req-list">
                    {projectSpec.objectives.map((obj, idx) => (
                      <li key={idx} className="mz-pw-req-item">
                        <FiCheck size={15} strokeWidth={3} className="mz-pw-req-check" />
                        <span>{obj}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Requirements Section with Green Checkmarks */}
              <div className="mz-pw-detail-block">
                <h3 className="mz-pw-detail-heading">Requirements & Constraints</h3>
                <ul className="mz-pw-req-list" data-testid="pw-requirements-list">
                  {requirementsList.map((reqTitle, idx) => (
                    <li key={idx} className="mz-pw-req-item">
                      <FiCheck size={16} strokeWidth={3} className="mz-pw-req-check" />
                      <span>{reqTitle}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Technologies Section */}
              <div className="mz-pw-detail-block">
                <h3 className="mz-pw-detail-heading">Technologies</h3>
                <div className="mz-pw-tech-pills" data-testid="pw-technologies-list">
                  {(projectSpec?.technologies || [projectSpec?.starterLanguage || "JavaScript"]).map(
                    (tech, idx) => (
                      <span key={idx} className="mz-pw-tech-tag">
                        {tech}
                      </span>
                    )
                  )}
                </div>
              </div>
            </div>

            {/* Bottom Pro Tip Card */}
            <div className="mz-pw-protip-card" data-testid="pw-protip-card">
              <div className="mz-pw-protip-bulb" aria-hidden="true">
                💡
              </div>
              <div>
                <h4 className="mz-pw-protip-title">Pro Tip</h4>
                <p className="mz-pw-protip-text">{getProjectProTip(projectSpec)}</p>
              </div>
            </div>
          </aside>

          {/* CENTER COLUMN: YOUR SOLUTION EDITOR + TEST CASES / CONSOLE / OUTPUT */}
          <div className="mz-pw-center-col">
            {/* TOP CARD: YOUR SOLUTION */}
            <section
              ref={editorSectionRef}
              className={`mz-pw-solution-card ${isFullscreen ? "is-fullscreen" : ""}`}
              data-testid="pw-solution-card"
            >
              <div className="mz-pw-solution-header">
                <div className="mz-pw-solution-title-group">
                  <div className="mz-pw-solution-icon">
                    <FiCode size={16} />
                  </div>
                  <h3 className="mz-pw-solution-title">Your Solution</h3>
                  <span
                    className={`mz-pw-autosave-pill ${isSaving ? "saving" : ""}`}
                    data-testid="pw-autosave-indicator"
                  >
                    {isSaving ? "Saving..." : `Auto Saved • ${secondsSinceSave}s ago`}
                  </span>
                </div>

                <div className="mz-pw-solution-actions">
                  <button
                    type="button"
                    className="mz-pw-tool-btn"
                    onClick={handleCopyCode}
                    data-testid="pw-copy-code-btn"
                  >
                    {copiedCode ? <FiCheck size={14} color="#10b981" /> : <FiCopy size={14} />}
                    <span>{copiedCode ? "Copied!" : "Copy Code"}</span>
                  </button>

                  <button
                    type="button"
                    className="mz-pw-tool-btn"
                    onClick={toggleWorkspaceFullscreen}
                    data-testid="pw-fullscreen-btn"
                  >
                    {isFullscreen ? <FiMinimize2 size={14} /> : <FiMaximize2 size={14} />}
                    <span>{isFullscreen ? "Exit Fullscreen" : "Fullscreen"}</span>
                  </button>

                  <button
                    type="button"
                    className="mz-pw-tool-btn"
                    onClick={handleDownloadCode}
                    data-testid="pw-download-btn"
                  >
                    <FiDownload size={14} />
                    <span>Download</span>
                  </button>

                  <button
                    type="button"
                    className="mz-pw-tool-btn"
                    onClick={handleResetStarter}
                    title="Reset workspace files to starter template"
                    data-testid="pw-reset-starter-btn"
                  >
                    <FiRotateCcw size={14} />
                    <span>Reset</span>
                  </button>
                </div>
              </div>

              {/* Dark macOS Code Editor Window */}
              <div className="mz-pw-macos-editor">
                <div className="mz-pw-macos-topbar">
                  <div className="mz-pw-macos-dots" aria-hidden="true">
                    <span className="mz-pw-dot red" />
                    <span className="mz-pw-dot yellow" />
                    <span className="mz-pw-dot green" />
                  </div>

                  {/* Multi-File Tabs */}
                  <div className="mz-pw-editor-file-tabs" role="tablist">
                    {files.map((file, idx) => (
                      <button
                        key={file.id || file.name}
                        type="button"
                        role="tab"
                        aria-selected={idx === activeFileIdx}
                        className={`mz-pw-editor-file-tab ${idx === activeFileIdx ? "active" : ""}`}
                        onClick={() => setActiveFileIdx(idx)}
                        data-testid={`pw-file-tab-${file.name}`}
                      >
                        <FiFileText size={12} />
                        <span>{file.name}</span>
                      </button>
                    ))}
                    <button
                      type="button"
                      className="mz-pw-editor-file-tab"
                      onClick={handleAddFile}
                      title="Add new file to workspace"
                      data-testid="pw-add-file-btn"
                    >
                      <FiPlus size={12} />
                      <span>File</span>
                    </button>
                  </div>

                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: 700,
                      color: "#94a3b8",
                      textTransform: "uppercase",
                      letterSpacing: "0.05em",
                      flexShrink: 0,
                    }}
                  >
                    {getEditorLanguage(activeFile.name, projectSpec?.starterLanguage)}
                  </span>
                </div>

                <div className="mz-pw-monaco-box">
                  {isLoadingWorkspace ? (
                    <div
                      style={{
                        height: "100%",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        color: "#94a3b8",
                        fontSize: 13.5,
                        fontWeight: 600,
                      }}
                    >
                      Loading project workspace...
                    </div>
                  ) : (
                    <Editor
                      height="100%"
                      language={getEditorLanguage(activeFile.name, projectSpec?.starterLanguage)}
                      theme={isDark ? "vs-dark" : "vs"}
                      value={activeFile.content}
                      onChange={handleCodeChange}
                      options={{
                        fontSize: 13.5,
                        fontFamily: "'JetBrains Mono', 'Fira Code', monospace",
                        minimap: { enabled: false },
                        scrollBeyondLastLine: false,
                        automaticLayout: true,
                        tabSize: 2,
                        wordWrap: "on",
                        lineNumbers: "on",
                        padding: { top: 14, bottom: 14 },
                      }}
                    />
                  )}
                </div>
              </div>
            </section>

            {/* BOTTOM CARD: TEST CASES | CONSOLE | OUTPUT */}
            <section
              ref={bottomPanelRef}
              className="mz-pw-exec-card"
              data-testid="pw-exec-card"
            >
              <div className="mz-pw-exec-tabs-header">
                <div className="mz-pw-exec-tabs-list">
                  <button
                    type="button"
                    className={`mz-pw-exec-tab ${bottomTab === "testcases" ? "active" : ""}`}
                    onClick={() => setBottomTab("testcases")}
                    data-testid="pw-tab-testcases"
                  >
                    <span>Test Cases</span>
                    {testSuiteResults && (
                      <span
                        style={{
                          fontSize: 11,
                          padding: "2px 7px",
                          borderRadius: 999,
                          background:
                            testSuiteResults.passedTests === testSuiteResults.totalTests
                              ? "#dcfce7"
                              : "#fef3c7",
                          color:
                            testSuiteResults.passedTests === testSuiteResults.totalTests
                              ? "#15803d"
                              : "#b45309",
                        }}
                      >
                        {testSuiteResults.passedTests}/{testSuiteResults.totalTests}
                      </span>
                    )}
                  </button>

                  <button
                    type="button"
                    className={`mz-pw-exec-tab ${bottomTab === "console" ? "active" : ""}`}
                    onClick={() => setBottomTab("console")}
                    data-testid="pw-tab-console"
                  >
                    <span>Console</span>
                  </button>

                  <button
                    type="button"
                    className={`mz-pw-exec-tab ${bottomTab === "output" ? "active" : ""}`}
                    onClick={() => setBottomTab("output")}
                    data-testid="pw-tab-output"
                  >
                    <span>Output</span>
                    {isRunningProject && (
                      <span style={{ fontSize: 11, color: "#2563eb" }}>• Running</span>
                    )}
                  </button>
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  {effectiveTestCases.length > 0 && (
                    <span style={{ fontSize: 12, fontWeight: 700, color: "var(--mz-text-secondary)" }}>
                      {testSuiteResults
                        ? `${testSuiteResults.passedTests || 0} / ${testSuiteResults.totalTests || effectiveTestCases.length} Tests Passed`
                        : `${effectiveTestCases.length} Automated Test Cases`}
                    </span>
                  )}
                  <button
                    type="button"
                    className="mz-pw-tool-btn"
                    onClick={handleRunTests}
                    disabled={isRunningTests}
                    style={{ padding: "5px 12px", fontSize: 12, background: "#2563eb", color: "#ffffff", border: "none" }}
                    data-testid="pw-run-tests-btn"
                  >
                    <FiPlay size={12} color="#ffffff" />
                    <span>{isRunningTests ? "Running Tests..." : "Run Tests"}</span>
                  </button>
                </div>
              </div>

              {/* TAB 1: TEST CASES TABLE */}
              {bottomTab === "testcases" && (
                <div className="mz-pw-tc-table-wrap" style={{ flex: 1, minHeight: 320, display: "flex", flexDirection: "column" }}>
                  <TestCaseExecutionPanel
                    testCases={effectiveTestCases}
                    isRunning={isRunningTests}
                    onRunTests={handleRunTests}
                    canRun={!isRunningTests && !isSubmitting}
                    isDark={isDark}
                    dataTestIdPrefix="pw-testcase"
                    onUseStdin={(val) => {
                      setCustomInput(val);
                      setBottomTab("console");
                      setStatusToast({ type: "success", text: "Loaded test case input into Console stdin" });
                    }}
                  />
                </div>
              )}

              {/* TAB 2: CONSOLE (Interactive stdin + stdout/stderr diagnostics) */}
              {bottomTab === "console" && (
                <div style={{ padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
                    <span style={{ fontSize: 12.5, fontWeight: 800, color: "var(--mz-text-secondary)" }}>
                      Standard Input (stdin) Payload
                    </span>
                    <button
                      type="button"
                      className="mz-pw-tool-btn"
                      onClick={() => executeLiveSandbox(files, customInput, false)}
                      disabled={isRunningProject}
                      style={{ padding: "4px 10px", fontSize: 12 }}
                      data-testid="pw-console-execute-btn"
                    >
                      <FiTerminal size={12} />
                      <span>{isRunningProject ? "Executing..." : "Execute Console"}</span>
                    </button>
                  </div>

                  <textarea
                    value={customInput}
                    onChange={(e) => setCustomInput(e.target.value)}
                    rows={3}
                    placeholder="Enter JSON input payload for stdin..."
                    style={{
                      width: "100%",
                      boxSizing: "border-box",
                      padding: 10,
                      borderRadius: 8,
                      border: "1px solid var(--mz-input-border)",
                      background: "var(--mz-input-bg)",
                      color: "var(--mz-input-text)",
                      fontFamily: "'JetBrains Mono', monospace",
                      fontSize: 12,
                    }}
                    data-testid="pw-console-stdin"
                  />

                  <div>
                    <div style={{ fontSize: 12, fontWeight: 700, color: "var(--mz-text-secondary)", marginBottom: 6 }}>
                      Console Stream (stdout / stderr):
                    </div>
                    <pre className="mz-pw-code-pre" data-testid="pw-console-stdout">
                      {liveOutputData
                        ? liveOutputData.error
                          ? `${liveOutputData.output ? liveOutputData.output + "\n" : ""}[Error]: ${liveOutputData.error}`
                          : liveOutputData.output || "(Process exited with code 0 — no stdout output)"
                        : "Modify code or click 'Run Project' to stream real-time console output."}
                    </pre>
                  </div>
                </div>
              )}

              {/* TAB 3: LIVE EXECUTION OUTPUT */}
              {bottomTab === "output" && (
                <div style={{ padding: 16, display: "flex", flexDirection: "column", gap: 10 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span
                      style={{
                        fontSize: 12.5,
                        fontWeight: 800,
                        color: liveOutputData
                          ? liveOutputData.ok
                            ? "var(--mz-green-text)"
                            : "var(--mz-red-text)"
                          : "var(--mz-text-secondary)",
                      }}
                    >
                      {liveOutputData
                        ? liveOutputData.ok
                          ? `✓ Live Output Verified (${liveOutputData.durationMs}ms)`
                          : "✗ Runtime / Syntax Error Detected"
                        : "Real-Time Sandbox Output"}
                    </span>
                    {liveOutputData?.timestamp && (
                      <span style={{ fontSize: 11.5, color: "var(--mz-text-muted)", fontWeight: 600 }}>
                        Updated at {liveOutputData.timestamp}
                      </span>
                    )}
                  </div>

                  <pre className="mz-pw-code-pre" data-testid="pw-live-output-pre">
                    {liveOutputData
                      ? liveOutputData.output || liveOutputData.error || "(Empty output)"
                      : "Write code or click 'Run Project' to see live execution output."}
                  </pre>
                </div>
              )}
            </section>
          </div>

          {/* RIGHT COLUMN: READY TO BUILD? CARD */}
          <aside className="mz-pw-ready-card" data-testid="pw-ready-card">
            <div className="mz-pw-ready-top">
              <div className="mz-pw-rocket-wrap" aria-hidden="true">
                {/* 3D-style Rocket SVG matching reference image */}
                <svg
                  width="96"
                  height="96"
                  viewBox="0 0 96 96"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg"
                >
                  <path
                    d="M32 68C26 74 22 82 22 82C22 82 30 78 36 72L32 68Z"
                    fill="#F59E0B"
                  />
                  <path
                    d="M30 66C22 74 16 86 16 86C16 86 28 80 36 72C39 69 33 63 30 66Z"
                    fill="url(#flameGrad)"
                  />
                  <path
                    d="M28 50L16 54L24 64L34 58L28 50Z"
                    fill="#6366F1"
                  />
                  <path
                    d="M54 76L50 88L40 80L46 70L54 76Z"
                    fill="#6366F1"
                  />
                  <path
                    d="M68 28C78 18 82 14 82 14C82 14 78 18 68 28Z"
                    fill="#E0E7FF"
                  />
                  <path
                    d="M78 18C62 18 44 28 32 46L50 64C68 52 78 34 78 18Z"
                    fill="url(#bodyGrad)"
                  />
                  <circle cx="56" cy="40" r="8" fill="#1E1B4B" stroke="#C7D2FE" strokeWidth="3" />
                  <circle cx="54" cy="38" r="2.5" fill="#93C5FD" />
                  <defs>
                    <linearGradient id="bodyGrad" x1="78" y1="18" x2="32" y2="64" gradientUnits="userSpaceOnUse">
                      <stop stopColor="#FFFFFF" />
                      <stop offset="0.6" stopColor="#E0E7FF" />
                      <stop offset="1" stopColor="#A5B4FC" />
                    </linearGradient>
                    <linearGradient id="flameGrad" x1="36" y1="66" x2="16" y2="86" gradientUnits="userSpaceOnUse">
                      <stop stopColor="#FDE047" />
                      <stop offset="0.5" stopColor="#F97316" />
                      <stop offset="1" stopColor="#EF4444" />
                    </linearGradient>
                  </defs>
                </svg>
              </div>

              <h3 className="mz-pw-ready-title">Ready to Build?</h3>
              <p className="mz-pw-ready-sub">
                Write your code, run the project and submit when you&apos;re ready.
              </p>
            </div>

            <div className="mz-pw-ready-actions">
              <button
                type="button"
                className="mz-pw-run-project-btn"
                onClick={handleRunProject}
                disabled={isRunningProject || isRunningTests || isSubmitting}
                data-testid="pw-run-project-btn"
              >
                <FiSend size={16} />
                <span>
                  {isRunningProject || isRunningTests ? "Running Project..." : "Run Project"}
                </span>
              </button>

              <button
                type="button"
                className="mz-pw-run-tests-secondary-btn"
                onClick={handleRunTests}
                disabled={isRunningTests || isSubmitting}
                data-testid="pw-run-tests-side-btn"
              >
                <FiPlay size={14} />
                <span>{isRunningTests ? "Running Tests..." : "Run Tests"}</span>
              </button>

              <button
                type="button"
                className="mz-pw-run-tests-secondary-btn"
                onClick={handleLoadReferenceSolution}
                title="Load verified multi-file reference implementation"
                data-testid="pw-load-solution-btn"
                style={{ fontSize: 12, padding: "8px 12px", opacity: 0.92 }}
              >
                <FiZap size={13} />
                <span>Load Reference Solution</span>
              </button>
            </div>
          </aside>
        </div>
      </div>

      {/* =====================================================================
          3B. ANIMATED SUBMISSION CONFIRMATION MODAL
          ===================================================================== */}
      {showSubmitConfirmModal && (
        <div
          className="mz-pw-confirm-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="mz-pw-confirm-title"
          onClick={() => !isSubmitting && setShowSubmitConfirmModal(false)}
          data-testid="pw-submit-confirm-modal"
        >
          <div className="mz-pw-confirm-card" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", alignItems: "flex-start", gap: 16 }}>
              <div className="mz-pw-confirm-icon">
                <FiSend size={24} />
              </div>
              <div style={{ flex: 1 }}>
                <h3 id="mz-pw-confirm-title" style={{ margin: 0, fontSize: 18, fontWeight: 800, color: "var(--mz-text-primary)" }}>
                  Confirm Project Submission
                </h3>
                <p style={{ margin: "4px 0 0", fontSize: 13, lineHeight: 1.5, color: "var(--mz-text-muted)" }}>
                  Submit <strong>{projectSpec?.title || "this project"}</strong> for official server-side grading and report generation?
                </p>
              </div>
            </div>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
                gap: 10,
                padding: 14,
                borderRadius: 12,
                background: "var(--mz-surface-subtle)",
                border: "1px solid var(--mz-border)",
                fontSize: 12.5,
              }}
            >
              <div>
                <div style={{ color: "var(--mz-text-muted)", fontWeight: 600 }}>Workspace Files</div>
                <div style={{ color: "var(--mz-text-primary)", fontWeight: 800, marginTop: 2 }}>{files.length} Files Ready</div>
              </div>
              <div>
                <div style={{ color: "var(--mz-text-muted)", fontWeight: 600 }}>Latest Test Run</div>
                <div
                  style={{
                    color: testSuiteResults
                      ? (testSuiteResults.passedTests || 0) >= Math.ceil((testSuiteResults.totalTests || 6) * 0.8)
                        ? "#059669"
                        : "#d97706"
                      : "var(--mz-text-primary)",
                    fontWeight: 800,
                    marginTop: 2,
                  }}
                >
                  {testSuiteResults
                    ? `${testSuiteResults.passedTests || 0}/${testSuiteResults.totalTests || (projectSpec?.testCases?.length || 6)} Passed`
                    : "Not Run Yet"}
                </div>
              </div>
              <div>
                <div style={{ color: "var(--mz-text-muted)", fontWeight: 600 }}>Passing Cutoff</div>
                <div style={{ color: "var(--mz-text-primary)", fontWeight: 800, marginTop: 2 }}>{projectSpec?.passingMarks || 80}% Required</div>
              </div>
              <div>
                <div style={{ color: "var(--mz-text-muted)", fontWeight: 600 }}>Time Remaining</div>
                <div style={{ color: "var(--mz-text-primary)", fontWeight: 800, marginTop: 2 }}>{formatCountdown(timeLeftSeconds)}</div>
              </div>
            </div>

            {!testSuiteResults && (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  padding: "10px 12px",
                  borderRadius: 10,
                  background: "var(--mz-amber-bg, #fffbeb)",
                  border: "1px solid var(--mz-amber-border, #fde68a)",
                  color: "var(--mz-amber-text, #b45309)",
                  fontSize: 12,
                  fontWeight: 600,
                }}
              >
                <FiAlertTriangle size={16} style={{ flexShrink: 0 }} />
                <span>Tip: You haven&apos;t run the test suite yet. You can still submit now or cancel and click Run Tests first.</span>
              </div>
            )}

            <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 10, marginTop: 4 }}>
              <button
                type="button"
                className="mz-pw-confirm-btn-secondary"
                onClick={() => setShowSubmitConfirmModal(false)}
                disabled={isSubmitting}
                data-testid="pw-cancel-submit-btn"
              >
                Cancel
              </button>
              <button
                type="button"
                className="mz-pw-confirm-btn-primary"
                onClick={handleSubmitProject}
                disabled={isSubmitting}
                data-testid="pw-confirm-submit-btn"
              >
                <FiSend size={15} />
                <span>{isSubmitting ? "Evaluating..." : "Yes, Submit Project"}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          4. POST-SUBMISSION RESULT SCREEN MODAL (Shown ONLY after Submit)
          ===================================================================== */}
      {submissionResultModal && (
        <div
          className="mz-pw-result-modal-backdrop"
          data-testid="pw-submission-result-modal"
        >
          <div className="mz-pw-result-modal">
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 12,
                flexWrap: "wrap",
                paddingBottom: 14,
                borderBottom: "1px solid var(--mz-border)",
              }}
            >
              <div>
                <span
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    padding: "5px 13px",
                    borderRadius: 999,
                    fontSize: 12,
                    fontWeight: 800,
                    background: submissionResultModal.passed ? "var(--mz-green-bg)" : "var(--mz-amber-bg)",
                    color: submissionResultModal.passed ? "var(--mz-green-text)" : "var(--mz-amber-text)",
                    marginBottom: 8,
                  }}
                  data-testid="pw-modal-status-badge"
                >
                  {submissionResultModal.passed ? (
                    <>
                      <FiCheck size={14} strokeWidth={3} /> PROJECT COMPLETED
                    </>
                  ) : (
                    <>
                      <FiAlertTriangle size={14} /> NEEDS IMPROVEMENT (BELOW CUTOFF)
                    </>
                  )}
                </span>
                <h2 style={{ margin: 0, fontSize: 21, fontWeight: 800, color: "var(--mz-text-primary)" }}>
                  {projectSpec?.title}
                </h2>
              </div>

              <div
                style={{
                  textAlign: "right",
                  padding: "10px 16px",
                  borderRadius: 14,
                  background: submissionResultModal.passed ? "var(--mz-green-bg)" : "var(--mz-amber-bg)",
                  border: `1px solid ${submissionResultModal.passed ? "var(--mz-green-border)" : "var(--mz-amber-border)"}`,
                }}
              >
                <div style={{ fontSize: 11, fontWeight: 700, color: "var(--mz-text-muted)", textTransform: "uppercase" }}>
                  Final Score
                </div>
                <div
                  style={{ fontSize: 24, fontWeight: 900, color: "var(--mz-text-primary)" }}
                  data-testid="pw-modal-score-value"
                >
                  {submissionResultModal.marksObtained} / {submissionResultModal.totalMarks || 100}{" "}
                  <span style={{ fontSize: 15, color: "var(--mz-accent-indigo)" }}>
                    (Grade {submissionResultModal.grade})
                  </span>
                </div>
              </div>
            </div>

            {/* Metrics Grid */}
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(135px, 1fr))",
                gap: 10,
              }}
            >
              <div style={{ padding: 12, borderRadius: 12, background: "var(--mz-surface-subtle)", border: "1px solid var(--mz-border)" }}>
                <div style={{ fontSize: 11, color: "var(--mz-text-muted)", fontWeight: 700 }}>Percentage</div>
                <div style={{ fontSize: 17, fontWeight: 800, color: "var(--mz-text-primary)", marginTop: 2 }}>
                  {submissionResultModal.percentage}%
                </div>
              </div>

              <div style={{ padding: 12, borderRadius: 12, background: "var(--mz-surface-subtle)", border: "1px solid var(--mz-border)" }}>
                <div style={{ fontSize: 11, color: "var(--mz-text-muted)", fontWeight: 700 }}>Passing Cutoff</div>
                <div style={{ fontSize: 17, fontWeight: 800, color: "var(--mz-blue-text)", marginTop: 2 }}>
                  {submissionResultModal.passingMarks || projectSpec?.passingMarks || 80}%
                </div>
              </div>

              <div style={{ padding: 12, borderRadius: 12, background: "var(--mz-surface-subtle)", border: "1px solid var(--mz-border)" }}>
                <div style={{ fontSize: 11, color: "var(--mz-text-muted)", fontWeight: 700 }}>Tests Passed</div>
                <div style={{ fontSize: 17, fontWeight: 800, color: "var(--mz-text-primary)", marginTop: 2 }}>
                  {submissionResultModal.passedTests} / {submissionResultModal.totalTests}
                </div>
              </div>

              <div style={{ padding: 12, borderRadius: 12, background: "var(--mz-surface-subtle)", border: "1px solid var(--mz-border)" }}>
                <div style={{ fontSize: 11, color: "var(--mz-text-muted)", fontWeight: 700 }}>Reward</div>
                <div style={{ fontSize: 17, fontWeight: 800, color: "var(--mz-green-text)", marginTop: 2 }}>
                  {submissionResultModal.passed ? `+${submissionResultModal.xpAwarded || 0} XP` : "0 XP"}
                </div>
              </div>
            </div>

            <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.55, color: "var(--mz-text-secondary)" }}>
              {submissionResultModal.evaluationFeedback?.summary}
            </p>

            {/* Primary Actions: View Official Report or Retry */}
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap", justifyContent: "flex-end" }}>
              {!submissionResultModal.passed && (
                <button
                  type="button"
                  className="mz-pw-tool-btn"
                  onClick={() => setSubmissionResultModal(null)}
                  style={{ padding: "11px 18px", fontSize: 13.5 }}
                  data-testid="pw-retry-project-btn"
                >
                  <FiRotateCcw size={15} />
                  <span>Retry in Workspace</span>
                </button>
              )}

              <button
                type="button"
                className="mz-pw-tool-btn"
                onClick={handleClose}
                style={{ padding: "11px 18px", fontSize: 13.5 }}
              >
                <span>Back to Platform</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  navigate(`/assessment-report/${submissionResultModal.sessionId}`, {
                    replace: true,
                    state: { reportData: submissionResultModal },
                  })
                }
                style={{
                  padding: "11px 22px",
                  borderRadius: 11,
                  border: "none",
                  background: "linear-gradient(135deg, #4f46e5 0%, #2563eb 100%)",
                  color: "#ffffff",
                  fontSize: 14,
                  fontWeight: 800,
                  cursor: "pointer",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 8,
                  boxShadow: "0 8px 20px rgba(37, 99, 235, 0.28)",
                }}
                data-testid="pw-view-official-report-btn"
              >
                <FiAward size={16} />
                <span>View Official Report</span>
                <FiExternalLink size={14} />
              </button>
            </div>
          </div>
        </div>
      )}
      {/* =====================================================================
          5. PARTY BLASTER CELEBRATION OVERLAY (When All Test Cases Pass)
          ===================================================================== */}
      {showPartyBlaster && (
        <div className="mz-pw-party-overlay" aria-hidden="true" data-testid="pw-party-blaster">
          <div className="mz-pw-party-banner">
            <span>🎉 All Test Cases Passed! Outstanding Work!</span>
          </div>
          {Array.from({ length: 36 }).map((_, i) => {
            const isLeft = i % 2 === 0;
            const colors = ["#6366f1", "#10b981", "#f59e0b", "#ec4899", "#3b82f6", "#ef4444", "#a855f7"];
            const tx = (isLeft ? 1 : -1) * (140 + ((i * 73) % 520));
            const ty = -(240 + ((i * 97) % 420));
            const delay = `${((i % 7) * 0.045).toFixed(2)}s`;
            return (
              <span
                key={i}
                className={`mz-pw-confetti-piece ${isLeft ? "from-left" : "from-right"}`}
                style={{
                  background: colors[i % colors.length],
                  animationDelay: delay,
                  "--tx": `${tx}px`,
                  "--ty": `${ty}px`,
                }}
              />
            );
          })}
        </div>
      )}
    </div>
  );
}

/* =========================================================================
   PROJECTS HUB SECTION (Rendered inside /coding -> Projects tab)
   ========================================================================= */
export function ProjectsHubSection({ projects = [], onOpenProjectWorkspace }) {
  const navigate = useNavigate();

  const [searchQuery, setSearchQuery] = useState("");
  const [showSearchDropdown, setShowSearchDropdown] = useState(false);
  const searchContainerRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (searchContainerRef.current && !searchContainerRef.current.contains(e.target)) {
        setShowSearchDropdown(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);
  const [selectedCategory, setSelectedCategory] = useState("ALL");
  const [selectedDifficulty, setSelectedDifficulty] = useState("ALL");
  const [selectedStatus, setSelectedStatus] = useState("ALL");
  const [sortBy, setSortBy] = useState("default");

  const categories = useMemo(() => {
    const set = new Set();
    projects.forEach((p) => {
      if (p.category) set.add(p.category);
    });
    return ["ALL", ...Array.from(set)];
  }, [projects]);

  const summary = useMemo(() => {
    const total = projects.length;
    const completed = projects.filter((p) => {
      const passing = p.passingMarks || 80;
      const score = p.userState?.bestScore ?? p.userState?.lastScore ?? 0;
      return p.userState?.passed && p.userState?.badgeAwarded && score >= passing;
    }).length;
    const inProgress = projects.filter((p) => {
      const passing = p.passingMarks || 80;
      const score = p.userState?.bestScore ?? p.userState?.lastScore ?? 0;
      const isPassed = p.userState?.passed && p.userState?.badgeAwarded && score >= passing;
      return !isPassed && p.userState?.status && String(p.userState.status).toUpperCase() !== "NOT_STARTED";
    }).length;
    const earnedXp = projects
      .filter((p) => {
        const passing = p.passingMarks || 80;
        const score = p.userState?.bestScore ?? p.userState?.lastScore ?? 0;
        return p.userState?.passed && p.userState?.badgeAwarded && score >= passing;
      })
      .reduce((acc, p) => acc + (p.xpReward || 450), 0);
    return { total, completed, inProgress, earnedXp };
  }, [projects]);

  const filteredProjects = useMemo(() => {
    let list = [...projects];

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      list = list.filter(
        (p) =>
          p.title?.toLowerCase().includes(q) ||
          p.description?.toLowerCase().includes(q) ||
          p.category?.toLowerCase().includes(q) ||
          (p.technologies || []).some((t) => t.toLowerCase().includes(q))
      );
    }

    if (selectedCategory !== "ALL") {
      list = list.filter((p) => p.category === selectedCategory);
    }

    if (selectedDifficulty !== "ALL") {
      list = list.filter(
        (p) => (p.difficulty || p.level || "").toLowerCase() === selectedDifficulty.toLowerCase()
      );
    }

    if (selectedStatus !== "ALL") {
      list = list.filter((p) => {
        const st = String(p.userState?.status || "NOT_STARTED").toUpperCase();
        return st === selectedStatus;
      });
    }

    if (sortBy === "difficulty") {
      const rank = { beginner: 1, intermediate: 2, advanced: 3 };
      list.sort(
        (a, b) =>
          (rank[(a.difficulty || a.level || "").toLowerCase()] || 2) -
          (rank[(b.difficulty || b.level || "").toLowerCase()] || 2)
      );
    } else if (sortBy === "progress") {
      list.sort(
        (a, b) =>
          (b.userState?.progressPct || b.userState?.progressPercent || 0) -
          (a.userState?.progressPct || a.userState?.progressPercent || 0)
      );
    } else if (sortBy === "score") {
      list.sort((a, b) => (b.userState?.bestScore || 0) - (a.userState?.bestScore || 0));
    }

    return list;
  }, [projects, searchQuery, selectedCategory, selectedDifficulty, selectedStatus, sortBy]);

  return (
    <div className="mz-projects-hub" data-testid="mz-projects-hub">
      {/* 1. HERO & SUMMARY METRICS */}
      <div className="mz-projects-hero">
        <div className="mz-projects-hero-left">
          <span className="mz-projects-eyebrow">
            🚀 Real-Time Multi-File Project Development & Evaluation Platform
          </span>
          <h2 className="mz-projects-hero-title">
            Production Engineering & Full-Stack Capstone Projects
          </h2>
          <p className="mz-projects-hero-sub">
            Develop real-world, multi-file software systems inside the interactive Project Workspace. Every project features structured engineering tasks, 6 automated sandbox test cases, a deterministic 100-mark grading rubric, permanent assessment reports, and verifiable{" "}
            <strong>PROJECT COMPLETED</strong> credentials.
          </p>
        </div>

        <div className="mz-projects-kpi-row">
          <div className="mz-projects-kpi-card">
            <span className="mz-projects-kpi-val" data-testid="projects-total-count">
              {summary.total}
            </span>
            <span className="mz-projects-kpi-lbl">Total Projects</span>
          </div>
          <div className="mz-projects-kpi-card is-success">
            <span className="mz-projects-kpi-val" data-testid="projects-completed-count">
              {summary.completed}
            </span>
            <span className="mz-projects-kpi-lbl">Completed</span>
          </div>
          <div className="mz-projects-kpi-card">
            <span className="mz-projects-kpi-val">{summary.inProgress}</span>
            <span className="mz-projects-kpi-lbl">In Progress</span>
          </div>
          <div className="mz-projects-kpi-card">
            <span className="mz-projects-kpi-val">+{summary.earnedXp}</span>
            <span className="mz-projects-kpi-lbl">Project XP</span>
          </div>
        </div>
      </div>

      {/* 2. FILTER, SEARCH & SORT TOOLBAR */}
      <div className="mz-projects-toolbar">
        <div className="mz-projects-toolbar-top">
          <div className="mz-projects-search-wrap" ref={searchContainerRef} style={{ position: "relative" }}>
            <span className="mz-projects-search-icon">🔍</span>
            <input
              type="text"
              className="mz-projects-search-input"
              placeholder="Search..."
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setShowSearchDropdown(true);
              }}
              onFocus={() => {
                if (searchQuery.trim()) setShowSearchDropdown(true);
              }}
              onKeyDown={(e) => {
                if (e.key === "Escape") setShowSearchDropdown(false);
              }}
              data-testid="projects-search-input"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery("");
                  setShowSearchDropdown(false);
                }}
                style={{
                  position: "absolute",
                  right: 12,
                  top: "50%",
                  transform: "translateY(-50%)",
                  background: "none",
                  border: "none",
                  color: "#94a3b8",
                  cursor: "pointer",
                  fontSize: 14,
                }}
              >
                ✕
              </button>
            )}

            {showSearchDropdown && searchQuery.trim().length > 0 && (
              <div className="mz-global-search-dropdown">
                <div className="mz-global-search-header">
                  <span>Projects matching &ldquo;{searchQuery.trim()}&rdquo;</span>
                  <span className="mz-global-search-esc"><kbd>ESC</kbd> to dismiss</span>
                </div>
                {filteredProjects.length === 0 ? (
                  <div className="mz-global-search-empty">
                    <p>No projects match &ldquo;{searchQuery}&rdquo;</p>
                    <small>Try searching for Python, React, FastAPI, or Spring Boot</small>
                  </div>
                ) : (
                  <div className="mz-global-search-group">
                    {filteredProjects.slice(0, 6).map((proj) => (
                      <div
                        key={proj.id}
                        className="mz-global-search-item"
                        onClick={() => {
                          setShowSearchDropdown(false);
                          onOpenProjectWorkspace(proj);
                        }}
                      >
                        <span className="mz-global-search-item-icon">💻</span>
                        <div className="mz-global-search-item-content">
                          <div className="mz-global-search-item-title">{proj.title}</div>
                          <div className="mz-global-search-item-sub">
                            {proj.domain || proj.category} • {proj.difficulty || "Intermediate"}
                          </div>
                        </div>
                        <span className="mz-global-search-item-action">Open →</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="mz-projects-select-group">
            <select
              className="mz-projects-select"
              value={selectedDifficulty}
              onChange={(e) => setSelectedDifficulty(e.target.value)}
              aria-label="Filter by Difficulty"
            >
              <option value="ALL">All Difficulties</option>
              <option value="Beginner">Beginner</option>
              <option value="Intermediate">Intermediate</option>
              <option value="Advanced">Advanced</option>
            </select>

            <select
              className="mz-projects-select"
              value={selectedStatus}
              onChange={(e) => setSelectedStatus(e.target.value)}
              aria-label="Filter by Status"
            >
              <option value="ALL">All Statuses</option>
              <option value="PASSED">Completed (Passed)</option>
              <option value="IN_PROGRESS">In Progress</option>
              <option value="NEEDS_IMPROVEMENT">Needs Improvement</option>
              <option value="NOT_STARTED">Not Started</option>
            </select>

            <select
              className="mz-projects-select"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              aria-label="Sort Projects"
            >
              <option value="default">Sort: Curriculum Order</option>
              <option value="difficulty">Sort: Difficulty Level</option>
              <option value="progress">Sort: Completion Progress</option>
              <option value="score">Sort: Highest Rubric Score</option>
            </select>
          </div>
        </div>

        <div className="mz-projects-category-pills">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              className={`mz-projects-cat-pill ${selectedCategory === cat ? "active" : ""}`}
              onClick={() => setSelectedCategory(cat)}
            >
              {cat === "ALL" ? `All Domains (${projects.length})` : cat}
            </button>
          ))}
        </div>
      </div>

      {/* 3. PROJECTS GRID */}
      <div className="mz-projects-grid">
        {filteredProjects.map((proj) => {
          const st = proj.userState || {};
          const passingThreshold = proj.passingMarks || 80;
          const score = st.bestScore ?? st.lastScore ?? 0;
          const isPassed = Boolean(st.passed && st.badgeAwarded && score >= passingThreshold);
          const status = String(st.status || "NOT_STARTED").toUpperCase();
          const progressPct = st.progressPct ?? st.progressPercent ?? 0;
          const diff = (proj.difficulty || proj.level || "Intermediate").toLowerCase();

          return (
            <div
              key={proj.id}
              className={`mz-project-card-v2 ${isPassed ? "is-passed" : ""}`}
              data-testid={`project-card-${proj.id}`}
            >
              <div>
                <div className="mz-project-card-top">
                  <span className="mz-project-cat-tag">{proj.category || proj.track}</span>
                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <span className={`mz-project-diff-badge ${diff}`}>
                      {proj.difficulty || proj.level}
                    </span>
                    {isPassed ? (
                      <span
                        className="mz-project-completed-badge"
                        data-testid={`project-badge-${proj.id}`}
                      >
                        ✓ PROJECT COMPLETED
                      </span>
                    ) : status === "NEEDS_IMPROVEMENT" ? (
                      <span className="mz-project-status-pill needs-improvement">
                        Needs Improvement
                      </span>
                    ) : status === "IN_PROGRESS" ? (
                      <span className="mz-project-status-pill in-progress">In Progress</span>
                    ) : (
                      <span className="mz-project-status-pill not-started">Not Started</span>
                    )}
                  </div>
                </div>

                <h3 className="mz-project-card-title">{proj.title}</h3>
                <p className="mz-project-card-desc">{proj.description}</p>
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                <div className="mz-project-tech-stack">
                  {(proj.technologies || [proj.starterLanguage]).map((tech, idx) => (
                    <span key={idx} className="mz-project-tech-pill">
                      {tech}
                    </span>
                  ))}
                </div>

                {/* Milestones Preview */}
                <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                  {(proj.milestones || []).slice(0, 3).map((m, idx) => (
                    <div
                      key={m.id || idx}
                      style={{
                        fontSize: 12,
                        color: "#334155",
                        display: "flex",
                        alignItems: "center",
                        gap: 6,
                      }}
                    >
                      <span style={{ color: isPassed ? "#16a34a" : "#2563eb", fontWeight: 800 }}>
                        {isPassed ? "✓" : `0${idx + 1}.`}
                      </span>
                      <span style={{ flex: 1 }}>{m.title}</span>
                      <span style={{ fontSize: 11, color: "#64748b", fontWeight: 700 }}>
                        {m.marksAllocated}m
                      </span>
                    </div>
                  ))}
                </div>

                {/* Progress Bar */}
                <div className="mz-project-progress-wrap">
                  <div className="mz-project-progress-header">
                    <span style={{ color: "#475569" }}>
                      {isPassed
                        ? `Best Score: ${st.bestScore}/100 (Grade ${st.bestGrade})`
                        : st.attemptsCount > 0
                        ? `Last Score: ${st.lastScore ?? st.bestScore}/100 (${st.attemptsCount} attempt${
                            st.attemptsCount > 1 ? "s" : ""
                          })`
                        : `${(proj.files || []).length} Multi-File Modules • ${
                            proj.totalTestCases || 6
                          } Test Cases`}
                    </span>
                    <span style={{ color: isPassed ? "#15803d" : "#1d4ed8" }}>{progressPct}%</span>
                  </div>
                  <div className="mz-project-progress-bar">
                    <div
                      className={`mz-project-progress-fill ${
                        isPassed ? "is-passed" : status === "NEEDS_IMPROVEMENT" ? "is-failed" : ""
                      }`}
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                </div>

                <div className="mz-project-meta-strip">
                  <span>⏱ {proj.estimatedTime || "5 Hours"}</span>
                  <span>⚖️ 100 Marks (Pass: {proj.passingMarks || 80}%)</span>
                  <span style={{ color: "#1d4ed8", fontWeight: 800 }}>+{proj.xpReward || 450} XP</span>
                </div>

                <div className="mz-project-card-actions">
                  <button
                    type="button"
                    className="mz-project-btn-primary"
                    onClick={() => onOpenProjectWorkspace(proj)}
                    data-testid={`open-project-workspace-${proj.id}`}
                  >
                    {isPassed
                      ? "🔧 Open Project Workspace"
                      : status === "IN_PROGRESS" || status === "NEEDS_IMPROVEMENT"
                      ? "▶ Continue Project Workspace"
                      : "🚀 Start Project Workspace"}
                  </button>

                  {st.latestReportSessionId && (
                    <button
                      type="button"
                      className="mz-project-btn-secondary"
                      onClick={() => navigate(`/assessment-report/${st.latestReportSessionId}`)}
                      data-testid={`view-project-report-${proj.id}`}
                    >
                      📄 Report
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
      {/* =====================================================================
          5. PARTY BLASTER CELEBRATION OVERLAY (When All Test Cases Pass)
          ===================================================================== */}
      {showPartyBlaster && (
        <div className="mz-pw-party-overlay" aria-hidden="true" data-testid="pw-party-blaster">
          <div className="mz-pw-party-banner">
            <span>🎉 All Test Cases Passed! Outstanding Work!</span>
          </div>
          {Array.from({ length: 36 }).map((_, i) => {
            const isLeft = i % 2 === 0;
            const colors = ["#6366f1", "#10b981", "#f59e0b", "#ec4899", "#3b82f6", "#ef4444", "#a855f7"];
            const tx = (isLeft ? 1 : -1) * (140 + ((i * 73) % 520));
            const ty = -(240 + ((i * 97) % 420));
            const delay = `${((i % 7) * 0.045).toFixed(2)}s`;
            return (
              <span
                key={i}
                className={`mz-pw-confetti-piece ${isLeft ? "from-left" : "from-right"}`}
                style={{
                  background: colors[i % colors.length],
                  animationDelay: delay,
                  "--tx": `${tx}px`,
                  "--ty": `${ty}px`,
                }}
              />
            );
          })}
        </div>
      )}
    </div>
  );
}

export default ProjectWorkspaceModal;
