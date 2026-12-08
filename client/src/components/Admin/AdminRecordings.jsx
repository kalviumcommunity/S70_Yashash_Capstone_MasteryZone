import React, { useState, useEffect, useMemo, useRef } from "react";
import { AdminCardGridSkeleton } from "./AdminSyncLoader.jsx";
import {
  LuVideo,
  LuPlay,
  LuDownload,
  LuX,
  LuSearch,
  LuRefreshCw,
  LuClock,
  LuUsers,
  LuMonitor,
  LuShield,
  LuCircleCheck,
  LuTriangleAlert,
  LuActivity,
  LuHardDrive,
  LuRadio,
  LuCalendar,
  LuLayers,
  LuMaximize,
  LuExternalLink,
  LuTrash2,
  LuPencil,
  LuUpload,
  LuPlus,
} from "react-icons/lu";
import { getSharedSocket, releaseSharedSocket } from "../../utils/socketClient";
import { toast } from "react-toastify";
import AdminPagination from "./AdminPagination.jsx";
import RecordingVideo from "../RecordingVideo.jsx";
import { getRecordingStreamUrl } from "../../utils/recordingMedia.js";
import { deduplicatedFetch } from "../../utils/apiClient.js";

const API_BASE = import.meta.env.VITE_API_URL || "";

const AdminRecordings = () => {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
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
  const [typeFilter, setTypeFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [sortBy, setSortBy] = useState("newest");
  const [activeRecording, setActiveRecording] = useState(null);
  const [modalTab, setModalTab] = useState("timeline"); // "timeline" | "details"
  const [playbackSpeed, setPlaybackSpeed] = useState(1);
  const [videoError, setVideoError] = useState(false);
  const [renameModalRecording, setRenameModalRecording] = useState(null);
  const [renameInput, setRenameInput] = useState("");
  const [isRenaming, setIsRenaming] = useState(false);

  // Add / Upload Video Modal state
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [uploadFile, setUploadFile] = useState(null);
  const [uploadTitle, setUploadTitle] = useState("");
  const [uploadType, setUploadType] = useState("Meeting");
  const [uploadDuration, setUploadDuration] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);

  // Delete & Bulk-Delete state
  const [selectedIds, setSelectedIds] = useState([]);
  const [deleteConfirmTarget, setDeleteConfirmTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const handleRenameRecording = async (e) => {
    e?.preventDefault?.();
    if (!renameModalRecording || !renameInput.trim()) return;
    setIsRenaming(true);
    try {
      const token = localStorage.getItem("token") || "";
      const res = await fetch(`${API_BASE}/api/recordings/${renameModalRecording.recordingId}/rename`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ title: renameInput.trim() }),
      });
      if (res.ok) {
        toast.success("Recording renamed successfully!");
        setData((prev) => {
          if (!prev) return prev;
          const updatedRecordings = (prev.recordings || []).map((r) =>
            r.recordingId === renameModalRecording.recordingId
              ? { ...r, title: renameInput.trim() }
              : r
          );
          return { ...prev, recordings: updatedRecordings };
        });
        if (activeRecording?.recordingId === renameModalRecording.recordingId) {
          setActiveRecording((prev) => ({ ...prev, title: renameInput.trim() }));
        }
        setRenameModalRecording(null);
      } else {
        const d = await res.json().catch(() => ({}));
        toast.error(d.error || "Failed to rename recording");
      }
    } catch (err) {
      toast.error(`Rename error: ${err.message}`);
    } finally {
      setIsRenaming(false);
    }
  };

  const fetchRecordings = async (selectedPage = page, selectedSearch = searchTerm, selectedType = typeFilter, forceRefresh = false) => {
    try {
      setLoading(true);
      const token = localStorage.getItem("token");
      const params = new URLSearchParams({
        page: selectedPage,
        limit: 10,
      });
      if (selectedSearch.trim()) params.append("q", selectedSearch.trim());
      if (selectedType !== "all") params.append("type", selectedType);

      const res = await deduplicatedFetch(`${API_BASE}/api/admin/recordings?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
        cacheTtlMs: forceRefresh ? 0 : 2500,
      });
      if (res.ok) {
        const json = await res.json();
        if (json.success) setData(json);
      }
    } catch (err) {
      console.error("Recordings fetch error:", err);
    } finally {
      setLoading(false);
    }
  };

  const prevFiltersRef = useRef({ searchTerm, typeFilter });
  useEffect(() => {
    if (prevFiltersRef.current.searchTerm !== searchTerm || prevFiltersRef.current.typeFilter !== typeFilter) {
      prevFiltersRef.current = { searchTerm, typeFilter };
      if (page !== 1) {
        setPage(1);
        return;
      }
    }
    const timer = setTimeout(() => {
      fetchRecordings(page, searchTerm, typeFilter);
    }, 200);
    return () => clearTimeout(timer);
  }, [page, searchTerm, typeFilter]);

  useEffect(() => {
    // Real-time synchronization via shared Socket.io client
    let socket;
    let handleConnect = null;
    let handleNewRec = null;
    let handleRecSaved = null;
    let handleRecDeleted = null;
    let handleRecPurged = null;

    try {
      const token = localStorage.getItem("token");
      socket = getSharedSocket(API_BASE || window.location.origin, {
        auth: { token },
      });

      handleConnect = () => {
        if (socket) socket.emit("join_admin_feed");
      };

      handleNewRec = (newRec) => {
        toast.info(`New recording received: ${newRec?.title || "Meeting Recording"}`);
        fetchRecordings(true);
      };

      handleRecSaved = () => {
        fetchRecordings(true);
      };

      handleRecDeleted = () => {
        fetchRecordings(true);
      };

      handleRecPurged = () => {
        fetchRecordings(true);
      };

      socket.on("connect", handleConnect);
      if (socket.connected) {
        handleConnect();
      }
      socket.on("NEW_RECORDING_SAVED", handleNewRec);
      socket.on("meeting_recording_saved", handleRecSaved);
      socket.on("RECORDING_DELETED", handleRecDeleted);
      socket.on("RECORDINGS_PURGED", handleRecPurged);
    } catch (err) {
      console.warn("Socket connection warning in AdminRecordings:", err);
    }

    return () => {
      if (socket) {
        if (handleConnect) socket.off("connect", handleConnect);
        if (handleNewRec) socket.off("NEW_RECORDING_SAVED", handleNewRec);
        if (handleRecSaved) socket.off("meeting_recording_saved", handleRecSaved);
        if (handleRecDeleted) socket.off("RECORDING_DELETED", handleRecDeleted);
        if (handleRecPurged) socket.off("RECORDINGS_PURGED", handleRecPurged);
        releaseSharedSocket(socket);
      }
    };
  }, []);

  const handleDeleteRecording = (rec) => {
    setDeleteConfirmTarget({ mode: "single", rec });
  };

  const handleConfirmDelete = async () => {
    if (!deleteConfirmTarget) return;
    setDeleting(true);
    try {
      const token = localStorage.getItem("token");
      if (deleteConfirmTarget.mode === "single" && deleteConfirmTarget.rec) {
        const rec = deleteConfirmTarget.rec;
        const recId = rec.id || rec.recordingId;
        const res = await fetch(`${API_BASE}/api/admin/recordings/${encodeURIComponent(recId)}`, {
          method: "DELETE",
          headers: { Authorization: `Bearer ${token}` },
        });
        const json = await res.json();
        if (json.success) {
          toast.success("Recording permanently deleted");
          setSelectedIds((prev) => prev.filter((id) => id !== recId));
          if (activeRecording && (activeRecording.id === recId || activeRecording.recordingId === recId)) {
            setActiveRecording(null);
          }
          fetchRecordings(page, searchTerm, typeFilter, true);
        } else {
          toast.error(json.message || "Failed to delete recording");
        }
      } else if (deleteConfirmTarget.mode === "bulk" && Array.isArray(deleteConfirmTarget.ids)) {
        const ids = deleteConfirmTarget.ids;
        const res = await fetch(`${API_BASE}/api/admin/recordings/bulk-delete`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ recordingIds: ids }),
        });
        const json = await res.json();
        if (json.success) {
          toast.success(`${json.deletedCount || ids.length} recording(s) permanently deleted`);
          setSelectedIds([]);
          fetchRecordings(page, searchTerm, typeFilter, true);
        } else {
          toast.error(json.message || "Bulk delete failed");
        }
      }
      setDeleteConfirmTarget(null);
    } catch (err) {
      toast.error(`Delete failed: ${err.message}`);
    } finally {
      setDeleting(false);
    }
  };

  const handleSelectVideoFile = (file) => {
    if (!file) return;
    setUploadFile(file);
    if (!uploadTitle.trim()) {
      setUploadTitle(file.name.replace(/\.[^/.]+$/, ""));
    }
    try {
      const tempVideo = document.createElement("video");
      tempVideo.preload = "metadata";
      const objUrl = URL.createObjectURL(file);
      tempVideo.onloadedmetadata = () => {
        if (Number.isFinite(tempVideo.duration) && tempVideo.duration > 0) {
          setUploadDuration(Math.round(tempVideo.duration));
        }
        URL.revokeObjectURL(objUrl);
      };
      tempVideo.onerror = () => URL.revokeObjectURL(objUrl);
      tempVideo.src = objUrl;
    } catch {}
  };

  const handleUploadVideo = (e) => {
    e?.preventDefault?.();
    if (!uploadFile) {
      toast.error("Please select a video file to upload.");
      return;
    }
    setUploading(true);
    setUploadProgress(0);
    const token = localStorage.getItem("token");
    const formData = new FormData();
    formData.append("title", uploadTitle.trim() || uploadFile.name.replace(/\.[^/.]+$/, ""));
    formData.append("recordingType", uploadType);
    formData.append("durationSeconds", String(uploadDuration || 0));
    formData.append("video", uploadFile);

    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${API_BASE}/api/admin/recordings/upload`);
    if (token) xhr.setRequestHeader("Authorization", `Bearer ${token}`);

    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable) {
        setUploadProgress(Math.round((evt.loaded / evt.total) * 100));
      }
    };
    xhr.onload = () => {
      setUploading(false);
      try {
        const json = JSON.parse(xhr.responseText || "{}");
        if (xhr.status >= 200 && xhr.status < 300 && json.success) {
          toast.success("Video uploaded and added to recordings");
          setShowUploadModal(false);
          setUploadFile(null);
          setUploadTitle("");
          setUploadDuration(0);
          setUploadProgress(0);
          fetchRecordings(1, searchTerm, typeFilter, true);
        } else {
          toast.error(json.message || "Failed to upload video");
        }
      } catch {
        toast.error("Failed to parse upload response");
      }
    };
    xhr.onerror = () => {
      setUploading(false);
      toast.error("Network error while uploading video");
    };
    xhr.send(formData);
  };

  const toggleSelectId = (id) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handlePurgeCorrupted = async () => {
    if (!window.confirm("Purge all 0-byte or corrupted recordings from storage and database?")) {
      return;
    }
    try {
      const token = localStorage.getItem("token");
      const res = await fetch(`${API_BASE}/api/admin/recordings/purge-corrupted`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json();
      if (json.success) {
        toast.success(json.message);
        fetchRecordings();
      } else {
        toast.error(json.message || "Purge failed");
      }
    } catch (err) {
      toast.error(`Purge error: ${err.message}`);
    }
  };

  const rawList = data?.recordings || [];
  const stats = data?.stats || {
    totalRecordings: rawList.length,
    totalDiskSizeMB: data?.totalDiskSizeMB ?? 0,
    totalDurationMinutes: 0,
    meetingsCount: 0,
    screenSharesCount: 0,
    proctoringCount: 0,
  };

  const filteredRecordings = useMemo(() => {
    let list = [...rawList];

    // Sort order: Newest FIRST by default
    if (sortBy === "newest") {
      list.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    } else if (sortBy === "oldest") {
      list.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
    } else if (sortBy === "size") {
      list.sort((a, b) => (b.fileSizeBytes || 0) - (a.fileSizeBytes || 0));
    } else if (sortBy === "duration") {
      list.sort((a, b) => (b.durationSeconds || 0) - (a.durationSeconds || 0));
    }

    return list;
  }, [rawList, sortBy]);

  const handleOpenPlayback = (rec) => {
    setActiveRecording(rec);
    setModalTab("timeline");
    setPlaybackSpeed(1);
    setVideoError(false);
  };

  const formatDuration = (secs) => {
    if (!secs || isNaN(secs) || secs <= 0) return "0s";
    const m = Math.floor(secs / 60);
    const s = Math.floor(secs % 60);
    return m > 0 ? `${m}m ${s < 10 ? "0" : ""}${s}s` : `${s}s`;
  };

  const getVideoSrc = (rec, opts) => getRecordingStreamUrl(rec, opts);

  return (
    <div style={{ padding: "28px 36px", background: "var(--mz-surface-subtle)", minHeight: "100vh", fontFamily: "inherit" }}>
      {/* Top Header */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          marginBottom: 24,
          flexWrap: "wrap",
          gap: 16,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          <div
            style={{
              width: 48,
              height: 48,
              borderRadius: 14,
              background: "var(--mz-purple-bg)",
              color: "#6366f1",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              boxShadow: "0 2px 8px rgba(99, 102, 241, 0.15)",
            }}
          >
            <LuVideo style={{ width: 24, height: 24 }} />
          </div>
          <div>
            <h1 style={{ fontSize: 24, fontWeight: 700, color: "var(--mz-text-primary)", margin: 0, letterSpacing: "-0.02em" }}>
              Authorized Recordings Management
            </h1>
            <p style={{ fontSize: 13, color: "var(--mz-text-muted)", margin: "4px 0 0 0" }}>
              Audit, stream, and inspect meeting screen shares, participant audio recordings, and proctored attempts in real time.
            </p>
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          {rawList.some((r) => Number(r.fileSizeMB) <= 0 || r.status === "error") && (
            <button
              onClick={handlePurgeCorrupted}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                padding: "9px 14px",
                background: "var(--mz-red-bg)",
                border: "1px solid var(--mz-red-border)",
                borderRadius: 10,
                fontSize: 13,
                fontWeight: 700,
                color: "#dc2626",
                cursor: "pointer",
                transition: "all 0.15s ease",
              }}
              title="Purge empty and corrupted recordings"
            >
              <LuTrash2 style={{ width: 14, height: 14 }} />
              <span>Purge Corrupted (0B)</span>
            </button>
          )}

          <button
            onClick={() => setShowUploadModal(true)}
            title="Upload / Add a new video"
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 8,
              padding: "9px 16px",
              borderRadius: 10,
              fontSize: 13,
              fontWeight: 700,
              color: "#ffffff",
              background: "#4f46e5",
              border: "none",
              cursor: "pointer",
              boxShadow: "0 2px 6px rgba(79, 70, 229, 0.25)",
              transition: "all 0.15s ease",
            }}
          >
            <LuPlus style={{ width: 15, height: 15 }} />
            <span>Add Video</span>
          </button>

          <button
            onClick={() => fetchRecordings(page, searchTerm, typeFilter, true)}
            title="Refresh database records"
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 8,
              padding: "9px 14px",
              borderRadius: 10,
              fontSize: 13,
              fontWeight: 600,
              color: "var(--mz-text-secondary)",
              background: "var(--mz-surface)",
              border: "1px solid var(--mz-border)",
              cursor: "pointer",
              transition: "all 0.15s ease",
            }}
          >
            <LuRefreshCw style={{ width: 14, height: 14 }} />
            <span>Sync</span>
          </button>
        </div>
      </div>

      {/* KPI Stat Cards Row */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
          gap: 16,
          marginBottom: 20,
        }}
      >
        {/* Card 1: Total Recordings */}
        <div
          style={{
            background: "var(--mz-surface)",
            borderRadius: 16,
            padding: "18px 22px",
            border: "1px solid var(--mz-border)",
            display: "flex",
            alignItems: "center",
            gap: 16,
            boxShadow: "0 1px 3px rgba(0,0,0,0.02)",
          }}
        >
          <div
            style={{
              width: 48,
              height: 48,
              borderRadius: 12,
              background: "var(--mz-purple-bg)",
              color: "#6366f1",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
            }}
          >
            <LuVideo style={{ width: 22, height: 22 }} />
          </div>
          <div>
            <span style={{ fontSize: 11, fontWeight: 700, color: "var(--mz-text-muted)", textTransform: "uppercase", letterSpacing: "0.04em" }}>
              Total Recordings
            </span>
            <p style={{ fontSize: 24, fontWeight: 800, color: "var(--mz-text-primary)", margin: "2px 0 0 0" }}>
              {stats.totalRecordings ?? 0}
            </p>
          </div>
        </div>

        {/* Card 2: Meetings */}
        <div
          style={{
            background: "var(--mz-surface)",
            borderRadius: 16,
            padding: "18px 22px",
            border: "1px solid var(--mz-border)",
            display: "flex",
            alignItems: "center",
            gap: 16,
            boxShadow: "0 1px 3px rgba(0,0,0,0.02)",
          }}
        >
          <div
            style={{
              width: 48,
              height: 48,
              borderRadius: 12,
              background: "var(--mz-blue-bg)",
              color: "#2563eb",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
            }}
          >
            <LuUsers style={{ width: 22, height: 22 }} />
          </div>
          <div>
            <span style={{ fontSize: 11, fontWeight: 700, color: "var(--mz-text-muted)", textTransform: "uppercase", letterSpacing: "0.04em" }}>
              Meeting Sessions
            </span>
            <p style={{ fontSize: 24, fontWeight: 800, color: "var(--mz-text-primary)", margin: "2px 0 0 0" }}>
              {stats.meetingsCount ?? 0}
            </p>
          </div>
        </div>

        {/* Card 3: Screen Shares */}
        <div
          style={{
            background: "var(--mz-surface)",
            borderRadius: 16,
            padding: "18px 22px",
            border: "1px solid var(--mz-border)",
            display: "flex",
            alignItems: "center",
            gap: 16,
            boxShadow: "0 1px 3px rgba(0,0,0,0.02)",
          }}
        >
          <div
            style={{
              width: 48,
              height: 48,
              borderRadius: 12,
              background: "var(--mz-green-bg)",
              color: "#059669",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
            }}
          >
            <LuMonitor style={{ width: 22, height: 22 }} />
          </div>
          <div>
            <span style={{ fontSize: 11, fontWeight: 700, color: "var(--mz-text-muted)", textTransform: "uppercase", letterSpacing: "0.04em" }}>
              Screen Shares
            </span>
            <p style={{ fontSize: 24, fontWeight: 800, color: "var(--mz-text-primary)", margin: "2px 0 0 0" }}>
              {stats.screenSharesCount ?? 0}
            </p>
          </div>
        </div>

        {/* Card 4: Storage Consumed */}
        <div
          style={{
            background: "var(--mz-surface)",
            borderRadius: 16,
            padding: "18px 22px",
            border: "1px solid var(--mz-border)",
            display: "flex",
            alignItems: "center",
            gap: 16,
            boxShadow: "0 1px 3px rgba(0,0,0,0.02)",
          }}
        >
          <div
            style={{
              width: 48,
              height: 48,
              borderRadius: 12,
              background: "var(--mz-indigo-bg)",
              color: "#4f46e5",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
            }}
          >
            <LuHardDrive style={{ width: 22, height: 22 }} />
          </div>
          <div>
            <span style={{ fontSize: 11, fontWeight: 700, color: "var(--mz-text-muted)", textTransform: "uppercase", letterSpacing: "0.04em" }}>
              Storage Consumed
            </span>
            <p style={{ fontSize: 24, fontWeight: 800, color: "var(--mz-text-primary)", margin: "2px 0 0 0" }}>
              {stats.totalDiskSizeMB ?? "0.0"} MB
            </p>
          </div>
        </div>
      </div>

      {/* Control & Filter Bar */}
      <div
        style={{
          background: "var(--mz-surface)",
          borderRadius: 16,
          padding: "16px 20px",
          border: "1px solid var(--mz-border)",
          boxShadow: "0 1px 3px rgba(0,0,0,0.02)",
          marginBottom: 24,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: 16,
        }}
      >
        {/* Search Input */}
        <div ref={searchContainerRef} style={{ position: "relative", flex: "1 1 300px", maxWidth: 440 }}>
          <LuSearch
            style={{
              position: "absolute",
              left: 14,
              top: "50%",
              transform: "translateY(-50%)",
              color: "var(--mz-text-subtle)",
              width: 16,
              height: 16,
              pointerEvents: "none",
            }}
          />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => {
              setSearchTerm(e.target.value);
              setShowSearchDropdown(true);
            }}
            onFocus={() => {
              if (searchTerm.trim()) setShowSearchDropdown(true);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") setShowSearchDropdown(false);
            }}
            placeholder="Search by title, host, email, or recording ID..."
            style={{
              width: "100%",
              padding: "10px 14px 10px 40px",
              fontSize: 13,
              border: "1px solid var(--mz-border)",
              borderRadius: 10,
              outline: "none",
              boxSizing: "border-box",
              background: "var(--mz-surface-subtle)",
              color: "var(--mz-text-body)",
              transition: "all 0.15s ease",
            }}
          />
          {searchTerm && (
            <button
              onClick={() => {
                setSearchTerm("");
                setShowSearchDropdown(false);
              }}
              style={{
                position: "absolute",
                right: 12,
                top: "50%",
                transform: "translateY(-50%)",
                background: "none",
                border: "none",
                color: "var(--mz-text-subtle)",
                cursor: "pointer",
              }}
            >
              <LuX style={{ width: 14, height: 14 }} />
            </button>
          )}

          {showSearchDropdown && searchTerm.trim().length > 0 && (
            <div className="mz-global-search-dropdown">
              <div className="mz-global-search-header">
                <span>Recordings matching &ldquo;{searchTerm.trim()}&rdquo;</span>
                <span className="mz-global-search-esc"><kbd>ESC</kbd> to dismiss</span>
              </div>
              {filteredRecordings.length === 0 ? (
                <div className="mz-global-search-empty">
                  <p>No recordings match &ldquo;{searchTerm}&rdquo;</p>
                  <small>Try searching by meeting title, host, or ID</small>
                </div>
              ) : (
                <div className="mz-global-search-group">
                  {filteredRecordings.slice(0, 6).map((rec) => (
                    <div
                      key={rec._id || rec.recordingId}
                      className="mz-global-search-item"
                      onClick={() => {
                        setShowSearchDropdown(false);
                        handleOpenPlayback(rec);
                      }}
                    >
                      <span className="mz-global-search-item-icon">🎥</span>
                      <div className="mz-global-search-item-content">
                        <div className="mz-global-search-item-title">{rec.title || "Untitled Session"}</div>
                        <div className="mz-global-search-item-sub">
                          {rec.hostName || "Host"} • {formatDuration(rec.durationSeconds)}
                        </div>
                      </div>
                      <span className="mz-global-search-item-action">Play →</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Filter Pills & Sort Selector */}
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          {[
            { key: "all", label: "All Sessions", count: stats.totalRecordings || 0 },
            { key: "meeting", label: "Meetings", count: stats.meetingsCount || 0 },
            { key: "screenshare", label: "Screen Shares", count: stats.screenSharesCount || 0 },
            { key: "proctoring", label: "Proctored Exams", count: stats.proctoringCount || 0 },
          ].map((tab) => {
            const isActive = typeFilter === tab.key;
            return (
              <button
                key={tab.key}
                onClick={() => setTypeFilter(tab.key)}
                style={{
                  padding: "8px 16px",
                  borderRadius: 20,
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: "pointer",
                  transition: "all 0.15s ease",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  border: isActive ? "1px solid #4f46e5" : "1px solid var(--mz-border)",
                  background: isActive ? "#4f46e5" : "var(--mz-surface)",
                  color: isActive ? "#ffffff" : "var(--mz-text-muted)",
                  boxShadow: isActive ? "0 2px 6px rgba(79, 70, 229, 0.2)" : "none",
                }}
              >
                <span>{tab.label}</span>
                <span
                  style={{
                    fontSize: 10,
                    padding: "2px 6px",
                    borderRadius: 10,
                    background: isActive ? "rgba(255,255,255,0.22)" : "var(--mz-surface-muted)",
                    color: isActive ? "#ffffff" : "var(--mz-text-secondary)",
                    fontWeight: 700,
                  }}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}

          <div style={{ display: "flex", alignItems: "center", gap: 6, marginLeft: 6 }}>
            <span style={{ fontSize: 12, color: "var(--mz-text-muted)", fontWeight: 600 }}>Sort:</span>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              style={{
                padding: "7px 12px",
                borderRadius: 8,
                border: "1px solid var(--mz-border)",
                fontSize: 12.5,
                fontWeight: 600,
                background: "var(--mz-surface)",
                color: "var(--mz-text-secondary)",
                outline: "none",
                cursor: "pointer",
              }}
            >
              <option value="newest">Newest First</option>
              <option value="oldest">Oldest First</option>
              <option value="size">Largest Size</option>
              <option value="duration">Longest Duration</option>
            </select>
          </div>
        </div>
      </div>

      {/* Section Subheader */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16, flexWrap: "wrap", gap: 10 }}>
        <div>
          <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: "var(--mz-text-primary)" }}>
            Verified Session Recordings
          </h3>
          <p style={{ margin: "2px 0 0", fontSize: 12, color: "var(--mz-text-muted)" }}>
            Authentic recorded media captured from authorized sessions
          </p>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          {selectedIds.length > 0 && (
            <button
              onClick={() => setDeleteConfirmTarget({ mode: "bulk", ids: selectedIds })}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                padding: "5px 12px",
                borderRadius: 8,
                border: "1px solid var(--mz-red-border)",
                background: "var(--mz-red-bg)",
                color: "#dc2626",
                fontSize: 12,
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              <LuTrash2 style={{ width: 13, height: 13 }} />
              <span>Delete Selected ({selectedIds.length})</span>
            </button>
          )}
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              fontSize: 11.5,
              fontWeight: 700,
              color: "#059669",
              background: "var(--mz-green-bg)",
              padding: "4px 10px",
              borderRadius: 20,
              border: "1px solid var(--mz-green-border)",
            }}
          >
            <span style={{ width: 6, height: 6, borderRadius: "50%", background: "#059669" }} />
            Live Sync Active
          </span>
          <span
            style={{
              fontSize: 11.5,
              fontWeight: 700,
              color: "var(--mz-text-secondary)",
              background: "var(--mz-surface)",
              padding: "4px 10px",
              borderRadius: 8,
              border: "1px solid var(--mz-border)",
            }}
          >
            {data?.pagination?.total ?? (stats.totalRecordings || filteredRecordings.length || 0)} Records
          </span>
        </div>
      </div>

      {/* Recordings Grid (Separate Meeting & Proctoring Sections when All Sessions is active) */}
      {loading ? (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(350px, 1fr))", gap: 20 }}>
          <div style={{ gridColumn: "1 / -1" }}>
            <AdminCardGridSkeleton
              title="Syncing Verified Recordings..."
              subtitle="Fetching meeting, screen share, and proctoring video streams"
              cards={6}
              minCardWidth={320}
            />
          </div>
        </div>
      ) : filteredRecordings.length === 0 ? (
        <div style={{ textAlign: "center", padding: "60px 20px", background: "var(--mz-surface)", borderRadius: 16, border: "1px solid var(--mz-border)", color: "var(--mz-text-subtle)" }}>
          <LuVideo style={{ width: 36, height: 36, color: "var(--mz-border-strong)", margin: "0 auto 12px" }} />
          <h4 style={{ margin: "0 0 4px", color: "var(--mz-text-primary)" }}>No Recordings Found</h4>
          <span style={{ fontSize: 13 }}>No meeting or proctoring recordings match the current filter.</span>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 28 }}>
          {(typeFilter === "all"
            ? [
                {
                  id: "meeting",
                  title: "Meeting Recordings",
                  subtitle: "Recorded live video meetings & collaborative sessions",
                  accent: "#2563eb",
                  items: filteredRecordings.filter(
                    (r) =>
                      r?.recordingType === "Meeting" ||
                      Boolean(r?.meetingId && r?.recordingType !== "Proctoring" && !/proctor/i.test(r?.title || ""))
                  ),
                },
                {
                  id: "other",
                  title: "Proctoring & Screen Share Recordings",
                  subtitle: "Proctored exam telemetry and screen share captures",
                  accent: "#7c3aed",
                  items: filteredRecordings.filter(
                    (r) =>
                      !(
                        r?.recordingType === "Meeting" ||
                        Boolean(r?.meetingId && r?.recordingType !== "Proctoring" && !/proctor/i.test(r?.title || ""))
                      )
                  ),
                },
              ].filter((sec) => sec.items.length > 0)
            : [{ id: typeFilter, title: null, subtitle: null, accent: "#4f46e5", items: filteredRecordings }]
          ).map((section) => (
            <div key={section.id} data-testid={`admin-recordings-section-${section.id}`}>
              {section.title && (
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    marginBottom: 14,
                    paddingBottom: 10,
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
                      <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800, color: "var(--mz-text-primary)" }}>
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
                      padding: "4px 12px",
                      borderRadius: 999,
                      background: "var(--mz-surface-muted)",
                      color: section.accent,
                    }}
                  >
                    {section.items.length} {section.items.length === 1 ? "recording" : "recordings"}
                  </span>
                </div>
              )}

              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(350px, 1fr))", gap: 20 }}>
                {section.items.map((r, i) => {
            const isScreen = r.recordingType === "Screen Share";
            const isProc = r.recordingType === "Proctoring";
            const isCorrupt = Number(r.fileSizeMB) <= 0;
            const hostInitial = (r.hostName || "H")[0].toUpperCase();

            return (
              <div
                key={r.id || r.recordingId || i}
                style={{
                  background: "var(--mz-surface)",
                  borderRadius: 16,
                  boxShadow: "0 1px 3px rgba(0,0,0,0.03)",
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                  padding: 20,
                  transition: "transform 0.15s ease, box-shadow 0.15s ease",
                  border: isCorrupt ? "1px solid var(--mz-red-border)" : "1px solid var(--mz-border)",
                }}
              >
                <div>
                  {/* Card Header Badges */}
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 14 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(r.id || r.recordingId)}
                        onChange={() => toggleSelectId(r.id || r.recordingId)}
                        title="Select recording"
                        style={{ width: 15, height: 15, cursor: "pointer", accentColor: "#4f46e5" }}
                      />
                      <span
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 5,
                          padding: "4px 10px",
                          borderRadius: 6,
                          fontSize: 11.5,
                          fontWeight: 700,
                          background: isProc ? "var(--mz-green-bg)" : isScreen ? "var(--mz-purple-bg)" : "var(--mz-blue-bg)",
                          color: isProc ? "#059669" : isScreen ? "#7e22ce" : "#1d4ed8",
                          border: `1px solid ${isProc ? "var(--mz-green-border)" : isScreen ? "var(--mz-purple-border)" : "var(--mz-blue-border)"}`,
                        }}
                      >
                        {isProc ? <LuShield style={{ width: 12, height: 12 }} /> : isScreen ? <LuMonitor style={{ width: 12, height: 12 }} /> : <LuVideo style={{ width: 12, height: 12 }} />}
                        {r.recordingType}
                      </span>

                      <span className="mz-admin-badge-gray" style={{ fontWeight: 700 }}>
                        {r.fileSizeMB} MB
                      </span>
                    </div>

                    {isCorrupt ? (
                      <span style={{ fontSize: 11, color: "#dc2626", fontWeight: 700, display: "flex", alignItems: "center", gap: 4 }}>
                        <LuTriangleAlert style={{ width: 13, height: 13 }} />
                        Corrupted / 0B
                      </span>
                    ) : (
                      <span style={{ fontSize: 11, color: "#059669", fontWeight: 700, display: "flex", alignItems: "center", gap: 4 }}>
                        <LuCircleCheck style={{ width: 13, height: 13 }} />
                        Verified
                      </span>
                    )}
                  </div>

                  {/* Meaningful Title */}
                  <h3
                    style={{
                      margin: "0 0 8px",
                      fontSize: 15,
                      fontWeight: 800,
                      color: "var(--mz-text-primary)",
                      lineHeight: 1.35,
                    }}
                    title={r.title}
                  >
                    {r.title}
                  </h3>

                  {/* Host Info */}
                  <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12 }}>
                    <div
                      style={{
                        width: 28,
                        height: 28,
                        borderRadius: "50%",
                        background: "var(--mz-indigo-border)",
                        color: "#4338ca",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        fontWeight: 700,
                        fontSize: 11,
                      }}
                    >
                      {hostInitial}
                    </div>
                    <div>
                      <div style={{ fontSize: 12.5, fontWeight: 700, color: "var(--mz-text-secondary)" }}>
                        {r.hostName || "Host"}
                      </div>
                      <div style={{ fontSize: 11, color: "var(--mz-text-subtle)" }}>
                        {r.hostEmail || "user@masteryzone.com"}
                      </div>
                    </div>
                  </div>

                  {/* Telemetry Details */}
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 12,
                      fontSize: 11.5,
                      color: "var(--mz-text-muted)",
                      padding: "8px 10px",
                      background: "var(--mz-surface-subtle)",
                      borderRadius: 6,
                      border: "1px solid var(--mz-surface-muted)",
                    }}
                  >
                    <span style={{ display: "flex", alignItems: "center", gap: 4 }}>
                      <LuClock style={{ width: 12, height: 12 }} />
                      {formatDuration(r.durationSeconds)}
                    </span>
                    <span>•</span>
                    <span style={{ display: "flex", alignItems: "center", gap: 4 }}>
                      <LuUsers style={{ width: 12, height: 12 }} />
                      {r.participantsCount || 1} participant{r.participantsCount > 1 ? "s" : ""}
                    </span>
                    <span>•</span>
                    <span>{new Date(r.createdAt).toLocaleDateString([], { month: "short", day: "numeric" })}</span>
                  </div>

                  {/* Monospace Recording ID */}
                  <div style={{ marginTop: 8 }}>
                    <span
                      style={{
                        fontFamily: "monospace",
                        fontSize: 10.5,
                        color: "var(--mz-text-muted)",
                        background: "var(--mz-surface-muted)",
                        padding: "2px 6px",
                        borderRadius: 4,
                      }}
                    >
                      {r.recordingId}
                    </span>
                  </div>
                </div>

                {/* Card Actions */}
                <div
                  style={{
                    marginTop: 16,
                    paddingTop: 12,
                    borderTop: "1px solid var(--mz-surface-muted)",
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                  }}
                >
                  <button
                    onClick={() => handleOpenPlayback(r)}
                    className="mz-admin-btn-primary"
                    style={{ flex: 1, justifyContent: "center", gap: 6 }}
                  >
                    <LuPlay style={{ width: 14, height: 14 }} />
                    <span>Playback & Audit</span>
                  </button>

                  <button
                    onClick={() => {
                      setRenameModalRecording(r);
                      setRenameInput(r.title);
                    }}
                    className="mz-admin-btn-secondary"
                    style={{ padding: "8px 10px" }}
                    title="Rename Recording"
                  >
                    <LuPencil style={{ width: 14, height: 14 }} />
                  </button>

                  <a
                    href={getVideoSrc(r, { download: true })}
                    download={`${r.title?.replace(/[^a-zA-Z0-9_-]/g, "_") || "recording"}.webm`}
                    className="mz-admin-btn-secondary"
                    style={{ padding: "8px 10px" }}
                    title="Download Video File"
                  >
                    <LuDownload style={{ width: 14, height: 14 }} />
                  </a>

                  <button
                    onClick={() => handleDeleteRecording(r)}
                    className="mz-admin-btn-secondary"
                    style={{ padding: "8px 10px", color: "#dc2626", borderColor: "var(--mz-red-border)" }}
                    title="Permanently Delete Recording"
                  >
                    <LuTrash2 style={{ width: 14, height: 14 }} />
                  </button>
                </div>
              </div>
            );
          })}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Standardized 10-per-page Pagination Footer */}
      <div style={{ marginTop: 24, borderRadius: 16, overflow: "hidden", background: "var(--mz-surface)", border: "1px solid var(--mz-border)" }}>
        <AdminPagination
          page={page}
          totalPages={data?.pagination?.totalPages || 1}
          totalRecords={data?.pagination?.total ?? (data?.stats?.totalRecordings || 0)}
          limit={10}
          onPageChange={(newPage) => setPage(newPage)}
          itemName="recorded sessions"
        />
      </div>

      {/* Video Playback & Activity Timeline Modal */}
      {activeRecording && (
        <div className="mz-admin-modal-overlay">
          <div className="mz-admin-modal-card" style={{ maxWidth: 860, maxHeight: "92vh", display: "flex", flexDirection: "column" }}>
            {/* Modal Header */}
            <div className="mz-admin-modal-header" style={{ borderBottom: "1px solid var(--mz-border)", padding: "16px 20px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <span
                  style={{
                    padding: "3px 8px",
                    borderRadius: 6,
                    fontSize: 11,
                    fontWeight: 800,
                    textTransform: "uppercase",
                    background:
                      activeRecording.recordingType === "Proctoring"
                        ? "var(--mz-green-bg)"
                        : activeRecording.recordingType === "Screen Share"
                        ? "var(--mz-purple-bg)"
                        : "var(--mz-blue-bg)",
                    color:
                      activeRecording.recordingType === "Proctoring"
                        ? "#059669"
                        : activeRecording.recordingType === "Screen Share"
                        ? "#7e22ce"
                        : "#1d4ed8",
                  }}
                >
                  {activeRecording.recordingType}
                </span>
                <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800, color: "var(--mz-text-primary)" }}>
                  {activeRecording.title}
                </h3>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <button
                  onClick={() => {
                    setRenameModalRecording(activeRecording);
                    setRenameInput(activeRecording.title);
                  }}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 5,
                    padding: "5px 10px",
                    background: "var(--mz-blue-bg)",
                    color: "#2563eb",
                    border: "1px solid var(--mz-blue-border)",
                    borderRadius: 6,
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                  title="Rename recording"
                >
                  <LuPencil style={{ width: 13, height: 13 }} />
                  <span>Rename</span>
                </button>

                <a
                  href={getVideoSrc(activeRecording)}
                  target="_blank"
                  rel="noreferrer"
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 5,
                    padding: "5px 10px",
                    background: "var(--mz-surface-muted)",
                    color: "var(--mz-text-secondary)",
                    borderRadius: 6,
                    fontSize: 12,
                    textDecoration: "none",
                    fontWeight: 600,
                  }}
                  title="Open video directly in new browser tab"
                >
                  <LuExternalLink style={{ width: 13, height: 13 }} />
                  <span>Open URL</span>
                </a>

                <button
                  onClick={() => handleDeleteRecording(activeRecording)}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 5,
                    padding: "5px 10px",
                    background: "var(--mz-red-bg)",
                    color: "#dc2626",
                    border: "1px solid var(--mz-red-border)",
                    borderRadius: 6,
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                  title="Delete this recording"
                >
                  <LuTrash2 style={{ width: 13, height: 13 }} />
                  <span>Delete</span>
                </button>

                <button
                  onClick={() => setActiveRecording(null)}
                  style={{ background: "transparent", border: "none", fontSize: 18, color: "var(--mz-text-subtle)", cursor: "pointer", marginLeft: 4 }}
                >
                  ✕
                </button>
              </div>
            </div>

            {/* Cinematic Video Player Section */}
            <div style={{ background: "#000000", position: "relative" }}>
              {videoError ? (
                <div style={{ padding: "60px 20px", textAlign: "center", color: "#f87171" }}>
                  <LuTriangleAlert style={{ width: 36, height: 36, margin: "0 auto 10px" }} />
                  <h4 style={{ margin: 0, color: "#ffffff" }}>Playback Notice</h4>
                  <p style={{ margin: "4px 0 0", fontSize: 13, color: "var(--mz-text-subtle)" }}>
                    This recording was finalized with zero bytes or interrupted before upload completion.
                  </p>
                  <button
                    onClick={() => handleDeleteRecording(activeRecording)}
                    style={{
                      marginTop: 16,
                      padding: "8px 16px",
                      background: "#ef4444",
                      color: "#ffffff",
                      border: "none",
                      borderRadius: 8,
                      fontSize: 12.5,
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    Delete Corrupted File
                  </button>
                </div>
              ) : (
                <RecordingVideo
                  id="admin-active-video-player"
                  recording={activeRecording}
                  controls
                  playsInline
                  autoPlay
                  preload="auto"
                  onLoadedMetadata={(e) => {
                    const v = e.target;
                    if (v.duration && isFinite(v.duration) && v.duration > 0) {
                      const d = Math.round(v.duration);
                      if (!activeRecording.durationSeconds || activeRecording.durationSeconds !== d) {
                        setActiveRecording((prev) => (prev ? { ...prev, durationSeconds: d } : prev));
                      }
                    }
                  }}
                  style={{ width: "100%", maxHeight: 380, display: "block", background: "#000000" }}
                />
              )}

              {/* Video Bar Controls */}
              <div
                style={{
                  padding: "8px 16px",
                  background: "#1e293b",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  color: "var(--mz-text-subtle)",
                  fontSize: 12,
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <span>Speed:</span>
                  {[0.75, 1, 1.25, 1.5, 2].map((spd) => (
                    <button
                      key={spd}
                      onClick={() => {
                        setPlaybackSpeed(spd);
                        const v = document.getElementById("admin-active-video-player");
                        if (v) v.playbackRate = spd;
                      }}
                      style={{
                        padding: "2px 6px",
                        borderRadius: 4,
                        border: "none",
                        fontSize: 11,
                        fontWeight: playbackSpeed === spd ? 700 : 500,
                        background: playbackSpeed === spd ? "#6366f1" : "rgba(255,255,255,0.1)",
                        color: "#ffffff",
                        cursor: "pointer",
                      }}
                    >
                      {spd}x
                    </button>
                  ))}
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  <span>Size: {activeRecording.fileSizeMB} MB</span>
                  <span>•</span>
                  <span>Duration: {formatDuration(activeRecording.durationSeconds)}</span>
                </div>
              </div>
            </div>

            {/* Sub-tabs: Meeting Activity Timeline vs Details */}
            <div style={{ display: "flex", borderBottom: "1px solid var(--mz-border)", background: "var(--mz-surface-subtle)", padding: "0 20px" }}>
              <button
                onClick={() => setModalTab("timeline")}
                style={{
                  padding: "10px 16px",
                  border: "none",
                  borderBottom: modalTab === "timeline" ? "2px solid #4f46e5" : "2px solid transparent",
                  background: "transparent",
                  fontSize: 13,
                  fontWeight: modalTab === "timeline" ? 700 : 500,
                  color: modalTab === "timeline" ? "#4f46e5" : "var(--mz-text-muted)",
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                }}
              >
                <LuActivity style={{ width: 14, height: 14 }} />
                <span>Meeting Activity Timeline ({activeRecording.activityTimeline?.length || 0})</span>
              </button>

              <button
                onClick={() => setModalTab("details")}
                style={{
                  padding: "10px 16px",
                  border: "none",
                  borderBottom: modalTab === "details" ? "2px solid #4f46e5" : "2px solid transparent",
                  background: "transparent",
                  fontSize: 13,
                  fontWeight: modalTab === "details" ? 700 : 500,
                  color: modalTab === "details" ? "#4f46e5" : "var(--mz-text-muted)",
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                }}
              >
                <LuLayers style={{ width: 14, height: 14 }} />
                <span>Participants & Specs</span>
              </button>
            </div>

            {/* Tab Body */}
            <div style={{ padding: 20, overflowY: "auto", flex: 1, maxHeight: 260 }}>
              {modalTab === "timeline" ? (
                <div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                    {(activeRecording.activityTimeline || []).map((ev, idx) => (
                      <div
                        key={idx}
                        style={{
                          display: "flex",
                          alignItems: "flex-start",
                          gap: 12,
                          padding: "10px 14px",
                          borderRadius: 8,
                          background: "var(--mz-surface-subtle)",
                          border: "1px solid var(--mz-border)",
                          fontSize: 12.5,
                        }}
                      >
                        <span
                          style={{
                            width: 8,
                            height: 8,
                            borderRadius: "50%",
                            background:
                              ev.type.includes("start") || ev.type.includes("initialized")
                                ? "#10b981"
                                : ev.type.includes("violation")
                                ? "#ef4444"
                                : "#6366f1",
                            marginTop: 5,
                            flexShrink: 0,
                          }}
                        />
                        <div style={{ flex: 1 }}>
                          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 2 }}>
                            <strong style={{ color: "var(--mz-text-primary)" }}>{ev.event}</strong>
                            <span style={{ fontSize: 11, color: "var(--mz-text-subtle)" }}>
                              {new Date(ev.timestamp).toLocaleTimeString()}
                            </span>
                          </div>
                          <p style={{ margin: 0, color: "var(--mz-text-secondary)", lineHeight: 1.4 }}>
                            {ev.description}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16, fontSize: 13, color: "var(--mz-text-secondary)" }}>
                  <div>
                    <h4 style={{ margin: "0 0 8px", fontSize: 13, fontWeight: 700, color: "var(--mz-text-primary)" }}>Host Account:</h4>
                    <p style={{ margin: "0 0 4px" }}><strong>Name:</strong> {activeRecording.hostName}</p>
                    <p style={{ margin: "0 0 4px" }}><strong>Email:</strong> {activeRecording.hostEmail}</p>
                    <p style={{ margin: "0 0 12px" }}><strong>Recording ID:</strong> {activeRecording.recordingId}</p>

                    <h4 style={{ margin: "10px 0 6px", fontSize: 13, fontWeight: 700, color: "var(--mz-text-primary)" }}>Participants ({activeRecording.participantsCount}):</h4>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                      {(activeRecording.participantNames || [activeRecording.hostName]).map((p, i) => (
                        <span key={i} style={{ padding: "3px 8px", background: "var(--mz-surface-muted)", borderRadius: 4, fontSize: 12 }}>
                          {p}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div>
                    <h4 style={{ margin: "0 0 8px", fontSize: 13, fontWeight: 700, color: "var(--mz-text-primary)" }}>File & Cloud Storage:</h4>
                    <p style={{ margin: "0 0 4px" }}><strong>MIME Type:</strong> video/webm;codecs=vp9,opus</p>
                    <p style={{ margin: "0 0 4px" }}><strong>File Size:</strong> {activeRecording.fileSizeMB} MB ({activeRecording.fileSizeBytes || 0} bytes)</p>
                    <p style={{ margin: "0 0 4px" }}><strong>Storage Path:</strong> <code>{activeRecording.fileUrl}</code></p>
                    <p style={{ margin: "0 0 12px" }}><strong>Stream Endpoint:</strong> <code>{activeRecording.streamUrl}</code></p>

                    <a
                      href={getVideoSrc(activeRecording, { download: true })}
                      download={`${activeRecording.title?.replace(/[^a-zA-Z0-9_-]/g, "_") || "recording"}.webm`}
                      className="mz-admin-btn-primary"
                      style={{ display: "inline-flex", alignItems: "center", gap: 6, textDecoration: "none" }}
                    >
                      <LuDownload style={{ width: 14, height: 14 }} />
                      <span>Download Streamable Video</span>
                    </a>
                  </div>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div style={{ padding: "12px 20px", background: "var(--mz-surface-subtle)", borderTop: "1px solid var(--mz-border)", display: "flex", justifyContent: "flex-end" }}>
              <button
                onClick={() => setActiveRecording(null)}
                className="mz-admin-btn-secondary"
              >
                Close Audit
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Rename Recording Modal */}
      {renameModalRecording && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(15, 23, 42, 0.6)",
            backdropFilter: "blur(4px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 100000,
            padding: 20,
          }}
          onClick={() => setRenameModalRecording(null)}
        >
          <div
            style={{
              background: "var(--mz-surface)",
              borderRadius: 16,
              maxWidth: 440,
              width: "100%",
              padding: 24,
              boxShadow: "0 20px 40px rgba(0,0,0,0.2)",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 style={{ margin: "0 0 8px", fontSize: 17, fontWeight: 700, color: "var(--mz-text-primary)" }}>
              Rename Recording
            </h3>
            <p style={{ margin: "0 0 16px", fontSize: 13, color: "var(--mz-text-muted)" }}>
              Update the title of this recording across student dashboards and admin portals.
            </p>

            <form onSubmit={handleRenameRecording}>
              <input
                type="text"
                value={renameInput}
                onChange={(e) => setRenameInput(e.target.value)}
                autoFocus
                required
                style={{
                  width: "100%",
                  padding: "10px 14px",
                  borderRadius: 8,
                  border: "1px solid var(--mz-border-strong)",
                  fontSize: 14,
                  outline: "none",
                  boxSizing: "border-box",
                  marginBottom: 18,
                }}
              />

              <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
                <button
                  type="button"
                  onClick={() => setRenameModalRecording(null)}
                  className="mz-admin-btn-secondary"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isRenaming}
                  className="mz-admin-btn-primary"
                >
                  {isRenaming ? "Saving..." : "Save Title"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add / Upload Video Modal */}
      {showUploadModal && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(15, 23, 42, 0.55)",
            backdropFilter: "blur(3px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 100000,
            padding: 20,
          }}
          onClick={() => !uploading && setShowUploadModal(false)}
        >
          <div
            style={{
              background: "var(--mz-surface)",
              borderRadius: 16,
              maxWidth: 480,
              width: "100%",
              padding: 24,
              boxShadow: "0 20px 40px rgba(0,0,0,0.2)",
              border: "1px solid var(--mz-border)",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 14 }}>
              <h3 style={{ margin: 0, fontSize: 18, fontWeight: 700, color: "var(--mz-text-primary)" }}>
                Add Video Recording
              </h3>
              <button
                type="button"
                disabled={uploading}
                onClick={() => setShowUploadModal(false)}
                style={{ background: "none", border: "none", color: "var(--mz-text-muted)", cursor: "pointer" }}
              >
                <LuX style={{ width: 18, height: 18 }} />
              </button>
            </div>

            <form onSubmit={handleUploadVideo} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <div>
                <label style={{ display: "block", fontSize: 12.5, fontWeight: 600, color: "var(--mz-text-secondary)", marginBottom: 6 }}>
                  Video File (.mp4, .webm, .mov, .mkv)
                </label>
                <label
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    justifyContent: "center",
                    padding: "22px 16px",
                    borderRadius: 10,
                    border: "2px dashed var(--mz-border-strong)",
                    background: "var(--mz-surface-subtle)",
                    cursor: uploading ? "not-allowed" : "pointer",
                    textAlign: "center",
                    gap: 6,
                  }}
                >
                  <LuUpload style={{ width: 24, height: 24, color: "#4f46e5" }} />
                  <span style={{ fontSize: 13, fontWeight: 600, color: "var(--mz-text-primary)" }}>
                    {uploadFile ? uploadFile.name : "Click to choose a video file"}
                  </span>
                  <span style={{ fontSize: 11.5, color: "var(--mz-text-muted)" }}>
                    {uploadFile
                      ? `${(uploadFile.size / (1024 * 1024)).toFixed(2)} MB${uploadDuration ? ` • ${uploadDuration}s` : ""}`
                      : "Max size 500 MB"}
                  </span>
                  <input
                    type="file"
                    accept="video/*,.mp4,.webm,.mov,.mkv,.ogg"
                    disabled={uploading}
                    onChange={(e) => handleSelectVideoFile(e.target.files?.[0])}
                    style={{ display: "none" }}
                  />
                </label>
              </div>

              <div>
                <label style={{ display: "block", fontSize: 12.5, fontWeight: 600, color: "var(--mz-text-secondary)", marginBottom: 6 }}>
                  Title
                </label>
                <input
                  type="text"
                  value={uploadTitle}
                  onChange={(e) => setUploadTitle(e.target.value)}
                  placeholder="e.g. Python Live Session Recording"
                  disabled={uploading}
                  required
                  style={{
                    width: "100%",
                    padding: "9px 12px",
                    borderRadius: 8,
                    border: "1px solid var(--mz-border-strong)",
                    background: "var(--mz-surface)",
                    color: "var(--mz-text-primary)",
                    fontSize: 13.5,
                    boxSizing: "border-box",
                  }}
                />
              </div>

              <div>
                <label style={{ display: "block", fontSize: 12.5, fontWeight: 600, color: "var(--mz-text-secondary)", marginBottom: 6 }}>
                  Recording Category
                </label>
                <select
                  value={uploadType}
                  onChange={(e) => setUploadType(e.target.value)}
                  disabled={uploading}
                  style={{
                    width: "100%",
                    padding: "9px 12px",
                    borderRadius: 8,
                    border: "1px solid var(--mz-border-strong)",
                    background: "var(--mz-surface)",
                    color: "var(--mz-text-primary)",
                    fontSize: 13.5,
                  }}
                >
                  <option value="Meeting">Meeting</option>
                  <option value="Screen Share">Screen Share</option>
                  <option value="Proctoring">Proctoring</option>
                </select>
              </div>

              {uploading && (
                <div>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, marginBottom: 4, color: "var(--mz-text-secondary)" }}>
                    <span>Uploading &amp; saving to cloud storage...</span>
                    <strong>{uploadProgress}%</strong>
                  </div>
                  <div style={{ width: "100%", height: 6, borderRadius: 4, background: "var(--mz-surface-muted)", overflow: "hidden" }}>
                    <div style={{ width: `${uploadProgress}%`, height: "100%", background: "#4f46e5", transition: "width 0.15s ease" }} />
                  </div>
                </div>
              )}

              <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 6 }}>
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => setShowUploadModal(false)}
                  className="mz-admin-btn-secondary"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={uploading || !uploadFile}
                  className="mz-admin-btn-primary"
                >
                  {uploading ? `Uploading ${uploadProgress}%...` : "Upload Video"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteConfirmTarget && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(15, 23, 42, 0.55)",
            backdropFilter: "blur(3px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 100000,
            padding: 20,
          }}
          onClick={() => !deleting && setDeleteConfirmTarget(null)}
        >
          <div
            style={{
              background: "var(--mz-surface)",
              borderRadius: 16,
              maxWidth: 420,
              width: "100%",
              padding: 24,
              boxShadow: "0 20px 40px rgba(0,0,0,0.2)",
              border: "1px solid var(--mz-border)",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 style={{ margin: "0 0 8px", fontSize: 17, fontWeight: 700, color: "#dc2626" }}>
              Permanently Delete {deleteConfirmTarget.mode === "bulk" ? `${deleteConfirmTarget.ids.length} Videos` : "Video"}?
            </h3>
            <p style={{ margin: "0 0 18px", fontSize: 13.5, color: "var(--mz-text-secondary)", lineHeight: 1.5 }}>
              {deleteConfirmTarget.mode === "bulk"
                ? `This will permanently remove ${deleteConfirmTarget.ids.length} selected recording(s) from database, disk, and cloud storage.`
                : `This will permanently remove "${deleteConfirmTarget.rec?.title || "this recording"}" from database, disk, and cloud storage.`}
            </p>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteConfirmTarget(null)}
                className="mz-admin-btn-secondary"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleConfirmDelete}
                style={{
                  padding: "8px 16px",
                  borderRadius: 8,
                  border: "none",
                  background: "#dc2626",
                  color: "#ffffff",
                  fontSize: 13,
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                {deleting ? "Deleting..." : "Delete Permanently"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminRecordings;
