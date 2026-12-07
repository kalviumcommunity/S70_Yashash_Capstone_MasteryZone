import React, { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { toast } from "react-toastify";
import "./home.css";
import NotificationBell from "./NotificationBell.jsx";
import ThemeToggle from "./ThemeToggle.jsx";
import FeaturedLearningCarousel from "./FeaturedLearningCarousel.jsx";
import UserProfileDropdown from "./UserProfileDropdown.jsx";
import SpotlightSearchModal from "./SpotlightSearchModal.jsx";
import { getSearchShortcutLabel, matchesSpotlightShortcut } from "../utils/osShortcut.js";
import { getRecordingStreamUrl } from "../utils/recordingMedia.js";
import { performGlobalLogout } from "../utils/sessionAuth.js";
import { deduplicatedFetch } from "../utils/apiClient.js";
import { getSharedSocket, releaseSharedSocket } from "../utils/socketClient.js";

const CertificationExamWorkspace = React.lazy(() => import("./CertificationExamWorkspace.jsx"));
const RecordingVideo = React.lazy(() => import("./RecordingVideo.jsx"));
import logoIcon from "../assets/logo_icon_transparent.png";
import heroIllustration from "../assets/interests_hero_illustration.png";
import rocketIcon from "../assets/interests_card_rocket.png";

// Ultra-sharp 1024x1024 300DPI 3D Apple-style illustration for Coding
import codingIllustration from "../assets/interests_card_coding_hd.png";
import heroLaptop4k from "../assets/hero_laptop_4k.svg";

import {
  LuHouse,
  LuTarget,
  LuChartColumn,
  LuUser,
  LuSettings,
  LuLogOut,
  LuSearch,
  LuChevronDown,
  LuChevronLeft,
  LuChevronRight,
  LuCheck,
  LuX,
  LuArrowRight,
  LuCircleCheck,
  LuFileText,
  LuAward,
  LuClock,
  LuCalendar,
  LuExternalLink,
  LuShieldCheck,
  LuVideo,
  LuPlay,
  LuDownload,
  LuPencil,
  LuTrash2,
  LuShare2,
  LuHardDrive,
  LuBookmark,
  LuFilter,
  LuRotateCcw,
  LuPlus,
  LuCodeXml,
  LuFolderGit2,
  LuSparkles,
  LuTrendingUp,
  LuFlame,
  LuTrophy,
  LuZap,
  LuTerminal,
  LuBookOpen,
  LuLayers,
  LuCpu,
  LuBraces,
  LuGitBranch,
  LuLifeBuoy,
  LuLock,
  LuLightbulb,
} from "react-icons/lu";

const API_BASE = import.meta.env.VITE_API_URL || "";


// Vector Badge Component for Coding
const InterestBadge = ({ type, className = "" }) => {
  return (
    <div className={`mz-badge-box mz-badge-coding ${className}`} title="Coding & DSA">
      <LuCodeXml size={22} strokeWidth={2.4} />
    </div>
  );
};

// Core DSA & Problem-Solving Categories
const DSA_TOPICS = [
  {
    id: "arrays-hashing",
    title: "Arrays & Hashing",
    description: "Hash maps, frequency counters, prefix sums, and two-pointer arrays.",
    problemCount: 42,
    difficulty: "Easy to Hard",
    badgeColor: "#3b82f6",
    badgeBg: "#eff6ff",
    challenges: ["Two Sum", "Subarray Sum Equals K", "Longest Consecutive Sequence"],
    route: "/coding?tab=challenges&topic=arrays",
  },
  {
    id: "two-pointers",
    title: "Two Pointers & Sliding Window",
    description: "Subarray optimization, monotonic queues, and window shrinking.",
    problemCount: 36,
    difficulty: "Medium to Hard",
    badgeColor: "#f59e0b",
    badgeBg: "#fffbeb",
    challenges: ["Trapping Rain Water", "3Sum", "Minimum Window Substring"],
    route: "/coding?tab=challenges&topic=pointers",
  },
  {
    id: "stacks-queues",
    title: "Stacks & Queues",
    description: "LIFO/FIFO paradigms, monotonic stacks, and operation simulators.",
    problemCount: 30,
    difficulty: "Medium",
    badgeColor: "#8b5cf6",
    badgeBg: "#f5f3ff",
    challenges: ["Min Stack Operations Simulator", "Valid Parentheses", "Daily Temperatures"],
    route: "/coding?tab=challenges&topic=stacks",
  },
  {
    id: "trees-binary-search",
    title: "Trees & Binary Search",
    description: "BST traversal, BFS/DFS algorithms, and asymptotic tight-bound proofs.",
    problemCount: 46,
    difficulty: "Medium to Hard",
    badgeColor: "#10b981",
    badgeBg: "#f0fdf4",
    challenges: ["Tight Bound Proof Challenge", "Invert Binary Tree", "Lowest Common Ancestor"],
    route: "/coding?tab=challenges&topic=trees",
  },
  {
    id: "dynamic-programming",
    title: "Dynamic Programming",
    description: "Memoization, bottom-up tabulation, grid paths, and knapsack variants.",
    problemCount: 40,
    difficulty: "Hard",
    badgeColor: "#ef4444",
    badgeBg: "#fef2f2",
    challenges: ["Coin Change", "Climbing Stairs", "Longest Increasing Subsequence"],
    route: "/coding?tab=challenges&topic=dp",
  },
  {
    id: "graphs-backtracking",
    title: "Graphs & Backtracking",
    description: "Dijkstra, topological sort, connected components, and recursion trees.",
    problemCount: 35,
    difficulty: "Medium to Hard",
    badgeColor: "#06b6d4",
    badgeBg: "#ecfeff",
    challenges: ["Number of Islands", "Course Schedule", "Word Search"],
    route: "/coding?tab=challenges&topic=graphs",
  },
];

// Structured Programming Language Curricula
const PROGRAMMING_COURSES = [
  {
    id: "python",
    title: "Python Core to Advanced DSA",
    level: "All Levels",
    modules: 8,
    hours: "24 Hours",
    description: "Variables, OOP, algorithmic complexity, hash tables, and binary trees.",
    iconColor: "#387EB8",
    route: "/coding?tab=learning_path&track=python",
  },
  {
    id: "java",
    title: "Java Enterprise & Algorithms",
    level: "Intermediate",
    modules: 12,
    hours: "36 Hours",
    description: "Generics, collections, JVM memory model, concurrency, and enterprise systems.",
    iconColor: "#E76F00",
    route: "/coding?tab=learning_path&track=java",
  },
  {
    id: "javascript",
    title: "Full-Stack JavaScript & Node.js Engine",
    level: "Intermediate",
    modules: 10,
    hours: "30 Hours",
    description: "Event loop, V8 engine internals, asynchronous architecture, and microservices.",
    iconColor: "#F7DF1E",
    route: "/coding?tab=learning_path&track=javascript",
  },
  {
    id: "cpp",
    title: "C++ Systems & Memory Management",
    level: "Advanced",
    modules: 10,
    hours: "28 Hours",
    description: "Pointers, manual allocations, RAII, move semantics, and standard template library.",
    iconColor: "#00599C",
    route: "/coding?tab=learning_path&track=cpp",
  },
];

// Software Engineering Projects with Cover Page Blueprints & Interactive Milestones
const SOFTWARE_PROJECTS = [
  {
    id: "proj_task_queue",
    title: "Distributed Task Queue & Job Scheduler",
    domain: "Distributed Systems",
    tech: "Node.js • Redis • TypeScript • Docker",
    badge: "Distributed Systems",
    badgeColor: "#047857",
    badgeBg: "#d1fae5",
    border: "#a7f3d0",
    themeGradient: "linear-gradient(135deg, #f0fdf4 0%, #ecfdf5 45%, #eff6ff 100%)",
    accentColor: "#059669",
    fileTab: "queue.worker.ts",
    description: "Architect a resilient background job queue with concurrency limits, exponential backoff retries, and dead-letter queues.",
    route: "/coding?tab=projects",
    technologies: ["Node.js", "Redis", "TypeScript", "Docker"],
    milestones: [
      { id: "m1", name: "Worker Daemon & IPC Engine", state: "done" },
      { id: "m2", name: "Priority Queue Concurrency Lock", state: "active" },
      { id: "m3", name: "Exponential Backoff & Dead-Letter Queue", state: "upcoming" },
    ],
    codePreview: `const worker = new JobQueueWorker({\n  concurrency: 16,\n  backoff: 'exponential'\n});\nawait worker.process('RESIZE_4K_IMAGE');`,
    xpReward: "+350 XP",
    estTime: "4-6 Hours",
    difficulty: "Advanced",
    containerStatus: "Isolated Docker Sandbox",
  },
  {
    id: "proj_collab_canvas",
    title: "Real-Time Collaborative Code Canvas",
    domain: "Real-Time Systems",
    tech: "React • WebSockets • Monaco • Node.js",
    badge: "Real-Time WebSockets",
    badgeColor: "#1d4ed8",
    badgeBg: "#dbeafe",
    border: "#bfdbfe",
    themeGradient: "linear-gradient(135deg, #eff6ff 0%, #f0f9ff 45%, #f5f3ff 100%)",
    accentColor: "#2563eb",
    fileTab: "socket.engine.js",
    description: "Build an interactive multi-cursor live code editor powered by WebSockets, Operational Transformation (OT), and presence tracking.",
    route: "/coding?tab=projects",
    technologies: ["React", "WebSockets", "Monaco", "Express"],
    milestones: [
      { id: "m1", name: "WebSocket Protocol & Auth Handshake", state: "done" },
      { id: "m2", name: "Multi-Cursor Presence Broadcasting", state: "active" },
      { id: "m3", name: "Operational Transformation (OT) Conflict Engine", state: "upcoming" },
    ],
    codePreview: `socket.on('USER_SELECTION', (payload) => {\n  broadcastCursorTransform(payload);\n  syncTextBuffer(payload.diff);\n});`,
    xpReward: "+300 XP",
    estTime: "3-5 Hours",
    difficulty: "Intermediate",
    containerStatus: "WebSocket Node Engine",
  },
  {
    id: "proj_algo_trading",
    title: "Algorithmic Order Matching Engine",
    domain: "Financial Systems",
    tech: "Modern C++20 • STL • Memory Pools • CMake",
    badge: "Low-Latency C++",
    badgeColor: "#6d28d9",
    badgeBg: "#ede9fe",
    border: "#ddd6fe",
    themeGradient: "linear-gradient(135deg, #faf5ff 0%, #f5f3ff 45%, #fdf2f8 100%)",
    accentColor: "#7c3aed",
    fileTab: "order_book.cpp",
    description: "Construct a high-throughput Limit Order Book (LOB) in Modern C++ processing bid/ask orders with sub-microsecond matching latency.",
    route: "/coding?tab=projects",
    technologies: ["C++20", "STL", "Memory Pools", "CMake"],
    milestones: [
      { id: "m1", name: "Price-Time Priority Limit Book", state: "done" },
      { id: "m2", name: "Atomic Trade Matching & Crossing", state: "active" },
      { id: "m3", name: "Zero-Allocation Cache Benchmark", state: "upcoming" },
    ],
    codePreview: `OrderBook<AllocPolicy::ZeroCopy> lob;\nlob.insertLimitOrder(Side::BUY, 104.25, 1000);\nlob.matchCrossedOrders();`,
    xpReward: "+400 XP",
    estTime: "6-8 Hours",
    difficulty: "Hard",
    containerStatus: "Native C++20 Compiler",
  },
  {
    id: "proj_compiler_telemetry",
    title: "Compiler Telemetry & Profiler Hub",
    domain: "Developer Tooling",
    tech: "Python • Docker • Linux cgroups • FastAPI",
    badge: "Compiler Design",
    badgeColor: "#b45309",
    badgeBg: "#fef3c7",
    border: "#fde68a",
    themeGradient: "linear-gradient(135deg, #fffbeb 0%, #fef3c7 45%, #fefce8 100%)",
    accentColor: "#d97706",
    fileTab: "profiler.py",
    description: "Process execution runtimes, sandbox memory cgroups, and evaluate automated test assertions in secure Linux execution environments.",
    route: "/coding?tab=projects",
    technologies: ["Python", "Docker", "cgroups", "FastAPI"],
    milestones: [
      { id: "m1", name: "Containerized Sandbox Lifecycle", state: "done" },
      { id: "m2", name: "stdout/stderr Stream Multiplexer", state: "active" },
      { id: "m3", name: "Peak RSS & CPU Instruction Profiler", state: "upcoming" },
    ],
    codePreview: `result = await sandbox.run_isolated(\n    code=candidate_code,\n    memory_limit_mb=128,\n    timeout_sec=1.5\n)`,
    xpReward: "+380 XP",
    estTime: "4-6 Hours",
    difficulty: "Advanced",
    containerStatus: "Linux cgroups Sandbox",
  },
  {
    id: "proj_ecommerce_api",
    title: "Enterprise E-Commerce Microservices",
    domain: "Full-Stack Architecture",
    tech: "FastAPI • PostgreSQL • Redis • Stripe Webhooks",
    badge: "Microservices",
    badgeColor: "#0369a1",
    badgeBg: "#e0f2fe",
    border: "#bae6fd",
    themeGradient: "linear-gradient(135deg, #f0f9ff 0%, #e0f2fe 45%, #ecfeff 100%)",
    accentColor: "#0284c7",
    fileTab: "inventory.service.py",
    description: "Design production-ready REST microservices for product catalogs, cart state, payment webhook gateways, and inventory concurrency locks.",
    route: "/coding?tab=projects",
    technologies: ["FastAPI", "PostgreSQL", "Redis", "Docker"],
    milestones: [
      { id: "m1", name: "PostgreSQL Schema & Migrations", state: "done" },
      { id: "m2", name: "Stripe Webhook Gateway & Idempotency", state: "active" },
      { id: "m3", name: "Redis Distributed Inventory Lock", state: "upcoming" },
    ],
    codePreview: `async with redis.lock("inv:sku_9921", timeout=5):\n    await inventory.decrement_stock(item_id, qty=1);\n    await orders.commit_transaction();`,
    xpReward: "+320 XP",
    estTime: "3-5 Hours",
    difficulty: "Intermediate",
    containerStatus: "PostgreSQL & Redis Services",
  },
];

const INTEREST_CARDS = [
  {
    key: "CODING",
    title: "Coding & Software Engineering",
    description: "Learn programming, build real projects, and grow your problem-solving skills.",
    tags: ["Python", "Java", "C++", "JavaScript", "Algorithms", "DSA"],
    illustration: codingIllustration,
    activeBorder: "#3b82f6",
    activeGlow: "rgba(59, 130, 246, 0.22)",
    checkBg: "#2563eb",
    targetRoute: "/coding",
  },
];

const Home = () => {
  const location = useLocation();
  const navigate = useNavigate();

  // Derive active navigation tab directly from current route pathname
  const currentPath = location.pathname;
  const activeNavTab = useMemo(() => {
    if (currentPath === "/reports") return "reports";
    if (currentPath === "/recordings") return "recordings";
    if (currentPath === "/certificates" || currentPath === "/certifications") return "certifications";
    if (currentPath === "/settings") return "settings";
    if (currentPath === "/select-interests") return "select-interests";
    return "home";
  }, [currentPath]);
  const [certHistory, setCertHistory] = useState(() => {
    try {
      const cached = sessionStorage.getItem("mz_cert_history_cache");
      if (cached) return JSON.parse(cached);
    } catch {}
    return { attempts: [], certificates: [] };
  });
  const [isLoadingCertHistory, setIsLoadingCertHistory] = useState(false);

  const currentUid = useMemo(() => {
    try {
      const raw = localStorage.getItem("user") || sessionStorage.getItem("user");
      const parsed = raw ? JSON.parse(raw) : null;
      return String(parsed?._id || parsed?.id || parsed?.userId || "guest");
    } catch {
      return "guest";
    }
  }, []);

  const [navUnreadCounts, setNavUnreadCounts] = useState(() => {
    try {
      const raw = localStorage.getItem(`mz_${currentUid}_nav_unread`);
      if (raw) return { reports: 0, recordings: 0, certifications: 0, ...JSON.parse(raw) };
    } catch {}
    return { reports: 0, recordings: 0, certifications: 0 };
  });

  const markNavTabViewed = useCallback(
    (tabKey, currentCount) => {
      setNavUnreadCounts((prev) => {
        if (!prev[tabKey]) return prev;
        const next = { ...prev, [tabKey]: 0 };
        try {
          localStorage.setItem(`mz_${currentUid}_nav_unread`, JSON.stringify(next));
        } catch {}
        return next;
      });
      if (typeof currentCount === "number") {
        try {
          const seenRaw = localStorage.getItem(`mz_${currentUid}_nav_seen_totals`);
          const seen = seenRaw ? JSON.parse(seenRaw) : {};
          seen[tabKey] = currentCount;
          localStorage.setItem(`mz_${currentUid}_nav_seen_totals`, JSON.stringify(seen));
        } catch {}
      }
    },
    [currentUid]
  );

  const bumpNavUnread = useCallback(
    (tabKey, delta = 1) => {
      if (activeNavTab === tabKey || delta <= 0) return;
      setNavUnreadCounts((prev) => {
        const next = { ...prev, [tabKey]: (prev[tabKey] || 0) + delta };
        try {
          localStorage.setItem(`mz_${currentUid}_nav_unread`, JSON.stringify(next));
        } catch {}
        return next;
      });
    },
    [activeNavTab, currentUid]
  );

  const getEarnedCertInfo = useCallback(
    (certId) => {
      if (!certId) return { isCompleted: false };
      const target = certId.toLowerCase();
      const cert = certHistory.certificates?.find((c) => {
        const cId = (c.certificationId || c.certId || "").toLowerCase();
        return (
          cId === target ||
          (target === "js_cert" && cId === "fullstack_cert") ||
          (target === "fullstack_cert" && cId === "js_cert")
        );
      });
      const passedAtt = certHistory.attempts?.find((a) => {
        const aId = (a.certId || "").toLowerCase();
        const matches =
          aId === target ||
          (target === "js_cert" && aId === "fullstack_cert") ||
          (target === "fullstack_cert" && aId === "js_cert");
        const score = a.percentage != null ? a.percentage : (a.finalScorePercentage != null ? a.finalScorePercentage : 0);
        return (
          matches &&
          a.status === "PASSED" &&
          (a.finalVerdict === "PASSED" || !a.finalVerdict) &&
          score >= 80 &&
          Boolean(a.certificateId)
        );
      });
      const isCompleted = Boolean(cert || (passedAtt && passedAtt.certificateId));
      return {
        isCompleted,
        certificateId: cert?.certificateId || passedAtt?.certificateId || null,
        attemptId: passedAtt?.attemptId || cert?.attemptId || null,
      };
    },
    [certHistory]
  );

  const handleOpenCertExam = useCallback(
    (certId, certName) => {
      const info = getEarnedCertInfo(certId);
      if (info.isCompleted) {
        toast.info("You have already passed this certification and earned your credential! Completed tests cannot be retaken.", {
          toastId: `cert_already_passed_${certId}`,
        });
        if (info.certificateId) {
          navigate(`/verify/${info.certificateId}`);
        }
        return;
      }

      // Clean stale submitted flags from localStorage before starting retake
      try {
        const rawUser = localStorage.getItem("user");
        const u = rawUser ? JSON.parse(rawUser) : null;
        const uKey = u?._id || u?.id || "guest";
        localStorage.removeItem(`mz_${uKey}_cert_${certId}_submitted`);
        localStorage.removeItem(`mz_${uKey}_cert_${certId}_report_url`);
      } catch {}

      setActiveCertExamModal({ id: certId, name: certName });
    },
    [getEarnedCertInfo, navigate]
  );
  const [activeCertExamModal, setActiveCertExamModal] = useState(() => {
    try {
      const rawUser = localStorage.getItem("user");
      let uId = "";
      if (rawUser) {
        const u = JSON.parse(rawUser);
        uId = u._id || u.id || u.userId || "";
      }
      const certKey = uId ? `mz_${uId}_active_cert_session` : "mz_active_cert_session";
      const saved =
        localStorage.getItem(certKey) ||
        localStorage.getItem("mz_active_cert_session") ||
        sessionStorage.getItem("mz_active_cert_session");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && parsed.attemptId && parsed.status === "IN_PROGRESS") {
          if (parsed.userId && uId && parsed.userId !== uId) return null;

          // Expiration guard: Exam attempts strictly expire after 90 minutes. Stale sessions must be discarded.
          const sessionTime = parsed.startedAt || parsed.updatedAt || parsed.timestamp;
          if (!sessionTime || Date.now() - sessionTime > 90 * 60 * 1000) {
            try {
              localStorage.removeItem(certKey);
              localStorage.removeItem("mz_active_cert_session");
              sessionStorage.removeItem("mz_active_cert_session");
              if (uId) {
                localStorage.removeItem(`mz_${uId}_active_cert_session`);
                sessionStorage.removeItem(`mz_${uId}_active_cert_session`);
              }
            } catch {}
            return null;
          }

          // Check if candidate already has an earned certificate for this track
          const cachedCertsRaw =
            sessionStorage.getItem("mz_cached_earned_certs") ||
            sessionStorage.getItem("mz_cert_history_cache") ||
            localStorage.getItem("mz_certificates");
          if (cachedCertsRaw) {
            try {
              const cachedData = JSON.parse(cachedCertsRaw);
              const list = Array.isArray(cachedData) ? cachedData : cachedData.certificates || [];
              const targetCertId = parsed.certId || "dsa_cert";
              const alreadyHas = list.some(
                (c) =>
                  (c.certificationId || c.certId || "").toLowerCase() === targetCertId.toLowerCase()
              );
              if (alreadyHas) {
                try {
                  localStorage.removeItem(certKey);
                  localStorage.removeItem("mz_active_cert_session");
                  sessionStorage.removeItem("mz_active_cert_session");
                  if (uId) {
                    localStorage.removeItem(`mz_${uId}_active_cert_session`);
                    sessionStorage.removeItem(`mz_${uId}_active_cert_session`);
                  }
                } catch {}
                return null;
              }
            } catch {}
          }

          return {
            id: parsed.certId || "dsa_cert",
            name: parsed.certTitle || "Data Structures & Algorithms (DSA)",
            attemptId: parsed.attemptId,
          };
        }
      }
    } catch {}
    return null;
  });

  const isFetchingCertHistoryRef = useRef(false);
  const fetchCertHistory = async (force = false) => {
    if (isFetchingCertHistoryRef.current && !force) return;
    isFetchingCertHistoryRef.current = true;
    setIsLoadingCertHistory(true);
    try {
      const token = localStorage.getItem("token");
      if (!token) return;
      const res = await deduplicatedFetch(`${API_BASE}/api/certifications/my-history`, {
        headers: { Authorization: `Bearer ${token}` },
        cacheTtlMs: 4000,
      });
      if (res.ok) {
        const data = await res.json();
        const certificates = data.certificates || [];
        const historyData = {
          attempts: data.attempts || [],
          certificates,
        };
        setCertHistory(historyData);
        try {
          sessionStorage.setItem("mz_cert_history_cache", JSON.stringify(historyData));
        } catch {}
        if (certificates.length === 0) {
          try {
            const rawUser = localStorage.getItem("user");
            const u = rawUser ? JSON.parse(rawUser) : null;
            const uKey = u?._id || u?.id || "guest";
            ["python_cert", "js_cert", "fullstack_cert", "java_cert", "cpp_cert", "dsa_cert"].forEach((k) => {
              localStorage.removeItem(`mz_${uKey}_cert_${k}_submitted`);
              localStorage.removeItem(`mz_cert_${k}_submitted`);
              localStorage.removeItem(`mz_${uKey}_cert_passed_${k}`);
              localStorage.removeItem(`mz_cert_passed_${k}`);
              localStorage.removeItem(`mz_${uKey}_cert_${k}_report_url`);
            });
          } catch {}
        }
      }
    } catch (err) {
      console.warn("Cert history fetch note:", err);
    } finally {
      isFetchingCertHistoryRef.current = false;
      setIsLoadingCertHistory(false);
    }
  };

  // Dedicated Coding Platform Data State
  const [codingStats, setCodingStats] = useState({
    totalXp: 0,
    totalHours: 0,
    streak: 0,
    challengesSolvedCount: 0,
    tracks: [],
  });
  const [recentCodingSubmissions, setRecentCodingSubmissions] = useState([]);
  const [isLoadingCodingData, setIsLoadingCodingData] = useState(false);
  const [showPodHint, setShowPodHint] = useState(false);
  const [activeProjSlide, setActiveProjSlide] = useState(0);
  const [projViewMode, setProjViewMode] = useState("slider"); // 'slider' | 'grid'
  const [activeMilestoneHover, setActiveMilestoneHover] = useState(null);

  // Fetch real-time coding statistics and submissions
  const fetchCodingPlatformData = async () => {
    setIsLoadingCodingData(true);
    try {
      const token = localStorage.getItem("token");
      if (!token) {
        setCodingStats({
          totalXp: 0,
          totalHours: 0,
          streak: 0,
          challengesSolvedCount: 0,
          tracks: [],
        });
        setRecentCodingSubmissions([]);
        return;
      }

      // Fetch live coding progress and recent submissions concurrently
      try {
        const [res, resSub] = await Promise.all([
          deduplicatedFetch(`${API_BASE}/api/coding/data`, {
            headers: { Authorization: `Bearer ${token}` },
            cacheTtlMs: 4000,
          }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
          deduplicatedFetch(`${API_BASE}/api/coding/submissions/my-recent`, {
            headers: { Authorization: `Bearer ${token}` },
            cacheTtlMs: 4000,
          }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
        ]);

        if (res && res.success) {
          const up = res.userProgress || {};
          setCodingStats({
            totalXp: up.totalXp != null ? up.totalXp : 0,
            totalHours: up.totalHours != null ? up.totalHours : 0,
            streak: up.streak != null ? up.streak : 0,
            challengesSolvedCount: Array.isArray(up.challengesSolved) ? up.challengesSolved.length : 0,
            tracks: res.tracks || [],
          });
        }

        if (resSub && resSub.success && Array.isArray(resSub.submissions)) {
          setRecentCodingSubmissions(resSub.submissions);
        }
      } catch (err) {
        console.warn("Coding platform concurrent load error:", err);
      }
    } catch (e) {
      console.warn("Coding platform data load error:", e);
    } finally {
      setIsLoadingCodingData(false);
    }
  };
  const [reportsList, setReportsList] = useState([]);
  const [isLoadingReports, setIsLoadingReports] = useState(false);
  const [reportFilter, setReportFilter] = useState("ALL"); // "ALL" | "PASSED" | "FAILED"
  const [reportSubjectFilter, setReportSubjectFilter] = useState("ALL"); // "ALL" | "coding" | "language" | "driving" | "fitness"
  const [reportTypeFilter, setReportTypeFilter] = useState("ALL"); // "ALL" | "mcq_exam" | "coding_assessment"

  // Fetch assessment reports from database & localStorage without UI flash
  const fetchReports = async (showLoader = false) => {
    if (showLoader) {
      setIsLoadingReports(true);
    }
    try {
      const token = localStorage.getItem("token");
      let uId = "";
      let localReports = [];
      try {
        const rawUser = localStorage.getItem("user");
        if (rawUser) {
          const parsed = JSON.parse(rawUser);
          uId = parsed._id || parsed.id || parsed.userId || "";
        }

        // Purge any legacy shared key to prevent cross-user leakage
        localStorage.removeItem("mz_assessment_reports");

        if (uId) {
          // If a guest report was generated in this browser session before login, migrate it into the user's isolated store
          const guestReports = JSON.parse(sessionStorage.getItem("mz_guest_assessment_reports") || "[]");
          const userReportsKey = `mz_${uId}_assessment_reports`;
          if (guestReports.length > 0) {
            const currentStored = JSON.parse(localStorage.getItem(userReportsKey) || "[]");
            const merged = [...guestReports, ...currentStored];
            const deduped = merged.filter((r, idx, arr) => arr.findIndex((x) => x.sessionId === r.sessionId) === idx);
            localStorage.setItem(userReportsKey, JSON.stringify(deduped.slice(0, 50)));
            sessionStorage.removeItem("mz_guest_assessment_reports");
          }
          localReports = JSON.parse(localStorage.getItem(userReportsKey) || "[]");
        } else {
          // Guest mode: only load session-scoped reports; never read from any shared localStorage key
          localReports = JSON.parse(sessionStorage.getItem("mz_guest_assessment_reports") || "[]");
        }
      } catch {}

      let apiReports = [];
      if (token) {
        // Fetch curriculum reports, proctored coding sessions, and certification history concurrently
        try {
          const [curriculumRes, proctoredRes, certsRes] = await Promise.allSettled([
            deduplicatedFetch(`${API_BASE}/api/curriculum/reports`, {
              headers: { Authorization: `Bearer ${token}` },
              cacheTtlMs: 4000,
            }).then((r) => (r.ok ? r.json() : null)),
            deduplicatedFetch(`${API_BASE}/api/coding/proctored-session/user-reports`, {
              headers: { Authorization: `Bearer ${token}` },
              cacheTtlMs: 4000,
            }).then((r) => (r.ok ? r.json() : null)),
            deduplicatedFetch(`${API_BASE}/api/certifications/my-history`, {
              headers: { Authorization: `Bearer ${token}` },
              cacheTtlMs: 4000,
            }).then((r) => (r.ok ? r.json() : null)),
          ]);

          if (curriculumRes.status === "fulfilled" && curriculumRes.value && Array.isArray(curriculumRes.value.reports)) {
            apiReports.push(...curriculumRes.value.reports);
          }

          if (proctoredRes.status === "fulfilled" && proctoredRes.value && Array.isArray(proctoredRes.value.reports)) {
            apiReports.push(...proctoredRes.value.reports);
          }

          if (certsRes.status === "fulfilled" && certsRes.value && Array.isArray(certsRes.value.attempts)) {
            certsRes.value.attempts.forEach((att) => {
              const isPass = att.status === "PASSED" || att.finalVerdict === "PASSED";
              const pct = att.percentage != null ? att.percentage : (att.finalScorePercentage != null ? att.finalScorePercentage : 0);
              const scoreVal = att.score?.marksObtained != null ? att.score.marksObtained : (att.score?.mcqScore ?? 0);
              apiReports.push({
                id: att.attemptId,
                sessionId: att.attemptId,
                attemptId: att.attemptId,
                certificateId: att.certificateId,
                subjectKey: "coding",
                trackId: att.certId || "dsa_cert",
                moduleIndex: 0,
                assessmentTitle: `${att.certTitle || "DSA Certification"} — Attempt #${att.attemptNumber || 1}`,
                questionTitle: att.certTitle || "Certification Examination",
                difficulty: "Professional",
                category: "Proctored Certifications",
                type: "certification_exam",
                typeLabel: "Professional Certification Exam",
                submittedAt: att.submittedAt || att.startTime,
                score: scoreVal,
                marksObtained: scoreVal,
                totalMarks: 40,
                percentage: pct,
                  grade: pct >= 90 ? "A+" : pct >= 80 ? "A" : pct >= 70 ? "B" : "F",
                  accuracy: pct,
                  passedTests: (att.score?.codingQ1Solved ? 10 : 0) + (att.score?.codingQ2Solved ? 10 : 0),
                  totalTests: 20,
                  passed: isPass,
                  violationsCount: att.violationsCount || 0,
                  reportUrl: `/assessment-report/${att.attemptId}`,
                });
              });
            }
        } catch (fetchErr) {
          console.warn("Reports concurrent fetch error:", fetchErr);
        }
      }

      const map = new Map();
      apiReports.forEach((r) => {
        const key = r.sessionId || r._id || r.id;
        if (key) map.set(key, r);
      });
      localReports.forEach((r) => {
        if (uId && r.userId && String(r.userId) !== String(uId)) return;
        const key = r.sessionId || r._id || r.id;
        if (key && !map.has(key)) map.set(key, r);
      });

      const combined = Array.from(map.values()).sort(
        (a, b) => new Date(b.submittedAt || b.createdAt || 0) - new Date(a.submittedAt || a.createdAt || 0)
      );
      setReportsList(combined);
    } catch (err) {
      console.warn("Reports load error:", err);
    } finally {
      setIsLoadingReports(false);
    }
  };

  const [recordingsList, setRecordingsList] = useState([]);
  const [recordingsAnalytics, setRecordingsAnalytics] = useState({
    totalRecordings: 0,
    totalSizeBytes: 0,
    storageQuotaBytes: 5 * 1024 * 1024 * 1024,
  });
  const [isLoadingRecordings, setIsLoadingRecordings] = useState(false);
  const [recSearchQuery, setRecSearchQuery] = useState("");
  const [recDateFilter, setRecDateFilter] = useState("all"); // "all" | "today" | "week" | "month"
  const [recSortOrder, setRecSortOrder] = useState("newest"); // "newest" | "oldest" | "duration_desc" | "duration_asc"
  const [recScope, setRecScope] = useState("all"); // "all" | "personal" | "shared"
  const [recCategoryFilter, setRecCategoryFilter] = useState("all"); // "all" | "meeting" | "proctoring"
  const [activePlayingRecording, setActivePlayingRecording] = useState(null);
  const [playbackSpeed, setPlaybackSpeed] = useState(1);
  const [renameModalRecording, setRenameModalRecording] = useState(null);
  const [renameInput, setRenameInput] = useState("");
  const [shareToast, setShareToast] = useState(null);
  const [newBookmarkNote, setNewBookmarkNote] = useState("");
  const videoPlayerRef = useRef(null);
  const videoSeekThrottleRef = useRef(0);

  // Fetch recordings with smooth state merging to prevent blinking
  const fetchRecordings = async (showLoader = false) => {
    if (showLoader) {
      setIsLoadingRecordings(true);
    }
    try {
      const token = localStorage.getItem("token");
      const queryParams = new URLSearchParams();
      if (recSearchQuery.trim()) queryParams.set("q", recSearchQuery.trim());
      if (recDateFilter !== "all") queryParams.set("dateFilter", recDateFilter);
      if (recSortOrder) queryParams.set("sort", recSortOrder);
      if (recScope !== "all") queryParams.set("scope", recScope);

      let apiRecs = [];
      const res = await fetch(`${API_BASE}/api/recordings?${queryParams.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.recordings)) {
          apiRecs = data.recordings;
        }
        if (data.analytics) {
          setRecordingsAnalytics(data.analytics);
        }
      }

      setRecordingsList(apiRecs);
    } catch (err) {
      console.warn("Recordings fetch note:", err);
    } finally {
      setIsLoadingRecordings(false);
    }
  };

  const handleRenameRecordingSubmit = async (e) => {
    e?.preventDefault();
    if (!renameModalRecording || !renameInput.trim()) return;
    try {
      const token = localStorage.getItem("token");
      const res = await fetch(`${API_BASE}/api/recordings/${renameModalRecording.recordingId}/rename`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ title: renameInput.trim() }),
      });
      if (res.ok) {
        setRecordingsList((prev) =>
          prev.map((r) =>
            r.recordingId === renameModalRecording.recordingId
              ? { ...r, title: renameInput.trim() }
              : r
          )
        );
        if (activePlayingRecording?.recordingId === renameModalRecording.recordingId) {
          setActivePlayingRecording((prev) => ({ ...prev, title: renameInput.trim() }));
        }
        setRenameModalRecording(null);
      }
    } catch (err) {
      console.error("Rename failed:", err);
    }
  };

  const handleDeleteRecording = async (recordingId) => {
    if (!window.confirm("Are you sure you want to delete this recorded session? This action cannot be undone.")) {
      return;
    }
    try {
      const token = localStorage.getItem("token");
      const res = await fetch(`${API_BASE}/api/recordings/${recordingId}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        setRecordingsList((prev) => prev.filter((r) => r.recordingId !== recordingId));
        if (activePlayingRecording?.recordingId === recordingId) {
          setActivePlayingRecording(null);
        }
      }
    } catch (err) {
      console.error("Delete failed:", err);
    }
  };

  const handleShareRecording = (rec) => {
    const fullUrl = `${window.location.origin}/recordings?id=${rec.recordingId}`;
    navigator.clipboard?.writeText(fullUrl);
    setShareToast(`Meeting link copied to clipboard: ${rec.title}`);
    setTimeout(() => setShareToast(null), 3000);
  };

  const handleAddBookmark = async (e) => {
    e?.preventDefault();
    if (!activePlayingRecording || !videoPlayerRef.current) return;
    const currentSeconds = Math.floor(videoPlayerRef.current.currentTime || 0);
    const note = newBookmarkNote.trim() || `Bookmark at ${Math.floor(currentSeconds / 60)}:${String(currentSeconds % 60).padStart(2, "0")}`;
    try {
      const token = localStorage.getItem("token");
      const res = await fetch(`${API_BASE}/api/recordings/${activePlayingRecording.recordingId}/bookmarks`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ timestampSeconds: currentSeconds, note }),
      });
      if (res.ok) {
        const data = await res.json();
        setActivePlayingRecording((prev) => ({
          ...prev,
          bookmarks: data.bookmarks,
        }));
        setNewBookmarkNote("");
      }
    } catch (err) {
      console.error("Add bookmark error:", err);
    }
  };

  useEffect(() => {
    // Prioritize active tab loading for instant responsiveness
    if (activeNavTab === "certifications") {
      fetchCertHistory();
    } else if (activeNavTab === "reports") {
      fetchReports(true);
    } else if (activeNavTab === "recordings") {
      fetchRecordings(true);
    } else {
      fetchCodingPlatformData();
      // Background sync for unread sidebar badges when returning to Home dashboard
      setTimeout(() => {
        fetchReports(false);
        fetchRecordings(false);
        fetchCertHistory();
      }, 350);
    }
  }, []);

  useEffect(() => {
    const onReportsUpdated = () => {
      fetchReports(false);
    };
    window.addEventListener("mz_reports_updated", onReportsUpdated);
    window.addEventListener("mz_submission_updated", onReportsUpdated);
    return () => {
      window.removeEventListener("mz_reports_updated", onReportsUpdated);
      window.removeEventListener("mz_submission_updated", onReportsUpdated);
    };
  }, []);

  const prevTabRef = useRef(activeNavTab);
  useEffect(() => {
    if (activeNavTab === "reports") {
      markNavTabViewed("reports", reportsList.length);
    } else if (activeNavTab === "recordings") {
      markNavTabViewed("recordings", recordingsList.length);
    } else if (activeNavTab === "certifications") {
      markNavTabViewed("certifications", certHistory.certificates?.length || 0);
    }
  }, [activeNavTab, reportsList.length, recordingsList.length, certHistory.certificates?.length, markNavTabViewed]);

  // Sync unread red notification counts when newly saved items arrive while viewing another tab
  useEffect(() => {
    const syncSeenDelta = (tabKey, currentLen) => {
      if (activeNavTab === tabKey) {
        markNavTabViewed(tabKey, currentLen);
        return;
      }
      try {
        const seenRaw = localStorage.getItem(`mz_${currentUid}_nav_seen_totals`);
        const seen = seenRaw ? JSON.parse(seenRaw) : {};
        if (seen[tabKey] == null) {
          seen[tabKey] = currentLen;
          localStorage.setItem(`mz_${currentUid}_nav_seen_totals`, JSON.stringify(seen));
        } else if (currentLen > seen[tabKey]) {
          const diff = currentLen - seen[tabKey];
          seen[tabKey] = currentLen;
          localStorage.setItem(`mz_${currentUid}_nav_seen_totals`, JSON.stringify(seen));
          bumpNavUnread(tabKey, diff);
        }
      } catch {}
    };

    syncSeenDelta("reports", reportsList.length);
  }, [reportsList.length, activeNavTab, currentUid, bumpNavUnread, markNavTabViewed]);

  useEffect(() => {
    if (activeNavTab === "recordings") {
      markNavTabViewed("recordings", recordingsList.length);
      return;
    }
    try {
      const seenRaw = localStorage.getItem(`mz_${currentUid}_nav_seen_totals`);
      const seen = seenRaw ? JSON.parse(seenRaw) : {};
      if (seen.recordings == null) {
        seen.recordings = recordingsList.length;
        localStorage.setItem(`mz_${currentUid}_nav_seen_totals`, JSON.stringify(seen));
      } else if (recordingsList.length > seen.recordings) {
        const diff = recordingsList.length - seen.recordings;
        seen.recordings = recordingsList.length;
        localStorage.setItem(`mz_${currentUid}_nav_seen_totals`, JSON.stringify(seen));
        bumpNavUnread("recordings", diff);
      }
    } catch {}
  }, [recordingsList.length, activeNavTab, currentUid, bumpNavUnread, markNavTabViewed]);

  useEffect(() => {
    const certCount = certHistory.certificates?.length || 0;
    if (activeNavTab === "certifications") {
      markNavTabViewed("certifications", certCount);
      return;
    }
    try {
      const seenRaw = localStorage.getItem(`mz_${currentUid}_nav_seen_totals`);
      const seen = seenRaw ? JSON.parse(seenRaw) : {};
      if (seen.certifications == null) {
        seen.certifications = certCount;
        localStorage.setItem(`mz_${currentUid}_nav_seen_totals`, JSON.stringify(seen));
      } else if (certCount > seen.certifications) {
        const diff = certCount - seen.certifications;
        seen.certifications = certCount;
        localStorage.setItem(`mz_${currentUid}_nav_seen_totals`, JSON.stringify(seen));
        bumpNavUnread("certifications", diff);
      }
    } catch {}
  }, [certHistory.certificates?.length, activeNavTab, currentUid, bumpNavUnread, markNavTabViewed]);

  // Socket.IO + Window events for instant red unread badge updates when new items are saved
  useEffect(() => {
    const handleCertSaved = () => {
      bumpNavUnread("certifications", 1);
      fetchCertHistory();
    };
    window.addEventListener("mz_cert_updated", handleCertSaved);

    let socket = null;
    try {
      const socketTarget = API_BASE || window.location.origin;
      socket = getSharedSocket(socketTarget);
      const matchesCurrentUser = (payload) => {
        if (!payload || !payload.userId) return true;
        return String(payload.userId) === String(currentUid);
      };
      const onNewReport = (payload) => {
        if (!matchesCurrentUser(payload)) return;
        fetchReports(false);
      };
      const onNewRecording = (payload) => {
        if (!matchesCurrentUser(payload)) return;
        fetchRecordings(false);
      };
      const onNewCert = (payload) => {
        if (!matchesCurrentUser(payload)) return;
        fetchCertHistory();
      };
      socket.on("NEW_REPORT", onNewReport);
      socket.on("NEW_SUBMISSION", onNewReport);
      socket.on("ASSESSMENT_MARKS_UPDATED", onNewReport);
      socket.on("NEW_RECORDING_SAVED", onNewRecording);
      socket.on("NEW_CERTIFICATE", onNewCert);
      return () => {
        window.removeEventListener("mz_cert_updated", handleCertSaved);
        socket.off("NEW_REPORT", onNewReport);
        socket.off("NEW_SUBMISSION", onNewReport);
        socket.off("ASSESSMENT_MARKS_UPDATED", onNewReport);
        socket.off("NEW_RECORDING_SAVED", onNewRecording);
        socket.off("NEW_CERTIFICATE", onNewCert);
        releaseSharedSocket(socket);
      };
    } catch {
      return () => {
        window.removeEventListener("mz_cert_updated", handleCertSaved);
      };
    }
  }, [currentUid, bumpNavUnread]);

  useEffect(() => {
    if (prevTabRef.current !== activeNavTab) {
      prevTabRef.current = activeNavTab;
      if (activeNavTab === "reports") {
        markNavTabViewed("reports", reportsList.length);
        fetchReports(reportsList.length === 0);
      } else if (activeNavTab === "recordings") {
        markNavTabViewed("recordings", recordingsList.length);
        fetchRecordings(recordingsList.length === 0);
      } else if (activeNavTab === "certifications") {
        markNavTabViewed("certifications", certHistory.certificates?.length || 0);
        fetchCertHistory();
      } else if (activeNavTab === "home") {
        fetchCodingPlatformData();
      }
    }
  }, [activeNavTab, reportsList.length, recordingsList.length, certHistory.certificates?.length, markNavTabViewed]);

  useEffect(() => {
    if (activeNavTab === "recordings") {
      const timer = setTimeout(() => {
        fetchRecordings(false);
      }, 250);
      return () => clearTimeout(timer);
    }
  }, [activeNavTab, recSearchQuery, recDateFilter, recSortOrder, recScope]);

  // Real-time synchronization for meeting recordings across all devices & accounts
  useEffect(() => {
    const handleSaved = (e) => {
      const rec = e.detail;
      if (!rec || !rec.recordingId) return;
      setRecordingsList((prev) => {
        if (prev.some((r) => r.recordingId === rec.recordingId)) return prev;
        return [rec, ...prev];
      });
      setRecordingsAnalytics((prev) => ({
        ...prev,
        totalRecordings: (prev.totalRecordings || 0) + 1,
        totalSizeBytes: (prev.totalSizeBytes || 0) + (rec.fileSize || 0),
      }));
    };

    const handleUpdated = (e) => {
      const updated = e.detail;
      if (!updated || !updated.recordingId) return;
      setRecordingsList((prev) =>
        prev.map((r) => (r.recordingId === updated.recordingId ? { ...r, ...updated } : r))
      );
      setActivePlayingRecording((prev) =>
        prev && prev.recordingId === updated.recordingId ? { ...prev, ...updated } : prev
      );
    };

    const handleDeleted = (e) => {
      const recId = e.detail?.recordingId;
      if (!recId) return;
      setRecordingsList((prev) => prev.filter((r) => r.recordingId !== recId));
      setActivePlayingRecording((prev) => (prev && prev.recordingId === recId ? null : prev));
    };

    window.addEventListener("mz_recording_saved", handleSaved);
    window.addEventListener("mz_recording_updated", handleUpdated);
    window.addEventListener("mz_recording_deleted", handleDeleted);

    return () => {
      window.removeEventListener("mz_recording_saved", handleSaved);
      window.removeEventListener("mz_recording_updated", handleUpdated);
      window.removeEventListener("mz_recording_deleted", handleDeleted);
    };
  }, []);

  useEffect(() => {
    if (activePlayingRecording && videoPlayerRef.current) {
      videoPlayerRef.current.playbackRate = playbackSpeed;
      const rawUser = localStorage.getItem("user");
      let uId = "guest";
      try {
        if (rawUser) {
          const u = JSON.parse(rawUser);
          uId = u._id || u.id || u.userId || "guest";
        }
      } catch {}
      const savedTime =
        localStorage.getItem(`mz_${uId}_rec_seek_${activePlayingRecording.recordingId}`) ||
        localStorage.getItem(`mz_rec_seek_${activePlayingRecording.recordingId}`);
      if (savedTime && Number(savedTime) > 0) {
        videoPlayerRef.current.currentTime = Number(savedTime);
      }
    }
  }, [activePlayingRecording]);

  // Single selection: exactly one particular interest can be selected at a time
  const [selectedInterest, setSelectedInterest] = useState("CODING");

  const [user, setUser] = useState(() => {
    try {
      const stored = localStorage.getItem("user");
      if (stored) return JSON.parse(stored);
    } catch {}
    return null;
  });
  const [isLoadingUser, setIsLoadingUser] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [pulseBadge, setPulseBadge] = useState(false);

  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [isLogoutModalOpen, setIsLogoutModalOpen] = useState(false);
  const [isSettingsModalOpen, setIsSettingsModalOpen] = useState(false);

  // Settings preferences
  const [preferences, setPreferences] = useState({
    notifications: true,
  });

  // Log Activity Modal & Confirmation State
  const [isLogActivityModalOpen, setIsLogActivityModalOpen] = useState(false);
  const [isLogConfirmed, setIsLogConfirmed] = useState(false);
  const [confirmedActivityData, setConfirmedActivityData] = useState(null);
  const [isLoggingActivity, setIsLoggingActivity] = useState(false);
  const [logActivityForm, setLogActivityForm] = useState({
    track: "CODING",
    task: "Completed a lesson",
    moduleName: "",
    hoursSpent: "1.0",
    xpEarned: "30",
  });

  const handleLogActivitySubmit = async (e) => {
    e.preventDefault();
    if (!logActivityForm.moduleName.trim()) {
      toast.error("Please enter a lesson or module name");
      return;
    }

    setIsLoggingActivity(true);
    const token = localStorage.getItem("token");

    try {
      const res = await fetch(`${API_BASE}/api/progress/log`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(logActivityForm),
      });

      if (res.ok) {
        setConfirmedActivityData({
          track: logActivityForm.track,
          task: logActivityForm.task,
          moduleName: logActivityForm.moduleName,
          hoursSpent: logActivityForm.hoursSpent,
          xpEarned: logActivityForm.xpEarned,
          date: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        });
        setIsLogConfirmed(true);
        toast.success("Learning activity recorded successfully!");
      } else {
        const errData = await res.json();
        toast.error(errData.message || "Could not log activity");
      }
    } catch (err) {
      toast.error("Network error saving activity");
    } finally {
      setIsLoggingActivity(false);
    }
  };

  const handleCloseLogActivityModal = () => {
    setIsLogActivityModalOpen(false);
    setIsLogConfirmed(false);
    setConfirmedActivityData(null);
    setLogActivityForm({
      track: "CODING",
      task: "Completed a lesson",
      moduleName: "",
      hoursSpent: "1.0",
      xpEarned: "30",
    });
  };

  const [isExiting, setIsExiting] = useState(false);

  // Real-time search query
  const [searchQuery, setSearchQuery] = useState("");
  const [showSearchDropdown, setShowSearchDropdown] = useState(false);
  const [activeSearchIndex, setActiveSearchIndex] = useState(-1);
  const searchContainerRef = useRef(null);

  // Matching text highlighter helper
  const highlightMatch = useCallback((text, query) => {
    if (!query || !text) return text;
    const q = query.trim();
    if (!q) return text;
    try {
      const regex = new RegExp(`(${q.replace(/[-/\\^$*+?.()|[\]{}]/g, "\\$&")})`, "gi");
      const parts = String(text).split(regex);
      return parts.map((part, i) =>
        regex.test(part) ? (
          <mark key={i} className="mz-search-highlight">
            {part}
          </mark>
        ) : (
          part
        )
      );
    } catch {
      return text;
    }
  }, []);

  const homeSearchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return { interests: [], challenges: [], projects: [], recordings: [], pages: [], allItems: [] };

    // 1. Learning Tracks & Curriculums
    const interests = (INTEREST_CARDS || [])
      .filter(
        (c) =>
          c.title.toLowerCase().includes(q) ||
          c.description.toLowerCase().includes(q) ||
          (Array.isArray(c.tags) && c.tags.some((t) => t.toLowerCase().includes(q)))
      )
      .slice(0, 3)
      .map((item) => ({ ...item, resultType: "track" }));

    // 2. DSA Algorithmic Challenges (from DSA_TOPICS)
    const challengesList = [];
    (DSA_TOPICS || []).forEach((topic) => {
      (topic.challenges || []).forEach((chTitle) => {
        if (
          chTitle.toLowerCase().includes(q) ||
          topic.title.toLowerCase().includes(q) ||
          (topic.description && topic.description.toLowerCase().includes(q))
        ) {
          if (!challengesList.some((c) => c.title === chTitle)) {
            challengesList.push({
              id: `challenge-${chTitle.toLowerCase().replace(/\s+/g, "-")}`,
              title: chTitle,
              topic: topic.title,
              difficulty: topic.difficulty,
              route: topic.route,
              resultType: "challenge",
            });
          }
        }
      });
    });
    const matchedChallenges = challengesList.slice(0, 4);

    // 3. Software Engineering Projects
    const matchedProjects = (typeof SOFTWARE_PROJECTS !== "undefined" ? SOFTWARE_PROJECTS : [])
      .filter(
        (p) =>
          p.title.toLowerCase().includes(q) ||
          (p.domain && p.domain.toLowerCase().includes(q)) ||
          (p.description && p.description.toLowerCase().includes(q)) ||
          (Array.isArray(p.technologies) && p.technologies.some((t) => t.toLowerCase().includes(q)))
      )
      .slice(0, 4)
      .map((item) => ({ ...item, resultType: "project" }));

    // 4. Video Conferencing & Cloud Recordings
    const matchedRecordings = (recordingsList || [])
      .filter(
        (r) =>
          (r.title && r.title.toLowerCase().includes(q)) ||
          (r.hostName && r.hostName.toLowerCase().includes(q)) ||
          (r.meetingId && r.meetingId.toLowerCase().includes(q)) ||
          (Array.isArray(r.tags) && r.tags.some((t) => t.toLowerCase().includes(q)))
      )
      .slice(0, 3)
      .map((item) => ({ ...item, resultType: "recording" }));

    // 5. Core Platform Pages & Certifications
    const platformPages = [
      { id: "page-dsa", title: "Practice & DSA Challenges Arena", sub: "230+ Algorithmic Problems with Judge0 Execution", route: "/coding?tab=challenges", resultType: "page" },
      { id: "page-projects", title: "Production Projects Catalog", sub: "Architect & Build Distributed Systems", route: "/coding?tab=projects", resultType: "page" },
      { id: "page-cert", title: "Proctored Exam Credentials & Certifications", sub: "Verified Credentials with Proctoring Log", route: "/certificates", resultType: "page" },
      { id: "page-live", title: "Live Study & Peer Collaboration", sub: "Real-Time Multi-Party Video & Code Canvas", route: "/live", resultType: "page" },
      { id: "page-reports", title: "Assessment Audit Reports", sub: "Exam Transcripts and Official Score Cards", route: "/reports", resultType: "page" },
    ].filter((p) => p.title.toLowerCase().includes(q) || p.sub.toLowerCase().includes(q)).slice(0, 2);

    const allItems = [
      ...interests,
      ...matchedChallenges,
      ...matchedProjects,
      ...matchedRecordings,
      ...platformPages,
    ];

    return {
      interests,
      challenges: matchedChallenges,
      projects: matchedProjects,
      recordings: matchedRecordings,
      pages: platformPages,
      allItems,
    };
  }, [searchQuery, recordingsList]);

  const totalHomeResults =
    homeSearchResults.interests.length +
    homeSearchResults.challenges.length +
    homeSearchResults.projects.length +
    homeSearchResults.recordings.length +
    homeSearchResults.pages.length;

  const isMeetingRecording = (rec) =>
    rec?.recordingType === "Meeting" ||
    Boolean(rec?.meetingId && rec?.recordingType !== "Proctoring" && !/proctor/i.test(rec?.title || ""));

  // Real-time instant filtering for recordings tab
  const filteredRecordingsList = useMemo(() => {
    if (!recSearchQuery.trim()) return recordingsList;
    const q = recSearchQuery.trim().toLowerCase();
    return (recordingsList || []).filter((rec) => {
      return (
        (rec.title && rec.title.toLowerCase().includes(q)) ||
        (rec.hostName && rec.hostName.toLowerCase().includes(q)) ||
        (rec.meetingId && rec.meetingId.toLowerCase().includes(q)) ||
        (rec.description && rec.description.toLowerCase().includes(q)) ||
        (Array.isArray(rec.tags) && rec.tags.some((t) => t.toLowerCase().includes(q)))
      );
    });
  }, [recordingsList, recSearchQuery]);

  const meetingRecordingsList = useMemo(
    () => (filteredRecordingsList || []).filter(isMeetingRecording),
    [filteredRecordingsList]
  );
  const otherRecordingsList = useMemo(
    () => (filteredRecordingsList || []).filter((rec) => !isMeetingRecording(rec)),
    [filteredRecordingsList]
  );
  const visibleRecordingSections = useMemo(
    () =>
      [
        ...(recCategoryFilter === "all" || recCategoryFilter === "meeting"
          ? [
              {
                id: "meeting",
                title: "Meeting Videos",
                subtitle: "Recorded live video meetings & collaborative sessions",
                items: meetingRecordingsList,
                accent: "#2563eb",
              },
            ]
          : []),
        ...(recCategoryFilter === "all" || recCategoryFilter === "proctoring"
          ? [
              {
                id: "proctoring",
                title: "Proctoring & Assessment Videos",
                subtitle: "Exam monitoring and assessment recordings",
                items: otherRecordingsList,
                accent: "#7c3aed",
              },
            ]
          : []),
      ].filter((sec) => sec.items.length > 0),
    [recCategoryFilter, meetingRecordingsList, otherRecordingsList]
  );

  const fileInputRef = useRef(null);
  const dropdownRef = useRef(null);
  const searchInputRef = useRef(null);
  const [isSpotlightOpen, setIsSpotlightOpen] = useState(false);
  const searchShortcutLabel = useMemo(() => getSearchShortcutLabel(), []);

  // Strict OS-aware Cmd+K (macOS) / Ctrl+K (Windows/Linux) shortcut to open centered Spotlight search
  useEffect(() => {
    const handleGlobalSearchKey = (e) => {
      if (matchesSpotlightShortcut(e)) {
        e.preventDefault();
        e.stopPropagation();
        setShowSearchDropdown(false);
        setIsSpotlightOpen(true);
      }
    };
    window.addEventListener("keydown", handleGlobalSearchKey);
    return () => window.removeEventListener("keydown", handleGlobalSearchKey);
  }, []);

  // Close dropdown on click outside
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setIsDropdownOpen(false);
      }
      if (searchContainerRef.current && !searchContainerRef.current.contains(event.target)) {
        setShowSearchDropdown(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Fetch current user details and keep synchronized across all views
  const fetchUser = useCallback(async () => {
    const token = localStorage.getItem("token");
    if (!token) return;
    try {
      const response = await deduplicatedFetch(`${API_BASE}/auth/me`, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
        cacheTtlMs: 3000,
      });
      if (response.ok) {
        const data = await response.json();
        if (data.user) {
          setUser(data.user);
          try {
            localStorage.setItem("user", JSON.stringify(data.user));
            if (data.user.avatarUrl) {
              localStorage.setItem("mz_avatarUrl", data.user.avatarUrl);
            } else {
              localStorage.removeItem("mz_avatarUrl");
            }
          } catch {}
          if (data.user.preferences) {
            setPreferences((prev) => ({
              ...prev,
              notifications: data.user.preferences.notifications ?? true,
            }));
          }
          if (Array.isArray(data.user.interests) && data.user.interests.length > 0) {
            const first = data.user.interests[0];
            const normalized = first === "VEHICLES" ? "VECHILES" : first;
            if (INTEREST_CARDS.some((c) => c.key === normalized)) {
              setSelectedInterest(normalized);
            }
          }
        }
      }
    } catch (error) {
      console.warn("Failed to fetch user", error);
    } finally {
      setIsLoadingUser(false);
    }
  }, []);

  useEffect(() => {
    fetchUser();

    const handleProfileUpdated = (event) => {
      const newAvatar = event?.detail?.avatarUrl;
      if (newAvatar !== undefined) {
        setUser((prev) => (prev ? { ...prev, avatarUrl: newAvatar } : { avatarUrl: newAvatar }));
      }
      fetchUser();
    };

    let syncThrottleTimer = null;
    const handleSync = () => {
      if (syncThrottleTimer) return;
      syncThrottleTimer = setTimeout(() => {
        syncThrottleTimer = null;
      }, 1500);
      fetchUser();
      fetchReports(false);
      fetchRecordings(false);
      fetchCertHistory();
      fetchCodingPlatformData();
    };

    window.addEventListener("user_profile_updated", handleProfileUpdated);
    window.addEventListener("new_recording_saved", handleSync);
    window.addEventListener("mz_certificate_awarded", handleSync);
    window.addEventListener("mz_assessment_submitted", handleSync);
    window.addEventListener("storage", handleSync);
    window.addEventListener("focus", handleSync);

    return () => {
      if (syncThrottleTimer) clearTimeout(syncThrottleTimer);
      window.removeEventListener("user_profile_updated", handleProfileUpdated);
      window.removeEventListener("new_recording_saved", handleSync);
      window.removeEventListener("mz_certificate_awarded", handleSync);
      window.removeEventListener("mz_assessment_submitted", handleSync);
      window.removeEventListener("storage", handleSync);
      window.removeEventListener("focus", handleSync);
    };
  }, [fetchUser, location.pathname]);

  // Single Selection toggle with micro-spring pulse trigger
  const handleSelectInterest = (key) => {
    setSelectedInterest((prev) => (prev === key ? null : key));
    setPulseBadge(true);
    setTimeout(() => setPulseBadge(false), 350);
  };

  const handleDeselect = (e) => {
    if (e) e.stopPropagation();
    setSelectedInterest(null);
    setPulseBadge(true);
    setTimeout(() => setPulseBadge(false), 350);
  };

  // Real-time search filter for interests
  const filteredCards = useMemo(() => {
    if (!searchQuery.trim()) return INTEREST_CARDS;
    const q = searchQuery.toLowerCase().trim();
    return INTEREST_CARDS.filter(
      (card) =>
        card.title.toLowerCase().includes(q) ||
        card.description.toLowerCase().includes(q) ||
        card.tags.some((tag) => tag.toLowerCase().includes(q))
    );
  }, [searchQuery]);

  // Continue to selected training track with animated loading state and transition
  const handleContinue = async () => {
    if (!selectedInterest) {
      toast.warn("Please select an interest to continue your learning journey!");
      return;
    }
    if (isSubmitting) return;

    setIsSubmitting(true);
    try {
      const token = localStorage.getItem("token");
      if (token) {
        await fetch(`${API_BASE}/auth/interests`, {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ interests: [selectedInterest] }),
        });
      }
    } catch (err) {
      console.error("Failed to persist interest:", err);
    }
    localStorage.setItem("userInterests", JSON.stringify([selectedInterest]));

    setIsExiting(true);
    setTimeout(() => {
      const item = INTEREST_CARDS.find((i) => i.key === selectedInterest);
      if (item) {
        navigate(item.targetRoute);
      } else {
        navigate("/coding");
      }
    }, 350);
  };

  const handleLogoutConfirm = () => {
    performGlobalLogout();
    toast.info("Signed out successfully.");
    navigate("/login", { replace: true });
  };

  const handleDeleteAccount = async () => {
    const confirmDelete = window.confirm(
      "Are you sure you want to permanently delete your account? This action cannot be undone."
    );
    if (!confirmDelete) return;

    try {
      const token = localStorage.getItem("token");
      const response = await fetch(`${API_BASE}/auth/me`, {
        method: "DELETE",
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      if (response.ok) {
        toast.success("Account deleted successfully.");
        localStorage.removeItem("token");
        navigate("/signup");
      }
    } catch (error) {
      console.error("Error deleting account", error);
    }
  };

  const handlePhotoUploadClick = () => {
    fileInputRef.current.click();
  };

  const handleFileChange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = async () => {
      const base64Image = reader.result;
      const previousAvatar = user?.avatarUrl;
      setUser((prev) => ({ ...prev, avatarUrl: base64Image }));
      setIsDropdownOpen(false);

      try {
        const token = localStorage.getItem("token");
        const response = await fetch(`${API_BASE}/auth/avatar`, {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ avatarUrl: base64Image }),
        });

        if (!response.ok) {
          setUser((prev) => ({ ...prev, avatarUrl: previousAvatar }));
          toast.error("Failed to update profile photo. Image might be too large.");
        } else {
          try {
            const stored = localStorage.getItem("user");
            const u = stored ? JSON.parse(stored) : {};
            u.avatarUrl = base64Image;
            localStorage.setItem("user", JSON.stringify(u));
            localStorage.setItem("mz_avatarUrl", base64Image);
          } catch {}
          window.dispatchEvent(new CustomEvent("user_profile_updated", { detail: { avatarUrl: base64Image } }));
          toast.success("Profile photo updated successfully!");
        }
      } catch (error) {
        console.error("Error updating photo", error);
        setUser((prev) => ({ ...prev, avatarUrl: previousAvatar }));
      }
    };
  };

  const handleRemovePhoto = async () => {
    const previousAvatar = user?.avatarUrl;
    setUser((prev) => ({ ...prev, avatarUrl: null }));
    setIsDropdownOpen(false);

    try {
      const token = localStorage.getItem("token");
      const response = await fetch(`${API_BASE}/auth/avatar`, {
        method: "DELETE",
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      if (!response.ok) {
        setUser((prev) => ({ ...prev, avatarUrl: previousAvatar }));
        toast.error("Failed to remove profile photo.");
      } else {
        try {
          const stored = localStorage.getItem("user");
          if (stored) {
            const u = JSON.parse(stored);
            u.avatarUrl = null;
            localStorage.setItem("user", JSON.stringify(u));
          }
          localStorage.removeItem("mz_avatarUrl");
        } catch {}
        window.dispatchEvent(new CustomEvent("user_profile_updated", { detail: { avatarUrl: null } }));
        toast.info("Profile photo removed.");
      }
    } catch (error) {
      console.error("Error removing photo", error);
      setUser((prev) => ({ ...prev, avatarUrl: previousAvatar }));
    }
  };

  const handlePreferenceChange = async (key, value) => {
    const newPreferences = { ...preferences, [key]: value };
    setPreferences(newPreferences);

    try {
      const token = localStorage.getItem("token");
      await fetch(`${API_BASE}/auth/preferences`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ [key]: value }),
      });
    } catch (err) {
      console.error("Failed to update preferences", err);
    }
  };

  const formattedTodayDate = useMemo(() => {
    try {
      return new Date().toLocaleDateString("en-US", {
        weekday: "short",
        month: "short",
        day: "numeric",
        year: "numeric",
      });
    } catch {
      return "Today";
    }
  }, []);

  const userLevelTier = useMemo(() => {
    const xp = codingStats?.totalXp || 0;
    if (xp >= 1000) return { title: "Lead Architect", tier: "Level 4", badge: "Expert" };
    if (xp >= 500) return { title: "Senior Developer", tier: "Level 3", badge: "Advanced" };
    if (xp >= 200) return { title: "Junior Engineer", tier: "Level 2", badge: "Intermediate" };
    return { title: "Apprentice Developer", tier: "Level 1", badge: "Beginner" };
  }, [codingStats?.totalXp]);

  const activeTrackInfo = useMemo(() => {
    if (Array.isArray(codingStats?.tracks) && codingStats.tracks.length > 0) {
      const ongoing = codingStats.tracks.find((t) => (t.completedLessons || 0) > 0 && (t.completedLessons || 0) < (t.totalLessons || 1));
      if (ongoing) {
        const total = ongoing.totalLessons || 24;
        const done = ongoing.completedLessons || 0;
        const pct = Math.min(100, Math.round((done / total) * 100));
        return {
          id: ongoing.id || "python",
          title: ongoing.title || "Python Core to Advanced DSA",
          category: ongoing.category || "Software Engineering Track",
          totalLessons: total,
          completedLessons: done,
          progressPct: pct,
          currentModule: ongoing.currentModule || "Module 4: Binary Search Trees & Hash Maps",
          nextUp: ongoing.nextUp || "Module 5: Dynamic Programming & Recursion",
          route: ongoing.route || `/coding?tab=learning_path&track=${ongoing.id || "python"}`,
        };
      }
    }
    const activeTrack = (codingStats?.tracks && codingStats.tracks[0]) || null;
    const completedLessons = activeTrack?.completedLessons || 0;
    const totalLessons = activeTrack?.totalLessons || 24;
    const progressPct = totalLessons > 0 ? Math.round((completedLessons / totalLessons) * 100) : 0;
    return {
      id: activeTrack?.id || "python",
      title: activeTrack?.title || "Python Basics & Core",
      category: activeTrack?.subtitle || "Foundations & System Architecture",
      totalLessons,
      completedLessons,
      progressPct,
      currentModule: completedLessons > 0 ? `Module ${completedLessons}: In Progress` : "Module 1: Getting Started",
      nextUp: "Interactive Exercises & Assessment",
      route: `/coding?tab=learning_path&track=${activeTrack?.id || "python"}`,
    };
  }, [codingStats?.tracks, codingStats?.challengesSolvedCount]);

  const combinedActivities = useMemo(() => {
    const list = [];

    // Submissions from coding arena
    if (Array.isArray(recentCodingSubmissions)) {
      recentCodingSubmissions.forEach((sub, i) => {
        const isPass = sub.status === "ACCEPTED" || sub.verdict === "ACCEPTED" || sub.passed === true;
        list.push({
          id: sub._id || sub.submissionId || `sub_${i}`,
          title: sub.challengeTitle || sub.problemTitle || "Algorithmic Challenge",
          category: "DSA Challenge",
          badgeType: "challenge",
          tag: sub.language ? sub.language.toUpperCase() : "ALGO",
          status: isPass ? "PASSED" : "FAILED",
          statusLabel: isPass ? "Accepted" : "Wrong Answer",
          score: sub.passedTests != null && sub.totalTests != null ? `${sub.passedTests}/${sub.totalTests} tests` : (sub.score != null ? `${sub.score}%` : null),
          runtime: sub.runtimeMs ? `${sub.runtimeMs}ms` : null,
          timestamp: sub.createdAt || sub.submittedAt || Date.now(),
          actionUrl: "/coding?tab=challenges",
          actionLabel: "Solve Challenge",
        });
      });
    }

    // Reports from curriculum & proctored sessions
    if (Array.isArray(reportsList)) {
      reportsList.forEach((rep, i) => {
        const isPass = rep.passed || (rep.percentage != null && rep.percentage >= (rep.passingScore || 70)) || rep.status === "PASSED";
        list.push({
          id: rep.reportId || rep.attemptId || rep._id || `rep_${i}`,
          title: rep.subjectTitle || rep.assessmentTitle || rep.title || "Proctored Assessment",
          category: rep.type === "mcq_exam" ? "MCQ Assessment" : (rep.type === "coding_assessment" ? "Coding Assessment" : "Skill Evaluation"),
          badgeType: "assessment",
          tag: rep.type === "mcq_exam" ? "MCQ" : "EXAM",
          status: isPass ? "PASSED" : "FAILED",
          statusLabel: isPass ? "Passed" : "Below Cutoff",
          score: rep.totalScore != null && rep.maxScore != null ? `${rep.totalScore}/${rep.maxScore} marks` : (rep.percentage != null ? `${rep.percentage}%` : null),
          runtime: null,
          timestamp: rep.completedAt || rep.createdAt || Date.now(),
          actionUrl: `/assessment-report/${rep.reportId || rep.attemptId || rep._id}`,
          actionLabel: "View Report",
        });
      });
    }

    // Cert attempts
    if (Array.isArray(certHistory?.attempts)) {
      certHistory.attempts.forEach((att, i) => {
        const isPass = att.status === "PASSED" || (att.percentage != null && att.percentage >= 80);
        list.push({
          id: att.attemptId || att._id || `cert_${i}`,
          title: att.certTitle || "Accredited Certification Exam",
          category: "Official Certification",
          badgeType: "cert",
          tag: "CERT",
          status: isPass ? "PASSED" : "FAILED",
          statusLabel: isPass ? "Certified" : "Below Cutoff",
          score: att.score != null ? `${att.score}/40 marks` : (att.percentage != null ? `${att.percentage}%` : null),
          runtime: null,
          timestamp: att.completedAt || att.createdAt || Date.now(),
          actionUrl: `/assessment-report/${att.attemptId}`,
          actionLabel: "View Report",
        });
      });
    }

    // Deduplicate by ID and sort newest first
    const seen = new Set();
    const result = [];
    for (const item of list) {
      if (!seen.has(item.id)) {
        seen.add(item.id);
        result.push(item);
      }
    }

    result.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
    return result.slice(0, 6);
  }, [recentCodingSubmissions, reportsList, certHistory?.attempts]);

  const formatActivityTime = (timestamp) => {
    if (!timestamp) return "Recent";
    try {
      const d = new Date(timestamp);
      const now = new Date();
      const diffSec = Math.floor((now - d) / 1000);
      if (diffSec < 60) return "Just now";
      if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
      if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
      if (diffSec < 172800) return "Yesterday";
      return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
    } catch {
      return "Recent";
    }
  };

  const selectedItem = INTEREST_CARDS.find((i) => i.key === selectedInterest);
  const displayName =
    user?.fullName ||
    user?.firstName ||
    user?.name ||
    user?.username ||
    localStorage.getItem("userName") ||
    (user?.email ? user.email.split("@")[0] : "Learner");

  return (
    <div
      key={location.key}
      className={`mz-home-layout ${isExiting ? "mz-page-exit" : "mz-page-enter"}`}
    >
      {/* ================= LEFT SIDEBAR (STICKY, LOGOUT ALWAYS ON SCREEN) ================= */}
      <aside className="mz-sidebar">
        {/* Brand Logo Header */}
        <div className="mz-sidebar-brand" onClick={() => navigate("/home")} title="Mastery Zone Home">
          <img src={logoIcon} alt="Mastery Zone Logo" className="mz-sidebar-brand-icon" />
          <span className="mz-sidebar-brand-text">Mastery Zone</span>
        </div>

        {/* Sidebar Nav Items */}
        <nav className="mz-sidebar-nav">
          {/* 1. Dashboard */}
          <button
            type="button"
            className={`mz-sidebar-item ${activeNavTab === "home" ? "active" : ""}`}
            onClick={() => {
              navigate("/home");
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
            title="Dashboard"
            data-testid="sidebar-nav-dashboard"
          >
            <LuHouse className="mz-sidebar-item-icon" />
            <span className="mz-sidebar-item-label">Dashboard</span>
          </button>

          {/* 2. Coding */}
          <button
            type="button"
            className={`mz-sidebar-item ${currentPath === "/coding" ? "active" : ""}`}
            onClick={() => {
              navigate("/coding");
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
            title="Coding"
            data-testid="sidebar-nav-coding"
          >
            <LuCodeXml className="mz-sidebar-item-icon" />
            <span className="mz-sidebar-item-label">Coding</span>
          </button>

          {/* 2. Practice & DSA */}
          <button
            type="button"
            className="mz-sidebar-item"
            onClick={() => {
              navigate("/coding?tab=challenges", { state: { tab: "challenges" } });
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
            title="Practice & DSA"
            data-testid="sidebar-nav-practice"
          >
            <LuCodeXml className="mz-sidebar-item-icon" />
            <span className="mz-sidebar-item-label">Practice & DSA</span>
          </button>

          {/* 3. Learn & Path */}
          <button
            type="button"
            className="mz-sidebar-item"
            onClick={() => {
              navigate("/coding?tab=learning_path", { state: { tab: "learning_path" } });
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
            title="Learn & Path"
            data-testid="sidebar-nav-learn"
          >
            <LuBookOpen className="mz-sidebar-item-icon" />
            <span className="mz-sidebar-item-label">Learn & Path</span>
          </button>

          {/* 4. Software Projects */}
          <button
            type="button"
            className="mz-sidebar-item"
            onClick={() => {
              navigate("/coding?tab=projects", { state: { tab: "projects" } });
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
            title="Projects"
            data-testid="sidebar-nav-projects"
          >
            <LuFolderGit2 className="mz-sidebar-item-icon" />
            <span className="mz-sidebar-item-label">Projects</span>
          </button>

          {/* 5. Live Study Platform */}
          <button
            type="button"
            className="mz-sidebar-item"
            onClick={() => {
              navigate("/live");
            }}
            title="Live Study Groups"
            data-testid="sidebar-nav-live"
          >
            <LuVideo className="mz-sidebar-item-icon" />
            <span className="mz-sidebar-item-label">Live Study</span>
          </button>

          {/* 3. Reports */}
          <button
            type="button"
            className={`mz-sidebar-item ${activeNavTab === "reports" ? "active" : ""}`}
            onClick={() => {
              markNavTabViewed("reports", reportsList.length);
              navigate("/reports");
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
            title="Reports"
          >
            <LuFileText className="mz-sidebar-item-icon" />
            <span className="mz-sidebar-item-label">Reports</span>
            {navUnreadCounts.reports > 0 && activeNavTab !== "reports" && (
              <span className="mz-sidebar-badge-unread" data-testid="sidebar-unread-reports">
                {navUnreadCounts.reports}
              </span>
            )}
          </button>

          {/* 4. Recordings */}
          <button
            type="button"
            className={`mz-sidebar-item ${activeNavTab === "recordings" ? "active" : ""}`}
            onClick={() => {
              markNavTabViewed("recordings", recordingsList.length);
              navigate("/recordings");
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
            title="Recordings"
            data-testid="sidebar-nav-recordings"
          >
            <LuVideo className="mz-sidebar-item-icon" />
            <span className="mz-sidebar-item-label">Recordings</span>
            {navUnreadCounts.recordings > 0 && activeNavTab !== "recordings" && (
              <span className="mz-sidebar-badge-unread" data-testid="sidebar-unread-recordings">
                {navUnreadCounts.recordings}
              </span>
            )}
          </button>

          {/* 5. Certificates */}
          <button
            type="button"
            className={`mz-sidebar-item ${activeNavTab === "certifications" ? "active" : ""}`}
            onClick={() => {
              markNavTabViewed("certifications", certHistory.certificates?.length || 0);
              navigate("/certificates");
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
            title="Certificates"
            data-testid="sidebar-nav-certifications"
          >
            <LuAward className="mz-sidebar-item-icon" />
            <span className="mz-sidebar-item-label">Certificates</span>
            {navUnreadCounts.certifications > 0 && activeNavTab !== "certifications" && (
              <span className="mz-sidebar-badge-unread" data-testid="sidebar-unread-certifications">
                {navUnreadCounts.certifications}
              </span>
            )}
          </button>

          {/* 6. Progress */}
          <button
            type="button"
            className="mz-sidebar-item"
            onClick={() => navigate("/progress")}
            title="Progress"
          >
            <LuChartColumn className="mz-sidebar-item-icon" />
            <span className="mz-sidebar-item-label">Progress</span>
          </button>

          {/* 7. Profile */}
          <button
            type="button"
            className="mz-sidebar-item"
            onClick={() => navigate("/profile")}
            title="Profile"
          >
            <LuUser className="mz-sidebar-item-icon" />
            <span className="mz-sidebar-item-label">Profile</span>
          </button>

          {/* 8. Help & Support */}
          <button
            type="button"
            className="mz-sidebar-item"
            onClick={() => navigate("/help")}
            title="Help & Support Center"
          >
            <LuLifeBuoy className="mz-sidebar-item-icon" />
            <span className="mz-sidebar-item-label">Help & Support</span>
          </button>

          {/* 9. Settings */}
          <button
            type="button"
            className={`mz-sidebar-item ${activeNavTab === "settings" ? "active" : ""}`}
            onClick={() => navigate("/settings")}
            title="Settings"
          >
            <LuSettings className="mz-sidebar-item-icon" />
            <span className="mz-sidebar-item-label">Settings</span>
          </button>

          {/* 9. Log Out */}
          <button
            type="button"
            className="mz-sidebar-item mz-sidebar-logout"
            onClick={() => setIsLogoutModalOpen(true)}
            title="Log Out"
          >
            <LuLogOut className="mz-sidebar-item-icon" />
            <span className="mz-sidebar-item-label">Log Out</span>
          </button>
        </nav>
      </aside>

      {/* ================= MAIN CONTAINER ================= */}
      <div className="mz-main-wrapper">
        {/* Top Navbar */}
        <header className="mz-topbar">
          {/* Real-time search bar */}
          <div className="mz-search-bar-wrap" ref={searchContainerRef}>
            <LuSearch className="mz-search-bar-icon" size={17} />
            <input
              ref={searchInputRef}
              type="text"
              className="mz-search-bar-input"
              placeholder="Search tracks, DSA challenges, projects, recordings..."
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setShowSearchDropdown(true);
                setActiveSearchIndex(-1);
              }}
              onFocus={() => {
                if (searchQuery.trim()) setShowSearchDropdown(true);
              }}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  setShowSearchDropdown(false);
                  return;
                }
                const all = homeSearchResults.allItems || [];
                if (!showSearchDropdown || all.length === 0) return;

                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setActiveSearchIndex((prev) => (prev < all.length - 1 ? prev + 1 : 0));
                } else if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setActiveSearchIndex((prev) => (prev > 0 ? prev - 1 : all.length - 1));
                } else if (e.key === "Enter" && activeSearchIndex >= 0 && activeSearchIndex < all.length) {
                  e.preventDefault();
                  const selected = all[activeSearchIndex];
                  setShowSearchDropdown(false);
                  if (selected.resultType === "track") {
                    if (selected.route) navigate(selected.route);
                  } else if (selected.resultType === "challenge") {
                    navigate(selected.route || "/coding?tab=challenges");
                  } else if (selected.resultType === "project") {
                    navigate(`/project/${selected.id}`);
                  } else if (selected.resultType === "recording") {
                    navigate("/recordings");
                    setActivePlayingRecording(selected);
                  } else if (selected.resultType === "page") {
                    if (selected.route) navigate(selected.route);
                  }
                }
              }}
              aria-label="Universal search"
            />

            <div className="mz-search-input-actions">
              {searchQuery ? (
                <>
                  <span className="mz-search-count-pill">
                    {totalHomeResults} {totalHomeResults === 1 ? "result" : "results"}
                  </span>
                  <button
                    type="button"
                    className="mz-search-clear-btn"
                    onClick={() => {
                      setSearchQuery("");
                      setShowSearchDropdown(false);
                      setActiveSearchIndex(-1);
                      searchInputRef.current?.focus();
                    }}
                    title="Clear search"
                  >
                    <LuX size={13} />
                  </button>
                </>
              ) : (
                <span
                  className="mz-search-shortcut-pill"
                  onClick={() => {
                    setShowSearchDropdown(false);
                    setIsSpotlightOpen(true);
                  }}
                  title={`Open Spotlight Search (${searchShortcutLabel})`}
                >
                  {searchShortcutLabel}
                </span>
              )}
            </div>

            {!isSpotlightOpen && showSearchDropdown && searchQuery.trim().length > 0 && (
              <div className="mz-global-search-dropdown">
                <div className="mz-global-search-header">
                  <span>Results for &ldquo;{searchQuery.trim()}&rdquo;</span>
                  <span className="mz-global-search-esc">
                    <kbd>ESC</kbd> to dismiss
                  </span>
                </div>

                {totalHomeResults === 0 ? (
                  <div className="mz-global-search-empty">
                    <p>No results found for &ldquo;{searchQuery}&rdquo;</p>
                    <small>Try searching for Python, Subarray Sum, Docker, Fast API, Trees, or Recordings</small>
                  </div>
                ) : (
                  <>
                    {/* 1. Learning Tracks & Skills */}
                    {homeSearchResults.interests.length > 0 && (
                      <div className="mz-global-search-group">
                        <div className="mz-global-search-group-title">
                          Tracks & Skills ({homeSearchResults.interests.length})
                        </div>
                        {homeSearchResults.interests.map((card) => {
                          const itemIdx = (homeSearchResults.allItems || []).findIndex(
                            (x) => x.id === card.id && x.resultType === "track"
                          );
                          const isSelected = itemIdx === activeSearchIndex;
                          return (
                            <div
                              key={card.id}
                              className={`mz-global-search-item ${isSelected ? "active" : ""}`}
                              onClick={() => {
                                setShowSearchDropdown(false);
                                if (card.route) navigate(card.route);
                              }}
                            >
                              <span className="mz-global-search-item-icon mz-icon-track">
                                <LuBookOpen size={16} />
                              </span>
                              <div className="mz-global-search-item-content">
                                <div className="mz-global-search-item-title">
                                  {highlightMatch(card.title, searchQuery)}
                                </div>
                                <div className="mz-global-search-item-sub">
                                  {(card.tags || []).slice(0, 3).join(" • ")}
                                </div>
                              </div>
                              <span className="mz-global-search-item-action">
                                Go to Track <LuArrowRight size={12} />
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* 2. DSA Algorithmic Challenges */}
                    {homeSearchResults.challenges.length > 0 && (
                      <div className="mz-global-search-group">
                        <div className="mz-global-search-group-title">
                          DSA Challenges ({homeSearchResults.challenges.length})
                        </div>
                        {homeSearchResults.challenges.map((ch) => {
                          const itemIdx = (homeSearchResults.allItems || []).findIndex(
                            (x) => x.id === ch.id && x.resultType === "challenge"
                          );
                          const isSelected = itemIdx === activeSearchIndex;
                          return (
                            <div
                              key={ch.id}
                              className={`mz-global-search-item ${isSelected ? "active" : ""}`}
                              onClick={() => {
                                setShowSearchDropdown(false);
                                navigate(ch.route || "/coding?tab=challenges");
                              }}
                            >
                              <span className="mz-global-search-item-icon mz-icon-challenge">
                                <LuCodeXml size={16} />
                              </span>
                              <div className="mz-global-search-item-content">
                                <div className="mz-global-search-item-title">
                                  {highlightMatch(ch.title, searchQuery)}
                                </div>
                                <div className="mz-global-search-item-sub">
                                  {ch.topic} • {ch.difficulty || "Algorithmic"}
                                </div>
                              </div>
                              <span className="mz-global-search-item-action">
                                Solve Challenge <LuArrowRight size={12} />
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* 3. Software Engineering Projects */}
                    {homeSearchResults.projects.length > 0 && (
                      <div className="mz-global-search-group">
                        <div className="mz-global-search-group-title">
                          Production Projects ({homeSearchResults.projects.length})
                        </div>
                        {homeSearchResults.projects.map((proj) => {
                          const itemIdx = (homeSearchResults.allItems || []).findIndex(
                            (x) => x.id === proj.id && x.resultType === "project"
                          );
                          const isSelected = itemIdx === activeSearchIndex;
                          return (
                            <div
                              key={proj.id}
                              className={`mz-global-search-item ${isSelected ? "active" : ""}`}
                              onClick={() => {
                                setShowSearchDropdown(false);
                                navigate(`/project/${proj.id}`);
                              }}
                            >
                              <span className="mz-global-search-item-icon mz-icon-project">
                                <LuFolderGit2 size={16} />
                              </span>
                              <div className="mz-global-search-item-content">
                                <div className="mz-global-search-item-title">
                                  {highlightMatch(proj.title, searchQuery)}
                                </div>
                                <div className="mz-global-search-item-sub">
                                  {proj.domain || "Software Project"}
                                </div>
                              </div>
                              <span className="mz-global-search-item-action">
                                Open Project <LuArrowRight size={12} />
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* 4. Cloud Recordings */}
                    {homeSearchResults.recordings.length > 0 && (
                      <div className="mz-global-search-group">
                        <div className="mz-global-search-group-title">
                          Recordings ({homeSearchResults.recordings.length})
                        </div>
                        {homeSearchResults.recordings.map((rec) => {
                          const itemIdx = (homeSearchResults.allItems || []).findIndex(
                            (x) => x.id === rec.id && x.resultType === "recording"
                          );
                          const isSelected = itemIdx === activeSearchIndex;
                          return (
                            <div
                              key={rec.id}
                              className={`mz-global-search-item ${isSelected ? "active" : ""}`}
                              onClick={() => {
                                setShowSearchDropdown(false);
                                navigate("/recordings");
                                setActivePlayingRecording(rec);
                              }}
                            >
                              <span className="mz-global-search-item-icon mz-icon-recording">
                                <LuVideo size={16} />
                              </span>
                              <div className="mz-global-search-item-content">
                                <div className="mz-global-search-item-title">
                                  {highlightMatch(rec.title, searchQuery)}
                                </div>
                                <div className="mz-global-search-item-sub">
                                  Host: {rec.hostName || "Host"}
                                </div>
                              </div>
                              <span className="mz-global-search-item-action">
                                Watch <LuPlay size={11} />
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* 5. Core Platform Pages */}
                    {homeSearchResults.pages.length > 0 && (
                      <div className="mz-global-search-group">
                        <div className="mz-global-search-group-title">
                          Platform Navigation ({homeSearchResults.pages.length})
                        </div>
                        {homeSearchResults.pages.map((p) => {
                          const itemIdx = (homeSearchResults.allItems || []).findIndex(
                            (x) => x.id === p.id && x.resultType === "page"
                          );
                          const isSelected = itemIdx === activeSearchIndex;
                          return (
                            <div
                              key={p.id}
                              className={`mz-global-search-item ${isSelected ? "active" : ""}`}
                              onClick={() => {
                                setShowSearchDropdown(false);
                                if (p.route) navigate(p.route);
                              }}
                            >
                              <span className="mz-global-search-item-icon mz-icon-cert">
                                <LuSparkles size={16} />
                              </span>
                              <div className="mz-global-search-item-content">
                                <div className="mz-global-search-item-title">
                                  {highlightMatch(p.title, searchQuery)}
                                </div>
                                <div className="mz-global-search-item-sub">{p.sub}</div>
                              </div>
                              <span className="mz-global-search-item-action">
                                Go to Page <LuArrowRight size={12} />
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
          </div>

          <SpotlightSearchModal
            isOpen={isSpotlightOpen}
            onClose={() => {
              setIsSpotlightOpen(false);
              setActiveSearchIndex(-1);
            }}
            searchQuery={searchQuery}
            onSearchChange={(val) => {
              setSearchQuery(val);
              setActiveSearchIndex(-1);
            }}
            onClear={() => {
              setSearchQuery("");
              setActiveSearchIndex(-1);
            }}
            placeholder="Search tracks, DSA challenges, projects, recordings..."
            resultCount={totalHomeResults}
            ariaLabel="Universal Spotlight Search"
            onKeyDown={(e) => {
              const all = homeSearchResults.allItems || [];
              if (!searchQuery.trim() || all.length === 0) return;

              if (e.key === "ArrowDown") {
                e.preventDefault();
                setActiveSearchIndex((prev) => (prev < all.length - 1 ? prev + 1 : 0));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setActiveSearchIndex((prev) => (prev > 0 ? prev - 1 : all.length - 1));
              } else if (e.key === "Enter" && activeSearchIndex >= 0 && activeSearchIndex < all.length) {
                e.preventDefault();
                const selected = all[activeSearchIndex];
                setIsSpotlightOpen(false);
                setShowSearchDropdown(false);
                if (selected.resultType === "track") {
                  if (selected.route) navigate(selected.route);
                } else if (selected.resultType === "challenge") {
                  navigate(selected.route || "/coding?tab=challenges");
                } else if (selected.resultType === "project") {
                  navigate(`/project/${selected.id}`);
                } else if (selected.resultType === "recording") {
                  navigate("/recordings");
                  setActivePlayingRecording(selected);
                } else if (selected.resultType === "page") {
                  if (selected.route) navigate(selected.route);
                }
              }
            }}
            renderResults={() => (
              <div className="mz-global-search-dropdown">
                <div className="mz-global-search-header">
                  <span>Results for &ldquo;{searchQuery.trim()}&rdquo;</span>
                  <span className="mz-global-search-esc">
                    <kbd>ESC</kbd> to dismiss
                  </span>
                </div>

                {totalHomeResults === 0 ? (
                  <div className="mz-global-search-empty">
                    <p>No results found for &ldquo;{searchQuery}&rdquo;</p>
                    <small>Try searching for Python, Subarray Sum, Docker, Fast API, Trees, or Recordings</small>
                  </div>
                ) : (
                  <>
                    {homeSearchResults.interests.length > 0 && (
                      <div className="mz-global-search-group">
                        <div className="mz-global-search-group-title">
                          Tracks & Skills ({homeSearchResults.interests.length})
                        </div>
                        {homeSearchResults.interests.map((card) => {
                          const itemIdx = (homeSearchResults.allItems || []).findIndex(
                            (x) => x.id === card.id && x.resultType === "track"
                          );
                          const isSelected = itemIdx === activeSearchIndex;
                          return (
                            <div
                              key={card.id}
                              className={`mz-global-search-item ${isSelected ? "active" : ""}`}
                              onClick={() => {
                                setIsSpotlightOpen(false);
                                setShowSearchDropdown(false);
                                if (card.route) navigate(card.route);
                              }}
                            >
                              <span className="mz-global-search-item-icon mz-icon-track">
                                <LuBookOpen size={16} />
                              </span>
                              <div className="mz-global-search-item-content">
                                <div className="mz-global-search-item-title">
                                  {highlightMatch(card.title, searchQuery)}
                                </div>
                                <div className="mz-global-search-item-sub">
                                  {(card.tags || []).slice(0, 3).join(" • ")}
                                </div>
                              </div>
                              <span className="mz-global-search-item-action">
                                Go to Track <LuArrowRight size={12} />
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {homeSearchResults.challenges.length > 0 && (
                      <div className="mz-global-search-group">
                        <div className="mz-global-search-group-title">
                          DSA Challenges ({homeSearchResults.challenges.length})
                        </div>
                        {homeSearchResults.challenges.map((ch) => {
                          const itemIdx = (homeSearchResults.allItems || []).findIndex(
                            (x) => x.id === ch.id && x.resultType === "challenge"
                          );
                          const isSelected = itemIdx === activeSearchIndex;
                          return (
                            <div
                              key={ch.id}
                              className={`mz-global-search-item ${isSelected ? "active" : ""}`}
                              onClick={() => {
                                setIsSpotlightOpen(false);
                                setShowSearchDropdown(false);
                                navigate(ch.route || "/coding?tab=challenges");
                              }}
                            >
                              <span className="mz-global-search-item-icon mz-icon-challenge">
                                <LuCodeXml size={16} />
                              </span>
                              <div className="mz-global-search-item-content">
                                <div className="mz-global-search-item-title">
                                  {highlightMatch(ch.title, searchQuery)}
                                </div>
                                <div className="mz-global-search-item-sub">
                                  {ch.topic} • {ch.difficulty || "Algorithmic"}
                                </div>
                              </div>
                              <span className="mz-global-search-item-action">
                                Solve Challenge <LuArrowRight size={12} />
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {homeSearchResults.projects.length > 0 && (
                      <div className="mz-global-search-group">
                        <div className="mz-global-search-group-title">
                          Production Projects ({homeSearchResults.projects.length})
                        </div>
                        {homeSearchResults.projects.map((proj) => {
                          const itemIdx = (homeSearchResults.allItems || []).findIndex(
                            (x) => x.id === proj.id && x.resultType === "project"
                          );
                          const isSelected = itemIdx === activeSearchIndex;
                          return (
                            <div
                              key={proj.id}
                              className={`mz-global-search-item ${isSelected ? "active" : ""}`}
                              onClick={() => {
                                setIsSpotlightOpen(false);
                                setShowSearchDropdown(false);
                                navigate(`/project/${proj.id}`);
                              }}
                            >
                              <span className="mz-global-search-item-icon mz-icon-project">
                                <LuFolderGit2 size={16} />
                              </span>
                              <div className="mz-global-search-item-content">
                                <div className="mz-global-search-item-title">
                                  {highlightMatch(proj.title, searchQuery)}
                                </div>
                                <div className="mz-global-search-item-sub">
                                  {proj.domain || "Software Project"}
                                </div>
                              </div>
                              <span className="mz-global-search-item-action">
                                Open Project <LuArrowRight size={12} />
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {homeSearchResults.recordings.length > 0 && (
                      <div className="mz-global-search-group">
                        <div className="mz-global-search-group-title">
                          Recordings ({homeSearchResults.recordings.length})
                        </div>
                        {homeSearchResults.recordings.map((rec) => {
                          const itemIdx = (homeSearchResults.allItems || []).findIndex(
                            (x) => x.id === rec.id && x.resultType === "recording"
                          );
                          const isSelected = itemIdx === activeSearchIndex;
                          return (
                            <div
                              key={rec.id}
                              className={`mz-global-search-item ${isSelected ? "active" : ""}`}
                              onClick={() => {
                                setIsSpotlightOpen(false);
                                setShowSearchDropdown(false);
                                navigate("/recordings");
                                setActivePlayingRecording(rec);
                              }}
                            >
                              <span className="mz-global-search-item-icon mz-icon-recording">
                                <LuVideo size={16} />
                              </span>
                              <div className="mz-global-search-item-content">
                                <div className="mz-global-search-item-title">
                                  {highlightMatch(rec.title, searchQuery)}
                                </div>
                                <div className="mz-global-search-item-sub">
                                  Host: {rec.hostName || "Host"}
                                </div>
                              </div>
                              <span className="mz-global-search-item-action">
                                Watch <LuPlay size={11} />
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {homeSearchResults.pages.length > 0 && (
                      <div className="mz-global-search-group">
                        <div className="mz-global-search-group-title">
                          Platform Navigation ({homeSearchResults.pages.length})
                        </div>
                        {homeSearchResults.pages.map((p) => {
                          const itemIdx = (homeSearchResults.allItems || []).findIndex(
                            (x) => x.id === p.id && x.resultType === "page"
                          );
                          const isSelected = itemIdx === activeSearchIndex;
                          return (
                            <div
                              key={p.id}
                              className={`mz-global-search-item ${isSelected ? "active" : ""}`}
                              onClick={() => {
                                setIsSpotlightOpen(false);
                                setShowSearchDropdown(false);
                                if (p.route) navigate(p.route);
                              }}
                            >
                              <span className="mz-global-search-item-icon mz-icon-cert">
                                <LuSparkles size={16} />
                              </span>
                              <div className="mz-global-search-item-content">
                                <div className="mz-global-search-item-title">
                                  {highlightMatch(p.title, searchQuery)}
                                </div>
                                <div className="mz-global-search-item-sub">{p.sub}</div>
                              </div>
                              <span className="mz-global-search-item-action">
                                Go to Page <LuArrowRight size={12} />
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
          />

          <div className="mz-topbar-right">
            {/* Quick Log Activity Button */}
            <button
              type="button"
              className="mz-btn-quick-log"
              onClick={() => {
                setIsLogConfirmed(false);
                setIsLogActivityModalOpen(true);
              }}
              title="Log completed study hours or lesson"
              data-testid="home-btn-log-activity"
            >
              <LuPlus size={15} />
              <span>Log Activity</span>
            </button>

            {/* Theme Toggle (Light / Dark / System) */}
            <ThemeToggle />

            {/* Real-Time Notification Bell */}
            <NotificationBell />

            {/* Profile Dropdown Widget with Shimmer Loader */}
            <div className="mz-profile-widget" ref={dropdownRef}>
              {isLoadingUser ? (
                <div className="mz-profile-btn mz-profile-loading" aria-label="Loading profile...">
                  <div className="mz-profile-avatar-circle mz-skeleton-shimmer" />
                  <div className="mz-skeleton-text-pill mz-skeleton-shimmer" />
                </div>
              ) : (
                <button
                  type="button"
                  className="mz-profile-btn"
                  onClick={() => setIsDropdownOpen(!isDropdownOpen)}
                  aria-label="User profile menu"
                >
                  <div className="mz-profile-avatar-circle">
                    {user?.avatarUrl ? (
                      <img src={user.avatarUrl} alt="Avatar" className="mz-profile-avatar-img" />
                    ) : (
                      <span className="mz-profile-avatar-fallback">
                        <LuUser size={16} />
                      </span>
                    )}
                  </div>
                  <span className="mz-profile-name">{displayName}</span>
                  <LuChevronDown
                    size={14}
                    className={`mz-chevron ${isDropdownOpen ? "open" : ""}`}
                  />
                </button>
              )}

              <UserProfileDropdown
                isOpen={isDropdownOpen}
                onClose={() => setIsDropdownOpen(false)}
                user={user}
                certCount={certHistory.certificates?.length || 0}
                onCertificatesClick={() => navigate("/certificates")}
                onOpenSettings={() => setIsSettingsModalOpen(true)}
                onLogout={() => setIsLogoutModalOpen(true)}
              />
            </div>
            <input
              type="file"
              accept="image/*"
              ref={fileInputRef}
              style={{ display: "none" }}
              onChange={handleFileChange}
            />
          </div>
        </header>

        {/* Scrollable Main Area */}
        <main className="mz-content-area">
          {activeNavTab === "reports" ? (
            <div className="mz-reports-page-wrapper">
              <div className="mz-reports-top-banner">
                <div className="mz-reports-top-info">
                  <div className="mz-reports-badge-pill">
                    <LuShieldCheck size={14} /> Official Verified Records
                  </div>
                  <h1 className="mz-reports-main-heading">
                    Assessment <span className="mz-hero-gradient-text">Reports</span>
                  </h1>
                  <p className="mz-reports-sub-heading">
                    Every submitted assessment is permanently recorded here with compiler results, accuracy, test outcomes, and proctoring logs.
                  </p>
                </div>

                <div className="mz-reports-header-stats">
                  <div className="mz-rep-stat-box">
                    <span className="mz-rep-stat-val">{reportsList.length}</span>
                    <span className="mz-rep-stat-lbl">Total Attempts</span>
                  </div>
                  <div className="mz-rep-stat-box mz-stat-passed passed">
                    <span className="mz-rep-stat-val">
                      {reportsList.filter((r) => (r.passed !== undefined ? Boolean(r.passed) : r.score >= 80)).length}
                    </span>
                    <span className="mz-rep-stat-lbl">Passed (≥80%)</span>
                  </div>
                </div>
              </div>

              {/* Filter Tabs & Discipline Selectors */}
              <div className="mz-reports-toolbar">
                <div style={{ display: "flex", flexDirection: "column", gap: "12px", width: "100%" }}>
                  {/* Row 1: Subject Filter Pills */}
                  <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                    <span style={{ fontSize: "12px", fontWeight: 700, color: "var(--mz-text-muted)", textTransform: "uppercase", letterSpacing: "0.5px", marginRight: "4px" }}>
                      Category:
                    </span>
                    {[
                      { id: "ALL", label: "All Engineering" },
                      { id: "coding", label: "DSA & Algorithms" },
                      { id: "proctored", label: "Proctored Certifications" },
                      { id: "project", label: "Software Projects" },
                    ].map((s) => {
                      const count = s.id === "ALL" 
                        ? reportsList.length 
                        : s.id === "proctored"
                        ? reportsList.filter((r) => String(r.sessionId || "").startsWith("mz_proc_") || String(r.sessionId || "").startsWith("cert_") || String(r.type || "").toLowerCase().includes("proctor") || String(r.type || "").toLowerCase().includes("cert")).length
                        : s.id === "project"
                        ? reportsList.filter((r) => String(r.sessionId || "").startsWith("proj_") || String(r.type || "").toLowerCase().includes("project")).length
                        : reportsList.filter((r) => (r.subjectKey || "coding").toLowerCase() === "coding" || !String(r.sessionId || "").startsWith("proj_")).length;
                      return (
                        <button
                          key={s.id}
                          type="button"
                          className={`mz-filter-pill ${reportSubjectFilter === s.id ? "active" : ""}`}
                          onClick={() => setReportSubjectFilter(s.id)}
                        >
                          {s.label} ({count})
                        </button>
                      );
                    })}
                  </div>

                  {/* Row 2: Status & Type Filters */}
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "10px" }}>
                    <div className="mz-reports-filter-pills">
                      <button
                        type="button"
                        className={`mz-filter-pill ${reportFilter === "ALL" ? "active" : ""}`}
                        onClick={() => setReportFilter("ALL")}
                      >
                        All Results ({reportsList.length})
                      </button>
                      <button
                        type="button"
                        className={`mz-filter-pill ${reportFilter === "PASSED" ? "active" : ""}`}
                        onClick={() => setReportFilter("PASSED")}
                      >
                        Passed ({reportsList.filter((r) => (r.passed !== undefined ? Boolean(r.passed) : r.score >= 80)).length})
                      </button>
                      <button
                        type="button"
                        className={`mz-filter-pill ${reportFilter === "FAILED" ? "active" : ""}`}
                        onClick={() => setReportFilter("FAILED")}
                      >
                        Needs Improvement ({reportsList.filter((r) => !(r.passed !== undefined ? Boolean(r.passed) : r.score >= 80)).length})
                      </button>
                    </div>

                    <div style={{ display: "flex", gap: "8px" }}>
                      <button
                        type="button"
                        className={`mz-filter-pill ${reportTypeFilter === "ALL" ? "active" : ""}`}
                        onClick={() => setReportTypeFilter("ALL")}
                      >
                        All Types
                      </button>
                      <button
                        type="button"
                        className={`mz-filter-pill ${reportTypeFilter === "certification_exam" ? "active" : ""}`}
                        onClick={() => setReportTypeFilter("certification_exam")}
                      >
                        Certifications
                      </button>
                      <button
                        type="button"
                        className={`mz-filter-pill ${reportTypeFilter === "mcq_exam" ? "active" : ""}`}
                        onClick={() => setReportTypeFilter("mcq_exam")}
                      >
                        10-MCQ Exam
                      </button>
                      <button
                        type="button"
                        className={`mz-filter-pill ${reportTypeFilter === "coding_assessment" ? "active" : ""}`}
                        onClick={() => setReportTypeFilter("coding_assessment")}
                      >
                        Practical Code
                      </button>
                      <button
                        type="button"
                        className={`mz-filter-pill ${reportTypeFilter === "project_assessment" ? "active" : ""}`}
                        onClick={() => setReportTypeFilter("project_assessment")}
                      >
                        Projects
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Reports Grid */}
              {isLoadingReports && reportsList.length === 0 ? (
                <div className="mz-reports-loading-box">
                  <div className="mz-reports-spinner" />
                  <p>Loading candidate reports...</p>
                </div>
              ) : reportsList.length === 0 ? (
                <div className="mz-reports-empty-box">
                  <div className="mz-rep-empty-icon-wrap">
                    <LuFileText size={44} />
                  </div>
                  <h3>No Assessment Reports Saved Yet</h3>
                  <p>
                    Once you complete a course assessment or practical examination,
                    your score breakdown, test outcomes, and submission history will appear here.
                  </p>
                  <button
                    type="button"
                    className="mz-rep-explore-btn"
                    onClick={() => navigate("/coding")}
                  >
                    <span>Go to Courses & Assessments</span>
                    <LuArrowRight size={16} />
                  </button>
                </div>
              ) : (
                <div className="mz-reports-card-grid">
                  {reportsList
                    .filter((rep) => {
                      const isPassScore = rep.passed !== undefined ? Boolean(rep.passed) : (rep.score !== undefined && rep.score >= 80);
                      if (reportFilter === "PASSED" && !isPassScore) return false;
                      if (reportFilter === "FAILED" && isPassScore) return false;
                      if (reportSubjectFilter === "proctored") {
                        const isProc = String(rep.sessionId || "").startsWith("mz_proc_") || String(rep.sessionId || "").startsWith("cert_") || String(rep.type || "").toLowerCase().includes("proctor") || String(rep.type || "").toLowerCase().includes("cert");
                        if (!isProc) return false;
                      } else if (reportSubjectFilter !== "ALL" && (rep.subjectKey || "coding").toLowerCase() !== reportSubjectFilter.toLowerCase()) {
                        return false;
                      }
                      if (reportTypeFilter !== "ALL") {
                        const rType = (rep.type || "").toLowerCase();
                        const isCertAttempt = rType.includes("cert") || String(rep.sessionId || "").startsWith("cert_att_");
                        const isMcqAttempt = !isCertAttempt && (rType.includes("mcq") || (rType.includes("exam") && !rType.includes("cert")) || String(rep.sessionId || "").startsWith("attempt_"));
                        const isProjectAttempt = rType.includes("project") || String(rep.sessionId || "").startsWith("proj_sub_");
                        if (reportTypeFilter === "certification_exam" && !isCertAttempt) return false;
                        if (reportTypeFilter === "mcq_exam" && !isMcqAttempt) return false;
                        if (reportTypeFilter === "project_assessment" && !isProjectAttempt) return false;
                        if (reportTypeFilter === "coding_assessment" && (isMcqAttempt || isProjectAttempt || isCertAttempt)) return false;
                      }
                      return true;
                    })
                    .map((rep, idx) => {
                      const repSt = String(rep.status || rep.finalVerdict || "").toUpperCase().trim();
                      const isTerm = Boolean(rep.terminated) || repSt === "TERMINATED";
                      const isExpFail = repSt === "FAILED" || repSt === "WRONG_ANSWER" || repSt === "NOT_QUALIFIED";
                      const isExpPass = repSt === "PASSED" || repSt === "ACCEPTED" || repSt === "QUALIFIED";
                      const isPass = isTerm || isExpFail ? false : isExpPass ? true : (rep.passed !== undefined ? Boolean(rep.passed) : rep.score >= 80);
                      const subj = (rep.subjectKey || "coding").toLowerCase();
                      const isMcq = rep.type === "mcq_exam" || String(rep.sessionId || "").startsWith("attempt_");
                      const isProject = rep.type === "project_assessment" || String(rep.sessionId || "").startsWith("proj_sub_");

                      return (
                        <div key={rep.sessionId || idx} className="mz-saved-report-card">
                          <div className="mz-rep-card-header">
                            <div className="mz-rep-card-tags">
                              <span
                                style={{
                                  fontSize: "11px",
                                  fontWeight: 700,
                                  textTransform: "uppercase",
                                  padding: "3px 8px",
                                  borderRadius: "6px",
                                  background:
                                    subj === "language"
                                      ? "rgba(16, 185, 129, 0.15)"
                                      : subj === "driving"
                                      ? "rgba(245, 158, 11, 0.15)"
                                      : subj === "fitness"
                                      ? "rgba(168, 85, 247, 0.15)"
                                      : "rgba(59, 130, 246, 0.15)",
                                  color:
                                    subj === "language"
                                      ? "#34d399"
                                      : subj === "driving"
                                      ? "#fbbf24"
                                      : subj === "fitness"
                                      ? "#c084fc"
                                      : "#60a5fa",
                                  border: "1px solid currentColor",
                                }}
                              >
                                {subj.toUpperCase()}
                              </span>
                              <span className="mz-rep-diff-tag mz-rep-diff-medium medium">
                                {isMcq ? "10-MCQ Exam" : isProject ? "Project" : "Practical"}
                              </span>
                              <span className={`mz-rep-status-badge ${isPass ? "passed" : "failed"}`}>
                                {isPass ? <LuCircleCheck size={12} /> : null}
                                {isTerm
                                  ? "Terminated"
                                  : isProject
                                  ? isPass
                                    ? "PROJECT COMPLETED"
                                    : "Needs Improvement"
                                  : isPass
                                  ? "Passed"
                                  : isExpFail
                                  ? "Failed"
                                  : "Evaluated"}
                              </span>
                            </div>
                            <div className={`mz-rep-grade-pill grade-${(rep.grade || "F").toLowerCase().replace("+", "-plus")}`}>
                              {rep.grade || "F"}
                            </div>
                          </div>

                          <h3 className="mz-rep-card-title">
                            {rep.assessmentTitle || rep.questionTitle || "Proctored Assessment"}
                          </h3>

                          <div className="mz-rep-metrics-list">
                            <div className="mz-rep-metric-row">
                              <span className="mz-rep-metric-label"><LuUser size={13} /> Candidate</span>
                              <span className="mz-rep-metric-value">{rep.candidateDetails?.fullName || user?.fullName || user?.username || "Candidate"}</span>
                            </div>
                            <div className="mz-rep-metric-row">
                              <span className="mz-rep-metric-label"><LuAward size={13} /> Final Score</span>
                              <span className="mz-rep-metric-value mz-bold-score bold-score">
                                {isProject
                                  ? `${rep.marksObtained ?? rep.score ?? 0}/${rep.totalMarks || 100} Marks (${rep.percentage ?? rep.score ?? 0}% • ${rep.passedTests ?? 0}/${rep.totalTests ?? 6} Tests)`
                                  : `${rep.score || 0}% (${rep.passedTests ?? rep.score ?? 0}/${rep.totalTests ?? rep.totalQuestions ?? 10} ${isMcq ? "Correct" : "Tests Passed"})`}
                              </span>
                            </div>
                            <div className="mz-rep-metric-row">
                              <span className="mz-rep-metric-label"><LuClock size={13} /> Time Spent</span>
                              <span className="mz-rep-metric-value">
                                {rep.durationSeconds ? `${Math.floor(rep.durationSeconds / 60)}m ${rep.durationSeconds % 60}s` : "Timed"}
                              </span>
                            </div>
                            <div className="mz-rep-metric-row">
                              <span className="mz-rep-metric-label"><LuCalendar size={13} /> Submitted</span>
                              <span className="mz-rep-metric-value">
                                {rep.submittedAt ? new Date(rep.submittedAt).toLocaleDateString([], { month: "short", day: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "Recent"}
                              </span>
                            </div>
                          </div>

                          <div className="mz-rep-card-footer">
                            <span className="mz-rep-anomaly-pill">
                              {rep.violationsCount === 0 ? "0 Proctoring Anomalies" : `${rep.violationsCount} Anomaly Logged`}
                            </span>
                            <button
                              type="button"
                              className="mz-rep-view-report-btn"
                              onClick={() => navigate(rep.reportUrl || `/assessment-report/${rep.sessionId}`)}
                            >
                              <span>View Report</span>
                              <LuExternalLink size={14} />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                </div>
              )}
            </div>
          ) : activeNavTab === "recordings" ? (
            <div className="mz-reports-page-wrapper" data-testid="recordings-full-page">
              {/* Top Banner */}
              <div className="mz-reports-top-banner">
                <div className="mz-reports-top-info">
                  <div className="mz-reports-badge-pill" style={{ background: "rgba(37, 99, 235, 0.1)", color: "#2563eb" }}>
                    <LuVideo size={14} /> Cloud Recorded Video Meetings
                  </div>
                  <h1 className="mz-reports-main-heading">
                    Meeting <span className="mz-hero-gradient-text">Recordings</span>
                  </h1>
                  <p className="mz-reports-sub-heading">
                    Review video conferencing recordings, peer discussions, and presentations with searchable bookmarks, playback speeds, and instant sharing.
                  </p>
                </div>

                <div className="mz-reports-header-stats">
                  <div className="mz-rep-stat-box">
                    <span className="mz-rep-stat-val">{recordingsList.length}</span>
                    <span className="mz-rep-stat-lbl">Total Sessions</span>
                  </div>
                  <div className="mz-rep-stat-box" style={{ background: "var(--mz-surface-subtle)" }}>
                    <span className="mz-rep-stat-val">
                      {Math.floor(recordingsList.reduce((acc, r) => acc + (r.durationSeconds || 0), 0) / 60)}m
                    </span>
                    <span className="mz-rep-stat-lbl">Recorded Time</span>
                  </div>
                  <div className="mz-rep-stat-box" style={{ minWidth: 160 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 4 }}>
                      <LuHardDrive size={13} color="#2563eb" />
                      <span style={{ fontSize: 13, fontWeight: 700, color: "var(--mz-text-primary)" }}>
                        {(recordingsAnalytics.totalSizeBytes / (1024 * 1024)).toFixed(1)} MB / 5.0 GB
                      </span>
                    </div>
                    <div style={{ width: "100%", height: 6, background: "var(--mz-border)", borderRadius: 4, overflow: "hidden" }}>
                      <div
                        style={{
                          width: `${Math.min(100, Math.max(3, Math.round((recordingsAnalytics.totalSizeBytes / (recordingsAnalytics.storageQuotaBytes || 5368709120)) * 100)))}%`,
                          height: "100%",
                          background: "#2563eb",
                        }}
                      />
                    </div>
                    <span className="mz-rep-stat-lbl" style={{ marginTop: 4 }}>Cloud Storage</span>
                  </div>
                </div>
              </div>

              {/* Filters Toolbar */}
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  flexWrap: "wrap",
                  gap: 12,
                  background: "var(--mz-surface)",
                  border: "1px solid var(--mz-border)",
                  borderRadius: 14,
                  padding: "14px 18px",
                  boxShadow: "var(--mz-shadow-sm)",
                }}
              >
                {/* Search & Date */}
                <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", flex: 1 }}>
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                      background: "var(--mz-input-bg-subtle)",
                      border: "1px solid var(--mz-input-border)",
                      borderRadius: 8,
                      padding: "6px 12px",
                      minWidth: 240,
                    }}
                  >
                    <LuSearch size={14} color="var(--mz-text-muted)" />
                    <input
                      type="text"
                      placeholder="Search recordings by title, host, meeting ID..."
                      value={recSearchQuery}
                      onChange={(e) => setRecSearchQuery(e.target.value)}
                      style={{
                        border: "none",
                        background: "transparent",
                        outline: "none",
                        fontSize: 13,
                        color: "var(--mz-input-text)",
                        width: "100%",
                      }}
                      data-testid="recordings-search-input"
                    />
                    {recSearchQuery && (
                      <button
                        type="button"
                        onClick={() => setRecSearchQuery("")}
                        style={{ border: "none", background: "transparent", cursor: "pointer", padding: 0 }}
                        title="Clear search"
                      >
                        <LuX size={14} color="var(--mz-text-subtle)" />
                      </button>
                    )}
                  </div>

                  {/* Date Filter Tabs */}
                  <div style={{ display: "flex", gap: 4, background: "var(--mz-surface-muted)", padding: 3, borderRadius: 8 }}>
                    {[
                      { key: "all", label: "All Dates" },
                      { key: "today", label: "Today" },
                      { key: "week", label: "This Week" },
                      { key: "month", label: "This Month" },
                    ].map((df) => (
                      <button
                        key={df.key}
                        type="button"
                        onClick={() => setRecDateFilter(df.key)}
                        style={{
                          padding: "5px 10px",
                          borderRadius: 6,
                          border: "none",
                          fontSize: 12,
                          fontWeight: recDateFilter === df.key ? 700 : 500,
                          background: recDateFilter === df.key ? "var(--mz-surface)" : "transparent",
                          color: recDateFilter === df.key ? "#2563eb" : "var(--mz-text-muted)",
                          boxShadow: recDateFilter === df.key ? "var(--mz-shadow-xs)" : "none",
                          cursor: "pointer",
                        }}
                      >
                        {df.label}
                      </button>
                    ))}
                  </div>

                  {/* Scope Tabs */}
                  <div style={{ display: "flex", gap: 4, background: "var(--mz-surface-muted)", padding: 3, borderRadius: 8 }}>
                    {[
                      { key: "all", label: "All Sessions" },
                      { key: "personal", label: "My Meetings" },
                      { key: "shared", label: "Shared With Me" },
                    ].map((sc) => (
                      <button
                        key={sc.key}
                        type="button"
                        onClick={() => setRecScope(sc.key)}
                        style={{
                          padding: "5px 10px",
                          borderRadius: 6,
                          border: "none",
                          fontSize: 12,
                          fontWeight: recScope === sc.key ? 700 : 500,
                          background: recScope === sc.key ? "var(--mz-surface)" : "transparent",
                          color: recScope === sc.key ? "#2563eb" : "var(--mz-text-muted)",
                          boxShadow: recScope === sc.key ? "var(--mz-shadow-xs)" : "none",
                          cursor: "pointer",
                        }}
                      >
                        {sc.label}
                      </button>
                    ))}
                  </div>

                  {/* Category Section Tabs (Meeting Videos vs Proctoring) */}
                  <div style={{ display: "flex", gap: 4, background: "var(--mz-surface-muted)", padding: 3, borderRadius: 8 }}>
                    {[
                      { key: "all", label: `All (${filteredRecordingsList.length})` },
                      { key: "meeting", label: `Meeting Videos (${meetingRecordingsList.length})` },
                      { key: "proctoring", label: `Proctoring (${otherRecordingsList.length})` },
                    ].map((cat) => (
                      <button
                        key={cat.key}
                        type="button"
                        onClick={() => setRecCategoryFilter(cat.key)}
                        style={{
                          padding: "5px 10px",
                          borderRadius: 6,
                          border: "none",
                          fontSize: 12,
                          fontWeight: recCategoryFilter === cat.key ? 700 : 500,
                          background: recCategoryFilter === cat.key ? "var(--mz-surface)" : "transparent",
                          color: recCategoryFilter === cat.key ? "#2563eb" : "var(--mz-text-muted)",
                          boxShadow: recCategoryFilter === cat.key ? "var(--mz-shadow-xs)" : "none",
                          cursor: "pointer",
                        }}
                      >
                        {cat.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Right Sort & Action */}
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <select
                    value={recSortOrder}
                    onChange={(e) => setRecSortOrder(e.target.value)}
                    style={{
                      padding: "6px 10px",
                      borderRadius: 8,
                      border: "1px solid var(--mz-input-border)",
                      background: "var(--mz-input-bg)",
                      fontSize: 12.5,
                      color: "var(--mz-text-secondary)",
                      fontWeight: 600,
                      outline: "none",
                      cursor: "pointer",
                    }}
                  >
                    <option value="newest">Sort: Newest First</option>
                    <option value="oldest">Sort: Oldest First</option>
                    <option value="duration_desc">Sort: Longest Duration</option>
                    <option value="duration_asc">Sort: Shortest Duration</option>
                  </select>

                  <button
                    type="button"
                    onClick={() => navigate("/live")}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 6,
                      padding: "7px 14px",
                      background: "#2563eb",
                      color: "#ffffff",
                      border: "none",
                      borderRadius: 8,
                      fontSize: 12.5,
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    <LuPlus size={14} /> Start New Meeting
                  </button>
                </div>
              </div>

              {/* Cards Grid */}
              {isLoadingRecordings && recordingsList.length === 0 ? (
                <div style={{ padding: "40px", textAlign: "center", color: "var(--mz-text-muted)" }}>
                  <p style={{ marginTop: 8, fontSize: 13, fontWeight: 600 }}>Loading cloud recordings...</p>
                </div>
              ) : visibleRecordingSections.length === 0 ? (
                <div
                  style={{
                    padding: "48px 24px",
                    textAlign: "center",
                    background: "var(--mz-surface)",
                    border: "1px dashed var(--mz-border-strong)",
                    borderRadius: 18,
                  }}
                >
                  <LuVideo size={36} color="var(--mz-text-subtle)" style={{ marginBottom: 10 }} />
                  <h3 style={{ margin: "0 0 6px", fontSize: 16, fontWeight: 700, color: "var(--mz-text-primary)" }}>
                    No meeting recordings found
                  </h3>
                  <p style={{ margin: "0 0 16px", fontSize: 13, color: "var(--mz-text-muted)" }}>
                    {recSearchQuery || recDateFilter !== "all" || recScope !== "all" || recCategoryFilter !== "all"
                      ? "Try adjusting your search terms or filters."
                      : "Start a Mastery Zone Live session to record video discussions and peer reviews."}
                  </p>
                  <button
                    type="button"
                    onClick={() => navigate("/live")}
                    style={{
                      padding: "8px 18px",
                      background: "#2563eb",
                      color: "#ffffff",
                      border: "none",
                      borderRadius: 8,
                      fontSize: 13,
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    + Start New Meeting
                  </button>
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 26 }}>
                  {visibleRecordingSections.map((section) => (
                    <div key={section.id} data-testid={`recordings-section-${section.id}`}>
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          marginBottom: 12,
                          paddingBottom: 8,
                          borderBottom: "1px solid var(--mz-border)",
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                          <span
                            style={{
                              width: 10,
                              height: 10,
                              borderRadius: "50%",
                              background: section.accent,
                              display: "inline-block",
                            }}
                          />
                          <div>
                            <h3 style={{ margin: 0, fontSize: 15, fontWeight: 800, color: "var(--mz-text-primary)" }}>
                              {section.title}
                            </h3>
                            <p style={{ margin: 0, fontSize: 12, color: "var(--mz-text-muted)" }}>
                              {section.subtitle}
                            </p>
                          </div>
                        </div>
                        <span
                          style={{
                            fontSize: 12,
                            fontWeight: 700,
                            padding: "3px 10px",
                            borderRadius: 999,
                            background: "var(--mz-surface-muted)",
                            color: section.accent,
                          }}
                        >
                          {section.items.length} {section.items.length === 1 ? "video" : "videos"}
                        </span>
                      </div>

                      <div
                        style={{
                          display: "grid",
                          gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))",
                          gap: 16,
                        }}
                      >
                        {section.items.map((rec) => {
                    const totalSecs = Math.max(0, Math.round(rec.durationSeconds || 0));
                    const hrs = Math.floor(totalSecs / 3600);
                    const mins = Math.floor((totalSecs % 3600) / 60);
                    const secs = totalSecs % 60;
                    const durationStr = hrs > 0
                      ? `${hrs}:${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`
                      : `${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
                    const dateStr = new Date(rec.createdAt).toLocaleDateString([], {
                      month: "short",
                      day: "numeric",
                      year: "numeric",
                    });
                    const sizeMB = ((rec.fileSize || 0) / (1024 * 1024)).toFixed(1);

                    return (
                      <div
                        key={rec.recordingId}
                        style={{
                          background: "var(--mz-surface)",
                          border: "1px solid var(--mz-border)",
                          borderRadius: 14,
                          overflow: "hidden",
                          display: "flex",
                          flexDirection: "column",
                          justifyContent: "space-between",
                          boxShadow: "var(--mz-shadow-sm)",
                        }}
                        data-testid={`recording-card-${rec.recordingId}`}
                      >
                        {/* Video Cover Thumbnail Area (Instant Branded Cover — Zero Background Video Load) */}
                        <div
                          className="mz-rec-card-cover"
                          onClick={() => setActivePlayingRecording(rec)}
                        >
                          {/* Lightweight Pure-CSS/SVG Preview Art (zero network or decoder lag) */}
                          <div className="mz-rec-cover-art" aria-hidden="true">
                            <div className="mz-rec-cover-window">
                              <div className="mz-rec-cover-win-bar">
                                <span />
                                <span />
                                <span />
                              </div>
                              <div className="mz-rec-cover-win-lines">
                                <span style={{ width: "68%" }} />
                                <span style={{ width: "86%" }} />
                                <span style={{ width: "54%" }} />
                                <span style={{ width: "74%" }} />
                              </div>
                            </div>
                          </div>

                          <div className="mz-rec-cover-scrim" />

                          <div className="mz-rec-cover-play">
                            <LuPlay size={22} style={{ marginLeft: 2 }} />
                          </div>

                          <span className="mz-rec-cover-status">
                            {rec.status || "Ready"}
                          </span>

                          <span className="mz-rec-cover-badge">
                            {rec.recordingType === "Proctoring" || /proctor/i.test(rec.title || "")
                              ? "Proctoring Recording"
                              : "Session Recording"}
                          </span>

                          <span className="mz-rec-cover-duration">
                            <LuClock size={11} /> {durationStr}
                          </span>
                        </div>

                        {/* Details */}
                        <div style={{ padding: "14px 16px", flex: 1 }}>
                          <h4
                            style={{
                              margin: "0 0 6px",
                              fontSize: 15,
                              fontWeight: 700,
                              color: "var(--mz-text-primary)",
                              lineHeight: 1.35,
                              cursor: "pointer",
                            }}
                            onClick={() => setActivePlayingRecording(rec)}
                          >
                            {rec.title}
                          </h4>
                          <div
                            style={{
                              fontSize: 12,
                              color: "#2563eb",
                              display: "flex",
                              alignItems: "center",
                              gap: 5,
                              marginBottom: 6,
                              fontWeight: 700,
                            }}
                          >
                            <LuClock size={13} />
                            <span>Exact Duration: <strong>{durationStr}</strong></span>
                          </div>
                          <div
                            style={{
                              fontSize: 12,
                              color: "var(--mz-text-muted)",
                              display: "flex",
                              alignItems: "center",
                              gap: 6,
                              marginBottom: 6,
                            }}
                          >
                            <span>Host: <strong>{rec.hostName}</strong></span>
                            <span>•</span>
                            <span>{(() => {
                              const unique = Array.from(new Set((rec.participantNames || []).map((n) => String(n || "").trim()).filter(Boolean)));
                              const count = unique.length > 0 ? unique.length : (rec.participantsCount || 1);
                              return `${count} participant${count === 1 ? "" : "s"}`;
                            })()}</span>
                          </div>
                          <div
                            style={{
                              fontSize: 11.5,
                              color: "var(--mz-text-subtle)",
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "space-between",
                            }}
                          >
                            <span>Recorded on {dateStr}</span>
                            <span>{sizeMB} MB</span>
                          </div>
                        </div>

                        {/* Actions */}
                        <div
                          style={{
                            padding: "10px 14px",
                            borderTop: "1px solid var(--mz-border-subtle)",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            background: "var(--mz-surface-subtle)",
                          }}
                        >
                          <button
                            type="button"
                            onClick={() => setActivePlayingRecording(rec)}
                            style={{
                              padding: "5px 12px",
                              borderRadius: 6,
                              border: "none",
                              background: "#2563eb",
                              color: "#ffffff",
                              fontSize: 12,
                              fontWeight: 700,
                              cursor: "pointer",
                              display: "flex",
                              alignItems: "center",
                              gap: 5,
                            }}
                            data-testid={`play-recording-${rec.recordingId}`}
                          >
                            <LuPlay size={13} /> Play
                          </button>

                          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                            <button
                              type="button"
                              onClick={() => {
                                setRenameModalRecording(rec);
                                setRenameInput(rec.title);
                              }}
                              style={{
                                border: "1px solid var(--mz-border)",
                                background: "var(--mz-surface)",
                                color: "#2563eb",
                                padding: "5px 9px",
                                borderRadius: 6,
                                fontSize: 12,
                                fontWeight: 600,
                                cursor: "pointer",
                                display: "flex",
                                alignItems: "center",
                                gap: 4,
                              }}
                              title="Rename Recording"
                              data-testid={`rename-recording-${rec.recordingId}`}
                            >
                              <LuPencil size={12} /> Rename
                            </button>
                            <button
                              type="button"
                              onClick={() => handleShareRecording(rec)}
                              style={{
                                border: "1px solid var(--mz-border)",
                                background: "var(--mz-surface)",
                                color: "var(--mz-text-body)",
                                padding: "5px 8px",
                                borderRadius: 6,
                                fontSize: 12,
                                cursor: "pointer",
                              }}
                              title="Share Link"
                              data-testid={`share-recording-${rec.recordingId}`}
                            >
                              <LuShare2 size={13} />
                            </button>
                            <a
                              href={getRecordingStreamUrl(rec, { download: true })}
                              download={`${rec.title || "recording"}.webm`}
                              style={{
                                border: "1px solid var(--mz-border)",
                                background: "var(--mz-surface)",
                                color: "var(--mz-text-body)",
                                padding: "5px 8px",
                                borderRadius: 6,
                                fontSize: 12,
                                cursor: "pointer",
                                display: "flex",
                                alignItems: "center",
                                textDecoration: "none",
                              }}
                              title="Download Video"
                            >
                              <LuDownload size={13} />
                            </a>
                            <button
                              type="button"
                              onClick={() => {
                                setRenameModalRecording(rec);
                                setRenameInput(rec.title);
                              }}
                              style={{
                                border: "1px solid var(--mz-border)",
                                background: "var(--mz-surface)",
                                color: "var(--mz-text-body)",
                                padding: "5px 8px",
                                borderRadius: 6,
                                fontSize: 12,
                                cursor: "pointer",
                              }}
                              title="Rename Recording"
                            >
                              <LuPencil size={13} />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteRecording(rec.recordingId)}
                              style={{
                                border: "1px solid var(--mz-red-border)",
                                background: "var(--mz-red-soft)",
                                color: "var(--mz-red-text)",
                                padding: "5px 8px",
                                borderRadius: 6,
                                fontSize: 12,
                                cursor: "pointer",
                              }}
                              title="Delete Recording"
                            >
                              <LuTrash2 size={13} />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : activeNavTab === "certifications" ? (
            <div className="mz-reports-page-wrapper" data-testid="certifications-full-page">
              {/* Top Banner */}
              <div className="mz-reports-top-banner">
                <div className="mz-reports-top-info">
                  <div
                    className="mz-reports-badge-pill"
                    style={{ background: "rgba(124, 58, 237, 0.1)", color: "#7c3aed" }}
                  >
                    <LuAward size={14} /> Official Verified Credentials
                  </div>
                  <h1 className="mz-reports-title">Certifications & Assessment History</h1>
                  <p className="mz-reports-subtitle">
                    Review your proctored assessment attempts, examination transcripts, and officially verified credentials.
                  </p>
                </div>

                <div className="mz-reports-top-stats" style={{ display: "flex", gap: 12, alignItems: "center" }}>
                  <div className="mz-stat-pill">
                    <span className="mz-stat-label">Total Attempts</span>
                    <strong className="mz-stat-value">{certHistory.attempts?.length || 0}</strong>
                  </div>
                  <div className="mz-stat-pill">
                    <span className="mz-stat-label">Earned Credentials</span>
                    <strong className="mz-stat-value" style={{ color: "#16a34a" }}>
                      {certHistory.certificates?.length || 0}
                    </strong>
                  </div>
                  {(() => {
                    const dsaInfo = getEarnedCertInfo("dsa_cert");
                    if (dsaInfo.isCompleted) {
                      return (
                        <button
                          type="button"
                          onClick={() => {
                            if (dsaInfo.certificateId) navigate(`/verify/${dsaInfo.certificateId}`);
                          }}
                          style={{
                            padding: "8px 16px",
                            background: "#16a34a",
                            color: "#ffffff",
                            border: "none",
                            borderRadius: 8,
                            fontSize: 13,
                            fontWeight: 700,
                            cursor: "pointer",
                            display: "flex",
                            alignItems: "center",
                            gap: 6,
                            boxShadow: "0 2px 8px rgba(22,163,74,0.3)",
                          }}
                        >
                          <LuCircleCheck size={15} /> DSA Certified 🏆
                        </button>
                      );
                    }
                    return (
                      <button
                        type="button"
                        onClick={() => handleOpenCertExam("dsa_cert", "Data Structures & Algorithms (DSA)")}
                        style={{
                          padding: "8px 16px",
                          background: "#2563eb",
                          color: "#ffffff",
                          border: "none",
                          borderRadius: 8,
                          fontSize: 13,
                          fontWeight: 700,
                          cursor: "pointer",
                          display: "flex",
                          alignItems: "center",
                          gap: 6,
                          boxShadow: "0 2px 8px rgba(37,99,235,0.3)",
                        }}
                      >
                        <LuAward size={15} /> Take DSA Assessment 🚀
                      </button>
                    );
                  })()}
                </div>
              </div>

              {/* Genuine Loading Animation for Certifications */}
              {isLoadingCertHistory && (!certHistory.certificates?.length && !certHistory.attempts?.length) ? (
                <div
                  className="mz-reports-loading-box"
                  style={{
                    padding: "60px 20px",
                    textAlign: "center",
                    background: "var(--mz-surface)",
                    borderRadius: 14,
                    border: "1px solid var(--mz-border)",
                    marginBottom: 32,
                  }}
                >
                  <div className="mz-reports-spinner" style={{ margin: "0 auto 14px" }} />
                  <p style={{ margin: 0, fontSize: 14, fontWeight: 600, color: "var(--mz-text-muted)" }}>
                    Loading verified credentials & assessment transcripts...
                  </p>
                </div>
              ) : (
                <>
                  {/* AREA A: EARNED CERTIFICATES */}
                  <div style={{ marginBottom: 32 }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
                  <div>
                    <h2 style={{ fontSize: 18, fontWeight: 800, margin: 0, color: "var(--mz-text-primary)" }}>
                      🏆 My Earned Certificates ({certHistory.certificates?.length || 0})
                    </h2>
                    <p style={{ margin: "2px 0 0", fontSize: 13, color: "var(--mz-text-muted)" }}>
                      High-resolution vector PDF certificates verified via unique credential IDs.
                    </p>
                  </div>
                </div>

                {certHistory.certificates?.length > 0 ? (
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(auto-fill, minmax(360px, 1fr))",
                      gap: 18,
                    }}
                  >
                    {certHistory.certificates.map((cert) => {
                      const verifyUrl =
                        cert.verificationUrl ||
                        `${window.location.origin}/verify/${cert.certificateId}`;
                      const shareLinkedInUrl = `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(
                        verifyUrl
                      )}`;
                      const issueDateStr = cert.issueDate
                        ? new Date(cert.issueDate).toLocaleDateString(undefined, {
                            year: "numeric",
                            month: "long",
                            day: "numeric",
                          })
                        : "Issued";

                      return (
                        <div
                          key={cert.certificateId}
                          style={{
                            background: "var(--mz-surface)",
                            border: "1.5px solid var(--mz-border)",
                            borderRadius: 14,
                            padding: 20,
                            boxShadow: "var(--mz-shadow-sm)",
                            display: "flex",
                            flexDirection: "column",
                            justifyContent: "space-between",
                          }}
                        >
                          <div>
                            <div
                              style={{
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "space-between",
                                marginBottom: 12,
                              }}
                            >
                              <span
                                style={{
                                  background: "var(--mz-green-soft)",
                                  border: "1px solid var(--mz-green-border)",
                                  color: "var(--mz-green-text)",
                                  padding: "3px 10px",
                                  borderRadius: 20,
                                  fontSize: 11,
                                  fontWeight: 700,
                                  display: "flex",
                                  alignItems: "center",
                                  gap: 4,
                                }}
                              >
                                <LuCircleCheck size={13} /> VERIFIED CREDENTIAL
                              </span>
                              <span
                                style={{
                                  fontSize: 11,
                                  fontFamily: "monospace",
                                  color: "var(--mz-text-muted)",
                                  fontWeight: 600,
                                }}
                              >
                                {cert.certificateId}
                              </span>
                            </div>

                            <h3
                              style={{
                                fontSize: 17,
                                fontWeight: 800,
                                color: "var(--mz-text-primary)",
                                margin: "0 0 6px",
                              }}
                            >
                              {cert.certificationTitle}
                            </h3>
                            <div style={{ fontSize: 13, color: "var(--mz-text-body)", marginBottom: 4 }}>
                              Issued to: <strong>{cert.recipientName}</strong>
                            </div>
                            <div style={{ fontSize: 12, color: "var(--mz-text-subtle)", marginBottom: 14 }}>
                              Issued on: {issueDateStr}
                            </div>
                          </div>

                          <div
                            style={{
                              borderTop: "1px solid var(--mz-border-subtle)",
                              paddingTop: 12,
                              display: "flex",
                              gap: 8,
                              flexWrap: "wrap",
                            }}
                          >
                            <a
                              href={`${API_BASE}/api/certifications/certificate/${cert.certificateId}/download?token=${encodeURIComponent(localStorage.getItem("token") || "")}`}
                              download
                              target="_blank"
                              rel="noreferrer"
                              style={{
                                padding: "7px 12px",
                                borderRadius: 6,
                                background: "#2563eb",
                                color: "#ffffff",
                                fontSize: 12,
                                fontWeight: 700,
                                textDecoration: "none",
                                display: "flex",
                                alignItems: "center",
                                gap: 4,
                              }}
                            >
                              <LuDownload size={13} /> Download PDF
                            </a>

                            <a
                              href={shareLinkedInUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              style={{
                                padding: "7px 12px",
                                borderRadius: 6,
                                background: "#0a66c2",
                                color: "#ffffff",
                                fontSize: 12,
                                fontWeight: 700,
                                textDecoration: "none",
                                display: "flex",
                                alignItems: "center",
                                gap: 4,
                              }}
                            >
                              <LuShare2 size={13} /> LinkedIn
                            </a>

                            <a
                              href={`/verify/${cert.certificateId}`}
                              target="_blank"
                              rel="noreferrer"
                              style={{
                                padding: "7px 12px",
                                borderRadius: 6,
                                background: "var(--mz-surface-subtle)",
                                border: "1px solid var(--mz-border-strong)",
                                color: "var(--mz-text-secondary)",
                                fontSize: 12,
                                fontWeight: 600,
                                textDecoration: "none",
                                display: "flex",
                                alignItems: "center",
                                gap: 4,
                              }}
                            >
                              <LuExternalLink size={13} /> Verify
                            </a>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div
                    style={{
                      background: "var(--mz-surface)",
                      border: "1px dashed var(--mz-border-strong)",
                      borderRadius: 14,
                      padding: "36px 20px",
                      textAlign: "center",
                    }}
                  >
                    <div
                      style={{
                        width: 50,
                        height: 50,
                        borderRadius: "50%",
                        background: "var(--mz-purple-soft)",
                        color: "var(--mz-purple-text)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        margin: "0 auto 12px",
                      }}
                    >
                      <LuAward size={24} />
                    </div>
                    <h3 style={{ fontSize: 16, fontWeight: 700, color: "var(--mz-text-primary)", margin: "0 0 6px" }}>
                      No Earned Credentials Yet
                    </h3>
                    <p
                      style={{
                        fontSize: 13,
                        color: "var(--mz-text-muted)",
                        maxWidth: 480,
                        margin: "0 auto 16px",
                        lineHeight: 1.5,
                      }}
                    >
                      Pass the 20 randomized multiple-choice questions (≥80%) and solve both algorithmic coding challenges under live proctoring to earn your verified Mastery Zone Certificate.
                    </p>
                    {(() => {
                      const dsaInfo = getEarnedCertInfo("dsa_cert");
                      if (dsaInfo.isCompleted) {
                        return (
                          <button
                            type="button"
                            onClick={() => {
                              if (dsaInfo.certificateId) navigate(`/verify/${dsaInfo.certificateId}`);
                            }}
                            style={{
                              padding: "9px 20px",
                              background: "#16a34a",
                              color: "#ffffff",
                              border: "none",
                              borderRadius: 8,
                              fontSize: 13,
                              fontWeight: 700,
                              cursor: "pointer",
                            }}
                          >
                            ✓ View Earned DSA Certificate
                          </button>
                        );
                      }
                      return (
                        <button
                          type="button"
                          onClick={() => handleOpenCertExam("dsa_cert", "Data Structures & Algorithms (DSA)")}
                          style={{
                            padding: "9px 20px",
                            background: "#7c3aed",
                            color: "#ffffff",
                            border: "none",
                            borderRadius: 8,
                            fontSize: 13,
                            fontWeight: 700,
                            cursor: "pointer",
                          }}
                        >
                          Start DSA Certification Assessment 🚀
                        </button>
                      );
                    })()}
                  </div>
                )}
              </div>

              {/* AREA B: MY CERTIFICATION ATTEMPTS */}
              <div>
                <h2 style={{ fontSize: 18, fontWeight: 800, margin: "0 0 4px", color: "var(--mz-text-primary)" }}>
                  📋 Assessment Attempts & Proctoring Audit ({certHistory.attempts?.length || 0})
                </h2>
                <p style={{ margin: "0 0 16px", fontSize: 13, color: "var(--mz-text-muted)" }}>
                  Complete log of each session, MCQ scores, coding challenges status, and proctoring compliance.
                </p>

                {certHistory.attempts?.length > 0 ? (
                  <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                    {certHistory.attempts.map((att) => {
                      const isPassed = att.status === "PASSED";
                      const isInProgress = att.status === "IN_PROGRESS";
                      const isFailed = att.status === "FAILED";
                      const score = att.score || {};
                      const proctoring = att.proctoring || {};
                      const dateStr = att.startTime
                        ? new Date(att.startTime).toLocaleString(undefined, {
                            dateStyle: "medium",
                            timeStyle: "short",
                          })
                        : "Recent";

                      return (
                        <div
                          key={att.attemptId}
                          style={{
                            background: "var(--mz-surface)",
                            border: "1px solid var(--mz-border)",
                            borderRadius: 12,
                            padding: "16px 20px",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            flexWrap: "wrap",
                            gap: 14,
                          }}
                        >
                          <div style={{ minWidth: 220 }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
                              <strong style={{ fontSize: 14.5, color: "var(--mz-text-primary)" }}>
                                {att.certTitle || "DSA Certification"} • Attempt #{att.attemptNumber || 1}
                              </strong>
                              <span
                                style={{
                                  fontSize: 11,
                                  fontWeight: 700,
                                  padding: "2px 8px",
                                  borderRadius: 12,
                                  background: isPassed
                                    ? "var(--mz-green-soft)"
                                    : isInProgress
                                    ? "var(--mz-blue-soft)"
                                    : "var(--mz-red-soft)",
                                  color: isPassed
                                    ? "var(--mz-green-text)"
                                    : isInProgress
                                    ? "var(--mz-blue-text)"
                                    : "var(--mz-red-text)",
                                }}
                              >
                                {att.status}
                              </span>
                            </div>
                            <div style={{ fontSize: 12, color: "var(--mz-text-muted)" }}>
                              Started on {dateStr}
                            </div>
                          </div>

                          {/* Scores & Proctoring Telemetry */}
                          <div style={{ display: "flex", gap: 18, alignItems: "center", flexWrap: "wrap" }}>
                            <div style={{ fontSize: 12.5 }}>
                              <div style={{ color: "var(--mz-text-muted)", fontSize: 11 }}>Part A: MCQs</div>
                              <strong style={{ color: score.mcqPassed ? "#16a34a" : "#dc2626" }}>
                                {score.mcqScore ?? 0} / {score.mcqTotal ?? 20} ({score.mcqPercentage ?? 0}%)
                              </strong>
                            </div>

                            <div style={{ fontSize: 12.5 }}>
                              <div style={{ color: "var(--mz-text-muted)", fontSize: 11 }}>Part B: Coding</div>
                              <strong style={{ color: score.codingPassed ? "#16a34a" : "var(--mz-text-body)" }}>
                                Q1: {score.codingQ1Solved ? "✓ Solved" : "✗"} • Q2:{" "}
                                {score.codingQ2Solved ? "✓ Solved" : "✗"}
                              </strong>
                            </div>

                            <div style={{ fontSize: 12.5 }}>
                              <div style={{ color: "var(--mz-text-muted)", fontSize: 11 }}>Proctoring</div>
                              <span
                                style={{
                                  color: (proctoring.violationsCount || 0) === 0 ? "#16a34a" : "#d97706",
                                  fontWeight: 600,
                                }}
                              >
                                {(proctoring.violationsCount || 0) === 0
                                  ? "Compliant ✓"
                                  : `${proctoring.violationsCount} Flag(s)`}
                              </span>
                            </div>
                          </div>

                          {/* Action */}
                          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                            {!isInProgress && (
                              <button
                                type="button"
                                onClick={() => navigate(`/assessment-report/${att.attemptId}`)}
                                style={{
                                  padding: "6px 12px",
                                  borderRadius: 6,
                                  background: "var(--mz-surface-subtle)",
                                  border: "1px solid var(--mz-border-strong)",
                                  color: "var(--mz-text-secondary)",
                                  fontSize: 12,
                                  fontWeight: 600,
                                  cursor: "pointer",
                                  display: "flex",
                                  alignItems: "center",
                                  gap: 4,
                                }}
                              >
                                <LuFileText size={13} /> View Report
                              </button>
                            )}

                            {isInProgress ? (
                              <button
                                type="button"
                                onClick={() =>
                                  setActiveCertExamModal({
                                    id: att.certId,
                                    name: att.certTitle,
                                  })
                                }
                                style={{
                                  padding: "6px 14px",
                                  borderRadius: 6,
                                  background: "#2563eb",
                                  color: "#ffffff",
                                  border: "none",
                                  fontSize: 12,
                                  fontWeight: 700,
                                  cursor: "pointer",
                                }}
                              >
                                Resume Exam ➔
                              </button>
                            ) : isPassed ? (
                              <a
                                href={`/verify/${att.certificateId}`}
                                target="_blank"
                                rel="noreferrer"
                                style={{
                                  padding: "6px 12px",
                                  borderRadius: 6,
                                  background: "var(--mz-green-soft)",
                                  border: "1px solid var(--mz-green-border)",
                                  color: "var(--mz-green-text)",
                                  fontSize: 12,
                                  fontWeight: 700,
                                  textDecoration: "none",
                                  display: "flex",
                                  alignItems: "center",
                                  gap: 4,
                                }}
                              >
                                <LuCircleCheck size={13} /> Certificate
                              </a>
                            ) : (() => {
                              const subjectStatus = getEarnedCertInfo(att.certId);
                              if (subjectStatus.isCompleted) {
                                return (
                                  <span
                                    style={{
                                      fontSize: 12,
                                      color: "var(--mz-green-text)",
                                      fontWeight: 700,
                                      display: "inline-flex",
                                      alignItems: "center",
                                      gap: 4,
                                      background: "var(--mz-green-soft)",
                                      padding: "5px 10px",
                                      borderRadius: 6,
                                      border: "1px solid var(--mz-green-border)",
                                    }}
                                  >
                                    <LuCircleCheck size={13} /> Certified
                                  </span>
                                );
                              }
                              return (
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleOpenCertExam(att.certId, att.certTitle || "Certification Examination")
                                  }
                                  style={{
                                    padding: "6px 14px",
                                    borderRadius: 6,
                                    background: "var(--mz-surface-muted)",
                                    border: "1px solid var(--mz-border-strong)",
                                    color: "var(--mz-text-secondary)",
                                    fontSize: 12,
                                    fontWeight: 600,
                                    cursor: "pointer",
                                  }}
                                >
                                  Retake Exam
                                </button>
                              );
                            })()}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div
                    style={{
                      background: "var(--mz-surface-subtle)",
                      border: "1px solid var(--mz-border)",
                      borderRadius: 10,
                      padding: 20,
                      textAlign: "center",
                      color: "var(--mz-text-muted)",
                      fontSize: 13,
                    }}
                  >
                    No assessment attempts recorded yet.
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      ) : activeNavTab === "settings" ? (
            <div className="mz-reports-page-wrapper">
              <div className="mz-reports-top-banner">
                <div className="mz-reports-top-info">
                  <div className="mz-reports-badge-pill" style={{ color: "var(--mz-blue-text)", background: "var(--mz-blue-soft)", borderColor: "var(--mz-blue-border)" }}>
                    <LuSettings size={14} /> Account Settings
                  </div>
                  <h1 className="mz-reports-main-heading">
                    Account <span className="mz-hero-gradient-text">Settings</span>
                  </h1>
                  <p className="mz-reports-sub-heading">
                    Manage your profile, preferences, notifications, and security settings.
                  </p>
                </div>
              </div>

              <div style={{ maxWidth: 880, margin: "24px auto", display: "flex", flexDirection: "column", gap: 20 }}>
                {/* 1. Account Details */}
                <div style={{ background: "var(--mz-surface)", padding: "24px 28px", borderRadius: 18, border: "1px solid var(--mz-border)", boxShadow: "var(--mz-shadow-sm)" }}>
                  <h3 style={{ fontSize: "1.05rem", fontWeight: 700, margin: "0 0 4px", color: "var(--mz-text-primary)" }}>Profile & Account Details</h3>
                  <p style={{ fontSize: "0.85rem", color: "var(--mz-text-muted)", margin: "0 0 16px" }}>Your personal account information on Mastery Zone.</p>
                  
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 14 }}>
                    <div style={{ padding: 14, background: "var(--mz-surface-subtle)", borderRadius: 12, border: "1px solid var(--mz-border)" }}>
                      <span style={{ fontSize: "0.72rem", fontWeight: 700, color: "var(--mz-text-muted)", textTransform: "uppercase" }}>Full Name</span>
                      <div style={{ fontSize: "0.92rem", fontWeight: 600, color: "var(--mz-text-primary)", marginTop: 4 }}>{user?.fullName || displayName || "Learner"}</div>
                    </div>
                    <div style={{ padding: 14, background: "var(--mz-surface-subtle)", borderRadius: 12, border: "1px solid var(--mz-border)" }}>
                      <span style={{ fontSize: "0.72rem", fontWeight: 700, color: "var(--mz-text-muted)", textTransform: "uppercase" }}>Email Address</span>
                      <div style={{ fontSize: "0.92rem", fontWeight: 600, color: "var(--mz-text-primary)", marginTop: 4 }}>{user?.email || localStorage.getItem("userEmail") || "user@masteryzone.com"}</div>
                    </div>
                    <div style={{ padding: 14, background: "var(--mz-surface-subtle)", borderRadius: 12, border: "1px solid var(--mz-border)" }}>
                      <span style={{ fontSize: "0.72rem", fontWeight: 700, color: "var(--mz-text-muted)", textTransform: "uppercase" }}>Account ID</span>
                      <div style={{ fontSize: "0.92rem", fontWeight: 600, color: "var(--mz-blue-text)", marginTop: 4 }}>{`MZ-${String(user?._id || user?.id || "7CA59D").slice(-6).toUpperCase()}`}</div>
                    </div>
                  </div>
                </div>

                {/* 1.5. Appearance & Theme */}
                <div style={{ background: "var(--mz-surface)", padding: "24px 28px", borderRadius: 18, border: "1px solid var(--mz-border)", boxShadow: "var(--mz-shadow-sm)" }}>
                  <h3 style={{ fontSize: "1.05rem", fontWeight: 700, margin: "0 0 4px", color: "var(--mz-text-primary)" }}>Appearance & Theme</h3>
                  <p style={{ fontSize: "0.85rem", color: "var(--mz-text-muted)", margin: "0 0 16px" }}>Choose between Light Mode, Dark Mode, or follow your System setting across all pages and workspaces.</p>
                  <ThemeToggle variant="cards" />
                </div>

                {/* 2. Notification Preferences */}
                <div style={{ background: "var(--mz-surface)", padding: "24px 28px", borderRadius: 18, border: "1px solid var(--mz-border)", boxShadow: "var(--mz-shadow-sm)" }}>
                  <h3 style={{ fontSize: "1.05rem", fontWeight: 700, margin: "0 0 4px", color: "var(--mz-text-primary)" }}>Preferences & Notifications</h3>
                  <p style={{ fontSize: "0.85rem", color: "var(--mz-text-muted)", margin: "0 0 16px" }}>Control notification channels, exam reminders, and progress telemetry.</p>
                  
                  <div className="mz-setting-row" style={{ padding: "14px 0", borderBottom: "1px solid var(--mz-border-subtle)" }}>
                    <div className="mz-setting-info">
                      <span className="mz-setting-name">Email Notifications</span>
                      <span className="mz-setting-desc">Receive assessment receipts, certificate alerts, and learning track milestones.</span>
                    </div>
                    <label className="mz-switch">
                      <input
                        type="checkbox"
                        checked={preferences.notifications}
                        onChange={(e) => handlePreferenceChange("notifications", e.target.checked)}
                      />
                      <span className="mz-slider" />
                    </label>
                  </div>

                  <div className="mz-setting-row" style={{ padding: "14px 0" }}>
                    <div className="mz-setting-info">
                      <span className="mz-setting-name">Compiler Test Passed Audio Chime</span>
                      <span className="mz-setting-desc">Play subtle confirmation tone when all test cases pass in the compiler.</span>
                    </div>
                    <label className="mz-switch">
                      <input
                        type="checkbox"
                        defaultChecked={true}
                      />
                      <span className="mz-slider" />
                    </label>
                  </div>
                </div>

                {/* 3. Security & Account Controls */}
                <div style={{ background: "var(--mz-surface)", padding: "24px 28px", borderRadius: 18, border: "1px solid var(--mz-border)", boxShadow: "var(--mz-shadow-sm)" }}>
                  <h3 style={{ fontSize: "1.05rem", fontWeight: 700, margin: "0 0 4px", color: "var(--mz-text-primary)" }}>Security & Account Controls</h3>
                  <p style={{ fontSize: "0.85rem", color: "var(--mz-text-muted)", margin: "0 0 16px" }}>Manage password security and permanent account removal.</p>

                  <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 8 }}>
                    <button
                      type="button"
                      className="mz-report-btn mz-report-btn-secondary"
                      onClick={() => navigate("/forgot-password")}
                      style={{ padding: "9px 18px", fontSize: "13px" }}
                    >
                      Reset Password
                    </button>
                    <button
                      type="button"
                      className="mz-report-btn"
                      onClick={handleDeleteAccount}
                      style={{ padding: "9px 18px", fontSize: "13px", color: "var(--mz-red-text)", borderColor: "var(--mz-red-border)", background: "var(--mz-red-soft)" }}
                    >
                      Delete Account
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            /* ================= MASTERY ZONE REDESIGNED HOME DASHBOARD ================= */
            <div className="mz-home-dashboard mz-dashboard-entrance">
              {/* Section B: Welcome Section */}
              <div className="mz-dash-welcome">
                <div className="mz-dash-welcome-text">
                  <div className="mz-dash-welcome-title-row">
                    <h1 className="mz-dash-welcome-title">
                      Welcome back, {displayName} <span className="mz-wave-hand">👋</span>
                    </h1>
                  </div>
                  <p className="mz-dash-welcome-subtitle">
                    Here is your software engineering overview and current curriculum progress.
                  </p>
                </div>

                <div className="mz-dash-welcome-meta">
                  <div className="mz-dash-meta-chip">
                    <LuCalendar size={14} className="mz-dash-meta-icon" />
                    <span>{formattedTodayDate}</span>
                  </div>
                  <div className="mz-dash-meta-chip mz-dash-meta-level">
                    <LuSparkles size={14} className="mz-dash-meta-icon" />
                    <span>{userLevelTier.title}</span>
                  </div>
                </div>
              </div>

              {/* Section C: Learning Overview Cards (Genuine account data) */}
              <div className="mz-dash-overview-grid">
                {/* 1. Streak */}
                <div
                  className="mz-overview-card"
                  onClick={() => navigate("/progress")}
                  title="View streak & daily activity calendar"
                >
                  <div className="mz-overview-top">
                    <div className="mz-overview-icon-wrap mz-icon-streak">
                      <LuFlame size={20} />
                    </div>
                  </div>
                  <div className="mz-overview-metric">
                    {codingStats.streak || 0} <span className="mz-overview-unit">Days</span>
                  </div>
                  <div className="mz-overview-label">Coding Streak</div>
                  <div className="mz-overview-sub">
                    <span className="mz-overview-dot mz-dot-orange" />
                    <span>Consecutive days active</span>
                  </div>
                </div>

                {/* 2. Total XP */}
                <div
                  className="mz-overview-card"
                  onClick={() => navigate("/progress")}
                  title="View XP breakdown"
                >
                  <div className="mz-overview-top">
                    <div className="mz-overview-icon-wrap mz-icon-xp">
                      <LuZap size={20} />
                    </div>
                    <span className="mz-overview-badge mz-badge-xp">{userLevelTier.tier}</span>
                  </div>
                  <div className="mz-overview-metric">
                    {codingStats.totalXp != null ? codingStats.totalXp : 0} <span className="mz-overview-unit">XP</span>
                  </div>
                  <div className="mz-overview-label">Total XP</div>
                  <div className="mz-overview-sub">
                    <span className="mz-overview-dot mz-dot-blue" />
                    <span>Earned across challenges</span>
                  </div>
                </div>

                {/* 3. Challenges Solved */}
                <div
                  className="mz-overview-card"
                  onClick={() => navigate("/coding?tab=challenges")}
                  title="Open algorithmic challenges"
                >
                  <div className="mz-overview-top">
                    <div className="mz-overview-icon-wrap mz-icon-challenges">
                      <LuCodeXml size={20} />
                    </div>
                  </div>
                  <div className="mz-overview-metric">
                    {codingStats.challengesSolvedCount || 0} <span className="mz-overview-total">/ 235</span>
                  </div>
                  <div className="mz-overview-label">Challenges Solved</div>
                  <div className="mz-overview-sub">
                    <span className="mz-overview-dot mz-dot-emerald" />
                    <span>Practice problems completed</span>
                  </div>
                </div>

                {/* 4. Earned Credentials */}
                <div
                  className="mz-overview-card"
                  onClick={() => navigate("/certificates")}
                  title="View certificates"
                >
                  <div className="mz-overview-top">
                    <div className="mz-overview-icon-wrap mz-icon-certs">
                      <LuAward size={20} />
                    </div>
                  </div>
                  <div className="mz-overview-metric">
                    {certHistory.certificates?.length || 0} <span className="mz-overview-unit">Earned</span>
                  </div>
                  <div className="mz-overview-label">Certificates Earned</div>
                  <div className="mz-overview-sub">
                    <span className="mz-overview-dot mz-dot-purple" />
                    <span>Verified credentials</span>
                  </div>
                </div>
              </div>

              {/* Section D: Focus Grid (Continue Learning + Problem of the Day) */}
              <div className="mz-dash-focus-grid">
                {/* Continue Learning Card */}
                <div className="mz-focus-card mz-continue-card">
                  <div className="mz-focus-card-header">
                    <div className="mz-focus-pill mz-pill-blue">
                      <LuBookOpen size={13} />
                      <span>Continue Learning</span>
                    </div>
                    <span className="mz-focus-track-category">{activeTrackInfo.category}</span>
                  </div>

                  <div className="mz-continue-body">
                    <h2 className="mz-continue-title">{activeTrackInfo.title}</h2>
                    <div className="mz-continue-module-box">
                      <div className="mz-continue-module-tag">Current Module</div>
                      <div className="mz-continue-module-name">{activeTrackInfo.currentModule}</div>
                      <div className="mz-continue-nextup">
                        <span className="mz-nextup-label">Next Up:</span> {activeTrackInfo.nextUp}
                      </div>
                    </div>

                    <div className="mz-continue-progress-wrap">
                      <div className="mz-continue-progress-text">
                        <span className="mz-progress-lbl">Track Completion</span>
                        <span className="mz-progress-stat">
                          {activeTrackInfo.completedLessons} of {activeTrackInfo.totalLessons} lessons ({activeTrackInfo.progressPct}%)
                        </span>
                      </div>
                      <div className="mz-progress-bar-track">
                        <div
                          className="mz-progress-bar-fill"
                          style={{ width: `${Math.max(6, activeTrackInfo.progressPct)}%` }}
                        />
                      </div>
                    </div>

                    <div className="mz-continue-actions">
                      <button
                        type="button"
                        className="mz-btn-primary"
                        onClick={() => navigate(activeTrackInfo.route)}
                        id="mz-btn-continue-learning"
                      >
                        <span>Continue Learning</span>
                        <LuArrowRight size={16} />
                      </button>
                      <button
                        type="button"
                        className="mz-btn-secondary"
                        onClick={() => navigate("/coding?tab=learning_path")}
                      >
                        Browse All Tracks
                      </button>
                    </div>
                  </div>
                </div>

                {/* Problem of the Day Card */}
                <div className="mz-focus-card mz-pod-card">
                  <div className="mz-focus-card-header">
                    <div className="mz-focus-pill mz-pill-amber">
                      <LuFlame size={13} />
                      <span>Daily Challenge</span>
                    </div>
                    <div className="mz-pod-tags">
                      <span className="mz-tag-diff mz-diff-medium">Medium</span>
                      <span className="mz-tag-xp">+50 XP</span>
                    </div>
                  </div>

                  <div className="mz-pod-body">
                    <h3 className="mz-pod-title">Subarray Sum Equals K</h3>
                    <p className="mz-pod-desc">
                      Given an integer array nums and target integer k, return the total count of continuous subarrays whose elements sum to k.
                    </p>

                    <div className="mz-pod-specs">
                      <div className="mz-pod-spec-item">
                        <span className="mz-spec-k">Acceptance</span>
                        <span className="mz-spec-v">44.2%</span>
                      </div>
                      <div className="mz-pod-spec-item">
                        <span className="mz-spec-k">Time Limit</span>
                        <span className="mz-spec-v">1000ms</span>
                      </div>
                      <div className="mz-pod-spec-item">
                        <span className="mz-spec-k">Topic</span>
                        <span className="mz-spec-v">Hash Map • Prefix</span>
                      </div>
                    </div>

                    {showPodHint && (
                      <div className="mz-pod-hint-box">
                        <strong>Hint:</strong> Use a hash map storing cumulative sum frequencies to solve in single pass O(N) time and O(N) space.
                      </div>
                    )}

                    <div className="mz-pod-actions">
                      <button
                        type="button"
                        className="mz-btn-primary mz-btn-pod"
                        onClick={() => navigate("/coding?tab=challenges")}
                      >
                        <span>Solve Challenge</span>
                        <LuArrowRight size={15} />
                      </button>
                      <button
                        type="button"
                        className="mz-btn-ghost"
                        onClick={() => setShowPodHint((prev) => !prev)}
                      >
                        {showPodHint ? "Hide Hint" : "View Hint"}
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Section E: Quick Access Grid */}
              <div className="mz-dash-section">
                <div className="mz-dash-section-header">
                  <div>
                    <h2 className="mz-dash-section-title">Quick Access</h2>
                    <p className="mz-dash-section-sub">Jump into primary engineering disciplines and assessment modules</p>
                  </div>
                </div>

                <div className="mz-dash-quick-access-grid">
                  <div
                    className="mz-qa-card"
                    onClick={() => navigate("/coding?tab=challenges")}
                  >
                    <div className="mz-qa-icon mz-qa-blue">
                      <LuCodeXml size={20} />
                    </div>
                    <h3 className="mz-qa-title">DSA Challenges</h3>
                    <p className="mz-qa-desc">
                      230+ algorithmic problems across arrays, trees, dynamic programming, and graphs.
                    </p>
                    <div className="mz-qa-action">
                      <span>Enter Arena</span>
                      <LuArrowRight size={14} />
                    </div>
                  </div>

                  <div
                    className="mz-qa-card"
                    onClick={() => navigate("/coding?tab=learning_path")}
                  >
                    <div className="mz-qa-icon mz-qa-teal">
                      <LuBookOpen size={20} />
                    </div>
                    <h3 className="mz-qa-title">Learning Tracks</h3>
                    <p className="mz-qa-desc">
                      Structured step-by-step curricula in Python, Java, JavaScript, and C++.
                    </p>
                    <div className="mz-qa-action">
                      <span>Explore Tracks</span>
                      <LuArrowRight size={14} />
                    </div>
                  </div>

                  <div
                    className="mz-qa-card"
                    onClick={() => navigate("/coding?tab=projects")}
                  >
                    <div className="mz-qa-icon mz-qa-indigo">
                      <LuFolderGit2 size={20} />
                    </div>
                    <h3 className="mz-qa-title">Production Projects</h3>
                    <p className="mz-qa-desc">
                      Architect distributed systems, background queues, and production microservices.
                    </p>
                    <div className="mz-qa-action">
                      <span>View Projects</span>
                      <LuArrowRight size={14} />
                    </div>
                  </div>

                  <div
                    className="mz-qa-card"
                    onClick={() => navigate("/certificates")}
                  >
                    <div className="mz-qa-icon mz-qa-purple">
                      <LuAward size={20} />
                    </div>
                    <h3 className="mz-qa-title">Proctored Exams</h3>
                    <p className="mz-qa-desc">
                      Earn verified industry credentials with proctoring and audit reports.
                    </p>
                    <div className="mz-qa-action">
                      <span>Certifications</span>
                      <LuArrowRight size={14} />
                    </div>
                  </div>
                </div>
              </div>

              {/* Section F: Recent Activity */}
              <div className="mz-dash-section">
                <div className="mz-dash-section-header">
                  <div>
                    <h2 className="mz-dash-section-title">Recent Activity</h2>
                    <p className="mz-dash-section-sub">Your authenticated submissions, code verifications, and assessment results</p>
                  </div>
                  {combinedActivities.length > 0 && (
                    <button
                      type="button"
                      className="mz-dash-header-link"
                      onClick={() => navigate("/reports")}
                    >
                      <span>View Full History</span>
                      <LuArrowRight size={14} />
                    </button>
                  )}
                </div>

                <div className="mz-dash-recent-activity-card">
                  {combinedActivities.length > 0 ? (
                    <div className="mz-activity-table-wrapper">
                      <table className="mz-activity-table">
                        <thead>
                          <tr>
                            <th>Activity / Title</th>
                            <th>Category</th>
                            <th>Status & Score</th>
                            <th>Time</th>
                            <th style={{ textAlign: "right" }}>Action</th>
                          </tr>
                        </thead>
                        <tbody>
                          {combinedActivities.map((act) => {
                            const isPass = act.status === "PASSED";
                            return (
                              <tr key={act.id} className="mz-activity-row">
                                <td>
                                  <div className="mz-act-title-wrap">
                                    <div className={`mz-act-icon ${isPass ? "mz-act-pass" : "mz-act-fail"}`}>
                                      {isPass ? <LuCircleCheck size={16} /> : <LuFileText size={16} />}
                                    </div>
                                    <div>
                                      <div className="mz-act-title">{act.title}</div>
                                      <div className="mz-act-meta">
                                        <span className="mz-act-tag">{act.tag}</span>
                                        {act.runtime && <span>• {act.runtime}</span>}
                                      </div>
                                    </div>
                                  </div>
                                </td>
                                <td>
                                  <span className="mz-act-category">{act.category}</span>
                                </td>
                                <td>
                                  <div className="mz-act-result-cell">
                                    <span className={`mz-act-status-pill ${isPass ? "mz-pill-pass" : "mz-pill-fail"}`}>
                                      {act.statusLabel}
                                    </span>
                                    {act.score && <span className="mz-act-score">{act.score}</span>}
                                  </div>
                                </td>
                                <td>
                                  <span className="mz-act-time">{formatActivityTime(act.timestamp)}</span>
                                </td>
                                <td style={{ textAlign: "right" }}>
                                  <button
                                    type="button"
                                    className="mz-btn-row-action"
                                    onClick={() => navigate(act.actionUrl)}
                                  >
                                    <span>{act.actionLabel}</span>
                                    <LuArrowRight size={13} />
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <div className="mz-activity-empty-state">
                      <div className="mz-empty-icon-wrap">
                        <LuFileText size={28} />
                      </div>
                      <h4 className="mz-empty-title">No Recent Submissions Yet</h4>
                      <p className="mz-empty-desc">
                        As you solve coding challenges, complete curriculum modules, and take proctored assessments, your real activity and verification audits will appear here.
                      </p>
                      <button
                        type="button"
                        className="mz-btn-primary mz-btn-empty"
                        onClick={() => navigate("/coding?tab=challenges")}
                      >
                        Start Your First Challenge
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* ================= LOGOUT CONFIRMATION MODAL ================= */}
      {isLogoutModalOpen && (
        <div className="mz-modal-backdrop" onClick={() => setIsLogoutModalOpen(false)}>
          <div className="mz-modal-box" onClick={(e) => e.stopPropagation()}>
            <h2 className="mz-modal-title">Log Out</h2>
            <p className="mz-modal-text">Are you sure you want to log out of Mastery Zone?</p>
            <div className="mz-modal-actions">
              <button
                type="button"
                className="mz-modal-btn-cancel"
                onClick={() => setIsLogoutModalOpen(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="mz-modal-btn-confirm"
                onClick={handleLogoutConfirm}
              >
                Yes, Log Out
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================= LOG ACTIVITY MODAL WITH CONFIRMATION SCREEN ================= */}
      {isLogActivityModalOpen && (
        <div className="mz-modal-backdrop" onClick={handleCloseLogActivityModal}>
          <div
            className="mz-modal-box mz-log-activity-modal"
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: isLogConfirmed ? "460px" : "540px" }}
          >
            {isLogConfirmed && confirmedActivityData ? (
              /* Confirmation Success Screen */
              <div className="mz-log-confirm-view" data-testid="log-activity-confirmation-screen">
                <div className="mz-log-confirm-badge">
                  <LuCircleCheck size={36} color="#10b981" />
                </div>
                <h3 className="mz-log-confirm-title">Activity Logged Successfully!</h3>
                <p className="mz-log-confirm-sub">Your progress and experience points have been verified and saved to your profile.</p>

                <div className="mz-log-confirm-summary-card">
                  <div className="mz-log-confirm-row">
                    <span className="mz-log-confirm-label">Learning Track</span>
                    <span className="mz-log-confirm-val mz-track-pill">{confirmedActivityData.track}</span>
                  </div>
                  <div className="mz-log-confirm-row">
                    <span className="mz-log-confirm-label">Activity Type</span>
                    <span className="mz-log-confirm-val">{confirmedActivityData.task}</span>
                  </div>
                  <div className="mz-log-confirm-row">
                    <span className="mz-log-confirm-label">Topic / Lesson</span>
                    <span className="mz-log-confirm-val" style={{ fontWeight: 600 }}>{confirmedActivityData.moduleName}</span>
                  </div>
                  <div className="mz-log-confirm-row">
                    <span className="mz-log-confirm-label">Duration</span>
                    <span className="mz-log-confirm-val">{confirmedActivityData.hoursSpent} hrs</span>
                  </div>
                  <div className="mz-log-confirm-row">
                    <span className="mz-log-confirm-label">Earned XP</span>
                    <span className="mz-log-confirm-val mz-xp-tag">+{confirmedActivityData.xpEarned} XP</span>
                  </div>
                </div>

                <button
                  type="button"
                  className="mz-modal-btn-confirm"
                  style={{ width: "100%", marginTop: "20px", padding: "12px", borderRadius: "12px" }}
                  onClick={handleCloseLogActivityModal}
                >
                  Done
                </button>
              </div>
            ) : (
              /* Log Activity Input Form */
              <>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "18px" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                    <div style={{ width: "36px", height: "36px", borderRadius: "10px", background: "var(--mz-blue-soft)", color: "#2563eb", display: "flex", alignItems: "center", justifyContent: "center" }}>
                      <LuPlus size={20} />
                    </div>
                    <div>
                      <h3 className="mz-modal-title" style={{ margin: 0, fontSize: "17px" }}>Log Learning Activity</h3>
                      <p style={{ margin: "2px 0 0", fontSize: "12px", color: "var(--mz-text-muted)" }}>Record verified lessons, study hours, or workouts</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="mz-search-clear-btn"
                    onClick={handleCloseLogActivityModal}
                    title="Close"
                    style={{ background: "none", border: "none", cursor: "pointer", color: "var(--mz-text-muted)" }}
                  >
                    <LuX size={18} />
                  </button>
                </div>

                <form onSubmit={handleLogActivitySubmit} className="mz-p-modal-form">
                  <div style={{ marginBottom: "14px" }}>
                    <label style={{ display: "block", fontSize: "12.5px", fontWeight: 600, color: "var(--mz-text-secondary)", marginBottom: "6px" }}>
                      Learning Track
                    </label>
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: "8px" }}>
                      {[
                        { key: "CODING", name: "Algorithms & DSA" },
                        { key: "SYSTEMS", name: "System Architecture" },
                        { key: "PROJECTS", name: "Software Projects" },
                        { key: "EXAM", name: "Proctored Exam Prep" },
                      ].map((t) => (
                        <button
                          type="button"
                          key={t.key}
                          onClick={() => setLogActivityForm({ ...logActivityForm, track: t.key })}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: "8px",
                            padding: "8px 12px",
                            borderRadius: "10px",
                            border: logActivityForm.track === t.key ? "1.5px solid #2563eb" : "1px solid var(--mz-border)",
                            background: logActivityForm.track === t.key ? "var(--mz-blue-soft)" : "var(--mz-surface)",
                            color: logActivityForm.track === t.key ? "#2563eb" : "var(--mz-text-body)",
                            fontWeight: logActivityForm.track === t.key ? 700 : 500,
                            cursor: "pointer",
                            fontSize: "13px",
                            transition: "all 0.15s ease",
                          }}
                        >
                          <InterestBadge type="CODING" />
                          <span>{t.name}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div style={{ marginBottom: "14px" }}>
                    <label style={{ display: "block", fontSize: "12.5px", fontWeight: 600, color: "var(--mz-text-secondary)", marginBottom: "6px" }}>
                      Activity Type
                    </label>
                    <select
                      className="mz-search-bar-input"
                      style={{ padding: "8px 12px", borderRadius: "10px", width: "100%", background: "var(--mz-input-bg-subtle)", color: "var(--mz-input-text)", boxSizing: "border-box" }}
                      value={logActivityForm.task}
                      onChange={(e) => setLogActivityForm({ ...logActivityForm, task: e.target.value })}
                    >
                      <option value="Completed a lesson">Completed a lesson</option>
                      <option value="Algorithm challenge solved">Algorithm challenge solved</option>
                      <option value="Joined study group">Joined study group</option>
                      <option value="Built software component">Built software component</option>
                      <option value="Code review & documentation">Code review & documentation</option>
                      <option value="Practice session completed">Practice session completed</option>
                      <option value="Module exam passed">Module exam passed</option>
                    </select>
                  </div>

                  <div style={{ marginBottom: "14px" }}>
                    <label style={{ display: "block", fontSize: "12.5px", fontWeight: 600, color: "var(--mz-text-secondary)", marginBottom: "6px" }}>
                      Lesson / Topic Name
                    </label>
                    <input
                      type="text"
                      className="mz-search-bar-input"
                      style={{ padding: "8px 12px", borderRadius: "10px", width: "100%", background: "var(--mz-input-bg-subtle)", color: "var(--mz-input-text)", boxSizing: "border-box" }}
                      placeholder="e.g. Python - Control Flow & Conditionals"
                      value={logActivityForm.moduleName}
                      onChange={(e) => setLogActivityForm({ ...logActivityForm, moduleName: e.target.value })}
                      required
                    />
                  </div>

                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px", marginBottom: "18px" }}>
                    <div>
                      <label style={{ display: "block", fontSize: "12.5px", fontWeight: 600, color: "var(--mz-text-secondary)", marginBottom: "6px" }}>
                        Study Hours
                      </label>
                      <select
                        className="mz-search-bar-input"
                        style={{ padding: "8px 12px", borderRadius: "10px", width: "100%", background: "var(--mz-input-bg-subtle)", color: "var(--mz-input-text)", boxSizing: "border-box" }}
                        value={logActivityForm.hoursSpent}
                        onChange={(e) => setLogActivityForm({ ...logActivityForm, hoursSpent: e.target.value })}
                      >
                        <option value="0.5">0.5 hrs (30m)</option>
                        <option value="0.75">0.75 hrs (45m)</option>
                        <option value="1.0">1.0 hr (60m)</option>
                        <option value="1.5">1.5 hrs</option>
                        <option value="2.0">2.0 hrs</option>
                        <option value="3.0">3.0 hrs</option>
                      </select>
                    </div>

                    <div>
                      <label style={{ display: "block", fontSize: "12.5px", fontWeight: 600, color: "var(--mz-text-secondary)", marginBottom: "6px" }}>
                        XP Earned
                      </label>
                      <select
                        className="mz-search-bar-input"
                        style={{ padding: "8px 12px", borderRadius: "10px", width: "100%", background: "var(--mz-input-bg-subtle)", color: "var(--mz-input-text)", boxSizing: "border-box" }}
                        value={logActivityForm.xpEarned}
                        onChange={(e) => setLogActivityForm({ ...logActivityForm, xpEarned: e.target.value })}
                      >
                        <option value="15">+15 XP</option>
                        <option value="20">+20 XP</option>
                        <option value="30">+30 XP</option>
                        <option value="50">+50 XP</option>
                      </select>
                    </div>
                  </div>

                  <div className="mz-modal-actions" style={{ display: "flex", justifyContent: "flex-end", gap: "10px" }}>
                    <button
                      type="button"
                      className="mz-modal-btn-cancel"
                      onClick={handleCloseLogActivityModal}
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="mz-modal-btn-confirm"
                      disabled={isLoggingActivity}
                    >
                      {isLoggingActivity ? "Saving..." : "Log Activity"}
                    </button>
                  </div>
                </form>
              </>
            )}
          </div>
        </div>
      )}

      {/* ================= APP SETTINGS MODAL ================= */}
      {isSettingsModalOpen && (
        <div className="mz-modal-backdrop" onClick={() => setIsSettingsModalOpen(false)}>
          <div className="mz-modal-box mz-settings-modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 480 }}>
            <h2 className="mz-modal-title">App Settings</h2>

            <div style={{ padding: "12px 0", borderBottom: "1px solid var(--mz-border-subtle)" }}>
              <div className="mz-setting-info" style={{ marginBottom: 10 }}>
                <span className="mz-setting-name">Appearance & Theme</span>
                <span className="mz-setting-desc">Switch between Light, Dark, or System preference</span>
              </div>
              <ThemeToggle variant="cards" />
            </div>

            <div className="mz-setting-row">
              <div className="mz-setting-info">
                <span className="mz-setting-name">Email Notifications</span>
                <span className="mz-setting-desc">Receive updates about your learning tracks</span>
              </div>
              <label className="mz-switch">
                <input
                  type="checkbox"
                  checked={preferences.notifications}
                  onChange={(e) => handlePreferenceChange("notifications", e.target.checked)}
                />
                <span className="mz-slider" />
              </label>
            </div>

            <div className="mz-modal-actions" style={{ marginTop: "24px" }}>
              <button
                type="button"
                className="mz-modal-btn-confirm"
                style={{ width: "100%" }}
                onClick={() => setIsSettingsModalOpen(false)}
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
      {/* ================= IN-BROWSER VIDEO PLAYBACK MODAL ================= */}
      {activePlayingRecording && (
        <div
          className="mz-rec-modal-backdrop"
          onClick={() => setActivePlayingRecording(null)}
          data-testid="home-video-player-modal"
        >
          <div
            className="mz-rec-modal-dialog"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mz-rec-modal-header">
              <div>
                <div className="mz-rec-modal-title-row">
                  <h3 className="mz-rec-modal-title">
                    {activePlayingRecording.title}
                  </h3>
                  <button
                    type="button"
                    className="mz-rec-rename-btn"
                    onClick={() => {
                      setRenameModalRecording(activePlayingRecording);
                      setRenameInput(activePlayingRecording.title);
                    }}
                    title="Rename Recording"
                  >
                    <LuPencil size={12} /> Rename
                  </button>
                </div>
                <p className="mz-rec-modal-meta">
                  <span>
                    Host: {activePlayingRecording.hostName} • {(() => {
                      const unique = Array.from(new Set((activePlayingRecording.participantNames || []).map((n) => String(n || "").trim()).filter(Boolean)));
                      const count = unique.length > 0 ? unique.length : (activePlayingRecording.participantsCount || 1);
                      return `${count} participant${count === 1 ? "" : "s"}`;
                    })()}
                  </span>
                  <span className="mz-rec-duration-pill">
                    <LuClock size={12} />
                    Exact Duration: {(() => {
                      const t = Math.max(0, Math.round(activePlayingRecording.durationSeconds || 0));
                      const h = Math.floor(t / 3600);
                      const m = Math.floor((t % 3600) / 60);
                      const s = t % 60;
                      return h > 0
                        ? `${h}:${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`
                        : `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
                    })()}
                  </span>
                </p>
              </div>
              <button
                type="button"
                className="mz-rec-close-btn"
                onClick={() => setActivePlayingRecording(null)}
                aria-label="Close recording player"
              >
                <LuX size={19} />
              </button>
            </div>

            <div className="mz-rec-video-stage">
              <React.Suspense fallback={<div style={{ color: "#94a3b8", fontSize: "0.85rem", padding: "48px" }}>Loading recording player...</div>}>
                <RecordingVideo
                  ref={videoPlayerRef}
                  recording={activePlayingRecording}
                  controls
                  preload="auto"
                  playsInline
                  errorStyle={{ borderRadius: 14 }}
                  onLoadedMetadata={(e) => {
                    if (e.target.duration && isFinite(e.target.duration) && e.target.duration > 0) {
                      const d = Math.round(e.target.duration);
                      if (Math.abs((activePlayingRecording.durationSeconds || 0) - d) > 1) {
                        setActivePlayingRecording((prev) => (prev ? { ...prev, durationSeconds: d } : prev));
                      }
                    }
                    e.target.play?.().catch(() => {});
                  }}
                  onError={(err) => {
                    console.warn("Meeting recording stream notice:", err);
                  }}
                  onTimeUpdate={() => {
                    if (videoPlayerRef.current) {
                      const now = Date.now();
                      if (!videoSeekThrottleRef.current || now - videoSeekThrottleRef.current > 2000) {
                        videoSeekThrottleRef.current = now;
                        const uId = user?._id || user?.id || user?.userId || "guest";
                        try {
                          localStorage.setItem(
                            `mz_${uId}_rec_seek_${activePlayingRecording.recordingId}`,
                            Math.floor(videoPlayerRef.current.currentTime)
                          );
                        } catch {}
                      }
                    }
                  }}
                  onPause={() => {
                    if (videoPlayerRef.current) {
                      const uId = user?._id || user?.id || user?.userId || "guest";
                      try {
                        localStorage.setItem(
                          `mz_${uId}_rec_seek_${activePlayingRecording.recordingId}`,
                          Math.floor(videoPlayerRef.current.currentTime)
                        );
                      } catch {}
                    }
                  }}
                  style={{ width: "100%", maxHeight: 480, outline: "none", transform: "translateZ(0)" }}
                  data-testid="home-video-player-element"
                />
              </React.Suspense>
            </div>

            {/* Video Controls Toolbar: Speed, Duration, Sharing, Bookmarks */}
            <div className="mz-rec-modal-toolbar">
              {/* Playback Speed Switcher */}
              <div className="mz-rec-speed-group">
                <span className="mz-rec-speed-label">Speed:</span>
                {[0.5, 1, 1.25, 1.5, 2].map((spd) => (
                  <button
                    key={spd}
                    type="button"
                    className={`mz-rec-speed-btn ${playbackSpeed === spd ? "active" : ""}`}
                    onClick={() => {
                      setPlaybackSpeed(spd);
                      if (videoPlayerRef.current) {
                        videoPlayerRef.current.playbackRate = spd;
                      }
                    }}
                  >
                    {spd}x
                  </button>
                ))}
              </div>

              {/* Action Buttons */}
              <div className="mz-rec-actions-group">
                <button
                  type="button"
                  className="mz-rec-share-btn"
                  onClick={() => handleShareRecording(activePlayingRecording)}
                >
                  <LuShare2 size={13} /> Share Link
                </button>
                <a
                  href={getRecordingStreamUrl(activePlayingRecording, { download: true })}
                  download={`${activePlayingRecording.title}.webm`}
                  className="mz-rec-download-btn"
                  data-testid="home-modal-download-btn"
                >
                  <LuDownload size={13} /> Download
                </a>
              </div>
            </div>

            {/* Chapters & Bookmarks Row */}
            <div className="mz-rec-panels-grid">
              {/* Chapters List */}
              <div className="mz-rec-panel-card">
                <div className="mz-rec-panel-title chapters">
                  <LuClock size={14} /> Chapters
                </div>
                {activePlayingRecording.chapters && activePlayingRecording.chapters.length > 0 ? (
                  <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    {activePlayingRecording.chapters.map((ch, idx) => {
                      const m = Math.floor(ch.timestampSeconds / 60);
                      const s = ch.timestampSeconds % 60;
                      return (
                        <div
                          key={idx}
                          className="mz-rec-item-row"
                          onClick={() => {
                            if (videoPlayerRef.current) {
                              videoPlayerRef.current.currentTime = ch.timestampSeconds;
                            }
                          }}
                        >
                          <span className="mz-rec-item-time">
                            {String(m).padStart(2, "0")}:{String(s).padStart(2, "0")}
                          </span>
                          <span className="mz-rec-item-text">{ch.title}</span>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <span className="mz-rec-panel-empty">No chapters set</span>
                )}
              </div>

              {/* Bookmarks & Add Bookmark */}
              <div className="mz-rec-panel-card">
                <div className="mz-rec-panel-title bookmarks">
                  <LuBookmark size={14} /> Saved Bookmarks
                </div>
                <div style={{ maxHeight: 100, overflowY: "auto", display: "flex", flexDirection: "column", gap: 6 }}>
                  {activePlayingRecording.bookmarks && activePlayingRecording.bookmarks.length > 0 ? (
                    activePlayingRecording.bookmarks.map((bm, idx) => {
                      const m = Math.floor(bm.timestampSeconds / 60);
                      const s = bm.timestampSeconds % 60;
                      return (
                        <div
                          key={idx}
                          className="mz-rec-item-row"
                          onClick={() => {
                            if (videoPlayerRef.current) {
                              videoPlayerRef.current.currentTime = bm.timestampSeconds;
                            }
                          }}
                        >
                          <span className="mz-rec-item-time bm">
                            {String(m).padStart(2, "0")}:{String(s).padStart(2, "0")}
                          </span>
                          <span className="mz-rec-item-text">{bm.note}</span>
                        </div>
                      );
                    })
                  ) : (
                    <span className="mz-rec-panel-empty">No custom bookmarks yet</span>
                  )}
                </div>

                {/* Add Bookmark Form */}
                <form onSubmit={handleAddBookmark} className="mz-rec-bookmark-form">
                  <input
                    type="text"
                    className="mz-rec-bookmark-input"
                    placeholder="Bookmark note at current second..."
                    value={newBookmarkNote}
                    onChange={(e) => setNewBookmarkNote(e.target.value)}
                  />
                  <button type="submit" className="mz-rec-bookmark-save">
                    + Save
                  </button>
                </form>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Share Toast */}
      {shareToast && (
        <div
          style={{
            position: "fixed",
            bottom: 24,
            right: 24,
            background: "#0f172a",
            color: "#ffffff",
            padding: "10px 18px",
            borderRadius: 10,
            boxShadow: "0 10px 25px rgba(0,0,0,0.2)",
            zIndex: 999999,
            display: "flex",
            alignItems: "center",
            gap: 10,
            fontSize: 13,
            fontWeight: 600,
            animation: "mzFadeIn 0.2s ease-out",
          }}
        >
          <LuCheck color="#22c55e" size={16} />
          <span>{shareToast}</span>
        </div>
      )}

      {/* ================= RENAME RECORDING MODAL ================= */}
      {renameModalRecording && (
        <div
          className="mz-modal-backdrop"
          style={{ zIndex: 99999 }}
          onClick={() => setRenameModalRecording(null)}
        >
          <div
            className="mz-modal-box"
            style={{ maxWidth: 440 }}
            onClick={(e) => e.stopPropagation()}
            data-testid="home-rename-modal"
          >
            <h3 className="mz-modal-title">Rename Recording</h3>
            <p className="mz-modal-subtitle">
              Enter a new title for this recorded session:
            </p>
            <form onSubmit={handleRenameRecordingSubmit}>
              <input
                type="text"
                className="mz-rename-input"
                style={{
                  width: "100%",
                  padding: "9px 12px",
                  borderRadius: 8,
                  border: "1px solid var(--mz-input-border)",
                  background: "var(--mz-input-bg)",
                  color: "var(--mz-input-text)",
                  fontSize: 14,
                  marginTop: 10,
                  marginBottom: 16,
                  outline: "none",
                }}
                value={renameInput}
                onChange={(e) => setRenameInput(e.target.value)}
                autoFocus
                required
                data-testid="home-rename-input"
              />
              <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
                <button
                  type="button"
                  className="mz-modal-btn-cancel"
                  onClick={() => setRenameModalRecording(null)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="mz-modal-btn-confirm"
                  data-testid="home-confirm-rename-btn"
                >
                  Save Title
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Proctored Certification Exam Workspace Modal */}
      {activeCertExamModal && (
        <React.Suspense fallback={<div style={{ position: "fixed", inset: 0, zIndex: 9999, display: "flex", alignItems: "center", justifyContent: "center", background: "rgba(0,0,0,0.8)", color: "#fff" }}>Loading Certification Exam...</div>}>
          <CertificationExamWorkspace
            certId={activeCertExamModal.id || "dsa_cert"}
            certTitle={activeCertExamModal.name || "Data Structures & Algorithms (DSA)"}
            onClose={() => setActiveCertExamModal(null)}
            onCompleted={() => {
              setActiveCertExamModal(null);
              fetchCertHistory();
            }}
          />
        </React.Suspense>
      )}
    </div>
  );
};

export default Home;
