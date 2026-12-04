import React, { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { performGlobalLogout } from "../utils/sessionAuth";
import {
  LuUser,
  LuTrendingUp,
  LuAward,
  LuShieldCheck,
  LuSettings,
  LuLogOut,
  LuChevronRight,
} from "react-icons/lu";
import "./UserProfileDropdown.css";

export default function UserProfileDropdown({
  isOpen,
  onClose,
  user = null,
  certCount = null,
  onCertificatesClick = null,
  onOpenSettings = null,
  onLogout = null,
}) {
  const navigate = useNavigate();
  const [isMounted, setIsMounted] = useState(Boolean(isOpen));
  const [isClosing, setIsClosing] = useState(false);
  const closeTimerRef = useRef(null);

  // Smooth mount / unmount lifecycle so closing animates gracefully
  useEffect(() => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }

    if (isOpen) {
      setIsClosing(false);
      setIsMounted(true);
    } else if (isMounted) {
      setIsClosing(true);
      closeTimerRef.current = setTimeout(() => {
        setIsMounted(false);
        setIsClosing(false);
        closeTimerRef.current = null;
      }, 170);
    }

    return () => {
      if (closeTimerRef.current) {
        clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
    };
  }, [isOpen, isMounted]);

  // Dismiss on Escape key while open
  useEffect(() => {
    if (!isOpen) return;
    const handleEsc = (e) => {
      if (e.key === "Escape") {
        if (typeof onClose === "function") onClose();
      }
    };
    window.addEventListener("keydown", handleEsc);
    return () => window.removeEventListener("keydown", handleEsc);
  }, [isOpen, onClose]);

  if (!isMounted) return null;

  // Resolve user info from props or persistent storage
  const storedUser = (() => {
    try {
      return JSON.parse(localStorage.getItem("user") || "{}");
    } catch {
      return {};
    }
  })();

  const resolvedUser = user || storedUser;
  const fullName =
    resolvedUser?.fullName ||
    resolvedUser?.name ||
    resolvedUser?.username ||
    localStorage.getItem("userName") ||
    "Learner";

  const email =
    resolvedUser?.email ||
    localStorage.getItem("userEmail") ||
    "learner@masteryzone.com";

  const avatarUrl =
    resolvedUser?.avatarUrl ||
    resolvedUser?.avatar ||
    resolvedUser?.photoURL ||
    null;

  const isGuest = String(fullName).toLowerCase().includes("guest");
  const isAdmin =
    resolvedUser?.role === "SUPER_ADMIN" ||
    resolvedUser?.role === "admin" ||
    email === "yashashyash1@gmail.com";

  const roleLabel = isGuest
    ? "Guest"
    : isAdmin
    ? (resolvedUser?.role === "SUPER_ADMIN" ? "Super Admin" : "Admin")
    : "Learner";

  // Resolve certificate count
  const resolvedCertCount =
    certCount !== null && certCount !== undefined
      ? certCount
      : (() => {
          try {
            const list = JSON.parse(localStorage.getItem("mz_certificates") || "[]");
            return Array.isArray(list) ? list.length : 0;
          } catch {
            return 0;
          }
        })();

  const handleClose = () => {
    if (typeof onClose === "function") onClose();
  };

  return (
    <div
      className={`mz-c-user-dropdown ${isClosing ? "is-closing" : "is-open"}`}
      role="menu"
      onClick={(e) => e.stopPropagation()}
    >
      {/* Top interactive pointer caret */}
      <span className="mz-c-dropdown-caret" aria-hidden="true" />

      {/* 1. User Profile Header Card (clickable to open profile) */}
      <div
        className="mz-c-dropdown-header-card"
        role="button"
        tabIndex={0}
        onClick={() => {
          handleClose();
          navigate("/profile");
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            handleClose();
            navigate("/profile");
          }
        }}
        title="View your profile"
      >
        <div className="mz-c-dropdown-avatar-wrap">
          <div className="mz-c-dropdown-avatar">
            {avatarUrl ? (
              <img src={avatarUrl} alt="User" />
            ) : (
              (fullName || "U").charAt(0).toUpperCase()
            )}
          </div>
          <span className="mz-c-dropdown-status-dot" title="Active session" />
        </div>
        <div className="mz-c-dropdown-header-info">
          <div className="mz-c-dropdown-name-row">
            <strong className="mz-c-dropdown-name" title={fullName}>
              {fullName}
            </strong>
            <span className="mz-c-role-badge">{roleLabel}</span>
          </div>
          <span className="mz-c-dropdown-sub" title={email}>
            {email}
          </span>
        </div>
      </div>

      <div className="mz-c-dropdown-divider" />

      <div className="mz-c-dropdown-items-list">
        {/* 2. Profile Settings */}
        <button
          type="button"
          className="mz-c-dropdown-item mz-c-item-profile"
          style={{ "--mz-item-idx": 0 }}
          onClick={() => {
            handleClose();
            navigate("/profile");
          }}
        >
          <span className="mz-c-dropdown-item-icon">
            <LuUser size={16} />
          </span>
          <div className="mz-c-dropdown-item-content">
            <span className="mz-c-dropdown-item-title">Profile Settings</span>
            <span className="mz-c-dropdown-item-desc">Account details & preferences</span>
          </div>
          <LuChevronRight className="mz-c-dropdown-item-arrow" size={14} />
        </button>

        {/* 3. My Learning Progress */}
        <button
          type="button"
          className="mz-c-dropdown-item mz-c-item-progress"
          style={{ "--mz-item-idx": 1 }}
          onClick={() => {
            handleClose();
            navigate("/progress");
          }}
        >
          <span className="mz-c-dropdown-item-icon">
            <LuTrendingUp size={16} />
          </span>
          <div className="mz-c-dropdown-item-content">
            <span className="mz-c-dropdown-item-title">My Learning Progress</span>
            <span className="mz-c-dropdown-item-desc">XP, streaks & completion stats</span>
          </div>
          <LuChevronRight className="mz-c-dropdown-item-arrow" size={14} />
        </button>

        {/* 4. My Earned Certificates */}
        <button
          type="button"
          className="mz-c-dropdown-item mz-c-item-certs"
          style={{ "--mz-item-idx": 2 }}
          onClick={() => {
            handleClose();
            if (typeof onCertificatesClick === "function") {
              onCertificatesClick();
            } else {
              navigate("/certificates");
            }
          }}
        >
          <span className="mz-c-dropdown-item-icon">
            <LuAward size={16} />
          </span>
          <div className="mz-c-dropdown-item-content">
            <div className="mz-c-dropdown-item-title-row">
              <span className="mz-c-dropdown-item-title">My Earned Certificates</span>
              <span className="mz-c-cert-count-pill">{resolvedCertCount}</span>
            </div>
            <span className="mz-c-dropdown-item-desc">Accredited credentials</span>
          </div>
          <LuChevronRight className="mz-c-dropdown-item-arrow" size={14} />
        </button>

        {/* 5. Super Admin Portal (if admin) */}
        {isAdmin && (
          <button
            type="button"
            className="mz-c-dropdown-item mz-c-item-admin"
            style={{ "--mz-item-idx": 3 }}
            onClick={() => {
              handleClose();
              navigate("/admin/overview");
            }}
          >
            <span className="mz-c-dropdown-item-icon">
              <LuShieldCheck size={16} />
            </span>
            <div className="mz-c-dropdown-item-content">
              <span className="mz-c-dropdown-item-title">Super Admin Portal</span>
              <span className="mz-c-dropdown-item-desc">System moderation & control</span>
            </div>
            <LuChevronRight className="mz-c-dropdown-item-arrow" size={14} />
          </button>
        )}

        {/* 6. App Settings */}
        <button
          type="button"
          className="mz-c-dropdown-item mz-c-item-settings"
          style={{ "--mz-item-idx": isAdmin ? 4 : 3 }}
          onClick={() => {
            handleClose();
            if (typeof onOpenSettings === "function") {
              onOpenSettings();
            } else {
              window.dispatchEvent(new CustomEvent("mz:open-settings"));
              navigate("/settings");
            }
          }}
        >
          <span className="mz-c-dropdown-item-icon">
            <LuSettings size={16} />
          </span>
          <div className="mz-c-dropdown-item-content">
            <span className="mz-c-dropdown-item-title">App Settings</span>
            <span className="mz-c-dropdown-item-desc">Preferences & security</span>
          </div>
          <LuChevronRight className="mz-c-dropdown-item-arrow" size={14} />
        </button>
      </div>

      <div className="mz-c-dropdown-divider" />

      {/* 7. Sign Out */}
      <button
        type="button"
        className="mz-c-dropdown-item mz-c-item-danger"
        style={{ "--mz-item-idx": isAdmin ? 5 : 4 }}
        onClick={() => {
          handleClose();
          if (typeof onLogout === "function") {
            onLogout();
          } else {
            performGlobalLogout();
          }
        }}
      >
        <span className="mz-c-dropdown-item-icon">
          <LuLogOut size={16} />
        </span>
        <div className="mz-c-dropdown-item-content">
          <span className="mz-c-dropdown-item-title">Sign Out</span>
          <span className="mz-c-dropdown-item-desc">End current active session</span>
        </div>
        <LuChevronRight className="mz-c-dropdown-item-arrow" size={14} />
      </button>
    </div>
  );
}
