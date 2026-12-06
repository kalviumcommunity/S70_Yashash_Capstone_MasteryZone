import React from "react";
import { LuRefreshCw } from "react-icons/lu";
import "./Admin.css";

/**
 * Shared animated database-syncing banner used across Admin pages while data is being fetched.
 */
export const AdminSyncBanner = ({
  title = "Syncing Platform Database...",
  subtitle = "Fetching verified records from MongoDB",
  statusText = "Syncing",
}) => (
  <div className="mz-admin-sync-banner" role="status" aria-live="polite">
    <div className="mz-admin-sync-banner-top">
      <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
        <div className="mz-admin-sync-orbit">
          <LuRefreshCw className="mz-admin-spin" size={18} />
        </div>
        <div>
          <div style={{ fontSize: 14.5, fontWeight: 800, color: "var(--mz-text-primary)" }}>
            {title}
          </div>
          <div style={{ fontSize: 12, color: "var(--mz-text-muted)", marginTop: 2 }}>
            {subtitle}
          </div>
        </div>
      </div>
      <span className="mz-admin-sync-pill syncing">
        <span className="mz-admin-sync-dot" />
        <span>{statusText}</span>
      </span>
    </div>
    <div className="mz-admin-sync-progress-track">
      <div className="mz-admin-sync-progress-bar" />
    </div>
  </div>
);

/**
 * Reusable table skeleton rows with animated sync banner for Admin data tables.
 */
export const AdminTableSkeletonRows = ({
  colSpan = 6,
  rows = 5,
  title = "Syncing Database Records...",
  subtitle = "Fetching latest entries and telemetry",
  statusText = "Syncing",
}) => (
  <>
    <tr>
      <td colSpan={colSpan} style={{ padding: 18 }}>
        <AdminSyncBanner title={title} subtitle={subtitle} statusText={statusText} />
      </td>
    </tr>
    {Array.from({ length: rows }).map((_, idx) => (
      <tr key={`mz-skel-row-${idx}`}>
        {Array.from({ length: colSpan }).map((__, colIdx) => (
          <td key={`mz-skel-col-${idx}-${colIdx}`}>
            <div
              className="mz-skeleton-text"
              style={{
                width: colIdx === 0 ? "78%" : colIdx === colSpan - 1 ? 68 : "64%",
                height: colIdx === 0 ? 15 : 13,
                marginLeft: colIdx === colSpan - 1 ? "auto" : undefined,
                display: colIdx === colSpan - 1 ? "block" : "inline-block",
              }}
            />
          </td>
        ))}
      </tr>
    ))}
  </>
);

/**
 * Reusable card-grid skeleton with animated sync banner for card-based Admin views.
 */
export const AdminCardGridSkeleton = ({
  title = "Syncing Data...",
  subtitle = "Loading verified platform records from database",
  cards = 4,
  minCardWidth = 280,
}) => (
  <div style={{ display: "flex", flexDirection: "column", gap: 18, width: "100%" }}>
    <AdminSyncBanner title={title} subtitle={subtitle} />
    <div
      style={{
        display: "grid",
        gridTemplateColumns: `repeat(auto-fill, minmax(${minCardWidth}px, 1fr))`,
        gap: 16,
      }}
    >
      {Array.from({ length: cards }).map((_, idx) => (
        <div key={`mz-card-skel-${idx}`} className="mz-admin-card" style={{ minHeight: 150 }}>
          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 14 }}>
            <div className="mz-skeleton-text" style={{ width: 38, height: 38, borderRadius: 10 }} />
            <div className="mz-skeleton-text" style={{ width: 70, height: 20, borderRadius: 999 }} />
          </div>
          <div className="mz-skeleton-text" style={{ width: "65%", height: 16, marginBottom: 10 }} />
          <div className="mz-skeleton-text" style={{ width: "90%", height: 12, marginBottom: 8 }} />
          <div className="mz-skeleton-text" style={{ width: "45%", height: 12 }} />
        </div>
      ))}
    </div>
  </div>
);
