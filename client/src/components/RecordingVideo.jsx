import React, { forwardRef, useCallback, useEffect, useRef, useState } from "react";
import { LuPlay, LuPause, LuVolume2, LuVolumeX, LuMaximize, LuMinimize } from "react-icons/lu";
import { useRecordingPlayback } from "../utils/recordingMedia";

const formatMediaTime = (sec) => {
  if (!Number.isFinite(sec) || sec < 0) return "00:00";
  const total = Math.floor(sec);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
};

/**
 * Drop-in <video> for recorded meetings / proctoring sessions.
 * Features:
 * - Authenticated streaming + WebM→MP4 fallback
 * - Accurate duration & live scrubber sync (immune to WebM Infinity duration jumps)
 * - High-contrast custom control bar with black progress line & red scrubber dot
 * - Smooth click-and-drag seeking with zero React re-render lag during playback
 */
const RecordingVideo = forwardRef(function RecordingVideo(
  {
    recording,
    controls = true,
    onLoadedMetadata,
    onTimeUpdate,
    onPlay,
    onPause,
    onEnded,
    onError,
    style,
    wrapperStyle,
    errorStyle,
    ...videoProps
  },
  forwardedRef
) {
  const pb = useRecordingPlayback(recording);

  const internalVideoRef = useRef(null);
  const containerRef = useRef(null);
  const trackRef = useRef(null);
  const fillLineRef = useRef(null);
  const redDotRef = useRef(null);
  const currentTimeTextRef = useRef(null);
  const durationTextRef = useRef(null);
  const isDraggingRef = useRef(false);
  const rafRef = useRef(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(Boolean(videoProps.muted));
  const [isBuffering, setIsBuffering] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [seekBadge, setSeekBadge] = useState(null);
  const seekBadgeTimerRef = useRef(null);

  const fallbackDuration = Math.max(0, Number(recording?.durationSeconds || recording?.duration || 0));

  const setVideoRef = useCallback(
    (node) => {
      internalVideoRef.current = node;
      if (typeof forwardedRef === "function") {
        forwardedRef(node);
      } else if (forwardedRef) {
        forwardedRef.current = node;
      }
    },
    [forwardedRef]
  );

  const getEffectiveDuration = useCallback(
    (video) => {
      if (!video) return fallbackDuration;
      if (Number.isFinite(video.duration) && video.duration > 0) {
        return video.duration;
      }
      try {
        if (video.seekable && video.seekable.length > 0) {
          const end = video.seekable.end(video.seekable.length - 1);
          if (Number.isFinite(end) && end > 0) return end;
        }
      } catch {}
      return fallbackDuration;
    },
    [fallbackDuration]
  );

  const syncVisualProgress = useCallback(
    (forcedTime = null) => {
      const video = internalVideoRef.current;
      if (!video || video.__mzDurationFixing) return;

      const dur = getEffectiveDuration(video);
      const rawTime = forcedTime !== null ? forcedTime : (Number.isFinite(video.currentTime) ? video.currentTime : 0);
      const clampedTime = dur > 0 ? Math.min(dur, Math.max(0, rawTime)) : Math.max(0, rawTime);
      const pct = dur > 0 ? Math.min(100, Math.max(0, (clampedTime / dur) * 100)) : 0;

      if (fillLineRef.current) {
        fillLineRef.current.style.width = `${pct}%`;
      }
      if (redDotRef.current) {
        redDotRef.current.style.left = `${pct}%`;
      }
      if (currentTimeTextRef.current) {
        currentTimeTextRef.current.textContent = formatMediaTime(clampedTime);
      }
      if (durationTextRef.current) {
        durationTextRef.current.textContent = formatMediaTime(dur);
      }
    },
    [getEffectiveDuration]
  );

  // Smooth 60fps direct-DOM scrubber sync while playing (0 React re-renders per frame)
  useEffect(() => {
    if (!isPlaying) {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      return undefined;
    }
    const tick = () => {
      if (!isDraggingRef.current) {
        syncVisualProgress();
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [isPlaying, syncVisualProgress]);

  // Initialize duration label immediately when recording changes
  useEffect(() => {
    if (durationTextRef.current) {
      durationTextRef.current.textContent = formatMediaTime(fallbackDuration);
    }
    if (currentTimeTextRef.current) {
      currentTimeTextRef.current.textContent = "00:00";
    }
    if (fillLineRef.current) fillLineRef.current.style.width = "0%";
    if (redDotRef.current) redDotRef.current.style.left = "0%";
    setIsPlaying(false);
    setIsBuffering(Boolean(pb.src));
  }, [pb.src, fallbackDuration]);

  useEffect(() => {
    const onFsChange = () => {
      const fsEl =
        document.fullscreenElement ||
        document.webkitFullscreenElement ||
        document.mozFullScreenElement ||
        document.msFullscreenElement;
      setIsFullscreen(Boolean(fsEl && (fsEl === containerRef.current || fsEl === internalVideoRef.current)));
    };
    document.addEventListener("fullscreenchange", onFsChange);
    document.addEventListener("webkitfullscreenchange", onFsChange);
    document.addEventListener("mozfullscreenchange", onFsChange);
    document.addEventListener("MSFullscreenChange", onFsChange);
    return () => {
      document.removeEventListener("fullscreenchange", onFsChange);
      document.removeEventListener("webkitfullscreenchange", onFsChange);
      document.removeEventListener("mozfullscreenchange", onFsChange);
      document.removeEventListener("MSFullscreenChange", onFsChange);
    };
  }, []);

  const seekFromClientX = useCallback(
    (clientX) => {
      const track = trackRef.current;
      const video = internalVideoRef.current;
      if (!track || !video) return;
      const rect = track.getBoundingClientRect();
      if (rect.width <= 0) return;
      const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
      const dur = getEffectiveDuration(video);
      if (dur > 0) {
        const targetTime = ratio * dur;
        try {
          video.currentTime = targetTime;
        } catch {}
        syncVisualProgress(targetTime);
      }
    },
    [getEffectiveDuration, syncVisualProgress]
  );

  const handleTrackPointerDown = (e) => {
    e.preventDefault();
    isDraggingRef.current = true;
    seekFromClientX(e.clientX);

    const handleMove = (moveEv) => {
      if (!isDraggingRef.current) return;
      seekFromClientX(moveEv.clientX);
    };
    const handleUp = () => {
      isDraggingRef.current = false;
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
    };
    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
  };

  const togglePlay = useCallback(() => {
    const video = internalVideoRef.current;
    if (!video) return;
    if (video.paused || video.ended) {
      video.play().catch(() => {});
    } else {
      video.pause();
    }
  }, []);

  const toggleMute = () => {
    const video = internalVideoRef.current;
    if (!video) return;
    video.muted = !video.muted;
    setIsMuted(video.muted);
  };

  const toggleFullscreen = useCallback(() => {
    const el = containerRef.current || internalVideoRef.current;
    if (!el) return;
    const fsEl =
      document.fullscreenElement ||
      document.webkitFullscreenElement ||
      document.mozFullScreenElement ||
      document.msFullscreenElement;
    if (fsEl) {
      const exitFn =
        document.exitFullscreen ||
        document.webkitExitFullscreen ||
        document.mozCancelFullScreen ||
        document.msExitFullscreen;
      if (exitFn) exitFn.call(document)?.catch?.(() => {});
    } else {
      const reqFn =
        el.requestFullscreen ||
        el.webkitRequestFullscreen ||
        el.mozRequestFullScreen ||
        el.msRequestFullscreen;
      if (reqFn) {
        Promise.resolve(reqFn.call(el)).catch(() => {
          const vid = internalVideoRef.current;
          if (vid && vid.webkitEnterFullscreen) {
            try { vid.webkitEnterFullscreen(); } catch {}
          }
        });
      }
    }
  }, []);

  const seekBySeconds = useCallback(
    (delta) => {
      const video = internalVideoRef.current;
      if (!video) return;
      const dur = getEffectiveDuration(video);
      const cur = Number.isFinite(video.currentTime) ? video.currentTime : 0;
      const nextTime = dur > 0 ? Math.min(dur, Math.max(0, cur + delta)) : Math.max(0, cur + delta);
      try {
        video.currentTime = nextTime;
      } catch {}
      syncVisualProgress(nextTime);
      setSeekBadge(delta > 0 ? `+${delta}s` : `${delta}s`);
      if (seekBadgeTimerRef.current) clearTimeout(seekBadgeTimerRef.current);
      seekBadgeTimerRef.current = setTimeout(() => setSeekBadge(null), 650);
    },
    [getEffectiveDuration, syncVisualProgress]
  );

  // YouTube-style cross-OS (macOS & Windows) keyboard shortcuts: F = toggle fullscreen, ArrowRight = +5s, ArrowLeft = -5s
  useEffect(() => {
    if (!controls || !pb.src || pb.failed) return undefined;
    const handleKeyDown = (e) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target;
      const tag = target?.tagName ? String(target.tagName).toUpperCase() : "";
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target?.isContentEditable) {
        return;
      }
      const el = containerRef.current;
      if (!el || (!isFullscreen && el.offsetParent === null)) return;

      const key = e.key || "";
      if (key === " " || e.code === "Space" || e.keyCode === 32) {
        e.preventDefault();
        togglePlay();
      } else if (key === "f" || key === "F" || e.code === "KeyF") {
        e.preventDefault();
        toggleFullscreen();
      } else if (key === "ArrowRight" || e.keyCode === 39) {
        e.preventDefault();
        seekBySeconds(5);
      } else if (key === "ArrowLeft" || e.keyCode === 37) {
        e.preventDefault();
        seekBySeconds(-5);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      if (seekBadgeTimerRef.current) clearTimeout(seekBadgeTimerRef.current);
    };
  }, [controls, pb.src, pb.failed, isFullscreen, togglePlay, toggleFullscreen, seekBySeconds]);

  if (!recording) return null;

  if (pb.failed) {
    return (
      <div
        role="alert"
        data-testid="recording-playback-error"
        style={{
          width: "100%",
          padding: "48px 20px",
          textAlign: "center",
          color: "#e2e8f0",
          background: "#0f172a",
          ...errorStyle,
        }}
      >
        <h4 style={{ margin: 0, fontSize: 15, color: "#ffffff" }}>This recording couldn&apos;t be played</h4>
        <p style={{ margin: "6px 0 14px", fontSize: 13, color: "#94a3b8" }}>
          Your session may have expired, or the file is still being processed. Retry, or sign in again.
        </p>
        <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap" }}>
          <button
            type="button"
            onClick={pb.retry}
            style={{
              padding: "8px 16px",
              borderRadius: 8,
              border: "none",
              background: "#6366f1",
              color: "#fff",
              fontWeight: 700,
              fontSize: 13,
              cursor: "pointer",
            }}
          >
            Retry playback
          </button>
          {pb.downloadUrl && (
            <a
              href={pb.downloadUrl}
              style={{
                padding: "8px 16px",
                borderRadius: 8,
                border: "1px solid #334155",
                color: "#e2e8f0",
                fontWeight: 600,
                fontSize: 13,
                textDecoration: "none",
              }}
            >
              Download instead
            </a>
          )}
        </div>
      </div>
    );
  }

  if (!pb.src) {
    return (
      <div
        style={{
          width: "100%",
          padding: "60px 20px",
          textAlign: "center",
          color: "#cbd5e1",
          background: "#0f172a",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 12,
          ...errorStyle,
        }}
      >
        <span className="mz-rec-video-spinner" />
        <span style={{ fontSize: 13, fontWeight: 600 }}>Connecting to recording stream…</span>
        <style>{`.mz-rec-video-spinner{width:30px;height:30px;border-radius:50%;border:3px solid rgba(255,255,255,.18);border-top-color:#818cf8;animation:mzRecSpin .8s linear infinite}@keyframes mzRecSpin{to{transform:rotate(360deg)}}`}</style>
      </div>
    );
  }

  const recTitle = recording?.title || "Mastery Zone Recording";
  const recHost = recording?.hostName || recording?.candidateName || "";

  return (
      <div
        ref={containerRef}
        tabIndex={0}
        style={{
          position: isFullscreen ? "fixed" : "relative",
          inset: isFullscreen ? 0 : undefined,
          width: isFullscreen ? "100vw" : "100%",
          height: isFullscreen ? "100vh" : undefined,
          background: "#000000",
          borderRadius: isFullscreen ? 0 : 12,
          overflow: "hidden",
          display: "flex",
          flexDirection: "column",
          outline: "none",
          zIndex: isFullscreen ? 9999 : undefined,
          ...wrapperStyle,
        }}
      >
      <div
        style={{
          position: "relative",
          width: "100%",
          flex: isFullscreen ? 1 : undefined,
          minHeight: isFullscreen ? 0 : undefined,
          display: isFullscreen ? "flex" : "block",
          alignItems: "center",
          justifyContent: "center",
          background: "#000000",
        }}
      >
        <video
          ref={setVideoRef}
          src={pb.src}
          controls={false}
          playsInline
          preload="metadata"
          {...videoProps}
          onClick={controls ? togglePlay : videoProps.onClick}
          onDoubleClick={controls ? toggleFullscreen : undefined}
          style={{
            width: "100%",
            height: isFullscreen ? "100%" : "auto",
            objectFit: "cover",
            display: "block",
            cursor: controls ? "pointer" : "default",
            ...style,
            ...(isFullscreen ? { maxHeight: "100%", maxWidth: "100%", width: "100%", height: "100%", objectFit: "cover" } : {}),
          }}
          onLoadStart={() => setIsBuffering(true)}
          onWaiting={() => setIsBuffering(true)}
          onSeeking={() => setIsBuffering(true)}
          onLoadedData={() => {
            setIsBuffering(false);
            syncVisualProgress();
          }}
          onCanPlay={() => {
            setIsBuffering(false);
            syncVisualProgress();
          }}
          onPlaying={() => setIsBuffering(false)}
          onLoadedMetadata={(e) => {
            pb.onLoadedMetadata(e);
            setIsBuffering(false);
            syncVisualProgress();
            onLoadedMetadata?.(e);
          }}
          onDurationChange={() => {
            syncVisualProgress();
          }}
          onSeeked={() => {
            setIsBuffering(false);
            syncVisualProgress();
          }}
          onTimeUpdate={(e) => {
            if (!isDraggingRef.current) {
              syncVisualProgress();
            }
            onTimeUpdate?.(e);
          }}
          onPlay={(e) => {
            setIsPlaying(true);
            onPlay?.(e);
          }}
          onPause={(e) => {
            setIsPlaying(false);
            syncVisualProgress();
            onPause?.(e);
          }}
          onEnded={(e) => {
            setIsPlaying(false);
            syncVisualProgress(getEffectiveDuration(e.currentTarget));
            onEnded?.(e);
          }}
          onError={(e) => {
            if (!pb.src) return;
            setIsBuffering(false);
            onError?.(e);
            pb.onError(e);
          }}
        />

        {seekBadge && (
          <div
            style={{
              position: "absolute",
              top: "50%",
              left: seekBadge.startsWith("-") ? "20%" : "80%",
              transform: "translate(-50%, -50%)",
              padding: "10px 18px",
              borderRadius: 999,
              background: "rgba(15, 23, 42, 0.78)",
              color: "#ffffff",
              fontSize: 15,
              fontWeight: 800,
              letterSpacing: 0.4,
              pointerEvents: "none",
              zIndex: 6,
            }}
          >
            {seekBadge}
          </div>
        )}

        {/* Floating HUD Watermark & Session Identifier */}
        <div
          className="mz-rec-video-hud"
          style={{
            position: "absolute",
            top: 12,
            left: 12,
            pointerEvents: "none",
            display: "flex",
            alignItems: "center",
            gap: 8,
            background: "rgba(15, 23, 42, 0.82)",
            padding: "5px 12px",
            borderRadius: 8,
            border: "1px solid rgba(255, 255, 255, 0.14)",
            fontSize: 12,
            color: "#e2e8f0",
            zIndex: 5,
            userSelect: "none",
          }}
        >
          <span style={{ width: 8, height: 8, borderRadius: "50%", background: "#ef4444", display: "inline-block" }} />
          <span style={{ fontWeight: 700, color: "#ffffff", letterSpacing: 0.5 }}>REC</span>
          <span style={{ color: "#64748b" }}>|</span>
          <span style={{ fontWeight: 600, maxWidth: 320, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {recTitle}
          </span>
          {recHost && (
            <>
              <span style={{ color: "#64748b" }}>•</span>
              <span style={{ color: "#94a3b8", fontSize: 11 }}>{recHost}</span>
            </>
          )}
        </div>

        {(pb.status === "loading" || pb.isConverting || isBuffering) && (
          <div
            aria-live="polite"
            style={{
              position: "absolute",
              inset: 0,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              gap: 12,
              pointerEvents: "none",
              color: "#ffffff",
              fontSize: 13.5,
              fontWeight: 600,
              background: "rgba(0, 0, 0, 0.45)",
              zIndex: 6,
            }}
          >
            <span className="mz-rec-video-spinner" />
            <span style={{ color: "#ffffff", textShadow: "0 1px 4px rgba(0,0,0,0.6)" }}>
              {pb.isConverting ? "Optimizing video for playback…" : "Loading recording…"}
            </span>
            <style>{`.mz-rec-video-spinner{width:34px;height:34px;border-radius:50%;border:3px solid rgba(255,255,255,0.28);border-top-color:#ffffff;animation:mzRecSpin .75s linear infinite}@keyframes mzRecSpin{to{transform:rotate(360deg)}}`}</style>
          </div>
        )}
      </div>

      {/* High-Contrast Custom Control Bar — Black Progress Line & Red Scrubber Dot */}
      {controls && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 12,
            padding: "10px 14px",
            background: "#f8fafc",
            borderTop: "1px solid #cbd5e1",
            userSelect: "none",
          }}
        >
          <button
            type="button"
            onClick={togglePlay}
            aria-label={isPlaying ? "Pause video" : "Play video"}
            style={{
              width: 32,
              height: 32,
              borderRadius: "50%",
              border: "none",
              background: "#111827",
              color: "#ffffff",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
              flexShrink: 0,
            }}
          >
            {isPlaying ? <LuPause size={15} /> : <LuPlay size={15} style={{ marginLeft: 2 }} />}
          </button>

          {/* Accurate Time Readout */}
          <div
            style={{
              fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
              fontSize: 12,
              fontWeight: 700,
              color: "#0f172a",
              whiteSpace: "nowrap",
              flexShrink: 0,
              minWidth: 88,
            }}
          >
            <span ref={currentTimeTextRef}>00:00</span>
            <span style={{ color: "#64748b", margin: "0 4px" }}>/</span>
            <span ref={durationTextRef}>{formatMediaTime(fallbackDuration)}</span>
          </div>

          {/* Interactive Scrubber Track: Black Progress Line + Red Dot */}
          <div
            ref={trackRef}
            onPointerDown={handleTrackPointerDown}
            role="slider"
            aria-label="Seek video timeline"
            tabIndex={0}
            style={{
              position: "relative",
              flex: 1,
              height: 22,
              display: "flex",
              alignItems: "center",
              cursor: "pointer",
              touchAction: "none",
            }}
          >
            {/* Track Background */}
            <div
              style={{
                position: "relative",
                width: "100%",
                height: 6,
                borderRadius: 999,
                background: "#cbd5e1",
              }}
            >
              {/* Solid Black Progress Line */}
              <div
                ref={fillLineRef}
                style={{
                  position: "absolute",
                  top: 0,
                  left: 0,
                  bottom: 0,
                  width: "0%",
                  borderRadius: 999,
                  background: "#000000",
                }}
              />
              {/* Red Scrubber Dot */}
              <div
                ref={redDotRef}
                style={{
                  position: "absolute",
                  top: "50%",
                  left: "0%",
                  width: 14,
                  height: 14,
                  borderRadius: "50%",
                  background: "#ef4444",
                  border: "2px solid #ffffff",
                  boxShadow: "0 1px 5px rgba(239, 68, 68, 0.55), 0 0 0 1px rgba(0,0,0,0.18)",
                  transform: "translate(-50%, -50%)",
                  pointerEvents: "none",
                }}
              />
            </div>
          </div>

          <button
            type="button"
            onClick={toggleMute}
            aria-label={isMuted ? "Unmute video" : "Mute video"}
            style={{
              width: 30,
              height: 30,
              borderRadius: 8,
              border: "1px solid #cbd5e1",
              background: "#ffffff",
              color: "#111827",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
              flexShrink: 0,
            }}
          >
            {isMuted ? <LuVolumeX size={15} /> : <LuVolume2 size={15} />}
          </button>

          <button
            type="button"
            onClick={toggleFullscreen}
            aria-label="Toggle fullscreen"
            style={{
              width: 30,
              height: 30,
              borderRadius: 8,
              border: "1px solid #cbd5e1",
              background: "#ffffff",
              color: "#111827",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
              flexShrink: 0,
            }}
          >
            {isFullscreen ? <LuMinimize size={14} /> : <LuMaximize size={14} />}
          </button>
        </div>
      )}
    </div>
  );
});

export default RecordingVideo;
