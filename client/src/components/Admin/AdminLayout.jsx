import React, { useState, useEffect, useRef, useMemo } from "react";
import { Link, useLocation, useNavigate, Outlet } from "react-router-dom";
import "./Admin.css";
import AdminNotificationDropdown from "./AdminNotificationDropdown.jsx";
import ThemeToggle from "../ThemeToggle.jsx";
import SpotlightSearchModal from "../SpotlightSearchModal.jsx";
import { getSearchShortcutLabel, matchesSpotlightShortcut } from "../../utils/osShortcut.js";
import { performGlobalLogout } from "../../utils/sessionAuth.js";
import { getSharedSocket, releaseSharedSocket } from "../../utils/socketClient.js";
import { deduplicatedFetch, invalidateCachePattern } from "../../utils/apiClient.js";
import logoIcon from "../../assets/logo_icon_transparent.png";
import {
  LuLayoutGrid,
  LuUsers,
  LuActivity,
  LuTrendingUp,
  LuCode,
  LuFileText,
  LuShield,
  LuChartBar,
  LuVideo,
  LuDatabase,
  LuSettings,
  LuSearch,
  LuChevronDown,
  LuLogOut,
  LuExternalLink,
  LuMenu,
  LuX,
  LuGraduationCap,
  LuLifeBuoy,
} from "react-icons/lu";

const API_BASE = import.meta.env.VITE_API_URL || "";

function mapNotificationToNavId(notif = {}) {
  const type = String(notif.type || "").toLowerCase();
  const url = String(notif.actionUrl || "").toLowerCase();
  if (url.includes("/admin/users") || type.includes("regist") || type.includes("user")) return "users";
  if (url.includes("/admin/proctoring") || type.includes("proctor")) return "proctoring";
  if (url.includes("/admin/recordings") || type.includes("record")) return "recordings";
  if (url.includes("/admin/help") || type.includes("support") || type.includes("ticket")) return "support";
  if (url.includes("/admin/reports") || type.includes("report")) return "reports";
  if (url.includes("/admin/coding") || type.includes("coding") || type.includes("submission")) return "coding-analytics";
  if (url.includes("/admin/assessments") || type.includes("assess") || type.includes("cert")) return "assessments";
  if (url.includes("/admin/live-activity") || type.includes("activity") || type.includes("live")) return "live-activity";
  return "overview";
}

const NAV_ITEMS = [
  { id: "overview", label: "Overview", icon: LuLayoutGrid, path: "/admin/overview" },
  { id: "users", label: "Users", icon: LuUsers, path: "/admin/users" },
  { id: "live-activity", label: "Live Activity", icon: LuActivity, path: "/admin/live-activity" },
  { id: "learning-analytics", label: "Learning Analytics", icon: LuTrendingUp, path: "/admin/learning-analytics" },
  { id: "coding-analytics", label: "Coding Analytics", icon: LuCode, path: "/admin/coding-analytics" },
  { id: "assessments", label: "Assessments", icon: LuFileText, path: "/admin/assessments" },
  { id: "proctoring", label: "Proctoring", icon: LuShield, path: "/admin/proctoring" },
  { id: "reports", label: "Reports", icon: LuChartBar, path: "/admin/reports" },
  { id: "recordings", label: "Recordings", icon: LuVideo, path: "/admin/recordings" },
  { id: "storage", label: "Storage", icon: LuDatabase, path: "/admin/storage" },
  { id: "support", label: "Help & Support", icon: LuLifeBuoy, path: "/admin/help" },
  { id: "settings", label: "Settings", icon: LuSettings, path: "/admin/settings" },
];

const AdminLayout = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [profileDropdownOpen, setProfileDropdownOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [showSearchDropdown, setShowSearchDropdown] = useState(false);
  const [navCounts, setNavCounts] = useState({});
  const searchContainerRef = useRef(null);
  const profileDropdownRef = useRef(null);
  const [adminUser, setAdminUser] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem("user") || "{}");
    } catch {
      return {};
    }
  });

  const isMainAdmin =
    adminUser?.email?.toLowerCase().trim() === "yashashyashash1@gmail.com" ||
    adminUser?.isMainAdmin === true ||
    adminUser?.role === "SUPER_ADMIN";

  // Filter navigation items for secondary admins based on granted permissions
  const visibleNavItems = useMemo(() => {
    return NAV_ITEMS.filter((item) => {
      if (isMainAdmin) return true;
      if (item.id === "overview") return true;
      // Settings tab is exclusive to Main Admin
      if (item.id === "settings") return false;
      const permissions = adminUser?.adminPermissions || [];
      return permissions.includes("*") || permissions.includes(item.id);
    });
  }, [isMainAdmin, adminUser?.adminPermissions]);

  const matchingNavItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return visibleNavItems.filter((item) => item.label.toLowerCase().includes(q) || item.id.toLowerCase().includes(q));
  }, [searchQuery, visibleNavItems]);

  // Real-time Admin Socket Synchronization, Cache Invalidation & Left Navbar Notification Badges
  useEffect(() => {
    const fetchUnreadNavCounts = async () => {
      try {
        const token = localStorage.getItem("token");
        if (!token) return;
        const res = await deduplicatedFetch(`${API_BASE}/api/admin/notifications`, {
          headers: { Authorization: `Bearer ${token}` },
          cacheTtlMs: 1000,
        });
        if (res.ok) {
          const json = await res.json();
          const list = Array.isArray(json.notifications) ? json.notifications : [];
          const counts = {};
          for (const n of list) {
            if (!n.isRead) {
              const navId = mapNotificationToNavId(n);
              counts[navId] = (counts[navId] || 0) + 1;
            }
          }
          setNavCounts(counts);
        }
      } catch {
        // Ignore transient network errors
      }
    };

    fetchUnreadNavCounts();

    const socket = getSharedSocket();
    const joinAdminRoom = () => {
      const currentToken = localStorage.getItem("token") || "";
      if (currentToken) socket.emit("join_admin_monitoring", { token: currentToken });
    };
    const handleAdminAuthError = (err) => {
      console.warn("[AdminLayout] Admin socket authorization error:", err?.message || "Access denied");
    };
    const invalidateAdminCaches = () => {
      invalidateCachePattern("/api/admin");
      invalidateCachePattern("/api/support/admin");
    };
    const bumpNavCount = (navId) => {
      setNavCounts((prev) => ({ ...prev, [navId]: (prev[navId] || 0) + 1 }));
    };
    const handleAdminNotifReceived = (notif) => {
      if (!notif) return;
      bumpNavCount(mapNotificationToNavId(notif));
    };

    const socketNavMap = {
      NEW_USER_REGISTERED: "users",
      NEW_SUBMISSION: "coding-analytics",
      CODING_SUBMISSION_EVALUATED: "coding-analytics",
      NEW_REPORT: "reports",
      NEW_CERTIFICATE: "assessments",
      ASSESSMENT_MARKS_UPDATED: "assessments",
      NEW_RECORDING_SAVED: "recordings",
      NEW_SUPPORT_TICKET: "support",
      live_session_update: "live-activity",
      activity_logged: "live-activity",
    };

    const events = [
      "NEW_REPORT",
      "NEW_SUBMISSION",
      "NEW_CERTIFICATE",
      "ASSESSMENT_MARKS_UPDATED",
      "CODING_SUBMISSION_EVALUATED",
      "NEW_RECORDING_SAVED",
      "RECORDING_UPDATED",
      "RECORDING_DELETED",
      "RECORDINGS_PURGED",
      "NEW_SUPPORT_TICKET",
      "TICKET_UPDATED",
      "ADMINS_UPDATED",
      "live_session_update",
      "live_session_ended",
      "admin_notification",
      "NEW_USER_REGISTERED",
      "activity_logged",
    ];
    const eventHandlers = {};
    events.forEach((ev) => {
      eventHandlers[ev] = () => {
        invalidateAdminCaches();
        if (socketNavMap[ev]) bumpNavCount(socketNavMap[ev]);
      };
      socket.on(ev, eventHandlers[ev]);
    });

    joinAdminRoom();
    socket.on("connect", joinAdminRoom);
    socket.on("admin_auth_error", handleAdminAuthError);
    socket.on("admin_notification_received", handleAdminNotifReceived);
    socket.on("admin_notifications_updated", fetchUnreadNavCounts);

    return () => {
      socket.off("connect", joinAdminRoom);
      socket.off("admin_auth_error", handleAdminAuthError);
      socket.off("admin_notification_received", handleAdminNotifReceived);
      socket.off("admin_notifications_updated", fetchUnreadNavCounts);
      events.forEach((ev) => socket.off(ev, eventHandlers[ev]));
      releaseSharedSocket(socket);
    };
  }, []);

  const [isSpotlightOpen, setIsSpotlightOpen] = useState(false);
  const searchShortcutLabel = useMemo(() => getSearchShortcutLabel(), []);

  // Handle strict OS-aware Cmd+K (macOS) / Ctrl+K (Windows/Linux) shortcut and outside click
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (matchesSpotlightShortcut(e)) {
        e.preventDefault();
        e.stopPropagation();
        setShowSearchDropdown(false);
        setIsSpotlightOpen(true);
      }
      if (e.key === "Escape") {
        setShowSearchDropdown(false);
        setProfileDropdownOpen(false);
      }
    };
    const handleClickOutside = (e) => {
      if (searchContainerRef.current && !searchContainerRef.current.contains(e.target)) {
        setShowSearchDropdown(false);
      }
      if (profileDropdownRef.current && !profileDropdownRef.current.contains(e.target)) {
        setProfileDropdownOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, []);

  const handleLogout = () => {
    performGlobalLogout();
    navigate("/login", { replace: true });
  };

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      navigate(`/admin/users?search=${encodeURIComponent(searchQuery.trim())}`);
    }
  };

  return (
    <div className="mz-admin-portal">
      {/* ────────────────── DESKTOP & TABLET SIDEBAR ────────────────── */}
      <aside className={`mz-admin-sidebar ${mobileMenuOpen ? "mobile-open" : ""}`}>
        {/* Top: Logo & Platform Identity */}
        <div className="mz-admin-sidebar-top">
          <div className="mz-admin-logo-area">
            <Link
              to="/admin/overview"
              className="mz-admin-logo-link"
              title="Mastery Zone Admin Portal"
            >
              <img
                src={logoIcon}
                alt="Mastery Zone Logo"
                className="mz-admin-brand-logo"
              />
              <div className="mz-admin-logo-text">
                <span className="mz-admin-logo-title">Mastery Zone</span>
                <span className="mz-admin-logo-badge">ADMIN PORTAL</span>
              </div>
            </Link>
          </div>

          {/* Navigation Links List */}
          <nav className="mz-admin-nav-list">
            {visibleNavItems.map((item) => {
              const Icon = item.icon;
              const isActive =
                location.pathname === item.path ||
                (item.id === "overview" && (location.pathname === "/admin" || location.pathname === "/admin/"));

              const badgeCount = navCounts[item.id] || 0;

              return (
                <Link
                  key={item.id}
                  to={item.path}
                  onClick={() => {
                    setMobileMenuOpen(false);
                    if (badgeCount > 0) {
                      setNavCounts((prev) => ({ ...prev, [item.id]: 0 }));
                    }
                  }}
                  className={`mz-admin-nav-item ${isActive ? "active" : ""}`}
                >
                  <Icon className="mz-admin-nav-icon" />
                  <span>{item.label}</span>
                  {badgeCount > 0 && (
                    <span className="mz-admin-nav-badge" title={`${badgeCount} new notification(s)`}>
                      {badgeCount > 99 ? "99+" : badgeCount}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Bottom Sidebar: Clean Version & Copyright */}
        <div style={{ padding: "14px 20px", borderTop: "1px solid var(--mz-border-subtle)", fontSize: 11, color: "var(--mz-text-subtle)", display: "flex", alignItems: "center", justifyContent: "space-between", background: "var(--mz-sidebar-bg)" }}>
          <span>© 2026 MasteryZone</span>
          <span style={{ fontSize: 10, background: "var(--mz-surface-muted)", padding: "2px 6px", borderRadius: 4, fontWeight: 700, color: "var(--mz-text-muted)" }}>Admin v2.4</span>
        </div>
      </aside>

      {/* Mobile Drawer Overlay Backdrop */}
      {mobileMenuOpen && (
        <div
          className="mz-admin-mobile-backdrop"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* ────────────────── MAIN CONTENT WRAPPER ────────────────── */}
      <div className="mz-admin-main-wrap">
        {/* Top Header Bar */}
        <header className="mz-admin-header">
          {/* Left: Mobile Menu Toggle & Global Search */}
          <div style={{ display: "flex", alignItems: "center", gap: 12, flex: 1, minWidth: 0, maxWidth: 500 }}>
            <button
              type="button"
              className="mz-admin-mobile-toggle"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label="Toggle Navigation Menu"
              title={mobileMenuOpen ? "Close menu" : "Open menu"}
            >
              {mobileMenuOpen ? <LuX size={20} /> : <LuMenu size={20} />}
            </button>

            <div className="mz-admin-search-wrap" ref={searchContainerRef} style={{ position: "relative" }}>
            <LuSearch className="mz-admin-search-icon" />
            <input
              id="admin-global-search"
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setShowSearchDropdown(true);
              }}
              onFocus={() => {
                if (searchQuery.trim()) setShowSearchDropdown(true);
              }}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  setSearchQuery("");
                  setShowSearchDropdown(false);
                }
                if (e.key === "Enter" && searchQuery.trim()) {
                  setShowSearchDropdown(false);
                  navigate(`/admin/users?search=${encodeURIComponent(searchQuery.trim())}`);
                }
              }}
              placeholder="Search..."
              className="mz-admin-search-input"
            />
            {searchQuery ? (
              <button
                type="button"
                className="mz-admin-search-clear-btn"
                title="Clear search (Esc)"
                aria-label="Clear search"
                onClick={() => {
                  setSearchQuery("");
                  setShowSearchDropdown(false);
                }}
              >
                <LuX size={13} />
              </button>
            ) : (
              <span
                className="mz-search-shortcut-pill mz-spotlight-trigger-pill"
                style={{ position: "absolute", right: 10, top: "50%", transform: "translateY(-50%)" }}
                onClick={() => {
                  setShowSearchDropdown(false);
                  setIsSpotlightOpen(true);
                }}
                title={`Open Spotlight Search (${searchShortcutLabel})`}
              >
                {searchShortcutLabel}
              </span>
            )}

            {!isSpotlightOpen && showSearchDropdown && searchQuery.trim().length > 0 && (
              <div className="mz-global-search-dropdown">
                <div className="mz-global-search-header">
                  <span>Results for &ldquo;{searchQuery.trim()}&rdquo;</span>
                  <span className="mz-global-search-esc">Press ESC to dismiss</span>
                </div>

                {matchingNavItems.length > 0 && (
                  <div className="mz-global-search-group">
                    <div className="mz-global-search-group-title">
                      Admin Modules ({matchingNavItems.length})
                    </div>
                    {matchingNavItems.map((item) => {
                      const Icon = item.icon;
                      return (
                        <div
                          key={item.id}
                          className="mz-global-search-item"
                          onClick={() => {
                            setShowSearchDropdown(false);
                            navigate(item.path);
                          }}
                        >
                          <span className="mz-global-search-item-icon">
                            <Icon size={16} />
                          </span>
                          <div className="mz-global-search-item-content">
                            <div className="mz-global-search-item-title">{item.label}</div>
                            <div className="mz-global-search-item-sub">Go to {item.label} page</div>
                          </div>
                          <span className="mz-global-search-item-action">Open →</span>
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="mz-global-search-group">
                  <div className="mz-global-search-group-title">Deep Search</div>
                  <div
                    className="mz-global-search-item"
                    onClick={() => {
                      setShowSearchDropdown(false);
                      navigate(`/admin/users?search=${encodeURIComponent(searchQuery.trim())}`);
                    }}
                  >
                    <span className="mz-global-search-item-icon">👥</span>
                    <div className="mz-global-search-item-content">
                      <div className="mz-global-search-item-title">Search Users</div>
                      <div className="mz-global-search-item-sub">Find &ldquo;{searchQuery.trim()}&rdquo; in user directory</div>
                    </div>
                    <span className="mz-global-search-item-action">Search Users →</span>
                  </div>

                  <div
                    className="mz-global-search-item"
                    onClick={() => {
                      setShowSearchDropdown(false);
                      navigate(`/admin/assessments?search=${encodeURIComponent(searchQuery.trim())}`);
                    }}
                  >
                    <span className="mz-global-search-item-icon">📝</span>
                    <div className="mz-global-search-item-content">
                      <div className="mz-global-search-item-title">Search Assessments</div>
                      <div className="mz-global-search-item-sub">Find submissions & exams for &ldquo;{searchQuery.trim()}&rdquo;</div>
                    </div>
                    <span className="mz-global-search-item-action">Search Assessments →</span>
                  </div>

                  <div
                    className="mz-global-search-item"
                    onClick={() => {
                      setShowSearchDropdown(false);
                      navigate(`/admin/reports?search=${encodeURIComponent(searchQuery.trim())}`);
                    }}
                  >
                    <span className="mz-global-search-item-icon">📊</span>
                    <div className="mz-global-search-item-content">
                      <div className="mz-global-search-item-title">Search Reports</div>
                      <div className="mz-global-search-item-sub">Find evaluation reports for &ldquo;{searchQuery.trim()}&rdquo;</div>
                    </div>
                    <span className="mz-global-search-item-action">Search Reports →</span>
                  </div>
                </div>
              </div>
            )}
          </div>

          <SpotlightSearchModal
            isOpen={isSpotlightOpen}
            onClose={() => setIsSpotlightOpen(false)}
            searchQuery={searchQuery}
            onSearchChange={(val) => setSearchQuery(val)}
            onClear={() => setSearchQuery("")}
            placeholder="Search admin modules, users, assessments, reports..."
            resultCount={matchingNavItems.length + 3}
            ariaLabel="Admin Spotlight Search"
            onKeyDown={(e) => {
              if (e.key === "Enter" && searchQuery.trim()) {
                e.preventDefault();
                setIsSpotlightOpen(false);
                setShowSearchDropdown(false);
                navigate(`/admin/users?search=${encodeURIComponent(searchQuery.trim())}`);
              }
            }}
            renderResults={() => (
              <div className="mz-global-search-dropdown">
                <div className="mz-global-search-header">
                  <span>Results for &ldquo;{searchQuery.trim()}&rdquo;</span>
                  <span className="mz-global-search-esc"><kbd>ESC</kbd> to dismiss</span>
                </div>

                {matchingNavItems.length > 0 && (
                  <div className="mz-global-search-group">
                    <div className="mz-global-search-group-title">
                      Admin Modules ({matchingNavItems.length})
                    </div>
                    {matchingNavItems.map((item) => {
                      const Icon = item.icon;
                      return (
                        <div
                          key={item.id}
                          className="mz-global-search-item"
                          onClick={() => {
                            setIsSpotlightOpen(false);
                            setShowSearchDropdown(false);
                            navigate(item.path);
                          }}
                        >
                          <span className="mz-global-search-item-icon">
                            <Icon size={16} />
                          </span>
                          <div className="mz-global-search-item-content">
                            <div className="mz-global-search-item-title">{item.label}</div>
                            <div className="mz-global-search-item-sub">Go to {item.label} page</div>
                          </div>
                          <span className="mz-global-search-item-action">Open →</span>
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="mz-global-search-group">
                  <div className="mz-global-search-group-title">Deep Search</div>
                  <div
                    className="mz-global-search-item"
                    onClick={() => {
                      setIsSpotlightOpen(false);
                      setShowSearchDropdown(false);
                      navigate(`/admin/users?search=${encodeURIComponent(searchQuery.trim())}`);
                    }}
                  >
                    <span className="mz-global-search-item-icon">👥</span>
                    <div className="mz-global-search-item-content">
                      <div className="mz-global-search-item-title">Search Users</div>
                      <div className="mz-global-search-item-sub">Find &ldquo;{searchQuery.trim()}&rdquo; in user directory</div>
                    </div>
                    <span className="mz-global-search-item-action">Search Users →</span>
                  </div>

                  <div
                    className="mz-global-search-item"
                    onClick={() => {
                      setIsSpotlightOpen(false);
                      setShowSearchDropdown(false);
                      navigate(`/admin/assessments?search=${encodeURIComponent(searchQuery.trim())}`);
                    }}
                  >
                    <span className="mz-global-search-item-icon">📝</span>
                    <div className="mz-global-search-item-content">
                      <div className="mz-global-search-item-title">Search Assessments</div>
                      <div className="mz-global-search-item-sub">Find submissions & exams for &ldquo;{searchQuery.trim()}&rdquo;</div>
                    </div>
                    <span className="mz-global-search-item-action">Search Assessments →</span>
                  </div>

                  <div
                    className="mz-global-search-item"
                    onClick={() => {
                      setIsSpotlightOpen(false);
                      setShowSearchDropdown(false);
                      navigate(`/admin/reports?search=${encodeURIComponent(searchQuery.trim())}`);
                    }}
                  >
                    <span className="mz-global-search-item-icon">📊</span>
                    <div className="mz-global-search-item-content">
                      <div className="mz-global-search-item-title">Search Reports</div>
                      <div className="mz-global-search-item-sub">Find evaluation reports for &ldquo;{searchQuery.trim()}&rdquo;</div>
                    </div>
                    <span className="mz-global-search-item-action">Search Reports →</span>
                  </div>
                </div>
              </div>
            )}
          />
        </div>

          {/* Right: Theme Toggle, Notifications & Admin Profile */}
          <div className="mz-admin-header-right">
            <ThemeToggle />

            {/* Real-Time Admin Notification Center */}
            <AdminNotificationDropdown />

            {/* Profile Dropdown */}
            <div
              className="mz-admin-profile-container"
              ref={profileDropdownRef}
            >
              <button
                type="button"
                onClick={() => setProfileDropdownOpen((prev) => !prev)}
                className={`mz-admin-profile-btn ${profileDropdownOpen ? "active" : ""}`}
                aria-expanded={profileDropdownOpen}
                title="Super Admin Profile Menu"
              >
                <div className="mz-admin-avatar">
                  {adminUser?.fullName ? adminUser.fullName.charAt(0).toUpperCase() : "A"}
                </div>
                <span className="mz-admin-name">{adminUser?.fullName || "Admin"}</span>
                <LuChevronDown className={`mz-c-user-chevron ${profileDropdownOpen ? "open" : ""}`} style={{ width: 14, height: 14 }} />
              </button>

              {/* Profile Dropdown Menu */}
              {profileDropdownOpen && (
                <div
                  className="mz-c-user-dropdown mz-admin-user-dropdown"
                  style={{ top: "calc(100% + 10px)", right: 0 }}
                >
                  <div className="mz-c-dropdown-header-card">
                    <div className="mz-c-dropdown-avatar-wrap">
                      <div className="mz-c-dropdown-avatar" style={{ background: 'linear-gradient(135deg, #6366f1 0%, #4f46e5 100%)' }}>
                        {adminUser?.fullName ? adminUser.fullName.charAt(0).toUpperCase() : "A"}
                      </div>
                      <span className="mz-c-dropdown-status-dot" title="Active session" />
                    </div>
                    <div className="mz-c-dropdown-header-info">
                      <div className="mz-c-dropdown-name-row">
                        <strong className="mz-c-dropdown-name" title={adminUser?.fullName || "Admin"}>
                          {adminUser?.fullName || (isMainAdmin ? "Main Admin" : "Administrator")}
                        </strong>
                        <span className="mz-c-role-badge">
                          {isMainAdmin ? "Super Admin" : "Admin"}
                        </span>
                      </div>
                      <span className="mz-c-dropdown-sub" title={adminUser?.email || "yashashyashash1@gmail.com"}>
                        {adminUser?.email || "yashashyashash1@gmail.com"}
                      </span>
                    </div>
                  </div>

                  <div className="mz-c-dropdown-divider" />

                  <div
                    className="mz-c-dropdown-item"
                    onClick={() => {
                      setProfileDropdownOpen(false);
                      navigate("/home");
                    }}
                  >
                    <span className="mz-c-dropdown-item-icon">
                      <LuExternalLink size={16} />
                    </span>
                    <div className="mz-c-dropdown-item-content">
                      <span className="mz-c-dropdown-item-title">Switch to Student View</span>
                      <span className="mz-c-dropdown-item-desc">Return to learner dashboard</span>
                    </div>
                  </div>

                  {isMainAdmin && (
                    <div
                      className="mz-c-dropdown-item"
                      onClick={() => {
                        setProfileDropdownOpen(false);
                        navigate("/admin/settings");
                      }}
                    >
                      <span className="mz-c-dropdown-item-icon">
                        <LuSettings size={16} />
                      </span>
                      <div className="mz-c-dropdown-item-content">
                        <span className="mz-c-dropdown-item-title">Admin Settings</span>
                        <span className="mz-c-dropdown-item-desc">System configs & moderation</span>
                      </div>
                    </div>
                  )}

                  <div className="mz-c-dropdown-divider" />

                  <div
                    className="mz-c-dropdown-item mz-c-item-danger"
                    onClick={() => {
                      setProfileDropdownOpen(false);
                      handleLogout();
                    }}
                  >
                    <span className="mz-c-dropdown-item-icon">
                      <LuLogOut size={16} />
                    </span>
                    <div className="mz-c-dropdown-item-content">
                      <span className="mz-c-dropdown-item-title">Sign Out</span>
                      <span className="mz-c-dropdown-item-desc">End current active session</span>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Dynamic Nested Route Content */}
        <main className="mz-admin-content">
          <Outlet />
        </main>
      </div>
    </div>
  );
};

export default AdminLayout;
