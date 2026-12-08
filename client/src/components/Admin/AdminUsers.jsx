import React, { useState, useEffect, useRef, useMemo } from "react";
import { createPortal } from "react-dom";
import { useSearchParams } from "react-router-dom";
import "./Admin.css";
import {
  LuUsers,
  LuUser,
  LuSearch,
  LuFilter,
  LuChevronLeft,
  LuChevronRight,
  LuShieldAlert,
  LuShieldCheck,
  LuEye,
  LuSmartphone,
  LuClock,
  LuFlame,
  LuKey,
  LuTrash2,
  LuAward,
  LuRefreshCw,
  LuCopy,
  LuCheck,
  LuMail,
  LuX,
} from "react-icons/lu";
import { toast } from "react-toastify";
import AdminPagination from "./AdminPagination.jsx";
import { deduplicatedFetch, invalidateCachePattern } from "../../utils/apiClient";
import { getSharedSocket, releaseSharedSocket } from "../../utils/socketClient";

const AdminUserDetailModal = React.lazy(() => import("./AdminUserDetailModal.jsx"));

const API_BASE = import.meta.env.VITE_API_URL || "";

function generateStrongPassword(length = 14) {
  const upper = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const lower = "abcdefghijkmnopqrstuvwxyz";
  const digits = "23456789";
  const symbols = "!@#$%^*()-_=+";
  const all = upper + lower + digits + symbols;

  const randomIndex = (max) => {
    if (typeof window !== "undefined" && window.crypto?.getRandomValues) {
      const arr = new Uint32Array(1);
      window.crypto.getRandomValues(arr);
      return arr[0] % max;
    }
    return Math.floor(Math.random() * max);
  };

  const chars = [
    upper[randomIndex(upper.length)],
    lower[randomIndex(lower.length)],
    digits[randomIndex(digits.length)],
    symbols[randomIndex(symbols.length)],
  ];
  for (let i = chars.length; i < length; i++) {
    chars.push(all[randomIndex(all.length)]);
  }
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomIndex(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}

const AdminUsers = () => {
  const [searchParams] = useSearchParams();
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [isSyncing, setIsSyncing] = useState(false);
  const [search, setSearch] = useState(() => searchParams.get("search") || "");
  const [showDropdown, setShowDropdown] = useState(false);
  const searchContainerRef = useRef(null);
  const [status, setStatus] = useState("all");
  const [roleFilter, setRoleFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ total: 0, pages: 1, limit: 10 });
  const [selectedUserDetail, setSelectedUserDetail] = useState(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [tempPassModal, setTempPassModal] = useState(null);

  useEffect(() => {
    const urlSearch = searchParams.get("search");
    if (urlSearch !== null && urlSearch !== search) {
      setSearch(urlSearch);
      setPage(1);
    }
  }, [searchParams]);

  const filteredUsersList = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return [];
    return users.filter(
      (u) =>
        (u.fullName && u.fullName.toLowerCase().includes(q)) ||
        (u.email && u.email.toLowerCase().includes(q)) ||
        (u._id && u._id.toLowerCase().includes(q)) ||
        (u.username && u.username.toLowerCase().includes(q))
    ).slice(0, 6);
  }, [search, users]);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (searchContainerRef.current && !searchContainerRef.current.contains(e.target)) {
        setShowDropdown(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const fetchUsers = async ({ silent = false, bypassCache = false } = {}) => {
    try {
      if (!silent) setLoading(true);
      setIsSyncing(true);
      const token = localStorage.getItem("token");
      const queryObj = {
        search,
        status,
        page,
        limit: 10,
      };
      if (roleFilter !== "all") {
        queryObj.role = roleFilter;
      }
      const query = new URLSearchParams(queryObj);

      const res = await deduplicatedFetch(`${API_BASE}/api/admin/users?${query.toString()}`, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
        cacheTtlMs: bypassCache ? 0 : 3000,
      });

      if (res.ok) {
        const json = await res.json();
        if (json.success) {
          const userList = json.data?.users || json.users || [];
          const pag = json.data?.pagination || json.pagination || { total: userList.length, totalPages: Math.ceil(userList.length / 10) || 1, limit: 10, page: 1 };
          setUsers(userList);
          setPagination(pag);
        }
      }
    } catch (err) {
      console.error("Failed to load users:", err);
      toast.error("Failed to load user directory");
    } finally {
      setLoading(false);
      setIsSyncing(false);
    }
  };

  const prevFiltersRef = useRef({ search, status, roleFilter });
  const hasMountedRef = useRef(false);
  useEffect(() => {
    const searchChanged = prevFiltersRef.current.search !== search;
    if (
      searchChanged ||
      prevFiltersRef.current.status !== status ||
      prevFiltersRef.current.roleFilter !== roleFilter
    ) {
      prevFiltersRef.current = { search, status, roleFilter };
      if (page !== 1) {
        setPage(1);
        return;
      }
    }
    const delayMs = hasMountedRef.current && searchChanged ? 220 : 0;
    hasMountedRef.current = true;
    if (delayMs === 0) {
      fetchUsers({ silent: users.length > 0 });
      return;
    }
    const timer = setTimeout(() => {
      fetchUsers({ silent: users.length > 0 });
    }, delayMs);
    return () => clearTimeout(timer);
  }, [page, status, search, roleFilter]);

  // Real-time Socket.IO synchronization for User directory
  useEffect(() => {
    const socket = getSharedSocket();
    const handleUsersUpdate = () => {
      invalidateCachePattern("/api/admin");
      fetchUsers({ silent: true, bypassCache: true });
    };

    socket.on("ADMIN_USERS_UPDATED", handleUsersUpdate);
    socket.on("NEW_USER_REGISTERED", handleUsersUpdate);
    socket.on("USER_STATUS_UPDATED", handleUsersUpdate);
    socket.on("USER_ROLE_UPDATED", handleUsersUpdate);
    socket.on("ASSESSMENT_MARKS_UPDATED", handleUsersUpdate);
    socket.on("NEW_SUBMISSION", handleUsersUpdate);

    return () => {
      socket.off("ADMIN_USERS_UPDATED", handleUsersUpdate);
      socket.off("NEW_USER_REGISTERED", handleUsersUpdate);
      socket.off("USER_STATUS_UPDATED", handleUsersUpdate);
      socket.off("USER_ROLE_UPDATED", handleUsersUpdate);
      socket.off("ASSESSMENT_MARKS_UPDATED", handleUsersUpdate);
      socket.off("NEW_SUBMISSION", handleUsersUpdate);
      releaseSharedSocket(socket);
    };
  }, []);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    setPage(1);
    fetchUsers({ bypassCache: true });
  };

  const handleOpenUserDetail = async (userId) => {
    try {
      setLoadingDetail(true);
      const token = sessionStorage.getItem("token") || localStorage.getItem("token");
      const res = await fetch(`${API_BASE}/api/admin/users/${userId}?fresh=1`, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
        cache: "no-store",
      });

      if (res.ok) {
        const json = await res.json();
        if (json.success) {
          setSelectedUserDetail(json.data || json);
        }
      }
    } catch (err) {
      toast.error("Failed to load user profile");
    } finally {
      setLoadingDetail(false);
    }
  };

  const handleToggleStatus = async (userId, willSuspend) => {
    const reason = willSuspend
      ? window.prompt("Reason for suspending this account:", "Violation of platform policies")
      : "";

    if (willSuspend && reason === null) return; // user cancelled

    const previousUsers = users;
    const previousDetail = selectedUserDetail;
    // Optimistically switch status immediately
    setUsers((prev) =>
      prev.map((u) =>
        u._id === userId ? { ...u, isSuspended: willSuspend, suspendedReason: reason } : u
      )
    );
    if (selectedUserDetail && (selectedUserDetail.user?._id === userId || selectedUserDetail._id === userId)) {
      setSelectedUserDetail((prev) => ({
        ...prev,
        user: { ...(prev.user || prev), isSuspended: willSuspend, suspendedReason: reason },
      }));
    }

    try {
      const token = localStorage.getItem("token");
      const res = await fetch(`${API_BASE}/api/admin/users/${userId}/status`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          isSuspended: willSuspend,
          reason,
        }),
      });

      const json = await res.json();
      if (res.ok && json.success) {
        invalidateCachePattern("/api/admin");
        toast.success(json.message);
        fetchUsers({ silent: true, bypassCache: true });
      } else {
        setUsers(previousUsers);
        setSelectedUserDetail(previousDetail);
        toast.error(json.message || "Failed to update account status");
      }
    } catch (err) {
      setUsers(previousUsers);
      setSelectedUserDetail(previousDetail);
      toast.error("Error updating account status");
    }
  };

  const handleRoleChange = async (userId, newRole) => {
    const previousUsers = users;
    const previousDetail = selectedUserDetail;
    // Optimistically switch role immediately
    setUsers((prev) =>
      prev.map((u) => (u._id === userId ? { ...u, role: newRole } : u))
    );
    if (selectedUserDetail && (selectedUserDetail.user?._id === userId || selectedUserDetail._id === userId)) {
      setSelectedUserDetail((prev) => ({
        ...prev,
        user: { ...(prev.user || prev), role: newRole },
      }));
    }

    try {
      const token = localStorage.getItem("token");
      const res = await fetch(`${API_BASE}/api/admin/users/${userId}/role`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ role: newRole }),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        invalidateCachePattern("/api/admin");
        toast.success(json.message);
        fetchUsers({ silent: true, bypassCache: true });
      } else {
        setUsers(previousUsers);
        setSelectedUserDetail(previousDetail);
        toast.error(json.message || "Failed to update role");
      }
    } catch (err) {
      setUsers(previousUsers);
      setSelectedUserDetail(previousDetail);
      toast.error("Error updating user role");
    }
  };

  const handleResetPassword = async (userId, directPassword = null) => {
    try {
      const token = localStorage.getItem("token");
      const res = await fetch(`${API_BASE}/api/admin/users/${userId}/reset-password`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(directPassword ? { newPassword: directPassword } : { sendEmail: true }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.success) {
        if (directPassword) {
          setUsers((prev) =>
            prev.map((u) => (u._id === userId ? { ...u, mustChangePassword: true } : u))
          );
        }
        invalidateCachePattern("/api/admin");
        toast.success(json.message);
        return true;
      } else {
        toast.error(json.message || json.error || `Failed to process password reset (HTTP ${res.status})`);
        return false;
      }
    } catch (err) {
      toast.error(err?.message || "Error resetting user password");
      return false;
    }
  };

  const handleDeleteUser = async (userId, userEmail) => {
    const confirmed = window.confirm(
      `Are you absolutely sure you want to permanently delete the account for ${userEmail}? This will wipe their records permanently.`
    );
    if (!confirmed) return;

    const previousUsers = users;
    const previousPagination = pagination;
    // Optimistically remove user immediately
    setUsers((prev) => prev.filter((u) => u._id !== userId));
    setPagination((prev) => ({ ...prev, total: Math.max(0, (prev.total || 1) - 1) }));
    setSelectedUserDetail(null);

    try {
      const token = localStorage.getItem("token");
      const res = await fetch(`${API_BASE}/api/admin/users/${userId}`, {
        method: "DELETE",
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      const json = await res.json();
      if (res.ok && json.success) {
        invalidateCachePattern("/api/admin");
        toast.success(json.message);
        fetchUsers({ silent: true, bypassCache: true });
      } else {
        setUsers(previousUsers);
        setPagination(previousPagination);
        toast.error(json.message || "Failed to delete user account");
      }
    } catch (err) {
      setUsers(previousUsers);
      setPagination(previousPagination);
      toast.error("Error deleting user account");
    }
  };

  const getRoleBadgeStyle = (role) => {
    switch (role) {
      case "SUPER_ADMIN":
        return { label: "Super Admin", className: "mz-admin-badge-purple" };
      case "admin":
        return { label: "Admin", className: "mz-admin-badge-blue" };
      case "mentor":
        return { label: "Mentor", className: "mz-admin-badge-green" };
      case "instructor":
        return { label: "Instructor", className: "mz-admin-badge-purple" };
      case "student":
      case "user":
      default:
        return { label: "Student", className: "mz-admin-badge-gray" };
    }
  };

  const activeCount = users.filter((u) => !u.isSuspended).length;
  const suspendedCount = users.filter((u) => u.isSuspended).length;
  const adminCount = users.filter((u) => u.role === "admin" || u.role === "SUPER_ADMIN").length;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20, position: 'relative' }}>
      {isSyncing && !loading && <div className="mz-top-loading-bar" />}

      {/* Header */}
      <div className="mz-admin-page-header">
        <div className="mz-admin-page-title-box">
          <div className="mz-admin-page-icon">
            <LuUsers style={{ width: 22, height: 22 }} />
          </div>
          <div>
            <h1 className="mz-admin-page-title">User Management</h1>
            <p className="mz-admin-page-subtitle">View, search, audit, and manage all registered student accounts on MasteryZone.</p>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => fetchUsers({ silent: users.length > 0, bypassCache: true })}
            className={`mz-admin-sync-pill ${isSyncing ? "syncing" : ""}`}
            title="Sync user directory with database"
          >
            <span className="mz-admin-sync-dot" />
            <LuRefreshCw className={isSyncing ? "mz-admin-spin" : ""} size={13} />
            <span>{isSyncing ? "Syncing..." : "Sync Database"}</span>
          </button>

          <div className="mz-admin-time-pill" style={{ cursor: 'default' }}>
            <span>Total Accounts: <strong>{pagination.total}</strong></span>
          </div>
        </div>
      </div>

      {/* KPI Overview Metric Cards (Click to Filter) */}
      <div className="mz-admin-kpi-summary-grid">
        <div
          className={`mz-admin-stat-card mz-stat-clickable ${status === "all" && roleFilter === "all" ? "mz-stat-active" : ""}`}
          onClick={() => { setStatus("all"); setRoleFilter("all"); setPage(1); }}
          title="Show all accounts"
        >
          <div className="mz-admin-stat-icon" style={{ background: "var(--mz-blue-bg)", color: "#2563eb" }}>
            <LuUsers style={{ width: 20, height: 20 }} />
          </div>
          <div className="mz-admin-stat-info">
            <span className="mz-admin-stat-label">Total Accounts</span>
            <span className="mz-admin-stat-value">{pagination.total || users.length}</span>
          </div>
        </div>

        <div
          className={`mz-admin-stat-card mz-stat-clickable ${status === "active" ? "mz-stat-active" : ""}`}
          onClick={() => { setStatus("active"); setPage(1); }}
          title="Filter active users"
        >
          <div className="mz-admin-stat-icon" style={{ background: "var(--mz-green-bg)", color: "#059669" }}>
            <LuShieldCheck style={{ width: 20, height: 20 }} />
          </div>
          <div className="mz-admin-stat-info">
            <span className="mz-admin-stat-label">Active Users</span>
            <span className="mz-admin-stat-value">{status === "active" ? pagination.total : activeCount}</span>
          </div>
        </div>

        <div
          className={`mz-admin-stat-card mz-stat-clickable ${status === "suspended" ? "mz-stat-active" : ""}`}
          onClick={() => { setStatus("suspended"); setPage(1); }}
          title="Filter suspended users"
        >
          <div className="mz-admin-stat-icon" style={{ background: "var(--mz-red-bg)", color: "#dc2626" }}>
            <LuShieldAlert style={{ width: 20, height: 20 }} />
          </div>
          <div className="mz-admin-stat-info">
            <span className="mz-admin-stat-label">Suspended</span>
            <span className="mz-admin-stat-value">{status === "suspended" ? pagination.total : suspendedCount}</span>
          </div>
        </div>

        <div
          className={`mz-admin-stat-card mz-stat-clickable ${roleFilter === "admin" ? "mz-stat-active" : ""}`}
          onClick={() => { setRoleFilter(roleFilter === "admin" ? "all" : "admin"); setPage(1); }}
          title="Filter administrators"
        >
          <div className="mz-admin-stat-icon" style={{ background: "var(--mz-purple-bg)", color: "#7c3aed" }}>
            <LuAward style={{ width: 20, height: 20 }} />
          </div>
          <div className="mz-admin-stat-info">
            <span className="mz-admin-stat-label">Staff / Admins</span>
            <span className="mz-admin-stat-value">{adminCount}</span>
          </div>
        </div>
      </div>

      {/* Search and Filters Bar */}
      <div className="mz-admin-search-bar">
        <form
          ref={searchContainerRef}
          onSubmit={handleSearchSubmit}
          className="mz-admin-search-box-input"
        >
          <LuSearch style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', width: 16, height: 16, color: 'var(--mz-text-subtle)', pointerEvents: 'none' }} />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setShowDropdown(true);
            }}
            onFocus={() => {
              if (search.trim()) setShowDropdown(true);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                setSearch("");
                setShowDropdown(false);
                setPage(1);
              }
            }}
            placeholder="Search by name, email, username, or ID..."
          />
          {search && (
            <button
              type="button"
              className="mz-admin-search-clear-btn"
              title="Clear search (Esc)"
              aria-label="Clear search"
              onClick={() => {
                setSearch("");
                setShowDropdown(false);
                setPage(1);
              }}
            >
              <LuX size={13} />
            </button>
          )}
          {showDropdown && search.trim().length > 0 && (
            <div className="mz-global-search-dropdown">
              <div className="mz-global-search-header">
                <span>Users matching &ldquo;{search.trim()}&rdquo;</span>
                <span className="mz-global-search-esc"><kbd>ESC</kbd> to dismiss</span>
              </div>
              {filteredUsersList.length === 0 ? (
                <div className="mz-global-search-empty">
                  <p>No loaded users match &ldquo;{search}&rdquo;</p>
                  <small>Press Enter to search entire database</small>
                </div>
              ) : (
                <div className="mz-global-search-group">
                  {filteredUsersList.map((u) => (
                    <div
                      key={u._id}
                      className="mz-global-search-item"
                      onClick={() => {
                        setShowDropdown(false);
                        handleOpenUserDetail(u._id);
                      }}
                    >
                      <span className="mz-global-search-item-icon mz-icon-track">
                        <LuUser size={15} />
                      </span>
                      <div className="mz-global-search-item-content">
                        <div className="mz-global-search-item-title">{u.fullName || u.username || "User"}</div>
                        <div className="mz-global-search-item-sub">{u.email}</div>
                      </div>
                      <span className="mz-global-search-item-action">View Profile →</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </form>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <select
            value={roleFilter}
            onChange={(e) => {
              setRoleFilter(e.target.value);
              setPage(1);
            }}
            className="mz-admin-role-select"
            style={{ height: 38, padding: '0 12px' }}
            title="Filter by user role"
          >
            <option value="all">All Roles</option>
            <option value="student">Students / Learners</option>
            <option value="mentor">Mentors</option>
            <option value="instructor">Instructors</option>
            <option value="admin">Administrators</option>
          </select>

          <div className="mz-admin-filter-tabs">
            {[
              { id: "all", label: "All Status" },
              { id: "active", label: "Active" },
              { id: "suspended", label: "Suspended" },
            ].map((f) => (
              <button
                key={f.id}
                onClick={() => {
                  setStatus(f.id);
                  setPage(1);
                }}
                className={`mz-admin-tab-btn ${status === f.id ? "active" : ""}`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Users Table */}
      <div className="mz-admin-card" style={{ padding: 0, overflow: 'hidden' }}>
        <div className="mz-admin-table-wrap">
          <table className="mz-admin-table">
            <thead>
              <tr>
                <th>User</th>
                <th>Role</th>
                <th>Status</th>
                <th>Registered</th>
                <th>Last Active</th>
                <th>Submissions</th>
                <th>Assessments</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <>
                  <tr>
                    <td colSpan="8" style={{ padding: 20 }}>
                      <div className="mz-admin-sync-banner" role="status" aria-live="polite">
                        <div className="mz-admin-sync-banner-top">
                          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                            <div className="mz-admin-sync-orbit">
                              <LuRefreshCw className="mz-admin-spin" size={18} />
                            </div>
                            <div>
                              <div style={{ fontSize: 14.5, fontWeight: 800, color: 'var(--mz-text-primary)' }}>
                                Syncing User Directory from Database...
                              </div>
                              <div style={{ fontSize: 12, color: 'var(--mz-text-muted)', marginTop: 2 }}>
                                Fetching registered accounts, activity timestamps, and submission counts
                              </div>
                            </div>
                          </div>
                          <span className="mz-admin-sync-pill syncing">
                            <span className="mz-admin-sync-dot" />
                            <span>Syncing</span>
                          </span>
                        </div>
                        <div className="mz-admin-sync-progress-track">
                          <div className="mz-admin-sync-progress-bar" />
                        </div>
                      </div>
                    </td>
                  </tr>
                  {[1, 2, 3, 4, 5, 6].map((row) => (
                    <tr key={`skeleton-${row}`}>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                          <div className="mz-skeleton-text" style={{ width: 34, height: 34, borderRadius: '50%' }} />
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                            <div className="mz-skeleton-text" style={{ width: 120, height: 13 }} />
                            <div className="mz-skeleton-text" style={{ width: 165, height: 10 }} />
                          </div>
                        </div>
                      </td>
                      <td><div className="mz-skeleton-text" style={{ width: 64, height: 20, borderRadius: 999 }} /></td>
                      <td><div className="mz-skeleton-text" style={{ width: 62, height: 20, borderRadius: 999 }} /></td>
                      <td><div className="mz-skeleton-text" style={{ width: 82, height: 13 }} /></td>
                      <td><div className="mz-skeleton-text" style={{ width: 76, height: 13 }} /></td>
                      <td><div className="mz-skeleton-text" style={{ width: 32, height: 14 }} /></td>
                      <td><div className="mz-skeleton-text" style={{ width: 32, height: 14 }} /></td>
                      <td style={{ textAlign: 'right' }}>
                        <div style={{ display: 'inline-flex', gap: 6 }}>
                          <div className="mz-skeleton-text" style={{ width: 66, height: 28, borderRadius: 8 }} />
                          <div className="mz-skeleton-text" style={{ width: 30, height: 28, borderRadius: 8 }} />
                          <div className="mz-skeleton-text" style={{ width: 68, height: 28, borderRadius: 8 }} />
                        </div>
                      </td>
                    </tr>
                  ))}
                </>
              ) : users.length === 0 ? (
                <tr>
                  <td colSpan="8" style={{ padding: 36, textAlign: 'center', color: 'var(--mz-text-subtle)' }}>
                    No users found matching your criteria.
                  </td>
                </tr>
              ) : (
                users.map((u) => (
                  <tr key={u._id}>
                    {/* User Identity */}
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                        <div className="mz-admin-user-avatar-sm">
                          {u.avatarUrl ? (
                            <img src={u.avatarUrl} alt={u.fullName || u.username} />
                          ) : (
                            (u.fullName ? u.fullName[0] : u.username[0]).toUpperCase()
                          )}
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column' }}>
                          <span style={{ fontWeight: 700, color: 'var(--mz-text-primary)' }}>{u.fullName || u.username}</span>
                          <span style={{ fontSize: 11, color: 'var(--mz-text-subtle)' }}>{u.email}</span>
                        </div>
                      </div>
                    </td>

                    {/* Role Badge */}
                    <td>
                      {(() => {
                        const rb = getRoleBadgeStyle(u.role);
                        return (
                          <span
                            className={rb.className}
                            style={{ textTransform: "capitalize", fontSize: 11, fontWeight: 700 }}
                          >
                            {rb.label}
                          </span>
                        );
                      })()}
                    </td>

                    {/* Status Badge */}
                    <td>
                      <span className={u.isSuspended ? "mz-admin-badge-suspended" : "mz-admin-badge-active"}>
                        {u.isSuspended ? "Suspended" : "Active"}
                      </span>
                    </td>

                    {/* Registered Date */}
                    <td style={{ color: 'var(--mz-text-muted)', whiteSpace: 'nowrap' }}>
                      {new Date(u.createdAt).toLocaleDateString("en-US", {
                        month: "short",
                        day: "numeric",
                        year: "numeric",
                      })}
                    </td>

                    {/* Last Active */}
                    <td style={{ color: 'var(--mz-text-muted)', whiteSpace: 'nowrap' }}>
                      <div>
                        <span>{new Date(u.lastActiveDate || u.createdAt).toLocaleDateString()}</span>
                        <p style={{ fontSize: 10, color: 'var(--mz-text-subtle)', margin: '2px 0 0' }}>
                          {u.lastLoginDevice || "Desktop"}
                        </p>
                      </div>
                    </td>

                    {/* Submissions */}
                    <td>
                      <strong style={{ color: 'var(--mz-text-primary)' }}>{u.submissionsCount || 0}</strong>
                    </td>

                    {/* Assessments */}
                    <td>
                      <strong style={{ color: 'var(--mz-text-primary)' }}>{u.assessmentsCount || 0}</strong>
                    </td>

                    {/* Action buttons */}
                    <td style={{ textAlign: 'right' }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 6 }}>
                        <button
                          onClick={() => handleOpenUserDetail(u._id)}
                          className="mz-admin-btn-action"
                          title="View Profile"
                        >
                          <LuEye style={{ width: 14, height: 14 }} />
                          <span>Profile</span>
                        </button>
                        {u.role !== "SUPER_ADMIN" && (
                          <>
                            {u.role !== "admin" &&
                              !u.isMainAdmin &&
                              (u.email || "").toLowerCase().trim() !== "yashashyashash1@gmail.com" && (
                                <button
                                  onClick={() => {
                                    setTempPassModal({
                                      user: u,
                                      password: generateStrongPassword(),
                                      submitting: false,
                                      copied: false,
                                    });
                                  }}
                                  className="mz-admin-btn-action"
                                  title="Generate Strong Temporary Password & Email User"
                                >
                                  <LuKey style={{ width: 13, height: 13 }} />
                                </button>
                              )}
                            <button
                              onClick={() => handleToggleStatus(u._id, !u.isSuspended)}
                              className={u.isSuspended ? "mz-admin-btn-restore" : "mz-admin-btn-suspend"}
                            >
                              {u.isSuspended ? "Restore" : "Suspend"}
                            </button>
                            <button
                              onClick={() => handleDeleteUser(u._id, u.email)}
                              className="mz-admin-btn-suspend"
                              style={{ padding: "6px 8px", background: "transparent", color: "#ef4444", borderColor: "rgba(239, 68, 68, 0.3)" }}
                              title="Permanently Delete User"
                            >
                              <LuTrash2 style={{ width: 13, height: 13 }} />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Standardized 10-per-page Pagination Footer */}
        <AdminPagination
          page={page}
          totalPages={pagination?.totalPages || pagination?.pages || 1}
          totalRecords={pagination?.total || 0}
          limit={10}
          onPageChange={(p) => setPage(p)}
          itemName="registered accounts"
        />
      </div>

      {/* Interactive Temporary Password Modal (portaled above sticky topbar) */}
      {tempPassModal &&
        createPortal(
          <div
            className="mz-admin-modal-overlay"
            style={{
              position: "fixed",
              inset: 0,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              padding: 20,
              zIndex: 99999,
              background: "rgba(15, 23, 42, 0.58)",
              backdropFilter: "blur(6px)",
              WebkitBackdropFilter: "blur(6px)",
            }}
            onClick={() => !tempPassModal.submitting && setTempPassModal(null)}
          >
            <div
              className="mz-admin-temp-pass-modal"
              style={{
                width: "100%",
                maxWidth: 460,
                borderRadius: 16,
                padding: 24,
                boxShadow: "0 24px 60px rgba(15, 23, 42, 0.28)",
                border: "1px solid var(--mz-border)",
              }}
              onClick={(e) => e.stopPropagation()}
            >
            <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <div className="mz-admin-page-icon" style={{ width: 40, height: 40 }}>
                  <LuKey size={18} />
                </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800, color: "var(--mz-text-primary)" }}>
                    Set Temporary Password
                  </h3>
                  <p style={{ margin: "2px 0 0", fontSize: 12.5, color: "var(--mz-text-muted)" }}>
                    {tempPassModal.user.fullName || tempPassModal.user.username} ({tempPassModal.user.email})
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => !tempPassModal.submitting && setTempPassModal(null)}
                style={{ background: "none", border: "none", cursor: "pointer", color: "var(--mz-text-subtle)", padding: 4 }}
                aria-label="Close modal"
              >
                <LuX size={18} />
              </button>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <label style={{ fontSize: 12, fontWeight: 700, color: "var(--mz-text-secondary)" }}>
                Auto-Generated Strong Password
              </label>
              <div className="mz-admin-temp-pass-input-wrap">
                <input
                  type="text"
                  className="mz-admin-temp-pass-input"
                  value={tempPassModal.password}
                  onChange={(e) => setTempPassModal((prev) => ({ ...prev, password: e.target.value }))}
                  disabled={tempPassModal.submitting}
                />
                <button
                  type="button"
                  className="mz-admin-btn-action"
                  title="Regenerate strong password"
                  disabled={tempPassModal.submitting}
                  onClick={() =>
                    setTempPassModal((prev) => ({ ...prev, password: generateStrongPassword(), copied: false }))
                  }
                >
                  <LuRefreshCw size={13} />
                </button>
                <button
                  type="button"
                  className="mz-admin-btn-action"
                  title="Copy password"
                  disabled={tempPassModal.submitting}
                  onClick={() => {
                    navigator.clipboard?.writeText(tempPassModal.password);
                    setTempPassModal((prev) => ({ ...prev, copied: true }));
                    toast.info("Temporary password copied to clipboard");
                  }}
                >
                  {tempPassModal.copied ? <LuCheck size={13} /> : <LuCopy size={13} />}
                </button>
              </div>
            </div>

            <div
              style={{
                padding: "10px 12px",
                borderRadius: 10,
                background: "var(--mz-purple-bg)",
                border: "1px solid var(--mz-purple-border)",
                color: "var(--mz-text-secondary)",
                fontSize: 12,
                lineHeight: 1.5,
                display: "flex",
                alignItems: "flex-start",
                gap: 8,
              }}
            >
              <LuMail size={15} style={{ color: "#6366f1", flexShrink: 0, marginTop: 2 }} />
              <span>
                Setting this password will automatically email <strong>{tempPassModal.user.email}</strong> with the temporary password and ask them to change it within <strong>24 hours</strong>.
              </span>
            </div>

            <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 10, flexWrap: "wrap" }}>
              <button
                type="button"
                className="mz-admin-btn-secondary"
                disabled={tempPassModal.submitting}
                onClick={async () => {
                  setTempPassModal((prev) => ({ ...prev, submitting: true }));
                  const ok = await handleResetPassword(tempPassModal.user._id, null);
                  setTempPassModal(ok ? null : (prev) => ({ ...prev, submitting: false }));
                }}
              >
                Send Reset Link Instead
              </button>
              <button
                type="button"
                className="mz-admin-btn-primary"
                disabled={tempPassModal.submitting || tempPassModal.password.trim().length < 6}
                onClick={async () => {
                  setTempPassModal((prev) => ({ ...prev, submitting: true }));
                  const ok = await handleResetPassword(tempPassModal.user._id, tempPassModal.password.trim());
                  setTempPassModal(ok ? null : (prev) => ({ ...prev, submitting: false }));
                }}
              >
                {tempPassModal.submitting ? <LuRefreshCw className="mz-admin-spin" size={14} /> : <LuMail size={14} />}
                <span>{tempPassModal.submitting ? "Sending..." : "Set & Email Password"}</span>
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Individual User Profile Modal */}
      {selectedUserDetail && (
        <React.Suspense fallback={<div className="mz-admin-modal-overlay" style={{ display: "flex", alignItems: "center", justifyContent: "center", color: "#fff" }}>Loading User Profile...</div>}>
          <AdminUserDetailModal
            userDetail={selectedUserDetail}
            onClose={() => setSelectedUserDetail(null)}
            onToggleStatus={handleToggleStatus}
            onRoleChange={handleRoleChange}
            onResetPassword={handleResetPassword}
            onDeleteUser={handleDeleteUser}
            onUserModified={() => fetchUsers({ silent: true, bypassCache: true })}
          />
        </React.Suspense>
      )}
    </div>
  );
};

export default AdminUsers;
