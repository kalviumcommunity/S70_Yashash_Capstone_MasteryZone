import React, { useEffect, useRef, useState, useCallback } from "react";
import {
  LuPlay,
  LuPause,
  LuVolume2,
  LuVolumeX,
  LuMaximize,
  LuMinimize,
  LuRotateCcw,
  LuX,
  LuCaptions,
  LuArrowRight,
  LuListVideo,
  LuCheck,
  LuGauge,
} from "react-icons/lu";
import logoIcon from "../assets/logo_icon_transparent.png";
import "./PlatformWalkthroughModal.css";

const SPEED_OPTIONS = [
  { value: 0.5, label: "0.5x", hint: "Slow" },
  { value: 0.75, label: "0.75x", hint: "Relaxed" },
  { value: 1, label: "1x", hint: "Normal" },
  { value: 1.25, label: "1.25x", hint: "Brisk" },
  { value: 1.5, label: "1.5x", hint: "Fast" },
  { value: 2, label: "2x", hint: "Turbo" },
];

function formatTime(seconds) {
  const s = Math.max(0, Math.floor(Number(seconds) || 0));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${mins}:${String(rem).padStart(2, "0")}`;
}

export default function PlatformWalkthroughModal({ isOpen, onClose, onStartLearning }) {
  const videoRef = useRef(null);
  const playerShellRef = useRef(null);

  const [chaptersData, setChaptersData] = useState(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.9);
  const [isMuted, setIsMuted] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [speedMenuOpen, setSpeedMenuOpen] = useState(false);
  const [captionsEnabled, setCaptionsEnabled] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [hasEnded, setHasEnded] = useState(false);
  const [videoError, setVideoError] = useState("");
  const speedMenuRef = useRef(null);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    fetch("/videos/mastery-zone-chapters.json", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data) setChaptersData(data);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isOpen]);

  // Auto-play cleanly when modal opens
  useEffect(() => {
    if (!isOpen) return;
    const vid = videoRef.current;
    if (!vid) return;
    setVideoError("");
    setHasEnded(false);
    vid.currentTime = 0;
    vid.volume = volume;
    vid.muted = isMuted;
    vid.playbackRate = playbackRate;
    const playPromise = vid.play();
    if (playPromise && typeof playPromise.then === "function") {
      playPromise
        .then(() => setIsPlaying(true))
        .catch(() => {
          setIsPlaying(false);
        });
    }
    return () => {
      vid.pause();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  // Sync captions track visibility (OFF by default)
  useEffect(() => {
    const vid = videoRef.current;
    if (!vid || !vid.textTracks || vid.textTracks.length === 0) return;
    for (let i = 0; i < vid.textTracks.length; i++) {
      vid.textTracks[i].mode = captionsEnabled ? "showing" : "disabled";
    }
  }, [captionsEnabled, isOpen, duration]);

  // Smooth 60fps timeline scrubber sync while playing
  useEffect(() => {
    if (!isOpen || !isPlaying) return;
    let rafId = 0;
    const tick = () => {
      const vid = videoRef.current;
      if (vid && !vid.paused) {
        setCurrentTime(vid.currentTime);
        if (vid.duration && Number.isFinite(vid.duration) && Math.abs(vid.duration - duration) > 0.05) {
          setDuration(vid.duration);
        }
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isOpen, isPlaying, duration]);

  // Close speed popover on outside click
  useEffect(() => {
    if (!speedMenuOpen) return;
    const onDocClick = (e) => {
      if (speedMenuRef.current && !speedMenuRef.current.contains(e.target)) {
        setSpeedMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [speedMenuOpen]);

  // Listen for fullscreen changes
  useEffect(() => {
    const handleFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", handleFsChange);
    return () => document.removeEventListener("fullscreenchange", handleFsChange);
  }, []);

  const togglePlay = useCallback(() => {
    const vid = videoRef.current;
    if (!vid) return;
    if (vid.paused || vid.ended) {
      if (vid.ended) vid.currentTime = 0;
      vid.play().then(() => {
        setIsPlaying(true);
        setHasEnded(false);
      }).catch(() => {});
    } else {
      vid.pause();
      setIsPlaying(false);
    }
  }, []);

  const handleReplay = useCallback(() => {
    const vid = videoRef.current;
    if (!vid) return;
    vid.currentTime = 0;
    setHasEnded(false);
    vid.play().then(() => setIsPlaying(true)).catch(() => {});
  }, []);

  const handleSeek = useCallback((targetTime) => {
    const vid = videoRef.current;
    if (!vid) return;
    const clamped = Math.max(0, Math.min(vid.duration || duration || 0, targetTime));
    vid.currentTime = clamped;
    setCurrentTime(clamped);
    setHasEnded(false);
  }, [duration]);

  const handleChapterSelect = useCallback((chapter) => {
    const vid = videoRef.current;
    if (!vid) return;
    vid.currentTime = chapter.startTime;
    setCurrentTime(chapter.startTime);
    setHasEnded(false);
    vid.play().then(() => setIsPlaying(true)).catch(() => {});
  }, []);

  const handleVolumeChange = useCallback((val) => {
    const nextVol = Math.max(0, Math.min(1, Number(val)));
    setVolume(nextVol);
    setIsMuted(nextVol === 0);
    if (videoRef.current) {
      videoRef.current.volume = nextVol;
      videoRef.current.muted = nextVol === 0;
    }
  }, []);

  const toggleMute = useCallback(() => {
    const nextMuted = !isMuted;
    setIsMuted(nextMuted);
    if (videoRef.current) {
      videoRef.current.muted = nextMuted;
      if (!nextMuted && volume === 0) {
        setVolume(0.8);
        videoRef.current.volume = 0.8;
      }
    }
  }, [isMuted, volume]);

  const handleSpeedChange = useCallback((rate) => {
    setPlaybackRate(rate);
    if (videoRef.current) {
      videoRef.current.playbackRate = rate;
    }
  }, []);

  const toggleFullscreen = useCallback(async () => {
    const shell = playerShellRef.current;
    if (!shell) return;
    try {
      if (!document.fullscreenElement) {
        await shell.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {}
  }, []);

  // Keyboard shortcuts while modal is open
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e) => {
      if (e.key === "Escape") {
        onClose();
      } else if (e.key === " " || e.key === "k") {
        e.preventDefault();
        togglePlay();
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        handleSeek((videoRef.current?.currentTime || 0) + 5);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        handleSeek((videoRef.current?.currentTime || 0) - 5);
      } else if (e.key === "m" || e.key === "M") {
        toggleMute();
      } else if (e.key === "c" || e.key === "C") {
        setCaptionsEnabled((prev) => !prev);
      } else if (e.key === "f" || e.key === "F") {
        toggleFullscreen();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose, togglePlay, handleSeek, toggleMute, toggleFullscreen]);

  if (!isOpen) return null;

  const chapters = chaptersData?.chapters || [];
  const activeChapter =
    chapters.find((c) => currentTime >= c.startTime && currentTime < c.endTime) ||
    chapters[chapters.length - 1] ||
    null;
  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  return (
    <div
      className="mz-wt-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Mastery Zone Platform Walkthrough"
      onClick={onClose}
    >
      <div className="mz-wt-modal" onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="mz-wt-header">
          <div className="mz-wt-brand">
            <img src={logoIcon} alt="Mastery Zone" className="mz-wt-brand-logo" />
            <span className="mz-wt-brand-name">Mastery Zone</span>
          </div>
          <button
            type="button"
            className="mz-wt-close-btn"
            onClick={onClose}
            aria-label="Close platform walkthrough"
          >
            <LuX size={20} />
          </button>
        </div>

        {/* Main Content Grid: Large Video Player + Chapter Navigator */}
        <div className="mz-wt-body">
          <div className="mz-wt-player-col">
            <div className="mz-wt-player-shell" ref={playerShellRef}>
              <video
                ref={videoRef}
                className="mz-wt-video"
                src="/videos/mastery-zone-platform-tour.mp4"
                playsInline
                preload="metadata"
                onClick={togglePlay}
                onLoadedMetadata={(e) => {
                  const vid = e.currentTarget;
                  if (vid.duration && Number.isFinite(vid.duration)) {
                    setDuration(vid.duration);
                  }
                  if (vid.textTracks) {
                    for (let i = 0; i < vid.textTracks.length; i++) {
                      vid.textTracks[i].mode = captionsEnabled ? "showing" : "disabled";
                    }
                  }
                }}
                onDurationChange={(e) => {
                  const d = e.currentTarget.duration;
                  if (d && Number.isFinite(d)) setDuration(d);
                }}
                onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
                onPlay={() => {
                  setIsPlaying(true);
                  setHasEnded(false);
                }}
                onPause={() => setIsPlaying(false)}
                onEnded={() => {
                  setIsPlaying(false);
                  setHasEnded(true);
                }}
                onError={() => setVideoError("Unable to load walkthrough video stream. Please reload or regenerate the tour asset.")}
              >
                <track
                  kind="subtitles"
                  srcLang="en"
                  label="English Captions"
                  src="/videos/mastery-zone-platform-tour.vtt"
                />
              </video>

              {videoError && (
                <div className="mz-wt-error-overlay">
                  <p>{videoError}</p>
                </div>
              )}

              {/* Center Play / Replay Overlay when paused or ended */}
              {!isPlaying && !videoError && (
                <button
                  type="button"
                  className="mz-wt-center-play"
                  onClick={hasEnded ? handleReplay : togglePlay}
                  aria-label={hasEnded ? "Replay walkthrough" : "Play walkthrough"}
                >
                  {hasEnded ? <LuRotateCcw size={34} /> : <LuPlay size={34} style={{ marginLeft: 3 }} />}
                </button>
              )}

              {/* Interactive Controls Bar */}
              <div className="mz-wt-controls">
                {/* Timeline & Chapter Markers */}
                <div className="mz-wt-timeline-wrap">
                  <input
                    type="range"
                    className="mz-wt-scrubber"
                    min={0}
                    max={duration || 100}
                    step={0.1}
                    value={currentTime}
                    onChange={(e) => handleSeek(Number(e.target.value))}
                    aria-label="Seek video timeline"
                    style={{ "--mz-wt-progress": `${progressPct}%` }}
                  />
                  {duration > 0 &&
                    chapters.map((ch) => (
                      <span
                        key={ch.id}
                        className="mz-wt-chapter-tick"
                        style={{ left: `${(ch.startTime / duration) * 100}%` }}
                        title={ch.title}
                      />
                    ))}
                </div>

                <div className="mz-wt-controls-row">
                  <div className="mz-wt-ctrl-group">
                    <button
                      type="button"
                      className="mz-wt-ctrl-btn"
                      onClick={togglePlay}
                      title={isPlaying ? "Pause (Space)" : "Play (Space)"}
                      aria-label={isPlaying ? "Pause" : "Play"}
                    >
                      {isPlaying ? <LuPause size={18} /> : <LuPlay size={18} />}
                    </button>

                    <button
                      type="button"
                      className="mz-wt-ctrl-btn"
                      onClick={handleReplay}
                      title="Replay from start"
                      aria-label="Replay"
                    >
                      <LuRotateCcw size={16} />
                    </button>

                    <div className="mz-wt-volume-wrap">
                      <button
                        type="button"
                        className="mz-wt-ctrl-btn"
                        onClick={toggleMute}
                        title={isMuted ? "Unmute (M)" : "Mute (M)"}
                        aria-label={isMuted ? "Unmute" : "Mute"}
                      >
                        {isMuted || volume === 0 ? <LuVolumeX size={17} /> : <LuVolume2 size={17} />}
                      </button>
                      <input
                        type="range"
                        className="mz-wt-volume-slider"
                        min={0}
                        max={1}
                        step={0.05}
                        value={isMuted ? 0 : volume}
                        onChange={(e) => handleVolumeChange(e.target.value)}
                        aria-label="Volume"
                      />
                    </div>

                    <span className="mz-wt-time-readout">
                      {formatTime(currentTime)} / {formatTime(duration)}
                    </span>
                  </div>

                  <div className="mz-wt-ctrl-group">
                    <div className="mz-wt-speed-wrap" ref={speedMenuRef}>
                      <button
                        type="button"
                        className={`mz-wt-speed-pill ${speedMenuOpen ? "open" : ""}`}
                        onClick={() => setSpeedMenuOpen((prev) => !prev)}
                        aria-label="Playback speed"
                        aria-expanded={speedMenuOpen}
                        title="Playback speed"
                      >
                        <LuGauge size={15} />
                        <span>{playbackRate}x</span>
                      </button>

                      {speedMenuOpen && (
                        <div className="mz-wt-speed-popover" role="menu" aria-label="Select playback speed">
                          <div className="mz-wt-speed-popover-head">Playback Speed</div>
                          {SPEED_OPTIONS.map((opt) => {
                            const active = playbackRate === opt.value;
                            return (
                              <button
                                key={opt.value}
                                type="button"
                                role="menuitemradio"
                                aria-checked={active}
                                className={`mz-wt-speed-option ${active ? "active" : ""}`}
                                onClick={() => {
                                  handleSpeedChange(opt.value);
                                  setSpeedMenuOpen(false);
                                }}
                              >
                                <span className="mz-wt-speed-opt-left">
                                  <strong>{opt.label}</strong>
                                  <small>{opt.hint}</small>
                                </span>
                                {active && <LuCheck size={14} />}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      className={`mz-wt-ctrl-btn ${captionsEnabled ? "active" : ""}`}
                      onClick={() => setCaptionsEnabled((prev) => !prev)}
                      title={captionsEnabled ? "Turn Captions Off (C)" : "Turn Captions On (C)"}
                      aria-label="Toggle captions"
                    >
                      <LuCaptions size={18} />
                    </button>

                    <button
                      type="button"
                      className="mz-wt-ctrl-btn"
                      onClick={toggleFullscreen}
                      title="Fullscreen (F)"
                      aria-label="Toggle fullscreen"
                    >
                      {isFullscreen ? <LuMinimize size={17} /> : <LuMaximize size={17} />}
                    </button>
                  </div>
                </div>
              </div>
            </div>

          </div>

          {/* Chapters Sidebar */}
          <aside className="mz-wt-chapters-panel" aria-label="Walkthrough chapters">
            <div className="mz-wt-chapters-head">
              <div className="mz-wt-chapters-head-title">
                <LuListVideo size={16} color="#4f46e5" />
                <span>Chapters ({chapters.length})</span>
              </div>
              <button
                type="button"
                className="mz-wt-start-btn"
                onClick={() => {
                  onClose();
                  if (onStartLearning) onStartLearning();
                }}
              >
                <span>Start Learning</span>
                <LuArrowRight size={14} />
              </button>
            </div>
            <div className="mz-wt-chapters-list">
              {chapters.map((ch, idx) => {
                const isActive = activeChapter?.id === ch.id;
                return (
                  <button
                    key={ch.id}
                    type="button"
                    className={`mz-wt-chapter-item ${isActive ? "active" : ""}`}
                    onClick={() => handleChapterSelect(ch)}
                  >
                    <span className="mz-wt-chapter-num">{String(idx + 1).padStart(2, "0")}</span>
                    <div className="mz-wt-chapter-meta">
                      <span className="mz-wt-chapter-title">{ch.title}</span>
                      <span className="mz-wt-chapter-time">{formatTime(ch.startTime)}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
