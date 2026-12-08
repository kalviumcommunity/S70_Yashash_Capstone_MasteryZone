// Real-time Proctoring Hardware Telemetry, Screenshot Evidence, and Stream Recorder
// Strictly reports genuine browser API states — never fabricates or assumes hardware availability.

const getBrowserSummary = () => {
  if (typeof navigator === "undefined") return "";
  const ua = navigator.userAgent || "";
  if (ua.includes("Edg/")) return "Microsoft Edge";
  if (ua.includes("Chrome/")) return "Google Chrome";
  if (ua.includes("Firefox/")) return "Mozilla Firefox";
  if (ua.includes("Safari/") && !ua.includes("Chrome/")) return "Apple Safari";
  return "Web Browser";
};

export const collectLiveDeviceTelemetry = ({
  cameraStream = null,
  micStream = null,
  screenStream = null,
  batteryInfo = null,
  displaySurface = "",
} = {}) => {
  const mediaSupported = typeof navigator !== "undefined" && Boolean(navigator.mediaDevices?.getUserMedia);
  const displaySupported = typeof navigator !== "undefined" && Boolean(navigator.mediaDevices?.getDisplayMedia);

  const camTracks = cameraStream?.getVideoTracks?.() || [];
  const liveCamTrack = camTracks.find((t) => t.readyState === "live");
  const camEnded = camTracks.length > 0 && !liveCamTrack;

  const micTracks = micStream?.getAudioTracks?.() || [];
  const liveMicTrack = micTracks.find((t) => t.readyState === "live");
  const micEnded = micTracks.length > 0 && !liveMicTrack;

  const screenTracks = screenStream?.getVideoTracks?.() || [];
  const liveScreenTrack = screenTracks.find((t) => t.readyState === "live");
  const screenEnded = screenTracks.length > 0 && !liveScreenTrack;

  const isFullscreen =
    typeof document !== "undefined" &&
    Boolean(
      document.fullscreenElement ||
      document.webkitFullscreenElement ||
      document.mozFullScreenElement ||
      document.msFullscreenElement
    );

  const windowFocused = typeof document !== "undefined" ? document.hasFocus() : null;

  const screenSurfaceSetting =
    liveScreenTrack?.getSettings?.()?.displaySurface || displaySurface || "";

  const browserSummary = getBrowserSummary();
  const ua = typeof navigator !== "undefined" ? (navigator.userAgent || "") : "";
  const chromeMatch = ua.match(/(?:Chrome|Edg|Firefox|Version)\/(\d+\.\d+)/);
  const browserWithVersion = chromeMatch ? `${browserSummary} (${chromeMatch[1]})` : browserSummary;
  const timezone = (() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || "";
    } catch {
      return "";
    }
  })();

  return {
    camera: !mediaSupported ? false : Boolean(liveCamTrack),
    cameraPermission: !mediaSupported
      ? "Unsupported"
      : liveCamTrack || camEnded
      ? "Granted"
      : "Not Recorded",
    cameraStreamStatus: !mediaSupported
      ? "Unsupported"
      : liveCamTrack
      ? "Active"
      : camEnded
      ? "Disconnected"
      : "Inactive",
    cameraLabel: liveCamTrack?.label || "",

    microphone: !mediaSupported ? false : Boolean(liveMicTrack),
    microphonePermission: !mediaSupported
      ? "Unsupported"
      : liveMicTrack || micEnded
      ? "Granted"
      : "Not Recorded",
    microphoneStreamStatus: !mediaSupported
      ? "Unsupported"
      : liveMicTrack
      ? "Active"
      : micEnded
      ? "Disconnected"
      : "Inactive",
    microphoneLabel: liveMicTrack?.label || "",

    screenShare: !displaySupported ? false : Boolean(liveScreenTrack),
    screenSharePermission: !displaySupported
      ? "Unsupported"
      : liveScreenTrack || screenEnded
      ? "Granted"
      : "Not Recorded",
    screenShareStreamStatus: !displaySupported
      ? "Unsupported"
      : liveScreenTrack
      ? "Active"
      : screenEnded
      ? "Ended"
      : "Inactive",
    screenShareLabel: liveScreenTrack?.label || "",
    displaySurface: screenSurfaceSetting,

    fullscreen: isFullscreen,
    windowFocused,
    visibilityState: typeof document !== "undefined" ? (document.visibilityState || "") : "",
    tabTitle: typeof document !== "undefined" ? (document.title || "") : "",
    tabUrl: typeof window !== "undefined" ? (window.location.href || "") : "",
    tabPath: typeof window !== "undefined" ? `${window.location.pathname}${window.location.search}` : "",
    historyLength: typeof window !== "undefined" ? Number(window.history?.length || 1) : 1,
    viewportResolution:
      typeof window !== "undefined"
        ? `${window.innerWidth}x${window.innerHeight}`
        : "",
    devicePixelRatio: typeof window !== "undefined" ? Number(window.devicePixelRatio || 1) : 1,
    multiMonitorDetected:
      typeof window !== "undefined" && window.screen && typeof window.screen.isExtended === "boolean"
        ? window.screen.isExtended
        : null,

    battery: batteryInfo && typeof batteryInfo.supported === "boolean"
      ? {
          supported: batteryInfo.supported,
          percentage: batteryInfo.supported ? batteryInfo.percentage : null,
          charging: batteryInfo.supported ? batteryInfo.charging : null,
        }
      : { supported: null, percentage: null, charging: null },

    browser: browserWithVersion,
    userAgent: ua,
    platform: typeof navigator !== "undefined" ? (navigator.userAgentData?.platform || navigator.platform || "") : "",
    language: typeof navigator !== "undefined" ? (navigator.language || "") : "",
    timezone,
    screenResolution:
      typeof window !== "undefined" && window.screen
        ? `${window.screen.width}x${window.screen.height}`
        : "",
    connectionType:
      typeof navigator !== "undefined" && navigator.connection?.effectiveType
        ? navigator.connection.effectiveType
        : "",
    monitoringActive: true,
  };
};

/**
 * Captures a real JPEG frame from an active <video> element or MediaStream.
 * Never fabricates a frame if stream is inactive or video dimensions are 0.
 */
export const captureVideoSnapshot = async (
  videoElement,
  fallbackStream = null,
  secondaryVideoElement = null,
  secondaryStream = null
) => {
  try {
    if (videoElement && videoElement.videoWidth > 0 && videoElement.videoHeight > 0 && videoElement.readyState >= 2) {
      const canvas = document.createElement("canvas");
      const maxWidth = 1280;
      const scale = Math.min(1, maxWidth / videoElement.videoWidth);
      canvas.width = Math.round(videoElement.videoWidth * scale);
      canvas.height = Math.round(videoElement.videoHeight * scale);
      const ctx = canvas.getContext("2d");
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(videoElement, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL("image/jpeg", 0.8);
      if (dataUrl && dataUrl.length > 500) {
        return { captured: true, imageBase64: dataUrl };
      }
    }

    if (fallbackStream) {
      const liveTrack = fallbackStream.getVideoTracks?.().find((t) => t.readyState === "live");
      if (liveTrack) {
        // Fast hardware frame grab via ImageCapture (works even in backgrounded/hidden tabs)
        if (typeof window !== "undefined" && typeof window.ImageCapture === "function") {
          try {
            const ic = new window.ImageCapture(liveTrack);
            const bitmap = await ic.grabFrame();
            if (bitmap && bitmap.width > 0 && bitmap.height > 0) {
              const canvas = document.createElement("canvas");
              const maxWidth = 1280;
              const scale = Math.min(1, maxWidth / bitmap.width);
              canvas.width = Math.round(bitmap.width * scale);
              canvas.height = Math.round(bitmap.height * scale);
              const ctx = canvas.getContext("2d");
              ctx.imageSmoothingEnabled = true;
              ctx.imageSmoothingQuality = "high";
              ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
              try { bitmap.close?.(); } catch {}
              const dataUrl = canvas.toDataURL("image/jpeg", 0.8);
              if (dataUrl && dataUrl.length > 500) {
                return { captured: true, imageBase64: dataUrl };
              }
            }
          } catch {}
        }

        const tempVideo = document.createElement("video");
        tempVideo.muted = true;
        tempVideo.playsInline = true;
        tempVideo.srcObject = new MediaStream([liveTrack]);
        await new Promise((resolve) => {
          const timer = setTimeout(resolve, 250);
          tempVideo.onloadeddata = () => {
            clearTimeout(timer);
            resolve();
          };
          tempVideo.play().catch(() => {});
        });

        if (tempVideo.videoWidth > 0 && tempVideo.videoHeight > 0) {
          const canvas = document.createElement("canvas");
          const maxWidth = 1280;
          const scale = Math.min(1, maxWidth / tempVideo.videoWidth);
          canvas.width = Math.round(tempVideo.videoWidth * scale);
          canvas.height = Math.round(tempVideo.videoHeight * scale);
          const ctx = canvas.getContext("2d");
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = "high";
          ctx.drawImage(tempVideo, 0, 0, canvas.width, canvas.height);
          tempVideo.srcObject = null;
          const dataUrl = canvas.toDataURL("image/jpeg", 0.8);
          if (dataUrl && dataUrl.length > 500) {
            return { captured: true, imageBase64: dataUrl };
          }
        }
        tempVideo.srcObject = null;
      }
    }

    // Automatic fallback to secondary source (e.g., camera when screen share is paused/unavailable)
    if (secondaryVideoElement || secondaryStream) {
      return await captureVideoSnapshot(secondaryVideoElement, secondaryStream, null, null);
    }

    return { captured: false, reason: "Video stream dimensions unavailable at violation timestamp" };
  } catch (err) {
    if (secondaryVideoElement || secondaryStream) {
      return await captureVideoSnapshot(secondaryVideoElement, secondaryStream, null, null);
    }
    return { captured: false, reason: err?.message || "Browser blocked frame capture" };
  }
};

export const uploadViolationEvidence = async ({
  apiBase = "",
  sessionId,
  eventId,
  imageBase64,
  reason,
  severity = "warning",
}) => {
  if (!sessionId || !imageBase64) return null;
  try {
    const token = localStorage.getItem("token");
    const res = await fetch(`${apiBase}/api/coding/proctored-session/${sessionId}/evidence`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({
        eventId,
        imageBase64,
        reason,
        severity,
        timestamp: new Date().toISOString(),
      }),
    });
    if (res.ok) return await res.json();
    return null;
  } catch {
    return null;
  }
};

export class ProctoringStreamRecorder {
  constructor({ apiBase = "", sessionId, streamType = "screen" }) {
    let resolvedBase = apiBase || "";
    if (!resolvedBase && typeof window !== "undefined" && (window.location.hostname || "").includes("vercel.app")) {
      resolvedBase = "https://mastery-zone-api.onrender.com";
    }
    this.apiBase = resolvedBase;
    this.sessionId = sessionId;
    this.streamType = streamType === "camera" ? "camera" : "screen";
    this.recorder = null;
    this.chunks = [];
    this.startedAt = null;
    this.mimeType = "video/webm";
    this.isRecording = false;
    this.hasUploaded = false;
    this._canvasCleanup = null;
  }

  static pickSupportedMimeType() {
    if (typeof MediaRecorder === "undefined") return null;
    const candidates = [
      "video/webm;codecs=vp9,opus",
      "video/webm;codecs=vp8,opus",
      "video/webm;codecs=vp9",
      "video/webm;codecs=vp8",
      "video/webm",
      "video/mp4",
    ];
    for (const type of candidates) {
      try {
        if (MediaRecorder.isTypeSupported(type)) return type;
      } catch {}
    }
    return "";
  }

  async updateStatus(recordingStatus, extra = {}) {
    if (!this.sessionId) return;
    try {
      const token = sessionStorage.getItem("token") || localStorage.getItem("token");
      await fetch(`${this.apiBase}/api/coding/proctored-session/${this.sessionId}/recording-status`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ recordingStatus, streamType: this.streamType, ...extra }),
      });
    } catch {}
  }

  async start({ screenStream, cameraStream, micStream }) {
    if (this.isRecording || typeof MediaRecorder === "undefined") {
      if (typeof MediaRecorder === "undefined") {
        await this.updateStatus("not_recorded", {
          recordingUploadError: "MediaRecorder API is not supported in this browser",
        });
      }
      return false;
    }

    const videoTrack =
      this.streamType === "camera"
        ? cameraStream?.getVideoTracks?.().find((t) => t.readyState === "live") || null
        : screenStream?.getVideoTracks?.().find((t) => t.readyState === "live") ||
          cameraStream?.getVideoTracks?.().find((t) => t.readyState === "live") ||
          null;

    if (!videoTrack) {
      await this.updateStatus("not_recorded", {
        recordingUploadError:
          this.streamType === "camera"
            ? "No active camera video track available to record"
            : "No active video track available to record",
      });
      return false;
    }

    let effectiveVideoTrack = videoTrack;
    if (this.streamType === "camera" && typeof document !== "undefined") {
      const settings = videoTrack.getSettings?.() || {};
      const srcW = Number(settings.width || 0);
      const srcH = Number(settings.height || 0);
      const isAlreadyHdWidescreen = srcW >= 1280 && srcH >= 720 && Math.abs(srcW / srcH - 16 / 9) < 0.08;
      if (!isAlreadyHdWidescreen) {
        try {
          const targetW = 1920;
          const targetH = 1080;
          const canvas = document.createElement("canvas");
          canvas.width = targetW;
          canvas.height = targetH;
          const ctx = canvas.getContext("2d");
          const hiddenVideo = document.createElement("video");
          hiddenVideo.muted = true;
          hiddenVideo.playsInline = true;
          hiddenVideo.srcObject = new MediaStream([videoTrack]);
          hiddenVideo.play().catch(() => {});

          let active = true;
          let rafId = 0;
          const drawFrame = () => {
            if (!active) return;
            const vw = hiddenVideo.videoWidth || srcW || 640;
            const vh = hiddenVideo.videoHeight || srcH || 480;
            if (vw > 0 && vh > 0 && ctx) {
              const scale = Math.max(targetW / vw, targetH / vh);
              const drawW = vw * scale;
              const drawH = vh * scale;
              const dx = (targetW - drawW) / 2;
              const dy = (targetH - drawH) / 2;
              ctx.drawImage(hiddenVideo, dx, dy, drawW, drawH);
            }
            rafId = requestAnimationFrame(drawFrame);
          };
          rafId = requestAnimationFrame(drawFrame);

          const canvasStream = canvas.captureStream(24);
          const canvasTrack = canvasStream.getVideoTracks()[0];
          if (canvasTrack) {
            effectiveVideoTrack = canvasTrack;
            this._canvasCleanup = () => {
              active = false;
              if (rafId) cancelAnimationFrame(rafId);
              try { canvasTrack.stop(); } catch {}
              try { hiddenVideo.srcObject = null; } catch {}
            };
          } else {
            active = false;
            if (rafId) cancelAnimationFrame(rafId);
          }
        } catch {}
      }
    }

    const tracks = [effectiveVideoTrack];
    const audioTrack =
      micStream?.getAudioTracks?.().find((t) => t.readyState === "live") ||
      (this.streamType === "camera"
        ? cameraStream?.getAudioTracks?.().find((t) => t.readyState === "live")
        : null);
    if (audioTrack) tracks.push(audioTrack);

    const combinedStream = new MediaStream(tracks);
    const pickedMime = ProctoringStreamRecorder.pickSupportedMimeType();
    if (pickedMime === null) {
      await this.updateStatus("not_recorded", {
        recordingUploadError: "Browser MediaRecorder is unavailable",
      });
      return false;
    }

    this.mimeType = pickedMime || "video/webm";
    this.chunks = [];
    this.startedAt = new Date();

    try {
    const options = pickedMime
        ? { mimeType: pickedMime, videoBitsPerSecond: this.streamType === "camera" ? 1200000 : 550000, audioBitsPerSecond: 48000 }
        : { videoBitsPerSecond: this.streamType === "camera" ? 1200000 : 550000, audioBitsPerSecond: 48000 };
      this.recorder = new MediaRecorder(combinedStream, options);
      this.recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) {
          this.chunks.push(e.data);
        }
      };
      this.recorder.start(3000);
      this.isRecording = true;

      await this.updateStatus("recording", {
        recordingMimeType: this.mimeType,
        recordingStartedAt: this.startedAt.toISOString(),
      });
      return true;
    } catch (err) {
      await this.updateStatus("failed", {
        recordingUploadError: err?.message || "Failed to initialize MediaRecorder",
      });
      return false;
    }
  }

  async stopAndUpload() {
    if (!this.recorder || !this.isRecording || this.hasUploaded) return null;
    this.isRecording = false;
    this.hasUploaded = true;

    const endTime = new Date();
    const durationSeconds = Math.max(
      1,
      Math.round((endTime.getTime() - (this.startedAt?.getTime() || endTime.getTime())) / 1000)
    );

    await new Promise((resolve) => {
      if (this.recorder.state === "inactive") return resolve();
      this.recorder.onstop = () => resolve();
      try {
        this.recorder.requestData();
      } catch {}
      try {
        this.recorder.stop();
      } catch {
        resolve();
      }
      setTimeout(resolve, 2500);
    });

    if (this._canvasCleanup) {
      this._canvasCleanup();
      this._canvasCleanup = null;
    }

    if (this.chunks.length === 0) {
      await this.updateStatus("failed", {
        recordingUploadError: "No media chunks were captured during recording",
      });
      return null;
    }

    const blob = new Blob(this.chunks, { type: this.mimeType || "video/webm" });
    if (blob.size < 500) {
      await this.updateStatus("failed", {
        recordingUploadError: "Captured recording payload was empty",
      });
      return null;
    }

    void this.updateStatus("uploading");

    try {
      const token = sessionStorage.getItem("token") || localStorage.getItem("token");
      const ext = (this.mimeType || "").includes("mp4") ? "mp4" : "webm";
      const filePrefix = this.streamType === "camera" ? "camera" : "proctoring";
      const formData = new FormData();
      formData.append("recording", blob, `${filePrefix}_${this.sessionId}.${ext}`);
      formData.append("sessionId", this.sessionId);
      formData.append("streamType", this.streamType);
      formData.append("durationSeconds", String(durationSeconds));
      formData.append("mimeType", this.mimeType || "video/webm");
      formData.append("startTime", (this.startedAt || endTime).toISOString());
      formData.append("endTime", endTime.toISOString());

      const res = await fetch(
        `${this.apiBase}/api/recordings/proctoring/upload?sessionId=${encodeURIComponent(this.sessionId)}&durationSeconds=${durationSeconds}&streamType=${encodeURIComponent(this.streamType)}`,
        {
          method: "POST",
          headers: {
            "x-session-id": this.sessionId,
            "x-stream-type": this.streamType,
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: formData,
        }
      );

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        await this.updateStatus("failed", {
          recordingUploadError: errJson.error || `Upload failed with HTTP ${res.status}`,
        });
        return null;
      }

      return await res.json();
    } catch (err) {
      await this.updateStatus("failed", {
        recordingUploadError: err?.message || "Network error uploading proctoring recording",
      });
      return null;
    }
  }
}

/**
 * Checks whether fullscreen is currently active across standard and vendor-prefixed browser APIs.
 */
export function isFullscreenActive(doc = typeof document !== "undefined" ? document : null) {
  if (!doc) return false;
  return Boolean(
    doc.fullscreenElement ||
      doc.webkitFullscreenElement ||
      doc.mozFullScreenElement ||
      doc.msFullscreenElement
  );
}

/**
 * Evaluates a MediaStream's health without conflating temporary audio/video mute with ended tracks.
 */
export function inspectMediaTrackHealth(stream, kind = "video") {
  if (!stream) {
    return { hasStream: false, hasTrack: false, live: false, enabled: false, muted: false, healthy: false };
  }
  const tracks =
    kind === "audio"
      ? stream.getAudioTracks?.() || []
      : stream.getVideoTracks?.() || [];
  if (tracks.length === 0) {
    return { hasStream: true, hasTrack: false, live: false, enabled: false, muted: false, healthy: false };
  }
  const primary = tracks.find((t) => t.readyState === "live") || tracks[0];
  const live = primary.readyState === "live" && stream.active !== false;
  const enabled = primary.enabled !== false;
  const muted = Boolean(primary.muted);
  return {
    hasStream: true,
    hasTrack: true,
    live,
    enabled,
    muted,
    readyState: primary.readyState,
    healthy: live && enabled,
  };
}

/**
 * Resolves a bounded unified question index in [0, Math.max(0, totalQuestions - 1)].
 */
export function resolveNextQuestionIndex(currentIndex, targetOrUpdater, totalQuestions) {
  const safeTotal = Math.max(1, Number(totalQuestions) || 1);
  const maxIndex = safeTotal - 1;
  const cur = Math.max(0, Math.min(maxIndex, Number(currentIndex) || 0));
  const nextRaw = typeof targetOrUpdater === "function" ? targetOrUpdater(cur, maxIndex) : targetOrUpdater;
  const nextNum = Number.isFinite(Number(nextRaw)) ? Number(nextRaw) : cur;
  return Math.max(0, Math.min(maxIndex, nextNum));
}

/**
 * Returns the arrow navigation direction (-1 for Left, 1 for Right, or 0 if key should not navigate questions).
 */
export function getQuestionArrowDirection(event) {
  if (!event) return 0;
  if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return 0;

  const key = event.key;
  const code = event.code;
  const keyCode = event.keyCode;
  const isLeft = key === "ArrowLeft" || code === "ArrowLeft" || keyCode === 37;
  const isRight = key === "ArrowRight" || code === "ArrowRight" || keyCode === 39;
  if (!isLeft && !isRight) return 0;

  const target = event.target;
  const tag = target?.tagName?.toUpperCase?.() || "";
  const inputType = String(target?.type || "").toLowerCase();
  const isTextInput =
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    (tag === "INPUT" && !["radio", "checkbox", "button", "submit"].includes(inputType));

  if (
    isTextInput ||
    target?.isContentEditable ||
    target?.getAttribute?.("role") === "textbox" ||
    (typeof target?.closest === "function" &&
      (target.closest(".monaco-editor") || target.closest(".cm-editor") || target.closest('[role="textbox"]')))
  ) {
    return 0;
  }

  return isLeft ? -1 : 1;
}

/**
 * Incident-based deduplication manager with a global interruption-cycle guard.
 * Ensures that while an interruption cycle is active (recovery open), related events
 * across visibility, focus, fullscreen, camera, mic, or screen channels collapse into
 * ONE interruption cycle and reuse the same incidentId.
 */
export function createProctoringIncidentManager() {
  const activeByChannel = new Map();
  let activeCycleIncidentId = null;

  const buildIncidentId = (channel) => {
    const cleanChannel = String(channel || "GENERAL").toUpperCase().replace(/[^A-Z0-9_]/g, "");
    const rand =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID().slice(0, 8)
        : Math.random().toString(36).slice(2, 10);
    return `inc_${cleanChannel}_${Date.now()}_${rand}`;
  };

  return {
    beginIncident(channel, providedIncidentId = null) {
      const key = String(channel || "GENERAL").toUpperCase();
      if (activeCycleIncidentId) {
        return { incidentId: activeCycleIncidentId, isNew: false };
      }
      if (activeByChannel.has(key)) {
        return { incidentId: activeByChannel.get(key), isNew: false };
      }
      const incidentId =
        typeof providedIncidentId === "string" && providedIncidentId.trim().length > 0
          ? providedIncidentId.trim()
          : buildIncidentId(key);
      activeCycleIncidentId = incidentId;
      activeByChannel.set(key, incidentId);
      return { incidentId, isNew: true };
    },
    isCycleActive() {
      return Boolean(activeCycleIncidentId);
    },
    isActive(channel) {
      return activeByChannel.has(String(channel || "GENERAL").toUpperCase());
    },
    resolveIncident(channel) {
      return activeByChannel.delete(String(channel || "GENERAL").toUpperCase());
    },
    clearAll() {
      activeCycleIncidentId = null;
      activeByChannel.clear();
    },
    getActiveChannels() {
      return Array.from(activeByChannel.keys());
    },
  };
}

/**
 * Shared Verify Terminal controller for both Certification and Challenges workspaces.
 * Initiates all needed gesture-gated browser requests synchronously before the first await,
 * preserves healthy streams, and strictly requires all 4 checks (Camera, Mic, Screen, Fullscreen).
 */
export async function verifyAndRestoreProctoringTerminal({
  cameraStream,
  micStream,
  screenStream,
  onCameraStream,
  onMicStream,
  onScreenStream,
  doc = typeof document !== "undefined" ? document : null,
  requireMic = true,
} = {}) {
  const requestFullscreenSync = () => {
    try {
      if (!doc) return Promise.reject(new Error("Document unavailable"));
      if (isFullscreenActive(doc)) return Promise.resolve(true);
      const el = doc.documentElement;
      if (el.requestFullscreen) return el.requestFullscreen();
      if (el.webkitRequestFullscreen) return el.webkitRequestFullscreen();
      if (el.mozRequestFullScreen) return el.mozRequestFullScreen();
      if (el.msRequestFullscreen) return el.msRequestFullscreen();
    } catch (e) {
      return Promise.reject(e);
    }
    return Promise.reject(new Error("Fullscreen API unavailable"));
  };

  const camHealthPre = inspectMediaTrackHealth(cameraStream, "video");
  const micHealthPre = inspectMediaTrackHealth(micStream, "audio");
  const screenHealthPre = inspectMediaTrackHealth(screenStream, "video");
  const fsActivePre = doc ? isFullscreenActive(doc) : false;

  const mediaDevices = typeof navigator !== "undefined" ? navigator.mediaDevices : null;

  const avPromise =
    !camHealthPre.healthy || (requireMic && !micHealthPre.healthy)
      ? mediaDevices?.getUserMedia
        ? mediaDevices.getUserMedia({
            video: { width: { ideal: 1920 }, height: { ideal: 1080 }, facingMode: "user" },
            audio: true,
          })
        : Promise.reject(new Error("Camera/Microphone API unavailable"))
      : null;

  const screenPromise = !screenHealthPre.healthy
    ? mediaDevices?.getDisplayMedia
      ? mediaDevices.getDisplayMedia({
          video: { displaySurface: "monitor" },
          audio: false,
        })
      : Promise.reject(new Error("Screen sharing API unavailable"))
    : null;

  const fsPromise = !fsActivePre ? requestFullscreenSync() : null;

  const permissionErrors = [];
  let nextCameraStream = cameraStream;
  let nextMicStream = micStream;
  let nextScreenStream = screenStream;

  if (avPromise) {
    try {
      const freshAv = await avPromise;
      nextCameraStream = freshAv;
      nextMicStream = freshAv;
      onCameraStream?.(freshAv);
      onMicStream?.(freshAv);
    } catch (e) {
      permissionErrors.push(`Camera/Mic: ${e?.message || "Permission denied"}`);
    }
  }

  if (screenPromise) {
    try {
      const freshScreen = await screenPromise;
      nextScreenStream = freshScreen;
      onScreenStream?.(freshScreen);
    } catch (e) {
      permissionErrors.push(`Screen Share: ${e?.message || "Permission denied"}`);
    }
  }

  if (fsPromise) {
    try {
      await fsPromise;
    } catch {
      // Handled by final fullscreen check below
    }
  }

  if (doc && !isFullscreenActive(doc)) {
    try {
      await requestFullscreenSync();
    } catch {
      // Handled by final fullscreen check below
    }
  }

  const camOk = inspectMediaTrackHealth(nextCameraStream, "video").healthy;
  const micOk = requireMic ? inspectMediaTrackHealth(nextMicStream, "audio").healthy : true;
  const screenOk = inspectMediaTrackHealth(nextScreenStream, "video").healthy;
  const fsOk = doc ? isFullscreenActive(doc) : false;

  const missing = [];
  if (!camOk) missing.push("Camera");
  if (!micOk) missing.push("Microphone");
  if (!screenOk) missing.push("Screen Sharing");
  if (!fsOk) missing.push("Fullscreen");

  return {
    ok: camOk && micOk && screenOk && fsOk,
    camOk,
    micOk,
    screenOk,
    fsOk,
    missing,
    permissionErrors,
    cameraStream: nextCameraStream,
    micStream: nextMicStream,
    screenStream: nextScreenStream,
  };
}
