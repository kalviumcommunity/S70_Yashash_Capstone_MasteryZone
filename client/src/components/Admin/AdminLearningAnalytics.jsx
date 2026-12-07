import React, { useState, useEffect } from "react";
import { AdminCardGridSkeleton } from "./AdminSyncLoader.jsx";
import { deduplicatedFetch, invalidateCachePattern } from "../../utils/apiClient";
import {
  LuTrendingUp,
  LuBookOpen,
  LuClock,
  LuAward,
  LuCircleCheck,
  LuLayers,
  LuCalendar,
  LuFilter,
  LuRefreshCw,
  LuPlay,
  LuExternalLink,
} from "react-icons/lu";

const formatDurationHuman = (totalSecs = 0) => {
  const s = Math.max(0, Math.round(totalSecs));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hrs > 0) return `${hrs}h ${mins}m`;
  if (mins > 0) return `${mins}m ${secs}s`;
  return `${secs}s`;
};

const API_BASE = import.meta.env.VITE_API_URL || "";

const AdminLearningAnalytics = () => {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [range, setRange] = useState("30d");

  const fetchAnalytics = async (selectedRange = range, force = false) => {
    try {
      setLoading(true);
      if (force) {
        invalidateCachePattern("/api/admin/learning-analytics");
      }
      const token = localStorage.getItem("token");
      const res = await deduplicatedFetch(`${API_BASE}/api/admin/learning-analytics?range=${selectedRange}`, {
        headers: { Authorization: `Bearer ${token}` },
      }, { ttlMs: force ? 0 : 15000 });
      if (res.ok) {
        const json = await res.json();
        if (json.success) setData(json.data);
      }
    } catch (err) {
      console.error("Learning analytics fetch error:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAnalytics(range);
  }, [range]);

  const tracks = data?.tracks || [];

  return (
    <div className="mz-admin-view-container">
      {/* Header */}
      <div className="mz-admin-page-header">
        <div className="mz-admin-page-title-box">
          <div className="mz-admin-page-icon">
            <LuTrendingUp style={{ width: 22, height: 22 }} />
          </div>
          <div>
            <h1 className="mz-admin-page-title">Learning Analytics</h1>
            <p className="mz-admin-page-subtitle">
              Platform-wide learning engagement, track enrollments, and syllabus completion metrics.
            </p>
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <select
            value={range}
            onChange={(e) => setRange(e.target.value)}
            style={{
              padding: "8px 14px",
              borderRadius: 10,
              border: "1px solid var(--mz-border-strong)",
              background: "var(--mz-surface)",
              fontSize: 13,
              fontWeight: 600,
              color: "var(--mz-text-secondary)",
              cursor: "pointer",
              outline: "none",
            }}
          >
            <option value="today">Today</option>
            <option value="yesterday">Yesterday</option>
            <option value="7d">Last 7 Days</option>
            <option value="30d">Last 30 Days</option>
            <option value="3m">Last 3 Months</option>
            <option value="all">All Time</option>
          </select>

          <button
            type="button"
            onClick={() => fetchAnalytics(range, true)}
            disabled={loading}
            title="Refresh Learning Analytics"
            style={{
              display: "flex",
              alignItems: "center",
              gap: 6,
              padding: "8px 12px",
              borderRadius: 10,
              border: "1px solid var(--mz-border-strong)",
              background: "var(--mz-surface)",
              fontSize: 13,
              fontWeight: 600,
              color: "var(--mz-text-secondary)",
              cursor: loading ? "wait" : "pointer",
            }}
          >
            <LuRefreshCw style={{ width: 14, height: 14, animation: loading ? "spin 1s linear infinite" : "none" }} />
            Refresh
          </button>

          <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 16px", background: "var(--mz-purple-bg)", border: "1px solid var(--mz-purple-border)", borderRadius: 12, color: "#4338ca", fontSize: 13, fontWeight: 700 }}>
            <span>Average Retention: {data?.averageCompletionRate ?? 0}%</span>
          </div>
        </div>
      </div>

      {/* High-Level Overview Cards */}
      <div className="mz-admin-grid-3">
        <div className="mz-admin-stat-card">
          <div className="mz-admin-stat-icon" style={{ background: "var(--mz-purple-bg)", color: "#6366f1" }}>
            <LuBookOpen style={{ width: 20, height: 20 }} />
          </div>
          <div className="mz-admin-stat-info">
            <span className="mz-admin-stat-label">Total Registered Learners</span>
            <span className="mz-admin-stat-value">{data?.totalEnrolled ?? 0} Students</span>
          </div>
        </div>

        <div className="mz-admin-stat-card">
          <div className="mz-admin-stat-icon" style={{ background: "var(--mz-blue-bg)", color: "#2563eb" }}>
            <LuClock style={{ width: 20, height: 20 }} />
          </div>
          <div className="mz-admin-stat-info">
            <span className="mz-admin-stat-label">Recorded Learning Hours</span>
            <span className="mz-admin-stat-value">{data?.totalLearningHours ?? 0} Hours</span>
          </div>
        </div>

        <div className="mz-admin-stat-card">
          <div className="mz-admin-stat-icon" style={{ background: "var(--mz-green-bg)", color: "#059669" }}>
            <LuCircleCheck style={{ width: 20, height: 20 }} />
          </div>
          <div className="mz-admin-stat-info">
            <span className="mz-admin-stat-label">Average Active Streak</span>
            <span className="mz-admin-stat-value">{data?.averageStreak ?? 0} Days</span>
          </div>
        </div>
      </div>

      {/* Video Watchtime, Time Spent & Resources Visited Summary */}
      <div className="mz-admin-grid-3" style={{ marginTop: 16 }}>
        <div className="mz-admin-stat-card">
          <div className="mz-admin-stat-icon" style={{ background: "rgba(37, 99, 235, 0.12)", color: "#2563eb" }}>
            <LuPlay style={{ width: 20, height: 20 }} />
          </div>
          <div className="mz-admin-stat-info">
            <span className="mz-admin-stat-label">Videos Watched</span>
            <span className="mz-admin-stat-value">
              {data?.totalVideosWatched ?? 0} ({data?.totalCompletedVideos ?? 0} completed)
            </span>
          </div>
        </div>

        <div className="mz-admin-stat-card">
          <div className="mz-admin-stat-icon" style={{ background: "rgba(124, 58, 237, 0.12)", color: "#7c3aed" }}>
            <LuClock style={{ width: 20, height: 20 }} />
          </div>
          <div className="mz-admin-stat-info">
            <span className="mz-admin-stat-label">Total Video Watchtime</span>
            <span className="mz-admin-stat-value">{formatDurationHuman(data?.totalVideoWatchSeconds || 0)}</span>
          </div>
        </div>

        <div className="mz-admin-stat-card">
          <div className="mz-admin-stat-icon" style={{ background: "rgba(16, 185, 129, 0.12)", color: "#059669" }}>
            <LuExternalLink style={{ width: 20, height: 20 }} />
          </div>
          <div className="mz-admin-stat-info">
            <span className="mz-admin-stat-label">Resources Visited</span>
            <span className="mz-admin-stat-value">{data?.totalResourcesVisited ?? 0} Resources</span>
          </div>
        </div>
      </div>

      {/* Tracks Breakdown Grid */}
      <div className="mz-admin-grid-2">
        {loading ? (
          <div style={{ gridColumn: "span 2" }}>
            <AdminCardGridSkeleton
              title="Syncing Learning Analytics..."
              subtitle="Calculating module completions and track engagement"
              cards={4}
            />
          </div>
        ) : tracks.length === 0 ? (
          <div style={{ gridColumn: "span 2", textAlign: "center", padding: 40, color: "var(--mz-text-subtle)" }}>
            No Data Available for the selected time range.
          </div>
        ) : (
          tracks.map((t) => (
            <div key={t.id} className="mz-admin-card">
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  <div className="mz-admin-stat-icon" style={{ background: "var(--mz-purple-bg)", color: "#6366f1" }}>
                    <LuLayers style={{ width: 20, height: 20 }} />
                  </div>
                  <div>
                    <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: "var(--mz-text-primary)" }}>{t.name}</h3>
                    <p style={{ margin: "2px 0 0", fontSize: 12, color: "var(--mz-text-subtle)" }}>
                      {t.enrolled} Active Learners Enrolled
                    </p>
                  </div>
                </div>
                <span style={{ fontSize: 18, fontWeight: 800, color: "#6366f1" }}>{t.completionRate}%</span>
              </div>

              <div style={{ marginBottom: 14 }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: "var(--mz-text-muted)", marginBottom: 6, fontWeight: 600 }}>
                  <span>Track Completion Progress</span>
                  <span>{t.completionRate}% Avg</span>
                </div>
                <div style={{ height: 8, borderRadius: 999, background: "var(--mz-surface-muted)", overflow: "hidden" }}>
                  <div
                    style={{
                      height: "100%",
                      background: "linear-gradient(90deg, #6366f1, #3b82f6)",
                      borderRadius: 999,
                      width: `${t.completionRate}%`,
                      transition: "width 0.4s ease",
                    }}
                  />
                </div>
              </div>

              <div style={{ paddingTop: 12, borderTop: "1px solid var(--mz-surface-muted)", display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 12, color: "var(--mz-text-muted)" }}>
                <span>Curriculum Hours: <strong style={{ color: "var(--mz-text-primary)" }}>{t.hours}h</strong></span>
                <span className={t.enrolled > 0 ? "mz-admin-badge-active" : "mz-admin-badge-gray"}>
                  {t.enrolled > 0 ? "Active Track" : "No Enrollment"}
                </span>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Per-User Video Watchtime, Time Spent & Resources Visited */}
      <div className="mz-admin-card" style={{ marginTop: 22 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 14 }}>
          <div>
            <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800, color: "var(--mz-text-primary)" }}>
              User Video Watchtime, Time Spent &amp; Resources Visited
            </h3>
            <p style={{ margin: "2px 0 0", fontSize: 12.5, color: "var(--mz-text-muted)" }}>
              Per-learner video completion, cumulative watchtime, study time spent, and visited learning resources
            </p>
          </div>
          <span className="mz-admin-badge-active">
            {(data?.userEngagement || []).length} Learners
          </span>
        </div>

        {(data?.userEngagement || []).length === 0 ? (
          <div style={{ textAlign: "center", padding: 28, color: "var(--mz-text-subtle)", fontSize: 13 }}>
            No user video or resource activity recorded yet.
          </div>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table className="mz-admin-table" style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <thead>
                <tr style={{ borderBottom: "1px solid var(--mz-border)", textAlign: "left", color: "var(--mz-text-muted)", fontSize: 12 }}>
                  <th style={{ padding: "10px 12px" }}>User</th>
                  <th style={{ padding: "10px 12px" }}>Videos Watched</th>
                  <th style={{ padding: "10px 12px" }}>Video Watchtime</th>
                  <th style={{ padding: "10px 12px" }}>Total Time Spent</th>
                  <th style={{ padding: "10px 12px" }}>Resources Visited</th>
                </tr>
              </thead>
              <tbody>
                {(data?.userEngagement || []).slice(0, 50).map((u) => (
                  <tr key={u.userId} style={{ borderBottom: "1px solid var(--mz-border-subtle, var(--mz-surface-muted))" }}>
                    <td style={{ padding: "10px 12px" }}>
                      <div style={{ fontWeight: 700, color: "var(--mz-text-primary)" }}>{u.fullName}</div>
                      <div style={{ fontSize: 11.5, color: "var(--mz-text-muted)" }}>{u.email}</div>
                    </td>
                    <td style={{ padding: "10px 12px", fontWeight: 600 }}>
                      {u.videosWatched} watched
                      {u.completedVideos > 0 && (
                        <span style={{ marginLeft: 6, fontSize: 11, color: "#059669", fontWeight: 700 }}>
                          ({u.completedVideos} completed)
                        </span>
                      )}
                    </td>
                    <td style={{ padding: "10px 12px", fontWeight: 700, color: "#2563eb" }}>
                      {formatDurationHuman(u.watchTimeSeconds)}
                    </td>
                    <td style={{ padding: "10px 12px", fontWeight: 700, color: "#7c3aed" }}>
                      {formatDurationHuman(u.timeSpentSeconds)}
                    </td>
                    <td style={{ padding: "10px 12px" }}>
                      <div style={{ fontWeight: 600, marginBottom: u.visitedResources?.length ? 4 : 0 }}>
                        {u.resourcesVisitedCount} visited
                      </div>
                      {Array.isArray(u.visitedResources) && u.visitedResources.length > 0 && (
                        <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                          {u.visitedResources.slice(0, 3).map((resTitle, idx) => (
                            <span
                              key={idx}
                              style={{
                                fontSize: 10.5,
                                padding: "2px 7px",
                                borderRadius: 6,
                                background: "var(--mz-surface-muted)",
                                color: "var(--mz-text-secondary)",
                                maxWidth: 160,
                                overflow: "hidden",
                                textOverflow: "ellipsis",
                                whiteSpace: "nowrap",
                              }}
                              title={resTitle}
                            >
                              {resTitle}
                            </span>
                          ))}
                          {u.visitedResources.length > 3 && (
                            <span style={{ fontSize: 10.5, color: "var(--mz-text-muted)" }}>
                              +{u.visitedResources.length - 3} more
                            </span>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

export default AdminLearningAnalytics;
