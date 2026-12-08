import React, { useState, useEffect, useRef, useCallback } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { toast } from "react-toastify";
import AssessmentSecurityGate from "./AssessmentSecurityGate";
import AssessmentSubmissionFlow from "./AssessmentSubmissionFlow";
import MasteryZoneCompilerWorkspace from "./MasteryZoneCompilerWorkspace";
import ThemeToggle from "./ThemeToggle.jsx";
import logoIcon from "../assets/logo_icon_transparent.png";
import useNavigationLock from "../hooks/useNavigationLock";
import { deduplicatedFetch } from "../utils/apiClient";
import {
  ProctoringStreamRecorder,
  captureVideoSnapshot,
  isFullscreenActive,
  inspectMediaTrackHealth,
  resolveNextQuestionIndex,
  getQuestionArrowDirection,
  createProctoringIncidentManager,
} from "../utils/proctoringRecorder";
import "./CertificationExamWorkspace.css";
import {
  LuAward,
  LuShield,
  LuShieldAlert,
  LuShieldCheck,
  LuClock,
  LuCheck,
  LuX,
  LuCircleCheck,
  LuCircleAlert,
  LuPlay,
  LuSend,
  LuDownload,
  LuShare2,
  LuChevronLeft,
  LuChevronRight,
  LuBookmark,
  LuMaximize,
  LuMaximize2,
  LuMinimize2,
  LuLayers,
  LuTerminal,
  LuCheckCheck,
  LuRotateCcw,
  LuCamera,
  LuMonitor,
  LuLayoutGrid,
  LuMic,
  LuBatteryCharging,
  LuBattery,
  LuFlag,
  LuFolderLock,
  LuHistory,
  LuSave,
  LuLightbulb,
  LuFileCode,
  LuExternalLink,
  LuTriangleAlert,
  LuTrophy,
  LuFileText,
  LuHouse,
  LuStar,
  LuLock,
  LuFolderTree,
} from "react-icons/lu";

const API_BASE = import.meta.env.VITE_API_URL || "";

const CERT_INFO_MAP = {
  python_cert: { title: "Python Certified Professional", lang: "python" },
  js_cert: { title: "JavaScript Full-Stack Developer", lang: "javascript" },
  java_cert: { title: "Enterprise Java Specialist", lang: "java" },
  cpp_cert: { title: "Modern C++ Systems Engineer", lang: "cpp" },
  dsa_cert: { title: "Data Structures & Algorithms (DSA)", lang: "python" },
};

// Default fallback questions for Question 21 and Question 22 to guarantee distinct compilers and challenges
const DEFAULT_CERT_CODING_QUESTIONS = [
  {
    id: "ch_find_peak_element",
    questionId: "ch_find_peak_element",
    title: "Find Peak Element Index",
    difficulty: "Medium",
    category: "Algorithms & Binary Search",
    description: "A peak element is an element that is strictly greater than its neighbors.\n\nGiven a 0-indexed integer array `nums`, find a peak element, and return its index. If the array contains multiple peaks, return the index to any of the peaks.\n\nYou may imagine that nums[-1] = nums[n] = -∞. You must write an algorithm that runs in O(log n) time.",
    inputFormat: "nums: integer array",
    outputFormat: "integer: 0-based index of a peak element",
    starterCode: {
      python: "def findPeakElement(nums):\n    # Enter your solution below\n    pass\n",
      javascript: "function findPeakElement(nums) {\n    // Enter your solution below\n}\n",
      java: "class Solution {\n    public int findPeakElement(int[] nums) {\n        // Enter your solution below\n        return 0;\n    }\n}\n",
      cpp: "class Solution {\npublic:\n    int findPeakElement(vector<int>& nums) {\n        // Enter your solution below\n        return 0;\n    }\n};\n",
    },
    testCases: [
      { input: "[1, 2, 3, 1]", expectedOutput: "2", isHidden: false },
      { input: "[1, 2, 1, 3, 5, 6, 4]", expectedOutput: "5", isHidden: false },
      { input: "[1]", expectedOutput: "0", isHidden: false },
      { input: "[1, 2]", expectedOutput: "1", isHidden: false },
      { input: "[2, 1]", expectedOutput: "0", isHidden: false },
      { input: "[1, 3, 20, 4, 1, 0]", expectedOutput: "2", isHidden: false },
      { input: "[1, 2, 3, 4, 5]", expectedOutput: "4", isHidden: false },
      { input: "[5, 4, 3, 2, 1]", expectedOutput: "0", isHidden: false },
      { input: "[1, 10, 9, 8, 7, 6]", expectedOutput: "1", isHidden: false },
      { input: "[3, 4, 3, 2, 1]", expectedOutput: "1", isHidden: false },
    ],
  },
  {
    id: "ch_longest_substr_no_repeat",
    questionId: "ch_longest_substr_no_repeat",
    title: "Longest Substring Without Repeating Characters",
    difficulty: "Medium",
    category: "Sliding Window & Hash Map",
    description: "Given a string `s`, find the length of the longest substring without duplicate characters.",
    inputFormat: "s: string",
    outputFormat: "integer: length of longest unique character substring",
    starterCode: {
      python: "def lengthOfLongestSubstring(s):\n    # Enter your solution below\n    pass\n",
      javascript: "function lengthOfLongestSubstring(s) {\n    // Enter your solution below\n}\n",
      java: "class Solution {\n    public int lengthOfLongestSubstring(String s) {\n        // Enter your solution below\n        return 0;\n    }\n}\n",
      cpp: "class Solution {\npublic:\n    int lengthOfLongestSubstring(string s) {\n        // Enter your solution below\n        return 0;\n    }\n};\n",
    },
    testCases: [
      { input: "\"abcabcbb\"", expectedOutput: "3", isHidden: false },
      { input: "\"bbbbb\"", expectedOutput: "1", isHidden: false },
      { input: "\"pwwkew\"", expectedOutput: "3", isHidden: false },
      { input: "\"\"", expectedOutput: "0", isHidden: false },
      { input: "\"au\"", expectedOutput: "2", isHidden: false },
      { input: "\"dvdf\"", expectedOutput: "3", isHidden: false },
      { input: "\"anviaj\"", expectedOutput: "5", isHidden: false },
      { input: "\"tmmzuxt\"", expectedOutput: "5", isHidden: false },
      { input: "\"abcdefghijklmnopqrstuvwxyz\"", expectedOutput: "26", isHidden: false },
      { input: "\"abba\"", expectedOutput: "2", isHidden: false },
    ],
  },
];

const DEFAULT_CERT_MCQS = [
  {
    id: "dsa_mcq_01",
    question: "What is the worst-case time complexity of searching for an element in an unbalanced Binary Search Tree (BST) containing n nodes?",
    options: ["O(log n)", "O(n)", "O(n log n)", "O(1)"],
    correctAnswer: 1,
    topic: "Binary Search Trees",
    difficulty: "Easy",
  },
  {
    id: "dsa_mcq_02",
    question: "Which of the following sorting algorithms is guaranteed to be stable and have an O(n log n) worst-case time complexity?",
    options: ["Quicksort", "Heapsort", "Merge Sort", "Selection Sort"],
    correctAnswer: 2,
    topic: "Sorting Algorithms",
    difficulty: "Medium",
  },
  {
    id: "dsa_mcq_03",
    question: "What is the tight bound time complexity of building a Binary Heap from an arbitrary array of n elements using the bottom-up Heapify approach?",
    options: ["O(n log n)", "O(n)", "O(log n)", "O(n^2)"],
    correctAnswer: 1,
    topic: "Heaps & Priority Queues",
    difficulty: "Medium",
  },
  {
    id: "dsa_mcq_04",
    question: "In hash tables with open addressing using linear probing, what primary phenomenon degrades lookup performance as the load factor increases?",
    options: ["Primary Clustering", "Secondary Clustering", "Quadratic Thrashing", "Bucket Starvation"],
    correctAnswer: 0,
    topic: "Hashing",
    difficulty: "Medium",
  },
  {
    id: "dsa_mcq_05",
    question: "What is the time complexity of detecting whether a cycle exists in a singly linked list with n nodes using Floyd's Tortoise and Hare algorithm?",
    options: ["O(n) time and O(n) space", "O(n log n) time and O(1) space", "O(n) time and O(1) space", "O(1) time and O(1) space"],
    correctAnswer: 2,
    topic: "Linked Lists",
    difficulty: "Easy",
  },
  {
    id: "dsa_mcq_06",
    question: "Which data structure is fundamentally utilized to implement Breadth-First Search (BFS) traversal on an unweighted graph?",
    options: ["Stack", "Queue", "Priority Queue", "Disjoint Set Union"],
    correctAnswer: 1,
    topic: "Graph Traversal",
    difficulty: "Easy",
  },
  {
    id: "dsa_mcq_07",
    question: "What is the amortized time complexity of inserting an element into a dynamic array (e.g. C++ std::vector or Python list) when the array doubles capacity upon filling?",
    options: ["O(1)", "O(n)", "O(log n)", "O(n log n)"],
    correctAnswer: 0,
    topic: "Arrays",
    difficulty: "Easy",
  },
  {
    id: "dsa_mcq_08",
    question: "What is the recurrence relation for the standard Merge Sort algorithm on an array of size n?",
    options: ["T(n) = 2T(n/2) + O(n)", "T(n) = T(n - 1) + O(n)", "T(n) = 2T(n/2) + O(1)", "T(n) = 4T(n/2) + O(n)"],
    correctAnswer: 0,
    topic: "Divide and Conquer",
    difficulty: "Medium",
  },
  {
    id: "dsa_mcq_09",
    question: "In an AVL tree with n nodes, what is the maximum allowed difference in heights (balance factor) between the left and right subtrees of any node?",
    options: ["0", "1", "2", "log n"],
    correctAnswer: 1,
    topic: "Balanced Trees",
    difficulty: "Easy",
  },
  {
    id: "dsa_mcq_10",
    question: "Which data structure is most appropriate for evaluating an arithmetic expression written in Reverse Polish (Postfix) notation?",
    options: ["Queue", "Binary Heap", "Stack", "Doubly Linked List"],
    correctAnswer: 2,
    topic: "Stacks",
    difficulty: "Easy",
  },
  {
    id: "dsa_mcq_11",
    question: "What is the minimum number of edges in a connected undirected graph with n vertices?",
    options: ["n - 1", "n", "n(n - 1)/2", "2n"],
    correctAnswer: 0,
    topic: "Graph Theory",
    difficulty: "Easy",
  },
  {
    id: "dsa_mcq_12",
    question: "What is the time complexity of Dijkstra's Single-Source Shortest Path algorithm implemented using an adjacency list and a Binary Min-Heap?",
    options: ["O(V^2)", "O((V + E) log V)", "O(E log E)", "O(V + E)"],
    correctAnswer: 1,
    topic: "Shortest Paths",
    difficulty: "Hard",
  },
  {
    id: "dsa_mcq_13",
    question: "In Dynamic Programming, what are the two essential properties a problem must possess to be solvable via DP?",
    options: ["Greedy Choice Property and Optimal Substructure", "Overlapping Subproblems and Optimal Substructure", "Divide and Conquer and Independent Subproblems", "NP-completeness and State Space Explosion"],
    correctAnswer: 1,
    topic: "Dynamic Programming",
    difficulty: "Medium",
  },
  {
    id: "dsa_mcq_14",
    question: "What is the maximum number of nodes in a binary tree of height h (where a tree with a single root node has height 0)?",
    options: ["2^h", "2^(h + 1) - 1", "2^h - 1", "h^2"],
    correctAnswer: 1,
    topic: "Binary Trees",
    difficulty: "Easy",
  },
  {
    id: "dsa_mcq_15",
    question: "Which technique is used in the Disjoint Set Union (DSU) data structure to achieve nearly linear O(α(n)) amortized operations?",
    options: ["Path Compression and Union by Rank", "Binary Search and Dynamic Table", "Lazy Propagation and Segment Splitting", "Two Pointers and Sliding Window"],
    correctAnswer: 0,
    topic: "Disjoint Sets",
    difficulty: "Hard",
  },
  {
    id: "dsa_mcq_16",
    question: "What is the space complexity of Depth-First Search (DFS) on a tree of n nodes and maximum depth h?",
    options: ["O(1)", "O(h)", "O(n log n)", "O(2^h)"],
    correctAnswer: 1,
    topic: "Tree Traversal",
    difficulty: "Medium",
  },
  {
    id: "dsa_mcq_17",
    question: "What is the time complexity of searching for a key in a Trie (Prefix Tree) where the key has length k?",
    options: ["O(k)", "O(log k)", "O(n * k)", "O(26^k)"],
    correctAnswer: 0,
    topic: "Trie Data Structure",
    difficulty: "Easy",
  },
  {
    id: "dsa_mcq_18",
    question: "What is the best-case time complexity of standard Quicksort with random pivot selection?",
    options: ["O(n)", "O(n log n)", "O(n^2)", "O(log n)"],
    correctAnswer: 1,
    topic: "Sorting Algorithms",
    difficulty: "Easy",
  },
  {
    id: "dsa_mcq_19",
    question: "Which algorithm can detect negative weight cycles in a directed graph?",
    options: ["Dijkstra's Algorithm", "Bellman-Ford Algorithm", "Prim's Algorithm", "Kruskal's Algorithm"],
    correctAnswer: 1,
    topic: "Graph Algorithms",
    difficulty: "Medium",
  },
  {
    id: "dsa_mcq_20",
    question: "What is the length of the Longest Increasing Subsequence (LIS) that can be solved in O(n log n) time using patience sorting and binary search?",
    options: ["O(n^2) only", "O(n log n)", "O(n)", "O(2^n)"],
    correctAnswer: 1,
    topic: "Dynamic Programming",
    difficulty: "Medium",
  },
];

export default function CertificationExamWorkspace({
  certId: propCertId = "dsa_cert",
  certTitle: propCertTitle,
  language: propLanguage,
  onClose,
  onCompleted,
  isStandalone = false,
}) {
  const navigate = useNavigate();
  const { certId: paramCertId } = useParams();
  const certId = paramCertId || propCertId || "dsa_cert";
  const certTitle = propCertTitle || CERT_INFO_MAP[certId]?.title || "Python Certified Professional";
  const language = propLanguage || CERT_INFO_MAP[certId]?.lang || "python";

  const { currentUserId, currentUserEmail, currentUserName } = (() => {
    try {
      const rawUser = localStorage.getItem("user") || sessionStorage.getItem("user") || localStorage.getItem("mz_user") || sessionStorage.getItem("mz_user");
      if (rawUser) {
        const parsed = JSON.parse(rawUser);
        const u = parsed.user || parsed;
        const uid = u._id || u.id || u.userId || "";
        return {
          currentUserId: uid !== "guest" ? uid : "",
          currentUserEmail: u.email || "",
          currentUserName: u.name || u.fullName || u.username || "",
        };
      }
    } catch {}
    return { currentUserId: "", currentUserEmail: "", currentUserName: "" };
  })();

  const purgeActiveCertSession = useCallback(() => {
    try {
      localStorage.removeItem("mz_active_cert_session");
      sessionStorage.removeItem("mz_active_cert_session");
      if (currentUserId) {
        localStorage.removeItem(`mz_${currentUserId}_active_cert_session`);
        sessionStorage.removeItem(`mz_${currentUserId}_active_cert_session`);
      }
    } catch {}
  }, [currentUserId]);

  // 1. Session Persistence Recovery State strictly isolated to authenticated user
  const savedSession = (() => {
    try {
      let raw = null;
      if (currentUserId) {
        raw = localStorage.getItem(`mz_${currentUserId}_active_cert_session`);
      }
      if (!raw) {
        raw = localStorage.getItem("mz_active_cert_session") || sessionStorage.getItem("mz_active_cert_session");
      }
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (parsed.userId && currentUserId && parsed.userId !== currentUserId) return null;

      // Lifespan guard: Certification exams strictly expire after 90 minutes. Stale sessions must be purged immediately.
      const sessionTime = parsed.startedAt || parsed.updatedAt || parsed.timestamp;
      if (!sessionTime || Date.now() - sessionTime > 90 * 60 * 1000) {
        try {
          localStorage.removeItem("mz_active_cert_session");
          sessionStorage.removeItem("mz_active_cert_session");
          if (currentUserId) {
            localStorage.removeItem(`mz_${currentUserId}_active_cert_session`);
            sessionStorage.removeItem(`mz_${currentUserId}_active_cert_session`);
          }
        } catch {}
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  })();

  const isResumingActive = Boolean(
    savedSession &&
      savedSession.attemptId &&
      !/^cert_att_/i.test(String(savedSession.attemptId)) &&
      savedSession.status === "IN_PROGRESS" &&
      (savedSession.certId === certId || !certId)
  );

  // Workflow Stage: "gate" | "active"
  const [stage, setStage] = useState(() => (isResumingActive ? "active" : "gate"));
  const [attemptStartError, setAttemptStartError] = useState(null);
  const pendingGateDataRef = useRef(null);
  const [alreadyCertifiedInfo, setAlreadyCertifiedInfo] = useState(null);
  const [attemptId, setAttemptId] = useState(() => (isResumingActive ? savedSession?.attemptId : null));
  const [attemptNumber, setAttemptNumber] = useState(1);
  const [candidateName, setCandidateName] = useState(() => currentUserName || "Candidate");
  const [secondsRemaining, setSecondsRemaining] = useState(() => savedSession?.secondsRemaining || 5394); // ~89m 54s default
  const [isTimerRunning, setIsTimerRunning] = useState(true);

  // Unified Question Index (0 .. totalQuestions - 1)
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(() => {
    if (savedSession && typeof savedSession.currentQuestionIndex === "number") {
      return Math.max(0, savedSession.currentQuestionIndex);
    }
    return 0;
  });

  // Questions Data
  const [selectedMcqs, setSelectedMcqs] = useState([]);
  const [mcqAnswers, setMcqAnswers] = useState({});
  const [flaggedMcqs, setFlaggedMcqs] = useState(new Set());

  const [selectedCodingQuestions, setSelectedCodingQuestions] = useState([]);
  const [codingSubmissions, setCodingSubmissions] = useState([
    {
      code: "# Enter your code below\n",
      language: "python",
      solved: false,
      passedTests: 0,
      totalTests: 10,
      testResults: [],
    },
    {
      code: "# Enter your code below\n",
      language: "python",
      solved: false,
      passedTests: 0,
      totalTests: 10,
      testResults: [],
    },
  ]);

  // Dynamic Question Boundaries & Unified Navigation Helper
  const mcqCount = Array.isArray(selectedMcqs) && selectedMcqs.length > 0 ? selectedMcqs.length : 20;
  const codingCount =
    Array.isArray(selectedCodingQuestions) && selectedCodingQuestions.length > 0
      ? selectedCodingQuestions.length
      : 2;
  const totalQuestionsCount = mcqCount + codingCount;
  const maxQuestionIndex = Math.max(0, totalQuestionsCount - 1);
  const totalQuestionsCountRef = useRef(totalQuestionsCount);
  useEffect(() => {
    totalQuestionsCountRef.current = totalQuestionsCount;
    setCurrentQuestionIndex((prev) => resolveNextQuestionIndex(prev, prev, totalQuestionsCount));
  }, [totalQuestionsCount]);

  const navigateQuestion = useCallback((targetOrUpdater) => {
    setCurrentQuestionIndex((prev) =>
      resolveNextQuestionIndex(prev, targetOrUpdater, totalQuestionsCountRef.current)
    );
  }, []);

  // -----------------------------------------------------------------
  // 5 Life Chances & Interruption System
  // -----------------------------------------------------------------
  const [recoveryChancesRemaining, setRecoveryChancesRemaining] = useState(5);
  const recoveryChancesRef = useRef(5);
  useEffect(() => {
    recoveryChancesRef.current = recoveryChancesRemaining;
  }, [recoveryChancesRemaining]);
  const [violationsCount, setViolationsCount] = useState(0);
  const [violationsLog, setViolationsLog] = useState([]);
  const [isRecoveryModalOpen, setIsRecoveryModalOpen] = useState(false);
  const [recoveryReason, setRecoveryReason] = useState("");
  const [recoveryTimestamp, setRecoveryTimestamp] = useState(null);
  const [isReverifying, setIsReverifying] = useState(false);
  const [verificationError, setVerificationError] = useState("");
  const [isTerminated, setIsTerminated] = useState(false);
  const [autoSubmissionReason, setAutoSubmissionReason] = useState("");
  const incidentManagerRef = useRef(createProctoringIncidentManager());

  // Live Proctoring Media Streams (Continuous across MCQs & Coding)
  const [cameraStream, setCameraStream] = useState(null);
  const [screenStream, setScreenStream] = useState(null);
  const [micStream, setMicStream] = useState(null);
  const [batteryInfo, setBatteryInfo] = useState({ percentage: 82, charging: false });
  const [proctoringViewMode, setProctoringViewMode] = useState("dual"); // "dual" | "camera" | "screen"
  const procEqContainerRef = useRef(null);

  // Full-Screen and Dynamic Workspace Layout
  const [isFullscreen, setIsFullscreen] = useState(Boolean(
    typeof document !== "undefined" && (document.fullscreenElement || document.webkitFullscreenElement || document.mozFullScreenElement)
  ));
  const [isProctoringSidebarOpen, setIsProctoringSidebarOpen] = useState(false);

  useEffect(() => {
    const handleFsChange = () => {
      const active = Boolean(
        document.fullscreenElement ||
        document.webkitFullscreenElement ||
        document.mozFullScreenElement ||
        document.msFullscreenElement
      );
      setIsFullscreen(active);
    };

    document.addEventListener("fullscreenchange", handleFsChange);
    document.addEventListener("webkitfullscreenchange", handleFsChange);
    document.addEventListener("mozfullscreenchange", handleFsChange);
    document.addEventListener("MSFullscreenChange", handleFsChange);
    return () => {
      document.removeEventListener("fullscreenchange", handleFsChange);
      document.removeEventListener("webkitfullscreenchange", handleFsChange);
      document.removeEventListener("mozfullscreenchange", handleFsChange);
      document.removeEventListener("MSFullscreenChange", handleFsChange);
    };
  }, []);

  // Per-tab unique session token for strict single-tab/single-session enforcement
  const tabSessionTokenRef = useRef((() => {
    try {
      const existing = sessionStorage.getItem("mz_cert_tab_token");
      if (existing) return existing;
      const fresh = (typeof crypto !== "undefined" && crypto.randomUUID)
        ? crypto.randomUUID()
        : `tab_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
      sessionStorage.setItem("mz_cert_tab_token", fresh);
      return fresh;
    } catch {
      return `tab_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
    }
  })());
  const recorderRef = useRef(null);
  const cameraRecorderRef = useRef(null);
  const [duplicateSessionError, setDuplicateSessionError] = useState(null);

  // Modals & Finalizing
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [isFinalizing, setIsFinalizing] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [submissionSuccessData, setSubmissionSuccessData] = useState(null);
  const [finalReportReadyData, setFinalReportReadyData] = useState(null);

  // State synchronization refs for instant zero-latency isolation
  const isRecoveryModalOpenRef = useRef(false);
  const isReverifyingRef = useRef(false);
  const isSubmittedRef = useRef(false);
  const isFinalizingRef = useRef(false);
  const showConfirmModalRef = useRef(false);
  const immunityUntilRef = useRef(Date.now() + 1500);
  const secondsRemainingRef = useRef(secondsRemaining);
  const currentQuestionIndexRef = useRef(currentQuestionIndex);
  const mcqAnswersRef = useRef(mcqAnswers);
  const codingSubmissionsRef = useRef(codingSubmissions);
  const violationsCountRef = useRef(violationsCount);
  const handleFinalSubmitRef = useRef(null);

  const procCameraVideoRef = useRef(null);
  const procScreenVideoRef = useRef(null);
  const cameraStreamRef = useRef(null);
  const screenStreamRef = useRef(null);
  const micStreamRef = useRef(null);
  const audioContextRef = useRef(null);
  const animFrameRef = useRef(null);

  useEffect(() => {
    mcqAnswersRef.current = mcqAnswers;
  }, [mcqAnswers]);

  useEffect(() => {
    codingSubmissionsRef.current = codingSubmissions;
  }, [codingSubmissions]);

  useEffect(() => {
    violationsCountRef.current = violationsCount;
  }, [violationsCount]);

  useEffect(() => {
    isRecoveryModalOpenRef.current = isRecoveryModalOpen;
  }, [isRecoveryModalOpen]);

  useEffect(() => {
    isReverifyingRef.current = isReverifying;
  }, [isReverifying]);

  useEffect(() => {
    secondsRemainingRef.current = secondsRemaining;
  }, [secondsRemaining]);

  useEffect(() => {
    currentQuestionIndexRef.current = currentQuestionIndex;
  }, [currentQuestionIndex]);

  useEffect(() => {
    isFinalizingRef.current = isFinalizing;
  }, [isFinalizing]);

  useEffect(() => {
    showConfirmModalRef.current = showConfirmModal;
  }, [showConfirmModal]);

  useEffect(() => {
    cameraStreamRef.current = cameraStream;
  }, [cameraStream]);

  useEffect(() => {
    screenStreamRef.current = screenStream;
  }, [screenStream]);

  useEffect(() => {
    micStreamRef.current = micStream;
  }, [micStream]);

  // Centralized Navigation Lock (protects against trackpad two-finger swipe-back, browser Back, and reload)
  useNavigationLock({
    isLocked: stage === "active" && !isFinalizing && !submissionSuccessData,
    warningMessage: "An active certification examination is in progress. Submitting your examination is required to exit.",
    lockKey: `mz_cert_${certId}`,
  });

  const ensureMediaStreams = async () => {
    try {
      if (!cameraStream || !inspectMediaTrackHealth(cameraStream, "video").live) {
        const cStream = await navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: 1920 }, height: { ideal: 1080 }, facingMode: "user" },
          audio: true,
        });
        setCameraStream(cStream);
        setMicStream(cStream);
      }
    } catch (e) {
      console.warn("Camera/Mic re-connect note:", e.message);
    }
  };

  // Microphone volume level analyzer (throttled to avoid 60-120fps component re-render churn)
  useEffect(() => {
    if (!micStream) return;
    let isCancelled = false;
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        audioContextRef.current = ctx;
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        const source = ctx.createMediaStreamSource(micStream);
        source.connect(analyser);

        const dataArray = new Uint8Array(analyser.frequencyBinCount);
        const eqBaseHeights = [
          4, 6, 10, 14, 8, 12, 16, 18, 14, 10, 8, 14, 16, 12, 18, 16, 12, 10, 14, 16,
          12, 8, 10, 14, 12, 8, 6, 4,
        ];
        let lastVol = -1;
        animFrameRef.current = setInterval(() => {
          if (isCancelled || !analyser || document.hidden) return;
          analyser.getByteFrequencyData(dataArray);
          let sum = 0;
          for (let i = 0; i < dataArray.length; i++) sum += dataArray[i];
          const avg = sum / dataArray.length;
          const vol = Math.min(100, Math.round((avg / 128) * 100));
          if (Math.abs(vol - lastVol) > 2 && procEqContainerRef.current) {
            lastVol = vol;
            const scale = 0.6 + (vol / 100) * 0.8;
            const bars = procEqContainerRef.current.children;
            for (let i = 0; i < bars.length && i < eqBaseHeights.length; i++) {
              const h = Math.min(18, Math.max(4, Math.round(eqBaseHeights[i] * scale)));
              bars[i].style.height = `${h}px`;
            }
          }
        }, 180);
      }
    } catch (err) {
      console.warn("Audio meter setup note:", err);
    }

    return () => {
      isCancelled = true;
      if (animFrameRef.current) clearInterval(animFrameRef.current);
      if (audioContextRef.current && audioContextRef.current.state !== "closed") {
        audioContextRef.current.close().catch(() => {});
      }
    };
  }, [micStream]);

  // Battery monitoring
  useEffect(() => {
    if (typeof navigator !== "undefined" && typeof navigator.getBattery === "function") {
      navigator
        .getBattery()
        .then((battery) => {
          const updateBat = () => {
            setBatteryInfo({
              percentage: Math.round(battery.level * 100),
              charging: battery.charging,
            });
          };
          updateBat();
          battery.addEventListener("levelchange", updateBat);
          battery.addEventListener("chargingchange", updateBat);
        })
        .catch(() => {});
    }
  }, []);

  // Sync video elements with streams
  useEffect(() => {
    if (procCameraVideoRef.current && cameraStream) {
      if (procCameraVideoRef.current.srcObject !== cameraStream) {
        procCameraVideoRef.current.srcObject = cameraStream;
        procCameraVideoRef.current.play().catch(() => {});
      }
    }
  }, [cameraStream, proctoringViewMode, stage, currentQuestionIndex]);

  useEffect(() => {
    if (procScreenVideoRef.current && screenStream) {
      if (procScreenVideoRef.current.srcObject !== screenStream) {
        procScreenVideoRef.current.srcObject = screenStream;
        procScreenVideoRef.current.play().catch(() => {});
      }
    }
  }, [screenStream, proctoringViewMode, stage, currentQuestionIndex]);

  const applyFinalizedResultRef = useRef(null);

  // -------------------------------------------------------------
  // 1. Start or Resume Proctored Attempt with Gate Data
  // -------------------------------------------------------------
  const startOrResumeAttempt = async (securityGateData, isResumeTrigger = false) => {
    setIsLoading(true);
    setAttemptStartError(null);
    if (securityGateData) {
      pendingGateDataRef.current = securityGateData;
    }

    try {
      const effectiveGateData = securityGateData || pendingGateDataRef.current;
      if (effectiveGateData?.cameraStream) {
        setCameraStream(effectiveGateData.cameraStream);
      }
      if (effectiveGateData?.screenStream) {
        setScreenStream(effectiveGateData.screenStream);
      }
      if (effectiveGateData?.micStream) {
        setMicStream(effectiveGateData.micStream);
      }
      if (effectiveGateData?.batteryInfo) {
        setBatteryInfo(effectiveGateData.batteryInfo);
      }

      if (isResumeTrigger && !effectiveGateData?.cameraStream) {
        ensureMediaStreams();
      }
      const token = localStorage.getItem("token") || sessionStorage.getItem("token");
      const isStartingFresh = !isResumeTrigger;

      let data = null;
      let lastErrorMessage = "Unable to connect to the certification examination server. Please retry.";

      try {
        let res;
        const startBody = JSON.stringify({
          certId,
          certTitle,
          forceNew: isStartingFresh,
          candidatePhoto: effectiveGateData?.candidatePhoto || null,
          clientSessionToken: tabSessionTokenRef.current,
        });
        const startHeaders = {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        };

        try {
          res = await fetch(`${API_BASE}/api/certifications/attempt/start`, {
            method: "POST",
            headers: startHeaders,
            body: startBody,
          });
        } catch (netErr) {
          if (API_BASE) {
            res = await fetch(`/api/certifications/attempt/start`, {
              method: "POST",
              headers: startHeaders,
              body: startBody,
            });
          } else {
            throw netErr;
          }
        }

        if (res.ok) {
          data = await res.json();
          if (data.sessionToken) {
            tabSessionTokenRef.current = data.sessionToken;
            try {
              sessionStorage.setItem("mz_cert_tab_token", data.sessionToken);
            } catch {}
          }
        } else {
          const err = await res.json().catch(() => ({}));
          if (res.status === 409 || err.code === "DUPLICATE_SESSION") {
            setDuplicateSessionError(
              err.error || "This examination attempt is already active in another tab or browser window."
            );
            setIsLoading(false);
            return;
          }
          if (err.alreadyCertified || err.isPassed) {
            purgeActiveCertSession();
            setAlreadyCertifiedInfo(err);
            toast.info("You have already passed this certification! Retaking is not allowed.", {
              toastId: "cert_already_certified",
            });
            setIsLoading(false);
            return;
          }
          lastErrorMessage = err.error || `Certification server returned HTTP ${res.status}. Your drafts are preserved—please retry.`;
        }
      } catch (fetchErr) {
        lastErrorMessage = fetchErr?.message || lastErrorMessage;
      }

      if (data && (data.alreadyCertified || data.isPassed)) {
        purgeActiveCertSession();
        setAlreadyCertifiedInfo(data);
        return;
      }

      if (!data || !data.attemptId) {
        setAttemptStartError(lastErrorMessage);
        toast.error(lastErrorMessage, { toastId: "cert_start_error" });
        return;
      }

      // If candidate is starting a fresh valid attempt, clear stale drafts and submitted flags
      if (currentUserId && isStartingFresh) {
        localStorage.removeItem(`mz_${currentUserId}_cert_${certId}_submitted`);
        localStorage.removeItem(`mz_${currentUserId}_cert_${certId}_report_url`);
        try {
          Object.keys(localStorage).forEach((key) => {
            if (key.startsWith(`mz_${currentUserId}_draft_`) || key.startsWith(`mz_${currentUserId}_lang_`)) {
              localStorage.removeItem(key);
            }
          });
        } catch {}
      }

      const nextMcqs = Array.isArray(data.selectedMcqs) && data.selectedMcqs.length > 0 ? data.selectedMcqs : DEFAULT_CERT_MCQS;
      const nextCoding =
        Array.isArray(data.selectedCodingQuestions) && data.selectedCodingQuestions.length > 0
          ? data.selectedCodingQuestions
          : DEFAULT_CERT_CODING_QUESTIONS;
      const nextTotalQuestions = nextMcqs.length + nextCoding.length;

      setAttemptId(data.attemptId);
      setAttemptNumber(data.attemptNumber || 1);
      setCandidateName(data.candidateName || "Candidate");
      setSelectedMcqs(nextMcqs);
      setSelectedCodingQuestions(nextCoding);
      setMcqAnswers(isStartingFresh ? {} : (data.mcqAnswers || {}));
      if (isStartingFresh) {
        setFlaggedMcqs(new Set());
      }

      const restoredIndex =
        isResumeTrigger || data.resumed
          ? resolveNextQuestionIndex(
              0,
              data.lastQuestionIndex ?? savedSession?.currentQuestionIndex ?? 0,
              nextTotalQuestions
            )
          : 0;
      setCurrentQuestionIndex(restoredIndex);

      const defaultSeconds = data.durationMinutes ? data.durationMinutes * 60 : 5400;
      const restoredSeconds =
        isResumeTrigger || data.resumed
          ? Math.max(
              1,
              Number(
                data.remainingSeconds ??
                  savedSession?.secondsRemaining ??
                  defaultSeconds
              )
            )
          : defaultSeconds;
      setSecondsRemaining(restoredSeconds);

      if (Array.isArray(data.codingSubmissions) && data.codingSubmissions.length > 0 && !isStartingFresh) {
        setCodingSubmissions(
          data.codingSubmissions.map((sub, idx) => ({
            code: sub.code || nextCoding[idx]?.starterCode?.python || "# Enter your code below\n",
            language: sub.language || "python",
            solved: Boolean(sub.solved),
            passedTests: sub.passedTests || 0,
            totalTests: sub.totalTests || 10,
            testResults: sub.testResults || [],
          }))
        );
      } else {
        setCodingSubmissions(
          nextCoding.map((q) => ({
            code: q.starterCode?.python || "# Enter your code below\n",
            language: "python",
            solved: false,
            passedTests: 0,
            totalTests: 10,
            testResults: [],
          }))
        );
      }

      incidentManagerRef.current.clearAll();
      if (data.proctoring && !isStartingFresh) {
        const viols = data.proctoring.violationsCount || 0;
        const rem = Math.max(0, 5 - viols);
        setViolationsCount(viols);
        setViolationsLog(Array.isArray(data.proctoring.events) ? data.proctoring.events : []);
        recoveryChancesRef.current = rem;
        setRecoveryChancesRemaining(rem);
        if (viols >= 5 || data.autoSubmissionReason === "MAX_INTERRUPTION_LIMIT_REACHED") {
          setIsTerminated(true);
          setAutoSubmissionReason("MAX_INTERRUPTION_LIMIT_REACHED");
          setIsRecoveryModalOpen(true);
          isRecoveryModalOpenRef.current = true;
        }
      } else {
        setViolationsCount(0);
        setViolationsLog([]);
        recoveryChancesRef.current = 5;
        setRecoveryChancesRemaining(5);
        setIsTerminated(false);
        setAutoSubmissionReason("");
      }

      // Save active session to localStorage and sessionStorage so reload restores exact exam position
      const sessionObj = JSON.stringify({
        userId: currentUserId,
        attemptId: data.attemptId,
        certId,
        certTitle,
        currentQuestionIndex: restoredIndex,
        secondsRemaining: restoredSeconds,
        status: "IN_PROGRESS",
        startedAt: savedSession?.startedAt || Date.now(),
        updatedAt: Date.now(),
      });
      if (currentUserId) {
        localStorage.setItem(`mz_${currentUserId}_active_cert_session`, sessionObj);
        sessionStorage.setItem(`mz_${currentUserId}_active_cert_session`, sessionObj);
      }
      localStorage.setItem("mz_active_cert_session", sessionObj);
      sessionStorage.setItem("mz_active_cert_session", sessionObj);

      // Enter fullscreen if permitted
      try {
        if (!isFullscreenActive(document) && document.documentElement.requestFullscreen) {
          document.documentElement.requestFullscreen().catch(() => {});
        }
      } catch {}

      setStage("active");
      immunityUntilRef.current = Date.now() + 1500;

      if (isResumeTrigger || data.resumed) {
        toast.info("Resumed active certification examination.", {
          toastId: "cert_resume_toast",
          position: "bottom-right",
          autoClose: 1500,
        });
      } else {
        toast.success("Security Gate passed. Proctored examination active!", {
          toastId: "cert_gate_toast",
          position: "bottom-right",
          autoClose: 1500,
        });
      }
    } catch (err) {
      console.error("Critical error in startOrResumeAttempt:", err);
      const errMsg = err?.message || "Failed to initialize certification attempt on server. Please retry.";
      setAttemptStartError(errMsg);
      toast.error(errMsg, { toastId: "cert_start_critical_err" });
    } finally {
      setIsLoading(false);
    }
  };

  // Verify backend session state: check if certified or allowed to take exam (read-only, no attempt created)
  useEffect(() => {
    let isCancelled = false;
    const token = localStorage.getItem("token") || sessionStorage.getItem("token");
    if (token && certId) {
      deduplicatedFetch(`${API_BASE}/api/certifications/check/${certId}`, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
        cacheTtlMs: 0,
      })
        .then(async (res) => {
          if (!res.ok) return;
          const data = await res.json().catch(() => ({}));
          if (isCancelled) return;
          if (data.alreadyCertified || data.isPassed) {
            purgeActiveCertSession();
            setAlreadyCertifiedInfo(data);
          } else {
            // Clean up stale submission flags for uncertified or retake attempts
            const uKey = currentUserId && currentUserId !== "guest" ? currentUserId : "guest";
            localStorage.removeItem(`mz_${uKey}_cert_${certId}_submitted`);
            localStorage.removeItem(`mz_${uKey}_cert_${certId}_report_url`);

            if (data.attemptNumber) {
              setAttemptNumber(data.attemptNumber);
            }

            // Auto-resume ONLY if active attempt genuinely exists on server
            if (data.hasActiveAttempt) {
              startOrResumeAttempt(null, true);
            } else {
              // Server has no active attempt: clean up any stale client session
              purgeActiveCertSession();
              try {
                sessionStorage.removeItem("mz_cert_pending_refresh_violation");
              } catch {}
              if (isResumingActive && onClose) {
                onClose();
              }
            }
          }
        })
        .catch(() => {});
    }
  }, []);

  // -------------------------------------------------------------
  // 2. Centralized Proctoring Interruption Manager (5/5 Chances)
  // -------------------------------------------------------------
  const logProctoringAnomaly = useCallback(
    async (type, message, channelOverride = null, providedIncidentId = null) => {
      if (
        isSubmittedRef.current ||
        isTerminated ||
        isFinalizing ||
        isFinalizingRef.current ||
        showConfirmModal ||
        showConfirmModalRef.current ||
        isReverifyingRef.current ||
        Date.now() < immunityUntilRef.current
      ) {
        return;
      }

      const channelMap = {
        CAMERA_DISCONNECTED: "CAMERA",
        MIC_DISCONNECTED: "MIC",
        SCREEN_SHARE_STOPPED: "SCREEN",
        FULLSCREEN_EXIT: "FULLSCREEN",
        TAB_SWITCH: "TAB_FOCUS",
        VISIBILITY_LOST: "TAB_FOCUS",
        WINDOW_BLUR: "TAB_FOCUS",
        FOCUS_LOST: "TAB_FOCUS",
        PAGE_RELOAD: "RELOAD",
        PAGE_RELOAD_ATTEMPT: "RELOAD",
        NAVIGATION_ATTEMPT: "RELOAD",
      };
      const resolvedChannel =
        channelOverride || channelMap[String(type || "").toUpperCase()] || "GENERAL";

      // Incident-based deduplication: one continuous un-restored interruption reuses one incidentId.
      const { incidentId, isNew } = incidentManagerRef.current.beginIncident(
        resolvedChannel,
        providedIncidentId
      );
      if (!isNew) {
        return;
      }

      isRecoveryModalOpenRef.current = true;
      const now = new Date();
      setVerificationError("");
      setRecoveryReason(message);
      setRecoveryTimestamp(now);
      setIsTimerRunning(false);

      // Immediate UI warning feedback while waiting on authoritative server response
      const nextRem = Math.max(0, recoveryChancesRef.current - 1);
      recoveryChancesRef.current = nextRem;
      setRecoveryChancesRemaining(nextRem);
      setViolationsCount((p) => p + 1);
      setViolationsLog((prev) => [
        ...prev,
        {
          type: type || "VIOLATION",
          details: message,
          timestamp: now.toISOString(),
          incidentId,
        },
      ]);
      setIsRecoveryModalOpen(true);

      if (nextRem <= 0) {
        setIsTerminated(true);
        setAutoSubmissionReason("MAX_INTERRUPTION_LIMIT_REACHED");
        stopAllProctoringMedia();
        toast.error("All 5 recovery chances exhausted! Automatically submitting and grading exam...", {
          toastId: "cert_auto_submit_toast",
          autoClose: 2500,
        });
      }

      // Post interruption telemetry event to backend (server-authoritative counter + incidentId dedup)
      try {
        const token = localStorage.getItem("token") || sessionStorage.getItem("token");
        if (attemptId && token) {
          const snapshot = await captureVideoSnapshot(
            procScreenVideoRef.current,
            screenStreamRef.current,
            procCameraVideoRef.current,
            cameraStreamRef.current
          ).catch(() => ({ captured: false }));

          const eventPayload = {
            type,
            channel: resolvedChannel,
            incidentId,
            details: message,
            timestamp: now.toISOString(),
            sessionId: attemptId,
            sessionToken: tabSessionTokenRef.current,
            screenshotBase64: snapshot?.captured ? snapshot.imageBase64 : undefined,
            ...(nextRem <= 0
              ? {
                  mcqAnswers: mcqAnswersRef.current,
                  codingSubmissions: codingSubmissionsRef.current,
                }
              : {}),
          };

          let res;
          const headers = {
            "Content-Type": "application/json",
            "x-exam-session-token": tabSessionTokenRef.current,
            Authorization: `Bearer ${token}`,
          };
          try {
            res = await fetch(`${API_BASE}/api/certifications/attempt/${attemptId}/proctoring-event`, {
              method: "POST",
              headers,
              body: JSON.stringify(eventPayload),
            });
          } catch (netErr) {
            if (API_BASE) {
              res = await fetch(`/api/certifications/attempt/${attemptId}/proctoring-event`, {
                method: "POST",
                headers,
                body: JSON.stringify(eventPayload),
              });
            } else {
              throw netErr;
            }
          }

          if (res.status === 409) {
            const dup = await res.json().catch(() => ({}));
            setDuplicateSessionError(
              dup.error || "This examination attempt is active in another tab or browser session."
            );
            return;
          }

          if (res.ok) {
            const data = await res.json();
            if (data.violationsCount !== undefined) {
              setViolationsCount(data.violationsCount);
            }
            if (data.chancesRemaining !== undefined) {
              recoveryChancesRef.current = data.chancesRemaining;
              setRecoveryChancesRemaining(data.chancesRemaining);
            }
            if (data.autoSubmitted || (data.chancesRemaining !== undefined && data.chancesRemaining <= 0)) {
              setIsTerminated(true);
              setAutoSubmissionReason(data.autoSubmissionReason || "MAX_INTERRUPTION_LIMIT_REACHED");
              stopAllProctoringMedia();
              try {
                sessionStorage.removeItem("mz_cert_pending_refresh_violation");
              } catch {}

              if (data.finalized && data.finalResult && applyFinalizedResultRef.current) {
                applyFinalizedResultRef.current(data.finalResult);
              } else if (handleFinalSubmitRef.current) {
                setTimeout(() => {
                  if (!isFinalizingRef.current && handleFinalSubmitRef.current) {
                    handleFinalSubmitRef.current("MAX_INTERRUPTION_LIMIT_REACHED");
                  }
                }, 400);
              }
            }
          }
        }
      } catch (err) {
        console.warn("Proctoring interruption telemetry error:", err);
      }
    },
    [attemptId, isFinalizing, isTerminated, showConfirmModal]
  );

  useEffect(() => {
    window.__mz_trigger_interruption = (type, message) => {
      immunityUntilRef.current = 0;
      incidentManagerRef.current.clearAll();
      logProctoringAnomaly(
        type || "TAB_SWITCH",
        message || "Assessment window lost focus or switched tabs. Navigating away from the proctored examination is prohibited."
      );
    };
    return () => {
      delete window.__mz_trigger_interruption;
    };
  }, [logProctoringAnomaly]);

  // Verify Terminal & resume proctored assessment:
  // Initiates all needed gesture-gated browser requests synchronously on click before the first await.
  const handleResumeAssessment = async () => {
    if (isTerminated || recoveryChancesRef.current <= 0) return;
    setIsReverifying(true);
    isReverifyingRef.current = true;
    setVerificationError("");
    immunityUntilRef.current = Date.now() + 4500;

    const requestFullscreenSync = () => {
      try {
        if (isFullscreenActive(document)) return Promise.resolve(true);
        if (document.documentElement.requestFullscreen) {
          return document.documentElement.requestFullscreen();
        }
        if (document.documentElement.webkitRequestFullscreen) {
          return document.documentElement.webkitRequestFullscreen();
        }
        if (document.documentElement.mozRequestFullScreen) {
          return document.documentElement.mozRequestFullScreen();
        }
        if (document.documentElement.msRequestFullscreen) {
          return document.documentElement.msRequestFullscreen();
        }
      } catch (e) {
        return Promise.reject(e);
      }
      return Promise.reject(new Error("Fullscreen API unavailable"));
    };

    try {
      const camHealthPre = inspectMediaTrackHealth(cameraStreamRef.current, "video");
      const micHealthPre = inspectMediaTrackHealth(micStreamRef.current, "audio");
      const screenHealthPre = inspectMediaTrackHealth(screenStreamRef.current, "video");
      const fsActivePre = isFullscreenActive(document);

      // Initiate all required browser-gesture operations synchronously before any await
      const avPromise =
        !camHealthPre.healthy || !micHealthPre.healthy
          ? navigator.mediaDevices.getUserMedia({
              video: { width: { ideal: 1920 }, height: { ideal: 1080 }, facingMode: "user" },
              audio: true,
            })
          : null;

      const screenPromise = !screenHealthPre.healthy
        ? navigator.mediaDevices.getDisplayMedia({
            video: { displaySurface: "monitor" },
            audio: false,
          })
        : null;

      const fsPromise = !fsActivePre ? requestFullscreenSync() : null;

      const permissionErrors = [];

      if (avPromise) {
        try {
          const freshAv = await avPromise;
          cameraStreamRef.current = freshAv;
          micStreamRef.current = freshAv;
          setCameraStream(freshAv);
          setMicStream(freshAv);
        } catch (e) {
          permissionErrors.push(`Camera/Mic: ${e?.message || "Permission denied"}`);
        }
      }

      if (screenPromise) {
        try {
          const freshScreen = await screenPromise;
          screenStreamRef.current = freshScreen;
          setScreenStream(freshScreen);
        } catch (e) {
          permissionErrors.push(`Screen Share: ${e?.message || "Permission denied"}`);
        }
      }

      if (fsPromise) {
        try {
          await fsPromise;
        } catch (fsErr) {
          console.warn("Fullscreen request error during resume:", fsErr);
        }
      }

      // If screen picker dismissed fullscreen while open, attempt one post-picker fullscreen restore
      if (!isFullscreenActive(document)) {
        try {
          await requestFullscreenSync();
        } catch {}
      }

      // Strictly require all four mandatory proctoring checks to pass
      const camOk = inspectMediaTrackHealth(cameraStreamRef.current, "video").healthy;
      const micOk = inspectMediaTrackHealth(micStreamRef.current, "audio").healthy;
      const screenOk = inspectMediaTrackHealth(screenStreamRef.current, "video").healthy;
      const fsOk = isFullscreenActive(document);

      if (!camOk || !micOk || !screenOk || !fsOk) {
        const missing = [];
        if (!camOk) missing.push("Camera");
        if (!micOk) missing.push("Microphone");
        if (!screenOk) missing.push("Screen Sharing");
        if (!fsOk) missing.push("Fullscreen");

        const msg =
          camOk && micOk && screenOk && !fsOk
            ? "Camera, microphone, and screen sharing are active. Click Verify Terminal once more to enter Fullscreen and resume."
            : `All 4 proctoring checks must be active to resume. Missing: ${missing.join(", ")}.${
                permissionErrors.length ? ` (${permissionErrors.join("; ")})` : ""
              }`;

        setVerificationError(msg);
        toast.error(msg, { toastId: "cert_verify_terminal_missing", autoClose: 4000 });
        return;
      }

      // Clear active incident locks so subsequent independent violations count cleanly
      setVerificationError("");
      incidentManagerRef.current.clearAll();
      setIsTimerRunning(true);
      setIsRecoveryModalOpen(false);
      isRecoveryModalOpenRef.current = false;
      toast.success(`Terminal Verified! Remaining chances: ${recoveryChancesRef.current}/5`, {
        toastId: "cert_resumed_toast",
        position: "bottom-right",
        autoClose: 2000,
      });
    } catch (err) {
      const msg = `Terminal verification failed: ${err?.message || "Unknown error"}`;
      setVerificationError(msg);
      toast.error(msg);
    } finally {
      setIsReverifying(false);
      isReverifyingRef.current = false;
    }
  };

  // -------------------------------------------------------------
  // 3. Centralized Telemetry & Hardware/Fullscreen/Focus Monitors
  // -------------------------------------------------------------
  useEffect(() => {
    if (stage !== "active" || isTerminated || isFinalizing) return;

    let blurCheckTimer = null;

    // A. Tab Switch & Window Focus Loss
    const triggerTabSwitchViolation = () => {
      if (
        isSubmittedRef.current ||
        isTerminated ||
        isFinalizing ||
        isFinalizingRef.current ||
        showConfirmModal ||
        showConfirmModalRef.current ||
        isRecoveryModalOpenRef.current ||
        isReverifyingRef.current ||
        Date.now() < immunityUntilRef.current
      ) {
        return;
      }

      logProctoringAnomaly(
        "TAB_SWITCH",
        "The examination has been paused because you switched tabs or moved focus away from the active assessment window.",
        "TAB_FOCUS"
      );
    };

    const handleVisibilityChange = () => {
      if (
        isSubmittedRef.current ||
        isTerminated ||
        isFinalizing ||
        isFinalizingRef.current ||
        showConfirmModal ||
        showConfirmModalRef.current
      ) {
        return;
      }
      if (document.hidden) {
        if (blurCheckTimer) {
          clearTimeout(blurCheckTimer);
          blurCheckTimer = null;
        }
        triggerTabSwitchViolation();
      } else if (document.hasFocus() && !isRecoveryModalOpenRef.current) {
        incidentManagerRef.current.resolveIncident("TAB_FOCUS");
      }
    };

    const handleWindowBlur = () => {
      if (blurCheckTimer) clearTimeout(blurCheckTimer);
      if (
        isSubmittedRef.current ||
        isTerminated ||
        isFinalizing ||
        isFinalizingRef.current ||
        showConfirmModal ||
        showConfirmModalRef.current
      ) {
        return;
      }
      blurCheckTimer = setTimeout(() => {
        if (
          isSubmittedRef.current ||
          isTerminated ||
          isFinalizing ||
          isFinalizingRef.current ||
          showConfirmModal ||
          showConfirmModalRef.current ||
          Date.now() < immunityUntilRef.current
        ) {
          return;
        }
        if (document.hidden || !document.hasFocus()) {
          triggerTabSwitchViolation();
        }
      }, 60);
    };

    const handleWindowFocus = () => {
      if (!document.hidden && !isRecoveryModalOpenRef.current) {
        incidentManagerRef.current.resolveIncident("TAB_FOCUS");
      }
    };

    // B. Continuous Fullscreen Enforcement
    const handleFsChange = () => {
      const inFs = isFullscreenActive(document);
      if (inFs && !isRecoveryModalOpenRef.current) {
        incidentManagerRef.current.resolveIncident("FULLSCREEN");
        return;
      }

      if (
        isSubmittedRef.current ||
        isTerminated ||
        isFinalizing ||
        isFinalizingRef.current ||
        showConfirmModal ||
        showConfirmModalRef.current ||
        isRecoveryModalOpenRef.current ||
        isReverifyingRef.current ||
        Date.now() < immunityUntilRef.current
      ) {
        return;
      }

      if (!inFs) {
        logProctoringAnomaly(
          "FULLSCREEN_EXIT",
          "Continuous fullscreen mode is strictly required. Exiting fullscreen consumes 1 recovery chance.",
          "FULLSCREEN"
        );
      }
    };

    // C. Intercept Reload Shortcuts & Cross-OS ArrowLeft / ArrowRight Navigation
    const handleKeyDown = (e) => {
      if (isSubmittedRef.current || isTerminated) return;
      if (
        e.key === "F5" ||
        ((e.ctrlKey || e.metaKey) && (e.key === "r" || e.key === "R"))
      ) {
        e.preventDefault();
        e.stopPropagation();
        logProctoringAnomaly(
          "PAGE_RELOAD_ATTEMPT",
          "Page reload shortcut detected. Reloading or refreshing during a proctored examination is prohibited.",
          "RELOAD"
        );
        return;
      }

      if (
        isFinalizingRef.current ||
        showConfirmModalRef.current ||
        isRecoveryModalOpenRef.current ||
        isReverifyingRef.current
      ) {
        return;
      }

      const direction = getQuestionArrowDirection(e);
      if (direction !== 0) {
        e.preventDefault();
        e.stopPropagation();
        navigateQuestion((prev) => prev + direction);
      }
    };

    // D. Reload & BFCache Navigation Detection + Draft/Position Sync
    const persistSessionBeforeUnload = (markReloadViolation = false) => {
      try {
        if (markReloadViolation) {
          const reloadIncidentId = `inc_RELOAD_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
          sessionStorage.setItem(
            "mz_cert_pending_refresh_violation",
            JSON.stringify({ attemptId, incidentId: reloadIncidentId, timestamp: Date.now() })
          );
        }
        const sessionPayload = JSON.stringify({
          userId: currentUserId,
          attemptId,
          certId,
          certTitle,
          currentQuestionIndex: currentQuestionIndexRef.current,
          secondsRemaining: secondsRemainingRef.current,
          status: "IN_PROGRESS",
          startedAt: savedSession?.startedAt || Date.now(),
          updatedAt: Date.now(),
        });
        if (currentUserId) {
          localStorage.setItem(`mz_${currentUserId}_active_cert_session`, sessionPayload);
          sessionStorage.setItem(`mz_${currentUserId}_active_cert_session`, sessionPayload);
        }
        localStorage.setItem("mz_active_cert_session", sessionPayload);
        sessionStorage.setItem("mz_active_cert_session", sessionPayload);

        const authToken = localStorage.getItem("token") || sessionStorage.getItem("token");
        if (attemptId && authToken) {
          fetch(`${API_BASE}/api/certifications/attempt/${attemptId}/heartbeat`, {
            method: "POST",
            keepalive: true,
            headers: {
              "Content-Type": "application/json",
              "x-exam-session-token": tabSessionTokenRef.current,
              Authorization: `Bearer ${authToken}`,
            },
            body: JSON.stringify({
              sessionToken: tabSessionTokenRef.current,
              currentQuestionIndex: currentQuestionIndexRef.current,
              remainingSeconds: secondsRemainingRef.current,
              mcqAnswers: mcqAnswersRef.current,
              codingSubmissions: codingSubmissionsRef.current,
            }),
          }).catch(() => {});
        }
      } catch {}
    };

    const handleBeforeUnload = (e) => {
      if (isSubmittedRef.current || isTerminated) return;
      persistSessionBeforeUnload(false);
      e.preventDefault();
      e.returnValue =
        "Are you sure you want to reload? An integrity violation will be logged and 1 recovery chance deducted.";
    };

    const handlePageHide = () => {
      if (isSubmittedRef.current || isTerminated) return;
      persistSessionBeforeUnload(true);
    };

    const handlePageShow = (e) => {
      if (e.persisted && !isSubmittedRef.current && !isTerminated) {
        immunityUntilRef.current = 0;
        logProctoringAnomaly(
          "NAVIGATION_ATTEMPT",
          "Browser back/forward navigation detected during active proctored exam.",
          "RELOAD"
        );
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("blur", handleWindowBlur);
    window.addEventListener("focus", handleWindowFocus);
    document.addEventListener("fullscreenchange", handleFsChange);
    document.addEventListener("webkitfullscreenchange", handleFsChange);
    document.addEventListener("mozfullscreenchange", handleFsChange);
    document.addEventListener("MSFullscreenChange", handleFsChange);
    window.addEventListener("keydown", handleKeyDown, true);
    window.addEventListener("beforeunload", handleBeforeUnload);
    window.addEventListener("pagehide", handlePageHide);
    window.addEventListener("pageshow", handlePageShow);

    return () => {
      if (blurCheckTimer) clearTimeout(blurCheckTimer);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("blur", handleWindowBlur);
      window.removeEventListener("focus", handleWindowFocus);
      document.removeEventListener("fullscreenchange", handleFsChange);
      document.removeEventListener("webkitfullscreenchange", handleFsChange);
      document.removeEventListener("mozfullscreenchange", handleFsChange);
      document.removeEventListener("MSFullscreenChange", handleFsChange);
      window.removeEventListener("keydown", handleKeyDown, true);
      window.removeEventListener("beforeunload", handleBeforeUnload);
      window.removeEventListener("pagehide", handlePageHide);
      window.removeEventListener("pageshow", handlePageShow);
    };
  }, [
    stage,
    isTerminated,
    isFinalizing,
    logProctoringAnomaly,
    navigateQuestion,
    attemptId,
    certId,
    certTitle,
    currentUserId,
    showConfirmModal,
  ]);

  // Check for pending reload violation on stage mount (trigger immediately to avoid race with hardwarePoll)
  useEffect(() => {
    if (stage === "active") {
      try {
        const raw = sessionStorage.getItem("mz_cert_pending_refresh_violation");
        if (raw) {
          sessionStorage.removeItem("mz_cert_pending_refresh_violation");
          let pendingIncidentId = null;
          try {
            const parsed = JSON.parse(raw);
            pendingIncidentId = parsed?.incidentId || null;
          } catch {}
          immunityUntilRef.current = 0;
          incidentManagerRef.current.resolveIncident("RELOAD");
          logProctoringAnomaly(
            "PAGE_RELOAD",
            "Page reload detected during active certification exam. Reloading or navigating away deducts 1 chance.",
            "RELOAD",
            pendingIncidentId
          );
        }
      } catch {}
    }
  }, [stage, logProctoringAnomaly]);

  // 3b. Continuous Hardware, Track, DeviceChange, and Permission Monitoring
  useEffect(() => {
    if (stage !== "active" || isTerminated || isFinalizing) return;

    const camTrack = cameraStreamRef.current?.getVideoTracks?.()[0];
    const screenTrack = screenStreamRef.current?.getVideoTracks?.()[0];
    const micTrack = micStreamRef.current?.getAudioTracks?.()[0];

    const onCamEnded = () => {
      if (isSubmittedRef.current || isTerminated || isFinalizing || isFinalizingRef.current || showConfirmModalRef.current) return;
      logProctoringAnomaly(
        "CAMERA_DISCONNECTED",
        "Webcam video connection was lost, disconnected, or permission revoked. Reconnecting camera is required.",
        "CAMERA"
      );
    };

    const onScreenEnded = () => {
      if (isSubmittedRef.current || isTerminated || isFinalizing || isFinalizingRef.current || showConfirmModalRef.current) return;
      logProctoringAnomaly(
        "SCREEN_SHARE_STOPPED",
        "Screen sharing was stopped or interrupted. Continuous entire screen sharing is required throughout the examination.",
        "SCREEN"
      );
    };

    const onMicEnded = () => {
      if (isSubmittedRef.current || isTerminated || isFinalizing || isFinalizingRef.current || showConfirmModalRef.current) return;
      logProctoringAnomaly(
        "MIC_DISCONNECTED",
        "Microphone audio connection was lost, disconnected, or permission revoked. Reconnecting microphone is required.",
        "MIC"
      );
    };

    let camMuteTimer = null;
    let micMuteTimer = null;
    let screenMuteTimer = null;

    // Distinguish temporary track mute from persistent OS/hardware failure
    const onCamMuted = () => {
      if (camMuteTimer) clearTimeout(camMuteTimer);
      camMuteTimer = setTimeout(() => {
        if (camTrack && (camTrack.readyState === "ended" || (camTrack.muted && camTrack.enabled))) {
          onCamEnded();
        }
      }, 1200);
    };
    const onCamUnmuted = () => {
      if (camMuteTimer) clearTimeout(camMuteTimer);
      if (camTrack?.readyState === "live" && !isRecoveryModalOpenRef.current) {
        incidentManagerRef.current.resolveIncident("CAMERA");
      }
    };

    const onMicMuted = () => {
      if (micMuteTimer) clearTimeout(micMuteTimer);
      micMuteTimer = setTimeout(() => {
        if (micTrack && (micTrack.readyState === "ended" || (micTrack.muted && micTrack.enabled))) {
          onMicEnded();
        }
      }, 1200);
    };
    const onMicUnmuted = () => {
      if (micMuteTimer) clearTimeout(micMuteTimer);
      if (micTrack?.readyState === "live" && !isRecoveryModalOpenRef.current) {
        incidentManagerRef.current.resolveIncident("MIC");
      }
    };

    const onScreenMuted = () => {
      if (screenMuteTimer) clearTimeout(screenMuteTimer);
      screenMuteTimer = setTimeout(() => {
        if (screenTrack && screenTrack.readyState === "ended") {
          onScreenEnded();
        }
      }, 800);
    };

    if (camTrack) {
      camTrack.addEventListener("ended", onCamEnded);
      camTrack.addEventListener("mute", onCamMuted);
      camTrack.addEventListener("unmute", onCamUnmuted);
    }
    if (screenTrack) {
      screenTrack.addEventListener("ended", onScreenEnded);
      screenTrack.addEventListener("mute", onScreenMuted);
    }
    if (micTrack) {
      micTrack.addEventListener("ended", onMicEnded);
      micTrack.addEventListener("mute", onMicMuted);
      micTrack.addEventListener("unmute", onMicUnmuted);
    }

    // Monitor physical device disconnection / unplugging via devicechange
    const handleDeviceChange = async () => {
      if (
        isSubmittedRef.current ||
        isTerminated ||
        isFinalizing ||
        isFinalizingRef.current ||
        isReverifyingRef.current
      ) {
        return;
      }
      try {
        const devices = await navigator.mediaDevices?.enumerateDevices?.();
        if (Array.isArray(devices)) {
          const hasCamDevice = devices.some((d) => d.kind === "videoinput");
          const hasMicDevice = devices.some((d) => d.kind === "audioinput");
          if (!hasCamDevice || !inspectMediaTrackHealth(cameraStreamRef.current, "video").live) {
            onCamEnded();
            return;
          }
          if (!hasMicDevice || !inspectMediaTrackHealth(micStreamRef.current, "audio").live) {
            onMicEnded();
          }
        }
      } catch {}
    };
    navigator.mediaDevices?.addEventListener?.("devicechange", handleDeviceChange);

    // Monitor Permissions API revocations when browser supports camera/microphone permission status
    let camPermStatus = null;
    let micPermStatus = null;
    const onCamPermChange = () => {
      if (camPermStatus?.state === "denied") onCamEnded();
    };
    const onMicPermChange = () => {
      if (micPermStatus?.state === "denied") onMicEnded();
    };
    if (navigator.permissions?.query) {
      navigator.permissions
        .query({ name: "camera" })
        .then((status) => {
          camPermStatus = status;
          status.addEventListener("change", onCamPermChange);
        })
        .catch(() => {});
      navigator.permissions
        .query({ name: "microphone" })
        .then((status) => {
          micPermStatus = status;
          status.addEventListener("change", onMicPermChange);
        })
        .catch(() => {});
    }

    const hardwarePoll = setInterval(() => {
      if (
        isSubmittedRef.current ||
        isTerminated ||
        isFinalizing ||
        isFinalizingRef.current ||
        showConfirmModalRef.current ||
        isRecoveryModalOpenRef.current ||
        isReverifyingRef.current ||
        Date.now() < immunityUntilRef.current
      ) {
        return;
      }
      const camHealth = inspectMediaTrackHealth(cameraStreamRef.current, "video");
      const micHealth = inspectMediaTrackHealth(micStreamRef.current, "audio");
      const screenHealth = inspectMediaTrackHealth(screenStreamRef.current, "video");
      const inFs = isFullscreenActive(document);

      if (!camHealth.healthy) {
        onCamEnded();
      } else if (!micHealth.healthy) {
        onMicEnded();
      } else if (!screenHealth.healthy) {
        onScreenEnded();
      } else if (!inFs) {
        logProctoringAnomaly(
          "FULLSCREEN_EXIT",
          "Continuous fullscreen mode is strictly required. Exiting fullscreen is an integrity violation.",
          "FULLSCREEN"
        );
      } else if (document.hidden || !document.hasFocus()) {
        logProctoringAnomaly(
          "TAB_SWITCH",
          "The examination has been paused because you switched away from the active assessment tab.",
          "TAB_FOCUS"
        );
      }
    }, 700);

    return () => {
      clearInterval(hardwarePoll);
      if (camMuteTimer) clearTimeout(camMuteTimer);
      if (micMuteTimer) clearTimeout(micMuteTimer);
      if (screenMuteTimer) clearTimeout(screenMuteTimer);
      if (camTrack) {
        camTrack.removeEventListener("ended", onCamEnded);
        camTrack.removeEventListener("mute", onCamMuted);
        camTrack.removeEventListener("unmute", onCamUnmuted);
      }
      if (screenTrack) {
        screenTrack.removeEventListener("ended", onScreenEnded);
        screenTrack.removeEventListener("mute", onScreenMuted);
      }
      if (micTrack) {
        micTrack.removeEventListener("ended", onMicEnded);
        micTrack.removeEventListener("mute", onMicMuted);
        micTrack.removeEventListener("unmute", onMicUnmuted);
      }
      navigator.mediaDevices?.removeEventListener?.("devicechange", handleDeviceChange);
      if (camPermStatus) camPermStatus.removeEventListener("change", onCamPermChange);
      if (micPermStatus) micPermStatus.removeEventListener("change", onMicPermChange);
    };
  }, [stage, isTerminated, isFinalizing, logProctoringAnomaly, cameraStream, screenStream, micStream]);

  // -------------------------------------------------------------
  // 4. Timer Countdown (Pauses when modal open or terminated)
  // -------------------------------------------------------------
  useEffect(() => {
    if (stage !== "active" || !isTimerRunning || isTerminated) return;
    const timer = setInterval(() => {
      setSecondsRemaining((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          handleFinalSubmit();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [stage, isTimerRunning, isTerminated]);

  const formatTimerMinsSecs = (totalSeconds) => {
    const mins = Math.floor(totalSeconds / 60);
    const secs = totalSeconds % 60;
    return `${mins}m ${secs < 10 ? "0" : ""}${secs}s`;
  };

  // -------------------------------------------------------------
  // 5. MCQ Answering
  // -------------------------------------------------------------
  const handleSelectMcqOption = async (questionId, optionIndex) => {
    setMcqAnswers((prev) => ({ ...prev, [questionId]: optionIndex }));
    if (!attemptId) return;

    try {
      const token = localStorage.getItem("token") || sessionStorage.getItem("token");
      const mcqHeaders = {
        "Content-Type": "application/json",
        "x-exam-session-token": tabSessionTokenRef.current,
        Authorization: `Bearer ${token}`,
      };
      const mcqBody = JSON.stringify({
        questionId,
        selectedOptionIndex: optionIndex,
        sessionToken: tabSessionTokenRef.current,
      });

      let res;
      try {
        res = await fetch(`${API_BASE}/api/certifications/attempt/${attemptId}/save-mcq`, {
          method: "POST",
          headers: mcqHeaders,
          body: mcqBody,
        });
      } catch {
        if (API_BASE) {
          res = await fetch(`/api/certifications/attempt/${attemptId}/save-mcq`, {
            method: "POST",
            headers: mcqHeaders,
            body: mcqBody,
          });
        }
      }
      if (res && res.status === 409) {
        const dup = await res.json().catch(() => ({}));
        setDuplicateSessionError(dup.error || "This examination attempt is active in another tab or browser session.");
      }
    } catch {}
  };

  const toggleFlagMcq = (idx) => {
    setFlaggedMcqs((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });
  };

  // -------------------------------------------------------------
  // 6. Coding Execution Handlers (10 Test Cases, 3 Public, 7 Hidden)
  // -------------------------------------------------------------
  const codingIndex = currentQuestionIndex >= mcqCount ? currentQuestionIndex - mcqCount : 0;
  const currentCodingQ = (selectedCodingQuestions && selectedCodingQuestions[codingIndex]?.title)
    ? selectedCodingQuestions[codingIndex]
    : DEFAULT_CERT_CODING_QUESTIONS[codingIndex] || DEFAULT_CERT_CODING_QUESTIONS[0];
  const currentSubmission = codingSubmissions[codingIndex] || {
    code: currentCodingQ.starterCode?.python || "# Enter your solution below\n",
    language: "python",
    solved: false,
    passedTests: 0,
    totalTests: 10,
    testResults: [],
  };

  const handleUpdateCode = (newCode, lang = "python") => {
    setCodingSubmissions((prev) => {
      const next = [...prev];
      next[codingIndex] = {
        ...next[codingIndex],
        code: newCode,
        language: lang || next[codingIndex]?.language || "python",
      };
      return next;
    });
    // Persist code per coding question index to prevent cross-question contamination
    try {
      if (currentUserId) {
        localStorage.setItem(`mz_${currentUserId}_draft_${attemptId}_q${mcqCount + 1 + codingIndex}`, newCode);
        localStorage.setItem(`mz_${currentUserId}_lang_${attemptId}_q${mcqCount + 1 + codingIndex}`, lang || "python");
      }
    } catch {}
  };

  // Run Code (sample tests or custom input)
  const handleRunCode = async (code, lang, customInput) => {
    if (!currentCodingQ.questionId && !currentCodingQ.id) return { error: "No question selected" };
    try {
      const token = localStorage.getItem("token") || sessionStorage.getItem("token");
      let res;
      const runBody = JSON.stringify({
        questionIndex: codingIndex,
        code: code || currentSubmission.code,
        language: lang || currentSubmission.language,
        customInput,
        sessionToken: tabSessionTokenRef.current,
      });
      const runHeaders = {
        "Content-Type": "application/json",
        "x-exam-session-token": tabSessionTokenRef.current,
        Authorization: `Bearer ${token}`,
      };

      try {
        res = await fetch(`${API_BASE}/api/certifications/attempt/${attemptId}/run-code`, {
          method: "POST",
          headers: runHeaders,
          body: runBody,
        });
      } catch (directErr) {
        if (API_BASE) {
          res = await fetch(`/api/certifications/attempt/${attemptId}/run-code`, {
            method: "POST",
            headers: runHeaders,
            body: runBody,
          });
        } else {
          throw directErr;
        }
      }
      if (res.status === 409) {
        const dup = await res.json().catch(() => ({}));
        setDuplicateSessionError(dup.error || "This examination attempt is active in another tab or browser session.");
        return { error: dup.error || "Duplicate session blocked" };
      }

      const data = await res.json();
      if (data.isCustom) {
        return data;
      }
      return {
        results: data.results || data.testResults || [],
        passedCount: data.passedCount || 0,
        total: data.total || (data.results || []).length,
      };
    } catch (err) {
      toast.error(err.message);
      return { error: err.message };
    }
  };

  // Run Tests / Submit (evaluates all 10 test cases: 3 public, 7 hidden)
  const handleSubmitCode = async (code, lang) => {
    if (!currentCodingQ.questionId && !currentCodingQ.id) return { error: "No question selected" };
    try {
      const token = localStorage.getItem("token") || sessionStorage.getItem("token");
      let res;
      const submitBody = JSON.stringify({
        questionIndex: codingIndex,
        code: code || currentSubmission.code,
        language: lang || currentSubmission.language,
        sessionToken: tabSessionTokenRef.current,
      });
      const submitHeaders = {
        "Content-Type": "application/json",
        "x-exam-session-token": tabSessionTokenRef.current,
        Authorization: `Bearer ${token}`,
      };

      try {
        res = await fetch(`${API_BASE}/api/certifications/attempt/${attemptId}/submit-code`, {
          method: "POST",
          headers: submitHeaders,
          body: submitBody,
        });
      } catch (directErr) {
        if (API_BASE) {
          res = await fetch(`/api/certifications/attempt/${attemptId}/submit-code`, {
            method: "POST",
            headers: submitHeaders,
            body: submitBody,
          });
        } else {
          throw directErr;
        }
      }
      if (res.status === 409) {
        const dup = await res.json().catch(() => ({}));
        setDuplicateSessionError(dup.error || "This examination attempt is active in another tab or browser session.");
        return { error: dup.error || "Duplicate session blocked" };
      }

      const data = await res.json();
      const resultsArray = data.results || data.testResults || [];
      const isSolved = Boolean(data.isSolved || data.solved);
      const passedCount = data.passedCount !== undefined ? data.passedCount : data.passedTests || 0;
      const totalCount = data.total || data.totalTests || 10;

      setCodingSubmissions((prev) => {
        const next = [...prev];
        next[codingIndex] = {
          ...next[codingIndex],
          code: code || next[codingIndex]?.code,
          language: lang || next[codingIndex]?.language,
          solved: isSolved,
          passedTests: passedCount,
          totalTests: totalCount,
          testResults: resultsArray,
        };
        return next;
      });

      if (isSolved) {
        toast.success(`🎉 Problem ${codingIndex + 1} (Q${mcqCount + 1 + codingIndex}) Solved! 10/10 test cases passed.`);
      } else {
        toast.info(
          `Evaluated Question ${mcqCount + 1 + codingIndex}: ${passedCount} / ${totalCount} test cases passed.`
        );
      }

      return {
        success: true,
        status: isSolved ? "ACCEPTED" : "WRONG_ANSWER",
        isSolved,
        solved: isSolved,
        results: resultsArray,
        passedCount,
        passedTests: passedCount,
        total: totalCount,
        totalTests: totalCount,
      };
    } catch (err) {
      toast.error(err.message);
      return { error: err.message };
    }
  };

  // Stop all media tracks (camera, screen, microphone) and clean up contexts immediately
  const stopAllProctoringMedia = useCallback(() => {
    try {
      isSubmittedRef.current = true;
      isFinalizingRef.current = true;
      immunityUntilRef.current = Date.now() + 60000;

      const activeStreams = [
        cameraStreamRef.current,
        screenStreamRef.current,
        micStreamRef.current,
      ];

      activeStreams.forEach((st) => {
        if (st && typeof st.getTracks === "function") {
          st.getTracks().forEach((track) => {
            try {
              track.onended = null;
              track.enabled = false;
              track.stop();
            } catch {}
          });
        }
      });

      if (procCameraVideoRef.current) {
        if (procCameraVideoRef.current.srcObject && typeof procCameraVideoRef.current.srcObject.getTracks === "function") {
          try {
            procCameraVideoRef.current.srcObject.getTracks().forEach((t) => {
              t.onended = null;
              t.enabled = false;
              t.stop();
            });
          } catch {}
        }
        procCameraVideoRef.current.srcObject = null;
      }

      if (procScreenVideoRef.current) {
        if (procScreenVideoRef.current.srcObject && typeof procScreenVideoRef.current.srcObject.getTracks === "function") {
          try {
            procScreenVideoRef.current.srcObject.getTracks().forEach((t) => {
              t.onended = null;
              t.enabled = false;
              t.stop();
            });
          } catch {}
        }
        procScreenVideoRef.current.srcObject = null;
      }

      if (audioContextRef.current && audioContextRef.current.state !== "closed") {
        try {
          audioContextRef.current.close().catch(() => {});
        } catch {}
        audioContextRef.current = null;
      }

      if (animFrameRef.current) {
        cancelAnimationFrame(animFrameRef.current);
        animFrameRef.current = null;
      }

      try {
        if (document.fullscreenElement || document.webkitFullscreenElement) {
          const exitFn =
            document.exitFullscreen ||
            document.webkitExitFullscreen ||
            document.mozCancelFullScreen ||
            document.msExitFullscreen;
          if (exitFn) {
            exitFn.call(document).catch(() => {});
          }
        }
      } catch {}

      cameraStreamRef.current = null;
      screenStreamRef.current = null;
      micStreamRef.current = null;
      setCameraStream(null);
      setScreenStream(null);
      setMicStream(null);
    } catch (e) {
      console.warn("Error stopping proctoring media:", e);
    }
  }, []);

  // Ensure all streams are terminated on component unmount
  useEffect(() => {
    return () => {
      stopAllProctoringMedia();
    };
  }, [stopAllProctoringMedia]);

  // Multi-tab / duplicate session lock + server heartbeat
  useEffect(() => {
    if (stage !== "active" || !attemptId || duplicateSessionError) return;
    const myToken = tabSessionTokenRef.current;
    const lockKey = `mz_cert_lock_${attemptId}`;

    const claimLock = () => {
      try {
        const raw = localStorage.getItem(lockKey);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed.token && parsed.token !== myToken && Date.now() - (parsed.ts || 0) < 20000) {
            setDuplicateSessionError("This examination attempt is already open in another browser tab or window.");
            return false;
          }
        }
        localStorage.setItem(lockKey, JSON.stringify({ token: myToken, ts: Date.now() }));
      } catch {}
      return true;
    };

    if (!claimLock()) return;

    let bc = null;
    try {
      if (typeof BroadcastChannel !== "undefined") {
        bc = new BroadcastChannel("mz_cert_exam_session");
        bc.postMessage({ type: "EXAM_HEARTBEAT", attemptId, token: myToken });
        bc.onmessage = (msg) => {
          if (msg?.data?.attemptId === attemptId && msg?.data?.token && msg.data.token !== myToken) {
            if (msg.data.type === "EXAM_HEARTBEAT" || msg.data.type === "EXAM_PING") {
              setDuplicateSessionError("This examination attempt is already active in another browser tab.");
            }
          }
        };
      }
    } catch {}

    const handleStorageLock = (e) => {
      if (e.key === lockKey && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue);
          if (parsed.token && parsed.token !== myToken) {
            setDuplicateSessionError("This examination attempt was opened in another tab.");
          }
        } catch {}
      }
    };
    window.addEventListener("storage", handleStorageLock);

    const beatInterval = setInterval(async () => {
      if (isSubmittedRef.current || isFinalizingRef.current) return;
      try {
        localStorage.setItem(lockKey, JSON.stringify({ token: myToken, ts: Date.now() }));
        if (bc) bc.postMessage({ type: "EXAM_HEARTBEAT", attemptId, token: myToken });
      } catch {}
      const authToken = localStorage.getItem("token") || sessionStorage.getItem("token");
      if (authToken) {
        try {
          const hbRes = await fetch(`${API_BASE}/api/certifications/attempt/${attemptId}/heartbeat`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-exam-session-token": myToken,
              Authorization: `Bearer ${authToken}`,
            },
            body: JSON.stringify({
              sessionToken: myToken,
              currentQuestionIndex: currentQuestionIndexRef.current,
              remainingSeconds: secondsRemainingRef.current,
              mcqAnswers: mcqAnswersRef.current,
              codingSubmissions: codingSubmissionsRef.current,
            }),
          });
          if (hbRes.status === 409) {
            const dup = await hbRes.json().catch(() => ({}));
            setDuplicateSessionError(dup.error || "This examination attempt is active in another tab or browser session.");
          } else if (hbRes.ok) {
            const hbData = await hbRes.json().catch(() => ({}));
            if (hbData.autoSubmitted || hbData.status === "PASSED" || hbData.status === "FAILED" || hbData.status === "FINALIZING") {
              setIsTerminated(true);
              setIsRecoveryModalOpen(true);
              setAutoSubmissionReason(hbData.autoSubmissionReason || "MAX_INTERRUPTION_LIMIT_REACHED");
              if (hbData.status === "PASSED" || hbData.status === "FAILED") {
                if (applyFinalizedResultRef.current) {
                  applyFinalizedResultRef.current({
                    attemptId,
                    finalVerdict: hbData.status,
                    autoSubmissionReason: hbData.autoSubmissionReason || "MAX_INTERRUPTION_LIMIT_REACHED",
                  });
                }
              }
            }
          }
        } catch {}
      }
    }, 10000);

    return () => {
      clearInterval(beatInterval);
      window.removeEventListener("storage", handleStorageLock);
      if (bc) {
        try { bc.close(); } catch {}
      }
      try {
        const raw = localStorage.getItem(lockKey);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed.token === myToken) localStorage.removeItem(lockKey);
        }
      } catch {}
    };
  }, [stage, attemptId, duplicateSessionError]);

  // Start ProctoringStreamRecorder (screen + separate camera/mic) when exam is active and streams are available
  useEffect(() => {
    if (stage !== "active" || !attemptId || duplicateSessionError) return;
    if (!cameraStream && !screenStream) return;

    if (!recorderRef.current?.isRecording) {
      const recorder = new ProctoringStreamRecorder({ sessionId: attemptId, apiBase: API_BASE, streamType: "screen" });
      recorderRef.current = recorder;
      recorder.start({ screenStream, cameraStream, micStream }).catch(() => {});
    }

    if (cameraStream && !cameraRecorderRef.current?.isRecording) {
      const camRecorder = new ProctoringStreamRecorder({ sessionId: attemptId, apiBase: API_BASE, streamType: "camera" });
      cameraRecorderRef.current = camRecorder;
      camRecorder.start({ cameraStream, micStream }).catch(() => {});
    }
  }, [stage, attemptId, cameraStream, screenStream, micStream, duplicateSessionError]);

  const applyFinalizedResult = useCallback(
    (data) => {
      if (!data) return;
      isSubmittedRef.current = true;
      isFinalizingRef.current = false;
      setIsFinalizing(false);
      setShowConfirmModal(false);
      showConfirmModalRef.current = false;
      setIsRecoveryModalOpen(false);
      isRecoveryModalOpenRef.current = false;
      stopAllProctoringMedia();

      const resolvedAttemptId = data.attemptId || attemptId;
      const uKey = currentUserId && currentUserId !== "guest" ? currentUserId : "guest";
      const currentMcqs = mcqAnswersRef.current || {};
      const currentCoding = codingSubmissionsRef.current || [];
      const currentViols = violationsCountRef.current !== undefined ? violationsCountRef.current : violationsCount;
      const answeredCount = Object.keys(currentMcqs).length;
      const totalPassedCoding = currentCoding.reduce((acc, s) => acc + (s.passedTests || 0), 0);

      localStorage.setItem(`mz_${uKey}_cert_${certId}_submitted`, "true");
      if (resolvedAttemptId) {
        localStorage.setItem(`mz_${uKey}_cert_${resolvedAttemptId}_submitted`, "true");
        try {
          localStorage.removeItem(`mz_cert_lock_${resolvedAttemptId}`);
        } catch {}
      }
      const targetReportUrl = `/assessment-report/${resolvedAttemptId}`;
      localStorage.setItem(`mz_${uKey}_cert_${certId}_report_url`, targetReportUrl);
      purgeActiveCertSession();
      sessionStorage.removeItem("mz_cert_pending_refresh_violation");

      toast.dismiss();
      if (data.autoSubmissionReason === "MAX_INTERRUPTION_LIMIT_REACHED") {
        toast.warning(
          "Maximum interruption limit reached (5/5). Your examination was automatically submitted and graded.",
          { toastId: "mz-cert-submit-toast", position: "top-right", autoClose: 3500 }
        );
      } else {
        toast.success(
          data.finalVerdict === "PASSED"
            ? "🎉 Assessment Submitted! You cleared the 80% cutoff and earned your Official Certificate!"
            : "Assessment submitted and permanently recorded. View your official evaluation report below.",
          { toastId: "mz-cert-submit-toast", position: "top-right", autoClose: 2000 }
        );
      }

      const finalScore =
        data.totalScore !== undefined
          ? data.totalScore
          : data.score !== undefined
          ? data.score
          : data.totalMarksObtained !== undefined
          ? data.totalMarksObtained
          : answeredCount + totalPassedCoding;
      const finalPct =
        data.percentage !== undefined
          ? data.percentage
          : data.finalScorePercentage !== undefined
          ? data.finalScorePercentage
          : Math.round((finalScore / 40) * 100);
      const isPassed = data.finalVerdict === "PASSED" && Boolean(data.certificate);

      if (isPassed) {
        try {
          localStorage.setItem(`mz_${uKey}_cert_passed_${certId}`, "true");
          localStorage.setItem(`mz_cert_passed_${certId}`, "true");
          window.dispatchEvent(
            new CustomEvent("mz_certificate_awarded", { detail: { certId, attemptId: resolvedAttemptId } })
          );
        } catch {}
      }

      try {
        localStorage.removeItem("mz_assessment_reports");
        const existing =
          uKey !== "guest"
            ? JSON.parse(localStorage.getItem(`mz_${uKey}_assessment_reports`) || "[]")
            : JSON.parse(sessionStorage.getItem("mz_guest_assessment_reports") || "[]");
        const fullscreenExitCount = (violationsLog || []).filter((e) => e.type === "FULLSCREEN_EXIT").length;
        const tabSwitchCount = (violationsLog || []).filter((e) => e.type !== "FULLSCREEN_EXIT").length;
        const localReportEntry = data.report
          ? {
              ...data.report,
              sessionId: resolvedAttemptId,
              attemptId: resolvedAttemptId,
              id: resolvedAttemptId,
            }
          : {
              sessionId: resolvedAttemptId,
              attemptId: resolvedAttemptId,
              id: resolvedAttemptId,
              certId,
              assessmentTitle: `${certTitle || "Data Structures & Algorithms"} — Proctored Credential Examination`,
              certTitle: certTitle || "Data Structures & Algorithms",
              autoSubmissionReason: data.autoSubmissionReason || autoSubmissionReason || "",
              candidateDetails: {
                fullName: candidateName || currentUserName || "Verified Candidate",
                email: currentUserEmail || "candidate@masteryzone.com",
                candidateId: `CAND-${(currentUserId || resolvedAttemptId).slice(-6).toUpperCase()}`,
                organization: "Mastery Zone Academic Accreditation",
              },
              startTime: new Date(Date.now() - (90 * 60 - secondsRemainingRef.current) * 1000).toISOString(),
              submissionTime: new Date().toISOString(),
              submittedAt: new Date().toISOString(),
              durationSeconds: Math.max(1, 90 * 60 - secondsRemainingRef.current),
              timeLimitMinutes: 90,
              status: isPassed ? "passed" : "failed",
              finalVerdict: data.finalVerdict || (isPassed ? "PASSED" : "FAILED"),
              scorecard: {
                totalQuestions: totalQuestionsCountRef.current,
                questionsAttempted:
                  Object.keys(currentMcqs).length +
                  currentCoding.filter((s) => s.solved || s.passedTests > 0).length,
                questionsUnanswered: Math.max(
                  0,
                  totalQuestionsCountRef.current -
                    (Object.keys(currentMcqs).length +
                      currentCoding.filter((s) => s.solved || s.passedTests > 0).length)
                ),
                totalMarks: 40,
                marksObtained: finalScore,
                overallPercentage: finalPct,
                totalTestCases: 20,
                totalPassedTests: totalPassedCoding,
                passed: isPassed,
                grade: finalPct >= 90 ? "A+" : finalPct >= 80 ? "A" : finalPct >= 70 ? "B" : finalPct >= 60 ? "C" : "F",
              },
              performance: {
                score: finalPct,
                passed: isPassed,
                passedTests: totalPassedCoding,
                totalTests: 20,
                marksObtained: finalScore,
                totalMarks: 40,
                mcqScore: data.mcqScore !== undefined ? data.mcqScore : Object.keys(currentMcqs).length,
                mcqTotal: mcqCount,
                codingSolvedCount: currentCoding.filter((s) => s.solved).length,
                passingThreshold: 80,
              },
              proctoring: {
                status: currentViols === 0 ? "Compliant" : "Audit Flagged",
                violationsCount: currentViols,
                tabSwitches: tabSwitchCount,
                fullscreenExits: fullscreenExitCount,
                deviceVerified: true,
                integrityRating: Math.max(50, 100 - currentViols * 10),
                events: violationsLog || [],
              },
              reviewBreakdown: (selectedMcqs || []).map((m) => {
                const userAns = currentMcqs[m.id];
                const isCorrect = userAns !== undefined && Number(userAns) === Number(m.correctAnswer);
                return {
                  questionId: m.id,
                  question: m.question,
                  options: m.options,
                  userSelected: userAns !== undefined ? Number(userAns) : null,
                  correctIndex: Number(m.correctAnswer),
                  isCorrect,
                  marksAwarded: isCorrect ? 1 : 0,
                  maxMarks: 1,
                  explanation: m.explanation || "Algorithm analysis and complexity.",
                };
              }),
              questions: (selectedCodingQuestions || []).map((q, idx) => {
                const sub = currentCoding[idx] || {};
                return {
                  questionId: q.questionId,
                  title: q.title,
                  difficulty: q.difficulty || "Medium",
                  category: q.category || "Algorithms",
                  submittedCode: sub.code || "",
                  language: sub.language || "python",
                  status: sub.solved ? "passed" : "failed",
                  score: Math.round(((sub.passedTests || 0) / 10) * 100),
                  marksObtained: sub.passedTests || 0,
                  totalMarks: 10,
                  passedTests: sub.passedTests || 0,
                  totalTests: 10,
                  testResults: sub.testResults || [],
                };
              }),
              certificate: data.certificate || null,
            };

        const updated = [
          localReportEntry,
          ...existing.filter((r) => r.sessionId !== resolvedAttemptId && r.attemptId !== resolvedAttemptId),
        ];
        if (uKey !== "guest") {
          localStorage.setItem(`mz_${uKey}_assessment_reports`, JSON.stringify(updated.slice(0, 30)));
        } else {
          sessionStorage.setItem("mz_guest_assessment_reports", JSON.stringify(updated.slice(0, 30)));
        }
      } catch (cacheErr) {
        console.warn("Local report sync note:", cacheErr);
      }

      setSubmissionSuccessData({
        attemptId: resolvedAttemptId,
        score: finalScore,
        totalMarks: data.maxScore || 40,
        percentage: finalPct,
        passed: isPassed,
        mcqScore: data.mcqScore !== undefined ? data.mcqScore : answeredCount,
        codingScore: data.codingScore !== undefined ? data.codingScore : totalPassedCoding,
        reportUrl: targetReportUrl,
      });

      if (onCompleted) {
        onCompleted(data);
      }

      let cachedReportForNav = null;
      try {
        const arr = JSON.parse(
          (uKey !== "guest"
            ? localStorage.getItem(`mz_${uKey}_assessment_reports`)
            : sessionStorage.getItem("mz_guest_assessment_reports")) || "[]"
        );
        cachedReportForNav =
          arr.find((r) => r.sessionId === resolvedAttemptId || r.attemptId === resolvedAttemptId) || null;
      } catch {}
      navigate(targetReportUrl, {
        replace: true,
        state: { report: data.report || cachedReportForNav },
      });
    },
    [
      attemptId,
      certId,
      certTitle,
      candidateName,
      currentUserEmail,
      currentUserId,
      currentUserName,
      mcqCount,
      navigate,
      onCompleted,
      selectedCodingQuestions,
      selectedMcqs,
      violationsCount,
      violationsLog,
      autoSubmissionReason,
    ]
  );

  useEffect(() => {
    applyFinalizedResultRef.current = applyFinalizedResult;
  }, [applyFinalizedResult]);

  // -------------------------------------------------------------
  // 7. Final Combined Assessment Submission (MCQs + Coding >= 80%)
  // -------------------------------------------------------------
  const handleFinalSubmit = async (reasonOverride = "") => {
    if (isFinalizingRef.current) return;
    const effectiveReason =
      typeof reasonOverride === "string" && reasonOverride.trim() ? reasonOverride.trim() : autoSubmissionReason;
    isSubmittedRef.current = true;
    isFinalizingRef.current = true;
    setIsFinalizing(true);
    setShowConfirmModal(false);
    showConfirmModalRef.current = false;
    setIsRecoveryModalOpen(false);
    isRecoveryModalOpenRef.current = false;
    immunityUntilRef.current = Date.now() + 60000;
    try {
      if (recorderRef.current && recorderRef.current.isRecording) {
        void recorderRef.current.stopAndUpload().catch((recErr) => {
          console.warn("Recording upload warning during submit:", recErr);
        });
      }
      if (cameraRecorderRef.current && cameraRecorderRef.current.isRecording) {
        void cameraRecorderRef.current.stopAndUpload().catch((recErr) => {
          console.warn("Camera recording upload warning during submit:", recErr);
        });
      }
      stopAllProctoringMedia();

      const token = localStorage.getItem("token") || sessionStorage.getItem("token");
      const currentMcqs = mcqAnswersRef.current || mcqAnswers;
      const currentCoding = codingSubmissionsRef.current || codingSubmissions;

      let res;
      const finalizePayload = JSON.stringify({
        mcqAnswers: currentMcqs,
        codingSubmissions: currentCoding,
        ...(effectiveReason ? { autoSubmissionReason: effectiveReason } : {}),
        sessionToken: tabSessionTokenRef.current,
      });
      const finalizeHeaders = {
        "Content-Type": "application/json",
        "x-exam-session-token": tabSessionTokenRef.current || "",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      };

      try {
        res = await fetch(`${API_BASE}/api/certifications/attempt/${attemptId}/finalize`, {
          method: "POST",
          headers: finalizeHeaders,
          body: finalizePayload,
        });
      } catch {
        if (API_BASE) {
          try {
            res = await fetch(`/api/certifications/attempt/${attemptId}/finalize`, {
              method: "POST",
              headers: finalizeHeaders,
              body: finalizePayload,
            });
          } catch {
            throw new Error("Assessment server connection interrupted. Your answers are saved—please retry submission.");
          }
        } else {
          throw new Error("Assessment server connection interrupted. Your answers are saved—please retry submission.");
        }
      }

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || "Failed to grade assessment");
      }

      const data = await res.json();
      applyFinalizedResult(data);
    } catch (err) {
      isSubmittedRef.current = false;
      isFinalizingRef.current = false;
      toast.error(err.message || "Submission failed. Your answers are preserved—please try again.");
    } finally {
      setIsFinalizing(false);
    }
  };

  useEffect(() => {
    handleFinalSubmitRef.current = handleFinalSubmit;
  });

  // Combined score calculations (20 MCQs + 20 Coding Tests = 40 Total Marks)
  const answeredMcqCount = Object.keys(mcqAnswers).length;
  const totalPassedCodingTests = codingSubmissions.reduce((acc, s) => acc + (s.passedTests || 0), 0);
  const totalAttemptedCount = answeredMcqCount + (codingSubmissions.filter((s) => s.solved || s.passedTests > 0).length);

  // -------------------------------------------------------------
  // STAGE -1: DUPLICATE SESSION BLOCKER
  // -------------------------------------------------------------
  if (duplicateSessionError) {
    return (
      <div className="mz-cert-exam-shell">
        <div className="mz-cert-gate-backdrop" style={{ padding: "2rem", minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center" }}>
          <div className="mz-cert-gate-card" style={{ maxWidth: 520, width: "100%", textAlign: "center" }}>
            <div style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", width: 56, height: 56, borderRadius: 16, background: "rgba(239, 68, 68, 0.14)", color: "#ef4444", marginBottom: "1rem" }}>
              <LuShieldAlert size={28} />
            </div>
            <h2 style={{ margin: "0 0 0.75rem", fontSize: "1.35rem" }}>Examination Session Locked</h2>
            <p style={{ margin: "0 0 1.5rem", opacity: 0.85, lineHeight: 1.55 }}>
              {duplicateSessionError}
            </p>
            <button
              type="button"
              className="mz-cert-primary-btn"
              onClick={() => {
                stopAllProctoringMedia();
                navigate("/coding?tab=certification");
              }}
            >
              Back to Coding Hub
            </button>
          </div>
        </div>
      </div>
    );
  }

  // -------------------------------------------------------------
  // STAGE 0: CANDIDATE ALREADY PASSED & EARNED CERTIFICATE
  // -------------------------------------------------------------
  if (alreadyCertifiedInfo) {
    const certIdVal = alreadyCertifiedInfo.certificateId || "VERIFIED";
    const attIdVal = alreadyCertifiedInfo.attemptId;
    return (
      <div
        style={{
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "var(--mz-bg-primary)",
          color: "var(--mz-text-primary)",
          padding: "24px",
          fontFamily: "'Plus Jakarta Sans', system-ui, sans-serif",
        }}
      >
        <div
          style={{
            position: "relative",
            maxWidth: "560px",
            width: "100%",
            background: "var(--mz-surface)",
            backdropFilter: "blur(20px)",
            borderRadius: "24px",
            border: "1.5px solid var(--mz-border)",
            padding: "36px 32px",
            textAlign: "center",
            boxShadow: "var(--mz-shadow-lg)",
          }}
        >
          {/* Close button */}
          <button
            type="button"
            onClick={() => {
              purgeActiveCertSession();
              if (onClose) onClose();
              else if (window.opener) window.close();
              else navigate("/home", { replace: true });
            }}
            aria-label="Close"
            style={{
              position: "absolute",
              top: "16px",
              right: "16px",
              background: "transparent",
              border: "none",
              color: "var(--mz-text-muted)",
              cursor: "pointer",
              padding: "6px",
              borderRadius: "8px",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <LuX size={20} />
          </button>

          <div
            style={{
              width: "72px",
              height: "72px",
              borderRadius: "50%",
              background: "var(--mz-green-bg)",
              color: "var(--mz-green-text)",
              border: "2px solid var(--mz-green-border)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              margin: "0 auto 18px",
              fontSize: "32px",
            }}
          >
            🏆
          </div>

          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "6px",
              background: "var(--mz-green-bg)",
              color: "var(--mz-green-text)",
              border: "1px solid var(--mz-green-border)",
              borderRadius: "20px",
              padding: "4px 14px",
              fontSize: "12px",
              fontWeight: 800,
              textTransform: "uppercase",
              letterSpacing: "0.5px",
              marginBottom: "14px",
            }}
          >
            <LuCircleCheck size={14} /> Completed • Certificate Awarded
          </div>

          <h1 style={{ fontSize: "22px", fontWeight: 800, margin: "0 0 10px", color: "var(--mz-text-primary)" }}>
            {certTitle}
          </h1>

          <p style={{ fontSize: "14px", color: "var(--mz-text-secondary)", lineHeight: 1.6, margin: "0 0 22px" }}>
            You have already cleared the 80% passing cutoff and earned your verified credential for this subject.
            <br />
            <strong style={{ color: "var(--mz-amber-text)" }}>Completed certification examinations cannot be attended again.</strong>
          </p>

          {certIdVal && (
            <div
              style={{
                background: "var(--mz-surface-subtle)",
                border: "1px solid var(--mz-border)",
                borderRadius: "12px",
                padding: "12px",
                marginBottom: "24px",
                fontSize: "13px",
                color: "var(--mz-text-muted)",
              }}
            >
              Credential ID:{" "}
              <strong style={{ color: "var(--mz-text-primary)", fontFamily: "monospace", letterSpacing: "1px" }}>
                {certIdVal}
              </strong>
            </div>
          )}

          <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
            {certIdVal && (
              <a
                href={`/verify/${certIdVal}`}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: "8px",
                  padding: "12px 20px",
                  borderRadius: "12px",
                  background: "linear-gradient(135deg, #22c55e, #16a34a)",
                  color: "#ffffff",
                  fontWeight: 700,
                  fontSize: "14px",
                  textDecoration: "none",
                  boxShadow: "0 4px 14px rgba(34, 197, 94, 0.3)",
                }}
              >
                <LuAward size={16} /> View Verified Certificate
              </a>
            )}

            {attIdVal && (
              <a
                href={`/assessment-report/${attIdVal}`}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: "8px",
                  padding: "12px 20px",
                  borderRadius: "12px",
                  background: "var(--mz-surface-subtle)",
                  color: "var(--mz-text-primary)",
                  fontWeight: 600,
                  fontSize: "14px",
                  textDecoration: "none",
                  border: "1px solid var(--mz-border)",
                }}
              >
                <LuFileText size={16} /> View Examination Report
              </a>
            )}

            <button
              type="button"
              onClick={() => {
                purgeActiveCertSession();
                if (onClose) onClose();
                else if (window.opener) window.close();
                else navigate("/certificates", { replace: true });
              }}
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                padding: "11px 20px",
                borderRadius: "12px",
                background: "var(--mz-surface-subtle)",
                color: "var(--mz-text-secondary)",
                fontWeight: 600,
                fontSize: "13px",
                border: "1px solid var(--mz-border)",
                cursor: "pointer",
              }}
            >
              Browse All Certificates
            </button>

            <button
              type="button"
              onClick={() => {
                purgeActiveCertSession();
                if (onClose) onClose();
                else if (window.opener) window.close();
                else navigate("/home", { replace: true });
              }}
              style={{
                marginTop: "2px",
                background: "transparent",
                border: "none",
                color: "var(--mz-text-muted)",
                fontSize: "13px",
                fontWeight: 600,
                cursor: "pointer",
                padding: "8px",
              }}
            >
              Close & Return to Dashboard
            </button>
          </div>
        </div>
      </div>
    );
  }

  // -------------------------------------------------------------
  // STAGE 0.5: RETRYABLE SERVER CONNECTION ERROR (NO FAKE LOCAL SESSION)
  // -------------------------------------------------------------
  if (attemptStartError && stage !== "active") {
    return (
      <div
        style={{
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "var(--mz-bg-canvas, #0f172a)",
          padding: 24,
        }}
      >
        <div
          style={{
            maxWidth: 480,
            width: "100%",
            background: "var(--mz-surface, #1e293b)",
            border: "1px solid rgba(239, 68, 68, 0.35)",
            borderRadius: 16,
            padding: 28,
            textAlign: "center",
            boxShadow: "0 16px 40px rgba(0,0,0,0.35)",
          }}
        >
          <LuShieldAlert size={36} color="#ef4444" style={{ marginBottom: 12 }} />
          <h2 style={{ margin: "0 0 8px", fontSize: "1.25rem", fontWeight: 700, color: "var(--mz-text-primary, #f8fafc)" }}>
            Unable to Start Examination Session
          </h2>
          <p style={{ margin: "0 0 20px", fontSize: "0.92rem", color: "var(--mz-text-secondary, #cbd5e1)", lineHeight: 1.5 }}>
            {attemptStartError}
          </p>
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <button
              type="button"
              onClick={() => startOrResumeAttempt(pendingGateDataRef.current, isResumingActive)}
              disabled={isLoading}
              style={{
                padding: "11px 18px",
                borderRadius: 10,
                border: "none",
                background: "linear-gradient(135deg, #6366f1, #4f46e5)",
                color: "#ffffff",
                fontWeight: 700,
                cursor: isLoading ? "wait" : "pointer",
              }}
            >
              {isLoading ? "Connecting..." : "Retry Starting Examination"}
            </button>
            <button
              type="button"
              onClick={() => {
                setAttemptStartError(null);
                setStage("gate");
              }}
              style={{
                padding: "10px 16px",
                borderRadius: 10,
                border: "1px solid var(--mz-border, rgba(148,163,184,0.3))",
                background: "transparent",
                color: "var(--mz-text-secondary, #cbd5e1)",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              Return to Security Gate
            </button>
          </div>
        </div>
      </div>
    );
  }

  // -------------------------------------------------------------
  // STAGE 1: ASSESSMENT SECURITY GATE
  // -------------------------------------------------------------
  if (stage === "gate") {
    return (
      <AssessmentSecurityGate
        assessmentTitle={`${certTitle} — Proctored Credential Examination`}
        timeLimitMinutes={90}
        onCancel={() => {
          purgeActiveCertSession();
          if (onClose) {
            onClose();
          } else if (isStandalone || !onClose) {
            if (window.opener) window.close();
            else navigate("/coding", { replace: true });
          }
        }}
        onStartAssessment={async (gateData) => {
          await startOrResumeAttempt(gateData);
        }}
      />
    );
  }

  if (isFinalizing) {
    return (
      <AssessmentSubmissionFlow
        stage="preparing"
        title={certTitle}
        assignmentType="Certification Exam"
        attemptNumber={attemptNumber}
      />
    );
  }

  if (submissionSuccessData) {
    return (
      <AssessmentSubmissionFlow
        stage="ready"
        title={certTitle}
        assignmentType="Certification Exam"
        attemptNumber={attemptNumber}
        reportUrl={submissionSuccessData.reportUrl}
        sessionId={submissionSuccessData.attemptId}
        summaryData={{
          score: submissionSuccessData.score,
          totalMarks: submissionSuccessData.totalMarks || 40,
          percentage: submissionSuccessData.percentage,
          status: submissionSuccessData.passed ? "PASSED" : "EVALUATED",
          grade: submissionSuccessData.passed ? "CERTIFIED" : "COMPLETED",
          details: `MCQs: ${submissionSuccessData.mcqScore}/20 • Coding: ${submissionSuccessData.codingScore}/20`,
        }}
        autoNavigate={true}
        onViewReport={() => {
          navigate(submissionSuccessData.reportUrl, { replace: true });
        }}
        onRetake={!submissionSuccessData.passed ? () => {
          setSubmissionSuccessData(null);
          setStage("gate");
          setAttemptId(null);
          setMcqAnswers({});
          setFlaggedMcqs(new Set());
          setCodingSubmissions([]);
          setSelectedMcqs([]);
          setSelectedCodingQuestions([]);
          setCurrentQuestionIndex(0);
          setAttemptNumber((prev) => prev + 1);
          purgeActiveCertSession();
        } : null}
      />
    );
  }

  // -------------------------------------------------------------
  // STAGE 2: ACTIVE PROCTORED EXAMINATION WORKSPACE (22 QUESTIONS)
  // EXACT MATCH TO REFERENCE IMAGE (NO TOP PLATFORM NAVBAR)
  // -------------------------------------------------------------
  const isMcqMode = currentQuestionIndex < mcqCount;
  const currentMcq = isMcqMode ? selectedMcqs[currentQuestionIndex] : null;

  return (
    <div className="mz-cert-workspace-root">
      {/* 1. TOP HEADER BANNER (DEEP PURPLE/NAVY GRADIENT) */}
      <header className="mz-cert-top-bar">
        {/* Left: Star Icon in circle + Title • Attempt # + Proctoring Active pill */}
        <div className="mz-cert-top-left">
          <img
            src={logoIcon}
            alt="Mastery Zone Logo"
            style={{ width: 32, height: 32, objectFit: "contain", borderRadius: 8, flexShrink: 0 }}
          />

          <h1 className="mz-cert-problem-title">
            {certTitle} • Attempt #{attemptNumber}
          </h1>

          <div className="mz-cert-proctoring-pill">
            <span className="mz-dot-proctoring">●</span> Proctoring Active
          </div>
        </div>

        {/* Right: Time Remaining + Fullscreen + Proctoring Toggle + Theme + Submit Assessment */}
        <div className="mz-cert-top-right">
          <div className="mz-cert-timer-block">
            <LuClock size={22} color="#ffffff" className="mz-timer-clock-icon" />
            <div className="mz-timer-text-wrap">
              <span className="mz-timer-label">Time Remaining</span>
              <span className="mz-timer-val">{formatTimerMinsSecs(secondsRemaining)}</span>
            </div>
          </div>



          <button
            type="button"
            className={`mz-cert-top-ctrl-btn ${isProctoringSidebarOpen ? "active" : ""}`}
            onClick={() => setIsProctoringSidebarOpen((prev) => !prev)}
            title={isProctoringSidebarOpen ? "Hide Proctoring Drawer" : "Show Proctoring Panel"}
            aria-label="Toggle Proctoring Panel"
          >
            <LuCamera size={15} />
            <span>Proctoring</span>
          </button>

          <ThemeToggle />

          <button
            type="button"
            className="mz-cert-btn-top-submit"
            onClick={() => setShowConfirmModal(true)}
            title="Finalize assessment and submit for grading"
          >
            <LuSend size={15} style={{ marginRight: 6 }} />
            <span>Submit Assessment</span>
          </button>
        </div>
      </header>

      {/* 2. UNIFIED QUESTION NAVIGATION STRIP */}
      {isMcqMode ? (
        <div className="mz-cert-palette-bar">
          <div className="mz-palette-left-section">
            <button
              type="button"
              onClick={() => navigateQuestion((prev) => prev - 1)}
              disabled={currentQuestionIndex === 0}
              title="Previous Question (Left Arrow)"
              aria-label="Previous Question"
              style={{
                width: 28,
                height: 28,
                borderRadius: 8,
                border: "1px solid var(--mz-border)",
                background: "var(--mz-surface-subtle)",
                color: currentQuestionIndex === 0 ? "var(--mz-text-subtle)" : "var(--mz-text-primary)",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                cursor: currentQuestionIndex === 0 ? "not-allowed" : "pointer",
                opacity: currentQuestionIndex === 0 ? 0.45 : 1,
                flexShrink: 0,
              }}
            >
              <LuChevronLeft size={16} />
            </button>
            <span className="mz-palette-section-label">MCQs (1-{mcqCount})</span>
            <div className="mz-palette-mcq-circles">
              {Array.from({ length: mcqCount }).map((_, idx) => {
                const q = selectedMcqs[idx];
                const isAnswered = q && mcqAnswers[q.id] !== undefined;
                const isFlagged = flaggedMcqs.has(idx);
                const isCurrent = currentQuestionIndex === idx;

                let cls = "mz-palette-circle-btn";
                if (isCurrent) cls += " active";
                if (isFlagged) cls += " flagged";
                else if (isAnswered) cls += " answered";

                return (
                  <button
                    key={idx}
                    type="button"
                    className={cls}
                    onClick={() => navigateQuestion(idx)}
                    title={`Question ${idx + 1}`}
                  >
                    {idx + 1}
                  </button>
                );
              })}
            </div>

            <div className="mz-palette-strip-divider" />

            <span className="mz-palette-section-label">
              CODING ({mcqCount + 1}-{mcqCount + codingCount})
            </span>
            <div className="mz-palette-coding-pills">
              {Array.from({ length: codingCount }).map((_, cIdx) => {
                const targetIdx = mcqCount + cIdx;
                const qLabel = `Q${targetIdx + 1}`;
                return (
                  <button
                    key={qLabel}
                    type="button"
                    className={`mz-palette-coding-pill ${currentQuestionIndex === targetIdx ? "active" : ""}`}
                    onClick={() => navigateQuestion(targetIdx)}
                    title={`Coding Question ${targetIdx + 1}`}
                  >
                    {cIdx === 0 ? (
                      <span className="mz-coding-pill-icon">&lt;/&gt;</span>
                    ) : (
                      <LuFileCode size={13} style={{ marginRight: 3 }} />
                    )}
                    <span>{qLabel}</span>
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={() => navigateQuestion((prev) => prev + 1)}
              disabled={currentQuestionIndex >= maxQuestionIndex}
              title="Next Question (Right Arrow)"
              aria-label="Next Question"
              style={{
                width: 28,
                height: 28,
                borderRadius: 8,
                border: "1px solid var(--mz-border)",
                background: "var(--mz-surface-subtle)",
                color: currentQuestionIndex >= maxQuestionIndex ? "var(--mz-text-subtle)" : "var(--mz-text-primary)",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                cursor: currentQuestionIndex >= maxQuestionIndex ? "not-allowed" : "pointer",
                opacity: currentQuestionIndex >= maxQuestionIndex ? 0.45 : 1,
                flexShrink: 0,
              }}
            >
              <LuChevronRight size={16} />
            </button>
          </div>

          {/* Right Stats: MCQs count, Coding count, Combined Cutoff Badge */}
          <div className="mz-palette-right-section">
            <div className="mz-stat-item">
              <span className="mz-dot-indicator green">●</span>
              <span className="mz-stat-label">
                MCQs: <strong>{answeredMcqCount}/{mcqCount}</strong>
              </span>
            </div>

            <div className="mz-stat-item">
              <span className="mz-dot-indicator purple">●</span>
              <span className="mz-stat-label">
                Coding Tests: <strong>{totalPassedCodingTests}/20</strong>
              </span>
            </div>

            <div className="mz-cutoff-pill-badge">
              <LuAward size={14} color="#d97706" />
              <span>Combined Cutoff: ≥80% (32/40)</span>
            </div>
          </div>
        </div>
      ) : (
        <div className="mz-cert-coding-nav-bar">
          <div className="mz-coding-nav-left">
            <button
              type="button"
              onClick={() => navigateQuestion((prev) => prev - 1)}
              disabled={currentQuestionIndex === 0}
              title="Previous Question (Left Arrow)"
              aria-label="Previous Question"
              style={{
                width: 30,
                height: 30,
                borderRadius: 8,
                border: "1px solid var(--mz-border)",
                background: "var(--mz-surface-subtle)",
                color: currentQuestionIndex === 0 ? "var(--mz-text-subtle)" : "var(--mz-text-primary)",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                cursor: currentQuestionIndex === 0 ? "not-allowed" : "pointer",
                opacity: currentQuestionIndex === 0 ? 0.45 : 1,
                flexShrink: 0,
              }}
            >
              <LuChevronLeft size={16} />
            </button>
            <button
              type="button"
              className="mz-coding-back-to-mcq-btn"
              onClick={() => navigateQuestion(Math.max(0, mcqCount - 1))}
              title="Return to MCQ Section"
            >
              <LuChevronLeft size={16} />
              <span>Back to MCQs ({answeredMcqCount}/{mcqCount} Answered)</span>
            </button>
            <button
              type="button"
              onClick={() => navigateQuestion((prev) => prev + 1)}
              disabled={currentQuestionIndex >= maxQuestionIndex}
              title="Next Question (Right Arrow)"
              aria-label="Next Question"
              style={{
                width: 30,
                height: 30,
                borderRadius: 8,
                border: "1px solid var(--mz-border)",
                background: "var(--mz-surface-subtle)",
                color: currentQuestionIndex >= maxQuestionIndex ? "var(--mz-text-subtle)" : "var(--mz-text-primary)",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                cursor: currentQuestionIndex >= maxQuestionIndex ? "not-allowed" : "pointer",
                opacity: currentQuestionIndex >= maxQuestionIndex ? 0.45 : 1,
                flexShrink: 0,
              }}
            >
              <LuChevronRight size={16} />
            </button>

            <div className="mz-palette-strip-divider" />

            <div className="mz-coding-nav-tabs">
              {Array.from({ length: codingCount }).map((_, cIdx) => {
                const targetIdx = mcqCount + cIdx;
                const cq = selectedCodingQuestions[cIdx];
                const sub = codingSubmissions[cIdx];
                return (
                  <button
                    key={targetIdx}
                    type="button"
                    className={`mz-coding-tab-pill ${currentQuestionIndex === targetIdx ? "active" : ""}`}
                    onClick={() => navigateQuestion(targetIdx)}
                    title={cq?.title || `Problem ${cIdx + 1}`}
                  >
                    <span className="mz-coding-tab-num">Q{targetIdx + 1}</span>
                    <span className="mz-coding-tab-title">
                      {cq?.title || `Problem ${cIdx + 1}`}
                    </span>
                    <span className="mz-coding-tab-status">
                      {sub?.passedTests !== undefined ? `${sub.passedTests}/10 Tests` : "10 Marks"}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mz-coding-nav-right">
            <div className="mz-stat-item">
              <span className="mz-dot-indicator green">●</span>
              <span className="mz-stat-label">
                MCQs: <strong>{answeredMcqCount}/{mcqCount}</strong>
              </span>
            </div>
            <div className="mz-stat-item">
              <span className="mz-dot-indicator purple">●</span>
              <span className="mz-stat-label">
                Coding Passed: <strong>{totalPassedCodingTests}/20</strong>
              </span>
            </div>
            <div className="mz-cutoff-pill-badge">
              <LuAward size={14} color="#d97706" />
              <span>Cutoff: ≥80% (32/40)</span>
            </div>
          </div>
        </div>
      )}

      {/* 3. MAIN WORKSPACE LAYOUT (2 COLUMNS IN MCQ, FULL-WIDTH IN CODING) */}
      <div className={`mz-cert-main-layout ${!isMcqMode ? "is-coding-mode" : ""} ${!isMcqMode && !isProctoringSidebarOpen ? "is-coding-fullwidth" : ""}`}>
        {/* Left Column: Live Proctoring Card (Top) + Question Palette Card (Bottom) */}
        {(isMcqMode || isProctoringSidebarOpen) && (
        <aside className={`mz-cert-sidebar-col ${!isMcqMode ? "is-drawer-mode" : ""}`}>
          {!isMcqMode && (
            <div className="mz-sidebar-drawer-header">
              <div className="mz-drawer-title">
                <LuShieldCheck size={16} color="#10b981" />
                <span>Proctoring Telemetry</span>
              </div>
              <button
                type="button"
                className="mz-drawer-close-btn"
                onClick={() => setIsProctoringSidebarOpen(false)}
                title="Close Drawer"
              >
                <LuX size={16} />
              </button>
            </div>
          )}
          {/* CARD 1: LIVE PROCTORING */}
          <div className="mz-cert-sidebar-card mz-cert-proc-card">
            <div className="mz-proc-card-header">
              <div className="mz-proc-title-wrap">
                <LuShieldCheck size={17} color="#10b981" />
                <span className="mz-proc-card-title">Live Proctoring</span>
              </div>
              <span className="mz-proc-badge-active">ACTIVE</span>
            </div>

            {/* Mode Switcher Pills (Camera / Screen / Dual) */}
            <div className="mz-proc-mode-toggle-group">
              <button
                type="button"
                className={`mz-proc-mode-btn ${proctoringViewMode === "camera" ? "active" : ""}`}
                onClick={() => setProctoringViewMode("camera")}
              >
                <LuCamera size={13} />
                <span>Camera</span>
              </button>
              <button
                type="button"
                className={`mz-proc-mode-btn ${proctoringViewMode === "screen" ? "active" : ""}`}
                onClick={() => setProctoringViewMode("screen")}
              >
                <LuMonitor size={13} />
                <span>Screen</span>
              </button>
              <button
                type="button"
                className={`mz-proc-mode-btn ${proctoringViewMode === "dual" ? "active" : ""}`}
                onClick={() => setProctoringViewMode("dual")}
              >
                <LuLayers size={13} />
                <span>Dual</span>
              </button>
            </div>

            {/* Dual Video Feeds (Webcam on top, Screen below) */}
            <div className="mz-proc-video-container">
              {(proctoringViewMode === "dual" || proctoringViewMode === "camera") && (
                <div className="mz-proc-feed-box webcam">
                  <video
                    ref={procCameraVideoRef}
                    autoPlay
                    playsInline
                    muted
                    className="mz-proc-video-el"
                    style={{ transform: "scaleX(-1)" }}
                  />
                  <div className="mz-proc-feed-badge-top-left">
                    <span className="mz-dot-feed live">●</span> Live
                  </div>
                  <div className="mz-proc-feed-badge-bottom-right">Webcam</div>
                  {(!cameraStream || !cameraStream.active) && (
                    <div className="mz-proc-feed-disconnected-overlay">
                      <LuCamera size={20} color="#f87171" />
                      <span style={{ color: "#f87171", fontWeight: 600 }}>Webcam Disconnected</span>
                    </div>
                  )}
                </div>
              )}

              {(proctoringViewMode === "dual" || proctoringViewMode === "screen") && (
                <div className="mz-proc-feed-box screen">
                  <video
                    ref={procScreenVideoRef}
                    autoPlay
                    playsInline
                    muted
                    className="mz-proc-video-el screen"
                  />
                  <div className="mz-proc-feed-badge-top-left">
                    <span className="mz-dot-feed screen">●</span> Screen
                  </div>
                  <div className="mz-proc-feed-badge-bottom-right">Entire Screen</div>
                  {(!screenStream || !screenStream.active) && (
                    <div className="mz-proc-feed-disconnected-overlay">
                      <LuMonitor size={20} color="#f87171" />
                      <span style={{ color: "#f87171", fontWeight: 600 }}>Screen Share Inactive</span>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Microphone Audio Equalizer Bar */}
            <div className="mz-proc-mic-section">
              <div className="mz-proc-mic-header">
                <div className="mz-proc-mic-label">
                  <LuMic size={14} color="#334155" />
                  <span>Microphone</span>
                </div>
                <div className="mz-proc-mic-status">
                  <span className="mz-mic-status-dot">●</span>
                  <span>Audio Detected</span>
                </div>
              </div>
              <div className="mz-proc-equalizer-bars" ref={procEqContainerRef}>
                {[
                  4, 6, 10, 14, 8, 12, 16, 18, 14, 10, 8, 14, 16, 12, 18, 16, 12, 10, 14, 16,
                  12, 8, 10, 14, 12, 8, 6, 4,
                ].map((baseH, bIdx) => {
                  const dynamicH = Math.min(18, Math.max(4, Math.round(baseH * 0.72)));
                  return (
                    <span
                      key={bIdx}
                      className="mz-eq-bar"
                      style={{ height: `${dynamicH}px` }}
                    />
                  );
                })}
              </div>
            </div>

            {/* Hardware & Security Telemetry Metrics */}
            <div className="mz-proc-metrics-list">
              <div className="mz-proc-metric-row">
                <div className="mz-metric-label-left">
                  <LuBatteryCharging size={14} color="#475569" />
                  <span>Device Battery</span>
                </div>
                <div className="mz-metric-val-right">
                  <span className="mz-metric-dot green">●</span> {batteryInfo.percentage}%
                </div>
              </div>

              <div className="mz-proc-metric-row">
                <div className="mz-metric-label-left">
                  <LuMaximize2 size={14} color="#475569" />
                  <span>Full Screen Enforcement</span>
                </div>
                <div className="mz-metric-val-right bold-green">Active</div>
              </div>

              <div className="mz-proc-metric-row">
                <div className="mz-metric-label-left">
                  <LuLock size={14} color="#475569" />
                  <span>Assessment Security</span>
                </div>
                <div className="mz-metric-val-right bold-purple">STRICT</div>
              </div>

              <div className="mz-proc-metric-row">
                <div className="mz-metric-label-left">
                  <LuRotateCcw size={14} color="#475569" />
                  <span>Recovery Chances</span>
                </div>
                <div
                  className={`mz-metric-val-right ${
                    recoveryChancesRemaining > 0 ? "bold-green" : "bold-red"
                  }`}
                >
                  {recoveryChancesRemaining} / 5 Left
                </div>
              </div>

              {/* 5 Segmented Horizontal Bars beneath Recovery Chances */}
              <div className="mz-proc-segmented-chances-row">
                {[1, 2, 3, 4, 5].map((idx) => (
                  <div
                    key={idx}
                    className={`mz-chance-segment-pill ${
                      idx <= recoveryChancesRemaining ? "active" : "consumed"
                    }`}
                    title={`Recovery Chance ${idx}: ${
                      idx <= recoveryChancesRemaining ? "Available" : "Consumed"
                    }`}
                  />
                ))}
              </div>
            </div>
          </div>

          {/* CARD 2: QUESTION PALETTE (1-22) */}
          <div className="mz-cert-sidebar-card mz-cert-palette-card">
            <div className="mz-palette-card-header">
              <span className="mz-palette-card-title">Question Palette (1-22)</span>
              <span className="mz-palette-card-count">{totalAttemptedCount}/22 Attempted</span>
            </div>

            {/* 5-Column Grid */}
            <div className="mz-sidebar-palette-grid">
              {/* Questions 1 to mcqCount: MCQs */}
              {Array.from({ length: mcqCount }).map((_, idx) => {
                const q = selectedMcqs[idx];
                const isAnswered = q && mcqAnswers[q.id] !== undefined;
                const isFlagged = flaggedMcqs.has(idx);
                const isCurrent = currentQuestionIndex === idx;

                let cls = "mz-sidebar-grid-btn";
                if (isCurrent) cls += " active";
                if (isFlagged) cls += " flagged";
                else if (isAnswered) cls += " answered";

                return (
                  <button
                    key={idx}
                    type="button"
                    className={cls}
                    onClick={() => navigateQuestion(idx)}
                  >
                    {idx + 1}
                  </button>
                );
              })}

              {/* Coding Challenges */}
              {Array.from({ length: codingCount }).map((_, cIdx) => {
                const qNum = mcqCount + 1 + cIdx;
                const paletteIdx = mcqCount + cIdx;
                const sub = codingSubmissions[cIdx];
                const isSolved = Boolean(sub?.solved || sub?.passedTests === 10);
                const isCurrent = currentQuestionIndex === paletteIdx;

                let cls = "mz-sidebar-grid-btn coding";
                if (isCurrent) cls += " active";
                else if (isSolved) cls += " answered";

                return (
                  <button
                    key={qNum}
                    type="button"
                    className={cls}
                    onClick={() => navigateQuestion(paletteIdx)}
                  >
                    {qNum}
                  </button>
                );
              })}
            </div>

            {/* Question Challenges Action Cards */}
            <div className="mz-sidebar-challenges-section">
              <div className="mz-sidebar-challenges-title">
                Question Challenges (Q{mcqCount + 1} & Q{mcqCount + codingCount})
              </div>
              {Array.from({ length: codingCount }).map((_, cIdx) => {
                const qNum = mcqCount + 1 + cIdx;
                const paletteIdx = mcqCount + cIdx;
                const cq = selectedCodingQuestions[cIdx] || {};
                const sub = codingSubmissions[cIdx];
                const isCurrent = currentQuestionIndex === paletteIdx;
                const isSolved = Boolean(sub?.solved || sub?.passedTests === 10);
                const defaultTitle =
                  cIdx === 0
                    ? "Find Peak Element Index"
                    : "Longest Substring Without Repeating Characters";

                return (
                  <button
                    key={qNum}
                    type="button"
                    className={`mz-sidebar-challenge-card ${isCurrent ? "active" : ""}`}
                    onClick={() => navigateQuestion(paletteIdx)}
                  >
                    <div className="mz-sidebar-challenge-left">
                      <span className="mz-sidebar-code-symbol">&lt;/&gt;</span>
                      <span className="mz-sidebar-challenge-name">
                        Q{qNum}: {cq.title || defaultTitle}
                      </span>
                    </div>
                    <span className="mz-sidebar-challenge-badge">
                      {isSolved ? "10/10 Tests" : "10 Marks"}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </aside>
        )}

        {/* Floating PIP Proctoring Widget when in Fullscreen Compiler Mode */}
        {!isMcqMode && !isProctoringSidebarOpen && (
          <div className="mz-cert-pip-proctor" title="Live Continuous Proctoring">
            <div className="mz-cert-pip-header">
              <div className="mz-cert-pip-badge">
                <span className="mz-dot-feed live">●</span> Live
              </div>
              <button
                type="button"
                className="mz-cert-pip-expand-btn"
                onClick={() => setIsProctoringSidebarOpen(true)}
                title="Expand Full Proctoring Panel"
              >
                <LuMaximize2 size={13} />
              </button>
            </div>
            <div className="mz-cert-pip-video-wrap">
              <video
                ref={(el) => {
                  if (el && cameraStream && el.srcObject !== cameraStream) {
                    el.srcObject = cameraStream;
                    el.play().catch(() => {});
                  }
                }}
                autoPlay
                playsInline
                muted
                className="mz-cert-pip-video"
                style={{ transform: "none" }}
              />
              <div className="mz-cert-pip-screen-pill">
                <span className="mz-dot-feed screen">●</span> Screen
              </div>
            </div>
            <div className="mz-cert-pip-status-row">
              <div className="mz-cert-pip-mic-dot">
                <LuMic size={12} color="#10b981" />
                <span>Audio</span>
              </div>
              <div className="mz-cert-pip-chances">
                {recoveryChancesRemaining}/5 Left
              </div>
            </div>
          </div>
        )}

        {/* Right Main Panel: MCQ View (1..20) OR Embedded Compiler Workspace (21..22) */}
        {isMcqMode ? (
          <main className="mz-mcq-card-main">
            {currentMcq ? (
              <>
                {/* Header: Question 1 of 20, Trees topic, Marks & Cutoff, Flag button */}
                <div className="mz-mcq-card-header">
                  <div className="mz-mcq-header-left">
                    <span className="mz-mcq-qnumber-pill">
                      Question {currentQuestionIndex + 1} of {mcqCount}
                    </span>
                    <span className="mz-mcq-topic-pill">
                      <LuFolderTree size={14} color="#475569" style={{ marginRight: 6 }} />
                      {currentMcq.topic || "Trees"}
                    </span>
                  </div>

                  <div className="mz-mcq-header-right">
                    <span className="mz-mcq-cutoff-text">
                      1 Mark • Combined Cutoff: ≥80% (32/40)
                    </span>
                    <button
                      type="button"
                      className={`mz-mcq-flag-btn ${
                        flaggedMcqs.has(currentQuestionIndex) ? "flagged" : ""
                      }`}
                      onClick={() => toggleFlagMcq(currentQuestionIndex)}
                    >
                      <LuFlag
                        size={14}
                        color={flaggedMcqs.has(currentQuestionIndex) ? "#f97316" : "#475569"}
                      />
                      <span>
                        {flaggedMcqs.has(currentQuestionIndex) ? "Flagged ✓" : "Flag Question"}
                      </span>
                    </button>
                  </div>
                </div>

                {/* Question Body */}
                <div className="mz-mcq-body-content">
                  <h2 className="mz-mcq-question-text">
                    {currentMcq.question}
                  </h2>

                  {currentMcq.codeSnippet && (
                    <pre className="mz-mcq-code-snippet">
                      <code>{currentMcq.codeSnippet}</code>
                    </pre>
                  )}

                  {/* 4 Option Cards (A, B, C, D) */}
                  <div className="mz-mcq-options-list">
                    {currentMcq.options?.map((opt, optIdx) => {
                      const isSelected = mcqAnswers[currentMcq.id] === optIdx;
                      return (
                        <div
                          key={optIdx}
                          className={`mz-mcq-option-card ${isSelected ? "selected" : ""}`}
                          onClick={() => handleSelectMcqOption(currentMcq.id, optIdx)}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              handleSelectMcqOption(currentMcq.id, optIdx);
                            }
                          }}
                        >
                          <div className="mz-mcq-opt-left">
                            <span className="mz-mcq-opt-circle">
                              {String.fromCharCode(65 + optIdx)}
                            </span>
                            <span className="mz-mcq-opt-text">{opt}</span>
                          </div>
                          <div className={`mz-mcq-radio-circle ${isSelected ? "selected" : ""}`}>
                            {isSelected && <span className="mz-mcq-radio-dot-inner" />}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Bottom Navigation Bar */}
                <div className="mz-mcq-nav-actions">
                  <button
                    type="button"
                    className="mz-btn-prev-question"
                    disabled={currentQuestionIndex === 0}
                    onClick={() => navigateQuestion((i) => i - 1)}
                  >
                    <LuChevronLeft size={16} />
                    <span>Previous Question</span>
                  </button>

                  <div className="mz-mcq-nav-center-progress">
                    <div className="mz-nav-progress-line-track">
                      <div
                        className="mz-nav-progress-line-fill"
                        style={{ width: `${((currentQuestionIndex + 1) / mcqCount) * 100}%` }}
                      />
                    </div>
                    <span className="mz-nav-progress-title">
                      Question {currentQuestionIndex + 1} of {mcqCount}
                    </span>
                    <span className="mz-nav-progress-sub">
                      {mcqAnswers[currentMcq.id] !== undefined
                        ? "Option Selected"
                        : "Pending Selection"}
                    </span>
                  </div>

                  {currentQuestionIndex < mcqCount - 1 ? (
                    <button
                      type="button"
                      className="mz-btn-next-question"
                      onClick={() => navigateQuestion((i) => i + 1)}
                    >
                      <span>Next Question</span>
                      <LuChevronRight size={16} />
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="mz-btn-next-question mz-btn-next-to-coding"
                      onClick={() => navigateQuestion(mcqCount)}
                    >
                      <span>Proceed to Coding (Q{mcqCount + 1})</span>
                      <LuChevronRight size={16} />
                    </button>
                  )}
                </div>
              </>
            ) : (
              <div style={{ padding: 40, textAlign: "center", color: "#64748b" }}>
                Loading examination question details...
              </div>
            )}
          </main>
        ) : (
          /* ================= EMBEDDED CODING WORKSPACE (QUESTIONS 21 & 22) ================= */
          <div className="mz-embedded-coding-wrapper is-fullscreen-layout">
            {/* Embedded Mastery Zone Compiler Frame (Full width & height) */}
            <div className="mz-embedded-compiler-frame">
              <MasteryZoneCompilerWorkspace
                key={`${attemptId}_coding_${codingIndex}_${currentCodingQ.questionId || currentCodingQ.id || codingIndex}`}
                title={`Question ${currentQuestionIndex + 1}: ${currentCodingQ.title || (codingIndex === 0 ? "Find Peak Element Index" : "Longest Substring Without Repeating Characters")}`}
                questionId={currentCodingQ.questionId || currentCodingQ.id || (codingIndex === 0 ? "ch_find_peak_element" : "ch_longest_substr_no_repeat")}
                sessionId={`${attemptId}_q${mcqCount + 1 + codingIndex}`}
                initialProctoringStage="active"
                isProctored={true}
                isEmbedded={true}
                externalCameraStream={cameraStream}
                externalScreenStream={screenStream}
                externalMicStream={micStream}
                problemData={{
                  ...currentCodingQ,
                  id: currentCodingQ.questionId || currentCodingQ.id || (codingIndex === 0 ? "ch_find_peak_element" : "ch_longest_substr_no_repeat"),
                  title: currentCodingQ.title || (codingIndex === 0 ? "Find Peak Element Index" : "Longest Substring Without Repeating Characters"),
                  description: currentCodingQ.description || (codingIndex === 0
                    ? "A peak element is an element that is strictly greater than its neighbors. Given a 0-indexed integer array nums, find a peak element, and return its index."
                    : "Given a string s, find the length of the longest substring without duplicate characters."),
                  difficulty: currentCodingQ.difficulty || "Medium",
                  testCases: (currentCodingQ.testCases && currentCodingQ.testCases.length > 0)
                    ? currentCodingQ.testCases
                    : (currentCodingQ.publicTests || DEFAULT_CERT_CODING_QUESTIONS[codingIndex]?.testCases || []),
                }}
                starterCodeMap={currentCodingQ.starterCode || DEFAULT_CERT_CODING_QUESTIONS[codingIndex]?.starterCode || {}}
                defaultLanguage={codingSubmissions[codingIndex]?.language || "python"}
                testCases={(currentCodingQ.testCases && currentCodingQ.testCases.length > 0)
                  ? currentCodingQ.testCases
                  : (currentCodingQ.publicTests || DEFAULT_CERT_CODING_QUESTIONS[codingIndex]?.testCases || [])}
                questionsList={
                  selectedCodingQuestions && selectedCodingQuestions.length >= 2
                    ? selectedCodingQuestions
                    : DEFAULT_CERT_CODING_QUESTIONS
                }
                currentQuestionIndex={codingIndex}
                onSelectQuestion={(q, idx) => navigateQuestion(mcqCount + idx)}
                onSaveDraft={async (code, lang) => {
                  handleUpdateCode(code, lang);
                  toast.success(`Question ${mcqCount + 1 + codingIndex} draft saved.`);
                }}
                initialDraft={
                  codingSubmissions[codingIndex]?.code ||
                  currentCodingQ.starterCode?.[codingSubmissions[codingIndex]?.language || "python"] ||
                  currentCodingQ.starterCode?.python ||
                  DEFAULT_CERT_CODING_QUESTIONS[codingIndex]?.starterCode?.python ||
                  "# Enter your code below\n"
                }
                onRun={async (code, lang, customInput) => {
                  return handleRunCode(code, lang, customInput);
                }}
                onRunTests={async (code, lang) => {
                  return handleRunCode(code, lang);
                }}
                onSubmit={async (code, lang) => {
                  return handleSubmitCode(code, lang);
                }}
                onClose={() => setShowConfirmModal(true)}
              />
            </div>
          </div>
        )}
      </div>

      {/* 4. FIVE-CHANCE ASSESSMENT RECOVERY OVERLAY MODAL */}
      {isRecoveryModalOpen && (
        <div className="mz-proc-violation-modal-overlay">
          <div
            className={`mz-proc-recovery-card ${isTerminated ? "terminated" : ""}`}
            style={{ position: "relative" }}
          >
            <div className="mz-proc-recovery-icon-ring">
              <LuTriangleAlert size={30} />
            </div>
            <h3
              style={{
                margin: 0,
                fontSize: "1.25rem",
                fontWeight: 800,
                color: isTerminated ? "var(--mz-red-text)" : "var(--mz-amber-text)",
              }}
            >
              {isTerminated
                ? "MAXIMUM INTERRUPTION LIMIT REACHED (5 / 5)"
                : `Interruption Warning (${violationsCount} / 5 Used)`}
            </h3>
            <p style={{ margin: 0, fontSize: "0.9rem", color: "var(--mz-text-secondary)", lineHeight: "1.5" }}>
              {isTerminated
                ? "You have reached 5 out of 5 proctoring interruptions. Your examination has been locked and automatically submitted for grading across all MCQ responses and coding test cases."
                : recoveryReason ||
                  "The examination has been paused due to a proctoring interruption. Restore your required monitoring permissions and focus to resume."}
            </p>

            {recoveryTimestamp && (
              <div style={{ fontSize: "11px", color: "var(--mz-text-muted)" }}>
                Timestamp: {new Date(recoveryTimestamp).toLocaleTimeString()}
              </div>
            )}

            {/* Five Chances Meter */}
            <div className="mz-proc-chances-meter">
              <div className="mz-proc-chances-label-row">
                <span>Recovery Chances Tracker</span>
                <span
                  style={{
                    color: recoveryChancesRemaining > 0 ? "#10b981" : "#ef4444",
                    fontWeight: 700,
                  }}
                >
                  {recoveryChancesRemaining} / 5 Remaining
                </span>
              </div>
              <div className="mz-proc-chances-pills">
                {[1, 2, 3, 4, 5].map((idx) => (
                  <div
                    key={idx}
                    className={`mz-proc-chance-pill ${
                      idx > recoveryChancesRemaining ? "consumed" : ""
                    }`}
                    title={`Chance ${idx}: ${
                      idx > recoveryChancesRemaining ? "Used" : "Available"
                    }`}
                  />
                ))}
              </div>
            </div>

            {!isTerminated ? (
              <>
                {/* Verification Checklist (All 4 Mandatory Checks) */}
                <div className="mz-proc-recheck-grid">
                  <div
                    className={`mz-proc-recheck-item ${
                      inspectMediaTrackHealth(cameraStream, "video").healthy ? "ok" : "missing"
                    }`}
                  >
                    <LuCamera size={16} />
                    <span>
                      Camera {inspectMediaTrackHealth(cameraStream, "video").healthy ? "Active" : "Required"}
                    </span>
                  </div>
                  <div
                    className={`mz-proc-recheck-item ${
                      inspectMediaTrackHealth(micStream, "audio").healthy ? "ok" : "missing"
                    }`}
                  >
                    <LuMic size={16} />
                    <span>
                      Mic {inspectMediaTrackHealth(micStream, "audio").healthy ? "Active" : "Required"}
                    </span>
                  </div>
                  <div
                    className={`mz-proc-recheck-item ${
                      inspectMediaTrackHealth(screenStream, "video").healthy ? "ok" : "missing"
                    }`}
                  >
                    <LuMonitor size={16} />
                    <span>
                      Screen {inspectMediaTrackHealth(screenStream, "video").healthy ? "Active" : "Required"}
                    </span>
                  </div>
                  <div
                    className={`mz-proc-recheck-item ${
                      isFullscreenActive(document) ? "ok" : "missing"
                    }`}
                  >
                    <LuMaximize size={16} />
                    <span>
                      Fullscreen {isFullscreenActive(document) ? "Active" : "Required"}
                    </span>
                  </div>
                </div>

                {verificationError && (
                  <div
                    role="alert"
                    style={{
                      width: "100%",
                      padding: "10px 12px",
                      borderRadius: "10px",
                      background: "rgba(239, 68, 68, 0.1)",
                      border: "1px solid rgba(239, 68, 68, 0.35)",
                      color: "#ef4444",
                      fontSize: "0.84rem",
                      fontWeight: 600,
                      lineHeight: 1.4,
                      textAlign: "left",
                    }}
                  >
                    {verificationError}
                  </div>
                )}

                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: "10px",
                    width: "100%",
                    marginTop: "6px",
                  }}
                >
                  <button
                    type="button"
                    className="mz-proc-btn-resolve"
                    onClick={handleResumeAssessment}
                    disabled={isReverifying}
                  >
                    {isReverifying
                      ? "Verifying Terminal..."
                      : "Verify Terminal"}
                  </button>
                  <button
                    type="button"
                    className="mz-modal-btn-cancel"
                    style={{ padding: "10px 16px", borderRadius: "10px", fontWeight: 600, width: "100%", background: "var(--mz-surface-subtle)", border: "1px solid var(--mz-border-strong)", color: "var(--mz-text-secondary)", cursor: "pointer" }}
                    onClick={async () => {
                      const activeAttemptId = attemptId;
                      purgeActiveCertSession();
                      try {
                        sessionStorage.removeItem("mz_cert_pending_refresh_violation");
                      } catch {}
                      stopAllProctoringMedia();
                      if (activeAttemptId) {
                        const token = localStorage.getItem("token") || sessionStorage.getItem("token");
                        const abandonHeaders = {
                          "Content-Type": "application/json",
                          ...(token ? { Authorization: `Bearer ${token}` } : {}),
                        };
                        const abandonBody = JSON.stringify({ reason: "CANDIDATE_EXITED" });
                        try {
                          await fetch(`${API_BASE}/api/certifications/attempt/${activeAttemptId}/abandon`, {
                            method: "POST",
                            keepalive: true,
                            headers: abandonHeaders,
                            body: abandonBody,
                          });
                        } catch {
                          if (API_BASE) {
                            await fetch(`/api/certifications/attempt/${activeAttemptId}/abandon`, {
                              method: "POST",
                              keepalive: true,
                              headers: abandonHeaders,
                              body: abandonBody,
                            }).catch(() => {});
                          }
                        }
                      }
                      if (onClose) onClose();
                      else navigate("/coding", { replace: true });
                    }}
                  >
                    Exit Assessment & Return to Challenges
                  </button>
                </div>
              </>
            ) : (
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  gap: "12px",
                  width: "100%",
                  marginTop: "8px",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "10px",
                    color: "#dc2626",
                    fontSize: "0.92rem",
                    fontWeight: 700,
                    background: "rgba(220, 38, 38, 0.08)",
                    border: "1px solid rgba(220, 38, 38, 0.2)",
                    borderRadius: "10px",
                    padding: "10px 16px",
                    width: "100%",
                    boxSizing: "border-box",
                  }}
                >
                  <div
                    style={{
                      width: 18,
                      height: 18,
                      border: "2px solid #fecaca",
                      borderTopColor: "#dc2626",
                      borderRadius: "50%",
                      animation: "spin 0.8s linear infinite",
                      flexShrink: 0,
                    }}
                  />
                  <span>All 5 recovery chances exhausted. Auto-submitting and grading exam...</span>
                </div>
                <button
                  type="button"
                  className="mz-proc-btn-resolve"
                  style={{ background: "#dc2626" }}
                  onClick={handleFinalSubmit}
                  disabled={isFinalizing}
                >
                  {isFinalizing ? "Submitting Assessment..." : "Finalize & Submit Immediately"}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 5. CONFIRMATION MODAL BEFORE FINAL SUBMISSION */}
      {showConfirmModal && (
        <div className="mz-cert-modal-backdrop" onClick={() => setShowConfirmModal(false)}>
          <div className="mz-cert-modal-card" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ margin: "0 0 10px", fontSize: 18, color: "var(--mz-text-primary)", fontWeight: 800 }}>
              Confirm Official Examination Submission
            </h3>
            <p style={{ margin: "0 0 16px", fontSize: 13.5, color: "var(--mz-text-secondary)", lineHeight: 1.5 }}>
              Your examination will be evaluated atomically on the academic server. Marks are combinely evaluated from all 20 MCQs and both coding challenges (20 test cases). Scoring <strong>≥80% (32/40 Marks)</strong> awards the Official Course Completion Certificate.
            </p>

            <div
              style={{
                background: "var(--mz-surface-subtle)",
                border: "1px solid var(--mz-border)",
                borderRadius: 10,
                padding: 14,
                marginBottom: 20,
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 7, fontSize: 13 }}>
                <span>Part A: Multiple Choice Questions:</span>
                <strong>{answeredMcqCount} of 20 answered (20 Marks)</strong>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 10, fontSize: 13 }}>
                <span>Part B: Algorithmic Coding Tests:</span>
                <strong>{totalPassedCodingTests} of 20 tests passed (20 Marks)</strong>
              </div>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  paddingTop: 10,
                  borderTop: "1px solid var(--mz-border)",
                  fontSize: 14,
                  fontWeight: 700,
                }}
              >
                <span>Current Combined Marks:</span>
                <span
                  style={{
                    color:
                      Math.round(((answeredMcqCount + totalPassedCodingTests) / 40) * 100) >= 80
                        ? "#16a34a"
                        : "#ea580c",
                  }}
                >
                  {answeredMcqCount + totalPassedCodingTests} / 40 Marks (
                  {Math.round(((answeredMcqCount + totalPassedCodingTests) / 40) * 100)}%)
                </span>
              </div>
            </div>

            <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
              <button
                type="button"
                onClick={() => setShowConfirmModal(false)}
                className="mz-btn-sec"
              >
                Back to Assessment
              </button>

              <button
                type="button"
                onClick={handleFinalSubmit}
                disabled={isFinalizing}
                className="mz-btn-prim"
                style={{ background: "#16a34a" }}
              >
                {isFinalizing ? "Grading..." : "Yes, Grade & Generate Certificate"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 6. POST-SUBMISSION OFFICIAL REPORT & SUCCESS MODAL */}
      {submissionSuccessData && (
        <div className="mz-submit-modal-overlay">
          <div className="mz-proc-submission-success-card">
            <div className="mz-proc-success-icon-ring">
              <LuTrophy size={36} />
            </div>
            <h2 style={{ fontSize: "1.45rem", fontWeight: 800, margin: 0, color: "var(--mz-text-primary)" }}>
              Examination Submitted & Evaluated
            </h2>
            <p style={{ color: "var(--mz-text-muted)", fontSize: "0.9rem", margin: 0, lineHeight: "1.5" }}>
              Your 20 MCQ questions and 2 algorithmic coding solutions have been graded across all 20 live container test cases. Your assessment attempt is permanently locked and cryptographically archived.
            </p>

            <div className="mz-proc-score-badge-lg">
              <span>
                Score: {submissionSuccessData.score}/{submissionSuccessData.totalMarks}
              </span>
              <span className={`grade-tag ${submissionSuccessData.passed ? "pass" : "fail"}`}>
                {submissionSuccessData.passed ? "PASSED (≥80%)" : "FAILED (<80%)"}
              </span>
              <span style={{ color: "var(--mz-text-muted)", fontSize: "13px" }}>
                ({submissionSuccessData.percentage}% Overall Score)
              </span>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "10px", width: "100%", marginTop: "8px" }}>
              <button
                type="button"
                className="mz-proc-btn-report"
                onClick={() => {
                  navigate(submissionSuccessData.reportUrl, { replace: true });
                }}
              >
                <LuAward size={18} />
                <span>View Official Report</span>
              </button>

              <button
                type="button"
                className="mz-report-btn mz-report-btn-secondary"
                style={{ justifyContent: "center", padding: "12px", border: "1px solid var(--mz-border-strong)", color: "var(--mz-text-secondary)" }}
                onClick={() => {
                  if (window.opener) {
                    try {
                      window.opener.postMessage({ type: "MZ_EXAM_COMPLETED", certId }, "*");
                    } catch {}
                    window.close();
                  } else {
                    navigate("/coding", { replace: true });
                  }
                }}
              >
                <LuHouse size={16} />
                <span>
                  {typeof window !== "undefined" && window.opener ? "Close Tab & Return" : "Back to Coding"}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
