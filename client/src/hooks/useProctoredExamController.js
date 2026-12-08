import { useState, useEffect, useRef, useCallback } from "react";
import { toast } from "react-toastify";
import useNavigationLock from "./useNavigationLock";
import {
  captureVideoSnapshot,
  isFullscreenActive,
  inspectMediaTrackHealth,
  getQuestionArrowDirection,
  createProctoringIncidentManager,
  verifyAndRestoreProctoringTerminal,
} from "../utils/proctoringRecorder";

/**
 * Unified proctoring controller hook modeled on Challenges/Modules proctoring.
 * Owns media stream refs, single-cycle incident deduplication, browser event listeners,
 * reload marker acknowledgement, Verify Terminal restoration, and 5-chance auto-termination.
 */
export function useProctoredExamController({
  isActive,
  attemptId,
  lockKey,
  lockWarningMessage,
  isFinalizing,
  isSubmitted,
  showConfirmModal,
  setIsTimerRunning,
  procCameraVideoRef,
  procScreenVideoRef,
  pendingReloadStorageKey = "mz_cert_pending_refresh_violation",
  onArrowNavigate = null,
  onBeforeUnloadPersist = null,
  onSendTelemetry = null,
  onMaxViolationsAutoSubmit = null,
  onDuplicateSession = null,
}) {
  const [recoveryChancesRemaining, setRecoveryChancesRemaining] = useState(5);
  const recoveryChancesRef = useRef(5);
  useEffect(() => {
    recoveryChancesRef.current = recoveryChancesRemaining;
  }, [recoveryChancesRemaining]);

  const [violationsCount, setViolationsCount] = useState(0);
  const violationsCountRef = useRef(0);
  useEffect(() => {
    violationsCountRef.current = violationsCount;
  }, [violationsCount]);
  const [violationsLog, setViolationsLog] = useState([]);
  const [isRecoveryModalOpen, setIsRecoveryModalOpen] = useState(false);
  const [recoveryReason, setRecoveryReason] = useState("");
  const [recoveryTimestamp, setRecoveryTimestamp] = useState(null);
  const [isReverifying, setIsReverifying] = useState(false);
  const [verificationError, setVerificationError] = useState("");
  const [isTerminated, setIsTerminated] = useState(false);
  const [autoSubmissionReason, setAutoSubmissionReason] = useState("");

  const [cameraStream, setCameraStream] = useState(null);
  const [screenStream, setScreenStream] = useState(null);
  const [micStream, setMicStream] = useState(null);

  const incidentManagerRef = useRef(createProctoringIncidentManager());
  const isRecoveryModalOpenRef = useRef(false);
  const pendingReloadProcessingRef = useRef(false);
  const isReverifyingRef = useRef(false);
  const isSubmittedRef = useRef(Boolean(isSubmitted));
  const isFinalizingRef = useRef(Boolean(isFinalizing));
  const showConfirmModalRef = useRef(Boolean(showConfirmModal));
  const immunityUntilRef = useRef(Date.now() + 1500);

  const cameraStreamRef = useRef(null);
  const screenStreamRef = useRef(null);
  const micStreamRef = useRef(null);
  const audioContextRef = useRef(null);
  const animFrameRef = useRef(null);

  useEffect(() => {
    isSubmittedRef.current = Boolean(isSubmitted);
  }, [isSubmitted]);

  useEffect(() => {
    isFinalizingRef.current = Boolean(isFinalizing);
  }, [isFinalizing]);

  useEffect(() => {
    showConfirmModalRef.current = Boolean(showConfirmModal);
  }, [showConfirmModal]);

  useEffect(() => {
    isRecoveryModalOpenRef.current = isRecoveryModalOpen;
  }, [isRecoveryModalOpen]);

  useEffect(() => {
    isReverifyingRef.current = isReverifying;
  }, [isReverifying]);

  useEffect(() => {
    cameraStreamRef.current = cameraStream;
  }, [cameraStream]);

  useEffect(() => {
    screenStreamRef.current = screenStream;
  }, [screenStream]);

  useEffect(() => {
    micStreamRef.current = micStream;
  }, [micStream]);

  useNavigationLock({
    isLocked: Boolean(isActive && !isFinalizing && !isSubmitted),
    warningMessage: lockWarningMessage,
    lockKey,
  });

  const stopAllProctoringMedia = useCallback(() => {
    try {
      isSubmittedRef.current = true;
      isFinalizingRef.current = true;
      immunityUntilRef.current = Date.now() + 60000;

      [cameraStreamRef.current, screenStreamRef.current, micStreamRef.current].forEach((st) => {
        if (st && typeof st.getTracks === "function") {
          st.getTracks().forEach((track) => {
            try {
              track.onended = null;
              track.enabled = false;
              track.stop();
            } catch {}
          });
        }
      });

      [procCameraVideoRef?.current, procScreenVideoRef?.current].forEach((el) => {
        if (el) {
          if (el.srcObject && typeof el.srcObject.getTracks === "function") {
            try {
              el.srcObject.getTracks().forEach((t) => {
                t.onended = null;
                t.enabled = false;
                t.stop();
              });
            } catch {}
          }
          el.srcObject = null;
        }
      });

      if (audioContextRef.current && audioContextRef.current.state !== "closed") {
        try {
          audioContextRef.current.close().catch(() => {});
        } catch {}
        audioContextRef.current = null;
      }

      if (animFrameRef.current) {
        cancelAnimationFrame(animFrameRef.current);
        clearInterval(animFrameRef.current);
        animFrameRef.current = null;
      }

      try {
        if (document.fullscreenElement || document.webkitFullscreenElement) {
          const exitFn =
            document.exitFullscreen ||
            document.webkitExitFullscreen ||
            document.mozCancelFullScreen ||
            document.msExitFullscreen;
          if (exitFn) exitFn.call(document).catch(() => {});
        }
      } catch {}

      cameraStreamRef.current = null;
      screenStreamRef.current = null;
      micStreamRef.current = null;
      setCameraStream(null);
      setScreenStream(null);
      setMicStream(null);
    } catch (e) {
      console.warn("Error stopping proctoring media:", e);
    }
  }, [procCameraVideoRef, procScreenVideoRef]);

  useEffect(() => {
    return () => {
      stopAllProctoringMedia();
    };
  }, [stopAllProctoringMedia]);

  const logProctoringAnomaly = useCallback(
    async (type, message, channelOverride = null, providedIncidentId = null) => {
      if (
        isSubmittedRef.current ||
        isTerminated ||
        isFinalizing ||
        isFinalizingRef.current ||
        showConfirmModal ||
        showConfirmModalRef.current ||
        isRecoveryModalOpenRef.current ||
        isReverifyingRef.current ||
        Date.now() < immunityUntilRef.current
      ) {
        return { status: "ignored" };
      }

      const channelMap = {
        CAMERA_DISCONNECTED: "CAMERA",
        MIC_DISCONNECTED: "MIC",
        SCREEN_SHARE_STOPPED: "SCREEN",
        FULLSCREEN_EXIT: "FULLSCREEN",
        TAB_SWITCH: "TAB_FOCUS",
        VISIBILITY_LOST: "TAB_FOCUS",
        WINDOW_BLUR: "TAB_FOCUS",
        FOCUS_LOST: "TAB_FOCUS",
        PAGE_RELOAD: "RELOAD",
        PAGE_RELOAD_ATTEMPT: "RELOAD",
        NAVIGATION_ATTEMPT: "RELOAD",
      };
      const resolvedChannel =
        channelOverride || channelMap[String(type || "").toUpperCase()] || "GENERAL";

      const { incidentId, isNew } = incidentManagerRef.current.beginIncident(
        resolvedChannel,
        providedIncidentId
      );
      if (!isNew) {
        return { status: "already-processed", incidentId };
      }

      isRecoveryModalOpenRef.current = true;
      const now = new Date();
      setVerificationError("");
      setRecoveryReason(message);
      setRecoveryTimestamp(now);
      setIsTimerRunning?.(false);

      const nextRem = Math.max(0, recoveryChancesRef.current - 1);
      recoveryChancesRef.current = nextRem;
      setRecoveryChancesRemaining(nextRem);
      setViolationsCount((p) => p + 1);
      setViolationsLog((prev) => [
        ...prev,
        {
          type: type || "VIOLATION",
          details: message,
          timestamp: now.toISOString(),
          incidentId,
        },
      ]);
      setIsRecoveryModalOpen(true);

      if (nextRem <= 0) {
        setIsTerminated(true);
        setAutoSubmissionReason("MAX_INTERRUPTION_LIMIT_REACHED");
        stopAllProctoringMedia();
        toast.error("All 5 recovery chances exhausted! Automatically submitting and grading exam...", {
          toastId: "cert_auto_submit_toast",
          autoClose: 2500,
        });
      }

      if (!onSendTelemetry) {
        return { status: "acknowledged", incidentId };
      }

      try {
        const snapshot = await captureVideoSnapshot(
          procScreenVideoRef?.current,
          screenStreamRef.current,
          procCameraVideoRef?.current,
          cameraStreamRef.current
        ).catch(() => ({ captured: false }));

        const result = await onSendTelemetry({
          type,
          channel: resolvedChannel,
          incidentId,
          details: message,
          timestamp: now.toISOString(),
          screenshotBase64: snapshot?.captured ? snapshot.imageBase64 : undefined,
          exhausted: nextRem <= 0,
        });

        if (result?.duplicateSession) {
          onDuplicateSession?.(result.error);
          return { status: "failed", httpStatus: 409, incidentId };
        }

        if (result?.ok) {
          const data = result.data || {};
          if (data.violationsCount !== undefined) {
            setViolationsCount(data.violationsCount);
          }
          if (data.chancesRemaining !== undefined) {
            recoveryChancesRef.current = data.chancesRemaining;
            setRecoveryChancesRemaining(data.chancesRemaining);
          }
          if (data.autoSubmitted || (data.chancesRemaining !== undefined && data.chancesRemaining <= 0)) {
            setIsTerminated(true);
            setAutoSubmissionReason(data.autoSubmissionReason || "MAX_INTERRUPTION_LIMIT_REACHED");
            stopAllProctoringMedia();
            try {
              sessionStorage.removeItem(pendingReloadStorageKey);
            } catch {}
            onMaxViolationsAutoSubmit?.(data);
          }
          return { status: "acknowledged", incidentId, data };
        }

        return { status: "failed", httpStatus: result?.status, incidentId };
      } catch (err) {
        console.warn("Proctoring interruption telemetry error:", err);
        return { status: "failed", incidentId, error: err };
      }
    },
    [
      isTerminated,
      isFinalizing,
      showConfirmModal,
      setIsTimerRunning,
      stopAllProctoringMedia,
      onSendTelemetry,
      procScreenVideoRef,
      procCameraVideoRef,
      onDuplicateSession,
      pendingReloadStorageKey,
      onMaxViolationsAutoSubmit,
    ]
  );

  const handleResumeAssessment = useCallback(async () => {
    if (isTerminated || recoveryChancesRef.current <= 0) return;
    setIsReverifying(true);
    isReverifyingRef.current = true;
    setVerificationError("");
    immunityUntilRef.current = Date.now() + 800;

    try {
      const verification = await verifyAndRestoreProctoringTerminal({
        cameraStream: cameraStreamRef.current,
        micStream: micStreamRef.current,
        screenStream: screenStreamRef.current,
        onCameraStream: (stream) => {
          cameraStreamRef.current = stream;
          setCameraStream(stream);
        },
        onMicStream: (stream) => {
          micStreamRef.current = stream;
          setMicStream(stream);
        },
        onScreenStream: (stream) => {
          screenStreamRef.current = stream;
          setScreenStream(stream);
        },
        doc: document,
        requireMic: true,
      });

      if (!verification.ok) {
        const msg =
          verification.camOk && verification.micOk && verification.screenOk && !verification.fsOk
            ? "Camera, microphone, and screen sharing are active. Click Verify Terminal once more to enter Fullscreen and resume."
            : `All 4 proctoring checks must be active to resume. Missing: ${verification.missing.join(", ")}.${
                verification.permissionErrors.length ? ` (${verification.permissionErrors.join("; ")})` : ""
              }`;

        setVerificationError(msg);
        toast.error(msg, { toastId: "cert_verify_terminal_missing", autoClose: 4000 });
        return;
      }

      setVerificationError("");
      incidentManagerRef.current.clearAll();
      setIsTimerRunning?.(true);
      setIsRecoveryModalOpen(false);
      isRecoveryModalOpenRef.current = false;
      toast.success(`Terminal Verified! Remaining chances: ${recoveryChancesRef.current}/5`, {
        toastId: "cert_resumed_toast",
        position: "bottom-right",
        autoClose: 2000,
      });
    } catch (err) {
      const msg = `Terminal verification failed: ${err?.message || "Unknown error"}`;
      setVerificationError(msg);
      toast.error(msg);
    } finally {
      setIsReverifying(false);
      isReverifyingRef.current = false;
    }
  }, [isTerminated, setIsTimerRunning]);

  // Browser visibility, focus, fullscreen, keyboard, reload, and BFCache listeners
  useEffect(() => {
    if (!isActive || isTerminated || isFinalizing) return;

    let blurCheckTimer = null;

    const triggerTabSwitchViolation = () => {
      if (
        isSubmittedRef.current ||
        isTerminated ||
        isFinalizing ||
        isFinalizingRef.current ||
        showConfirmModal ||
        showConfirmModalRef.current ||
        isRecoveryModalOpenRef.current ||
        isReverifyingRef.current ||
        Date.now() < immunityUntilRef.current
      ) {
        return;
      }
      logProctoringAnomaly(
        "TAB_SWITCH",
        "The examination has been paused because you switched tabs or moved focus away from the active assessment window.",
        "TAB_FOCUS"
      );
    };

    const handleVisibilityChange = () => {
      if (
        isSubmittedRef.current ||
        isTerminated ||
        isFinalizing ||
        isFinalizingRef.current ||
        showConfirmModal ||
        showConfirmModalRef.current
      ) {
        return;
      }
      if (document.hidden) {
        if (blurCheckTimer) {
          clearTimeout(blurCheckTimer);
          blurCheckTimer = null;
        }
        triggerTabSwitchViolation();
      } else if (document.hasFocus() && !isRecoveryModalOpenRef.current) {
        incidentManagerRef.current.resolveIncident("TAB_FOCUS");
      }
    };

    const handleWindowBlur = () => {
      if (blurCheckTimer) clearTimeout(blurCheckTimer);
      if (
        isSubmittedRef.current ||
        isTerminated ||
        isFinalizing ||
        isFinalizingRef.current ||
        showConfirmModal ||
        showConfirmModalRef.current
      ) {
        return;
      }
      blurCheckTimer = setTimeout(() => {
        if (
          isSubmittedRef.current ||
          isTerminated ||
          isFinalizing ||
          isFinalizingRef.current ||
          showConfirmModal ||
          showConfirmModalRef.current ||
          Date.now() < immunityUntilRef.current
        ) {
          return;
        }
        if (document.hidden || !document.hasFocus()) {
          triggerTabSwitchViolation();
        }
      }, 20);
    };

    const handleWindowFocus = () => {
      if (!document.hidden && !isRecoveryModalOpenRef.current) {
        incidentManagerRef.current.resolveIncident("TAB_FOCUS");
      }
    };

    const handleFsChange = () => {
      const inFs = isFullscreenActive(document);
      if (inFs && !isRecoveryModalOpenRef.current) {
        incidentManagerRef.current.resolveIncident("FULLSCREEN");
        return;
      }
      if (
        isSubmittedRef.current ||
        isTerminated ||
        isFinalizing ||
        isFinalizingRef.current ||
        showConfirmModal ||
        showConfirmModalRef.current ||
        isRecoveryModalOpenRef.current ||
        isReverifyingRef.current ||
        Date.now() < immunityUntilRef.current
      ) {
        return;
      }
      if (!inFs) {
        logProctoringAnomaly(
          "FULLSCREEN_EXIT",
          "Continuous fullscreen mode is strictly required. Exiting fullscreen consumes 1 recovery chance.",
          "FULLSCREEN"
        );
      }
    };

    const handleKeyDown = (e) => {
      if (isSubmittedRef.current || isTerminated) return;
      if (e.key === "F5" || ((e.ctrlKey || e.metaKey) && (e.key === "r" || e.key === "R"))) {
        e.preventDefault();
        e.stopPropagation();
        logProctoringAnomaly(
          "PAGE_RELOAD_ATTEMPT",
          "Page reload shortcut detected. Reloading or refreshing during a proctored examination is prohibited.",
          "RELOAD"
        );
        return;
      }
      if (
        isFinalizingRef.current ||
        showConfirmModalRef.current ||
        isRecoveryModalOpenRef.current ||
        isReverifyingRef.current
      ) {
        return;
      }
      if (onArrowNavigate) {
        const direction = getQuestionArrowDirection(e);
        if (direction !== 0) {
          e.preventDefault();
          e.stopPropagation();
          onArrowNavigate(direction);
        }
      }
    };

    const persistBeforeUnload = (markReloadViolation = false) => {
      try {
        if (markReloadViolation) {
          let existingMarker = null;
          try {
            const rawExisting = sessionStorage.getItem(pendingReloadStorageKey);
            if (rawExisting) existingMarker = JSON.parse(rawExisting);
          } catch {}
          const hasMatchingPendingMarker =
            existingMarker &&
            existingMarker.attemptId === attemptId &&
            typeof existingMarker.incidentId === "string" &&
            existingMarker.incidentId.trim().length > 0;
          if (!hasMatchingPendingMarker) {
            const reloadIncidentId = `inc_RELOAD_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
            sessionStorage.setItem(
              pendingReloadStorageKey,
              JSON.stringify({ attemptId, incidentId: reloadIncidentId, timestamp: Date.now() })
            );
          }
        }
        onBeforeUnloadPersist?.();
      } catch {}
    };

    const handleBeforeUnload = (e) => {
      if (isSubmittedRef.current || isTerminated) return;
      persistBeforeUnload(false);
      e.preventDefault();
      e.returnValue =
        "Are you sure you want to reload? An integrity violation will be logged and 1 recovery chance deducted.";
    };

    const handlePageHide = () => {
      if (isSubmittedRef.current || isTerminated) return;
      persistBeforeUnload(true);
    };

    const handlePageShow = async (e) => {
      if (!e.persisted || isSubmittedRef.current || isTerminated) return;
      immunityUntilRef.current = 0;

      let pendingIncidentId = null;
      try {
        const raw = sessionStorage.getItem(pendingReloadStorageKey);
        if (raw) {
          const marker = JSON.parse(raw);
          if (marker?.attemptId === attemptId) {
            pendingIncidentId =
              typeof marker.incidentId === "string" && marker.incidentId.trim()
                ? marker.incidentId.trim()
                : null;
          }
        }
      } catch {}

      const result = await logProctoringAnomaly(
        "NAVIGATION_ATTEMPT",
        "Browser back/forward navigation detected during active proctored exam.",
        "RELOAD",
        pendingIncidentId
      );

      if (result?.status === "acknowledged" && pendingIncidentId) {
        try {
          const raw = sessionStorage.getItem(pendingReloadStorageKey);
          if (raw) {
            const marker = JSON.parse(raw);
            if (marker?.attemptId === attemptId && marker?.incidentId === pendingIncidentId) {
              sessionStorage.removeItem(pendingReloadStorageKey);
            }
          }
        } catch {}
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("blur", handleWindowBlur);
    window.addEventListener("focus", handleWindowFocus);
    document.addEventListener("fullscreenchange", handleFsChange);
    document.addEventListener("webkitfullscreenchange", handleFsChange);
    document.addEventListener("mozfullscreenchange", handleFsChange);
    document.addEventListener("MSFullscreenChange", handleFsChange);
    window.addEventListener("keydown", handleKeyDown, true);
    window.addEventListener("beforeunload", handleBeforeUnload);
    window.addEventListener("pagehide", handlePageHide);
    window.addEventListener("pageshow", handlePageShow);

    return () => {
      if (blurCheckTimer) clearTimeout(blurCheckTimer);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("blur", handleWindowBlur);
      window.removeEventListener("focus", handleWindowFocus);
      document.removeEventListener("fullscreenchange", handleFsChange);
      document.removeEventListener("webkitfullscreenchange", handleFsChange);
      document.removeEventListener("mozfullscreenchange", handleFsChange);
      document.removeEventListener("MSFullscreenChange", handleFsChange);
      window.removeEventListener("keydown", handleKeyDown, true);
      window.removeEventListener("beforeunload", handleBeforeUnload);
      window.removeEventListener("pagehide", handlePageHide);
      window.removeEventListener("pageshow", handlePageShow);
    };
  }, [
    isActive,
    isTerminated,
    isFinalizing,
    showConfirmModal,
    attemptId,
    pendingReloadStorageKey,
    logProctoringAnomaly,
    onArrowNavigate,
    onBeforeUnloadPersist,
  ]);

  // Process pending reload marker on mount (remove ONLY after backend acknowledgement)
  useEffect(() => {
    if (!isActive || !attemptId || isTerminated || isFinalizing) return;
    if (pendingReloadProcessingRef.current) return;

    let raw = null;
    try {
      raw = sessionStorage.getItem(pendingReloadStorageKey);
    } catch {}
    if (!raw) return;

    let parsed = null;
    try {
      parsed = JSON.parse(raw);
    } catch {}

    const markerAttemptId = parsed?.attemptId || null;
    const pendingIncidentId =
      typeof parsed?.incidentId === "string" && parsed.incidentId.trim().length > 0
        ? parsed.incidentId.trim()
        : null;

    if (markerAttemptId && markerAttemptId !== attemptId) {
      return;
    }

    pendingReloadProcessingRef.current = true;
    (async () => {
      try {
        immunityUntilRef.current = 0;
        incidentManagerRef.current.resolveIncident("RELOAD");
        const result = await logProctoringAnomaly(
          "PAGE_RELOAD",
          "Page reload detected during active certification exam. Reloading or navigating away deducts 1 chance.",
          "RELOAD",
          pendingIncidentId
        );

        if (result?.status === "acknowledged") {
          try {
            const currentRaw = sessionStorage.getItem(pendingReloadStorageKey);
            if (currentRaw) {
              const currentParsed = JSON.parse(currentRaw);
              if (
                (!currentParsed?.attemptId || currentParsed.attemptId === attemptId) &&
                (!pendingIncidentId || currentParsed?.incidentId === pendingIncidentId)
              ) {
                sessionStorage.removeItem(pendingReloadStorageKey);
              }
            }
          } catch {}
        } else if (result?.status === "failed") {
          console.warn(
            "Pending reload violation was not acknowledged by backend; retaining marker for safe retry.",
            { attemptId, incidentId: pendingIncidentId, result }
          );
        }
      } finally {
        pendingReloadProcessingRef.current = false;
      }
    })();
  }, [isActive, attemptId, isTerminated, isFinalizing, pendingReloadStorageKey, logProctoringAnomaly]);

  // Continuous hardware, track, devicechange, permission, and 700ms poll monitoring
  useEffect(() => {
    if (!isActive || isTerminated || isFinalizing) return;

    const camTrack = cameraStreamRef.current?.getVideoTracks?.()[0];
    const screenTrack = screenStreamRef.current?.getVideoTracks?.()[0];
    const micTrack = micStreamRef.current?.getAudioTracks?.()[0];

    const onCamEnded = () => {
      if (isSubmittedRef.current || isTerminated || isFinalizing || isFinalizingRef.current || showConfirmModalRef.current) return;
      logProctoringAnomaly(
        "CAMERA_DISCONNECTED",
        "Webcam video connection was lost, disconnected, or permission revoked. Reconnecting camera is required.",
        "CAMERA"
      );
    };
    const onScreenEnded = () => {
      if (isSubmittedRef.current || isTerminated || isFinalizing || isFinalizingRef.current || showConfirmModalRef.current) return;
      logProctoringAnomaly(
        "SCREEN_SHARE_STOPPED",
        "Screen sharing was stopped or interrupted. Continuous entire screen sharing is required throughout the examination.",
        "SCREEN"
      );
    };
    const onMicEnded = () => {
      if (isSubmittedRef.current || isTerminated || isFinalizing || isFinalizingRef.current || showConfirmModalRef.current) return;
      logProctoringAnomaly(
        "MIC_DISCONNECTED",
        "Microphone audio connection was lost, disconnected, or permission revoked. Reconnecting microphone is required.",
        "MIC"
      );
    };

    let camMuteTimer = null;
    let micMuteTimer = null;
    let screenMuteTimer = null;

    const onCamMuted = () => {
      if (camMuteTimer) clearTimeout(camMuteTimer);
      camMuteTimer = setTimeout(() => {
        if (camTrack && (camTrack.readyState === "ended" || (camTrack.muted && camTrack.enabled))) {
          onCamEnded();
        }
      }, 1200);
    };
    const onCamUnmuted = () => {
      if (camMuteTimer) clearTimeout(camMuteTimer);
      if (camTrack?.readyState === "live" && !isRecoveryModalOpenRef.current) {
        incidentManagerRef.current.resolveIncident("CAMERA");
      }
    };
    const onMicMuted = () => {
      if (micMuteTimer) clearTimeout(micMuteTimer);
      micMuteTimer = setTimeout(() => {
        if (micTrack && (micTrack.readyState === "ended" || (micTrack.muted && micTrack.enabled))) {
          onMicEnded();
        }
      }, 1200);
    };
    const onMicUnmuted = () => {
      if (micMuteTimer) clearTimeout(micMuteTimer);
      if (micTrack?.readyState === "live" && !isRecoveryModalOpenRef.current) {
        incidentManagerRef.current.resolveIncident("MIC");
      }
    };
    const onScreenMuted = () => {
      if (screenMuteTimer) clearTimeout(screenMuteTimer);
      screenMuteTimer = setTimeout(() => {
        if (screenTrack && screenTrack.readyState === "ended") onScreenEnded();
      }, 800);
    };

    if (camTrack) {
      camTrack.addEventListener("ended", onCamEnded);
      camTrack.addEventListener("mute", onCamMuted);
      camTrack.addEventListener("unmute", onCamUnmuted);
    }
    if (screenTrack) {
      screenTrack.addEventListener("ended", onScreenEnded);
      screenTrack.addEventListener("mute", onScreenMuted);
    }
    if (micTrack) {
      micTrack.addEventListener("ended", onMicEnded);
      micTrack.addEventListener("mute", onMicMuted);
      micTrack.addEventListener("unmute", onMicUnmuted);
    }

    const handleDeviceChange = async () => {
      if (isSubmittedRef.current || isTerminated || isFinalizing || isFinalizingRef.current || isReverifyingRef.current) {
        return;
      }
      try {
        const devices = await navigator.mediaDevices?.enumerateDevices?.();
        if (Array.isArray(devices)) {
          const hasCamDevice = devices.some((d) => d.kind === "videoinput");
          const hasMicDevice = devices.some((d) => d.kind === "audioinput");
          if (!hasCamDevice || !inspectMediaTrackHealth(cameraStreamRef.current, "video").live) {
            onCamEnded();
            return;
          }
          if (!hasMicDevice || !inspectMediaTrackHealth(micStreamRef.current, "audio").live) {
            onMicEnded();
          }
        }
      } catch {}
    };
    navigator.mediaDevices?.addEventListener?.("devicechange", handleDeviceChange);

    let camPermStatus = null;
    let micPermStatus = null;
    const onCamPermChange = () => {
      if (camPermStatus?.state === "denied") onCamEnded();
    };
    const onMicPermChange = () => {
      if (micPermStatus?.state === "denied") onMicEnded();
    };
    if (navigator.permissions?.query) {
      navigator.permissions
        .query({ name: "camera" })
        .then((status) => {
          camPermStatus = status;
          status.addEventListener("change", onCamPermChange);
        })
        .catch(() => {});
      navigator.permissions
        .query({ name: "microphone" })
        .then((status) => {
          micPermStatus = status;
          status.addEventListener("change", onMicPermChange);
        })
        .catch(() => {});
    }

    const hardwarePoll = setInterval(() => {
      if (
        isSubmittedRef.current ||
        isTerminated ||
        isFinalizing ||
        isFinalizingRef.current ||
        showConfirmModalRef.current ||
        isRecoveryModalOpenRef.current ||
        isReverifyingRef.current ||
        Date.now() < immunityUntilRef.current
      ) {
        return;
      }
      const camHealth = inspectMediaTrackHealth(cameraStreamRef.current, "video");
      const micHealth = inspectMediaTrackHealth(micStreamRef.current, "audio");
      const screenHealth = inspectMediaTrackHealth(screenStreamRef.current, "video");
      const inFs = isFullscreenActive(document);

      if (!camHealth.healthy) {
        onCamEnded();
      } else if (!micHealth.healthy) {
        onMicEnded();
      } else if (!screenHealth.healthy) {
        onScreenEnded();
      } else if (!inFs) {
        logProctoringAnomaly(
          "FULLSCREEN_EXIT",
          "Continuous fullscreen mode is strictly required. Exiting fullscreen is an integrity violation.",
          "FULLSCREEN"
        );
      } else if (document.hidden || !document.hasFocus()) {
        logProctoringAnomaly(
          "TAB_SWITCH",
          "The examination has been paused because you switched away from the active assessment tab.",
          "TAB_FOCUS"
        );
      }
    }, 700);

    return () => {
      clearInterval(hardwarePoll);
      if (camMuteTimer) clearTimeout(camMuteTimer);
      if (micMuteTimer) clearTimeout(micMuteTimer);
      if (screenMuteTimer) clearTimeout(screenMuteTimer);
      if (camTrack) {
        camTrack.removeEventListener("ended", onCamEnded);
        camTrack.removeEventListener("mute", onCamMuted);
        camTrack.removeEventListener("unmute", onCamUnmuted);
      }
      if (screenTrack) {
        screenTrack.removeEventListener("ended", onScreenEnded);
        screenTrack.removeEventListener("mute", onScreenMuted);
      }
      if (micTrack) {
        micTrack.removeEventListener("ended", onMicEnded);
        micTrack.removeEventListener("mute", onMicMuted);
        micTrack.removeEventListener("unmute", onMicUnmuted);
      }
      navigator.mediaDevices?.removeEventListener?.("devicechange", handleDeviceChange);
      if (camPermStatus) camPermStatus.removeEventListener("change", onCamPermChange);
      if (micPermStatus) micPermStatus.removeEventListener("change", onMicPermChange);
    };
  }, [isActive, isTerminated, isFinalizing, logProctoringAnomaly, cameraStream, screenStream, micStream]);

  return {
    cameraStream,
    setCameraStream,
    screenStream,
    setScreenStream,
    micStream,
    setMicStream,
    cameraStreamRef,
    screenStreamRef,
    micStreamRef,
    audioContextRef,
    animFrameRef,
    recoveryChancesRemaining,
    setRecoveryChancesRemaining,
    recoveryChancesRef,
    violationsCount,
    violationsCountRef,
    setViolationsCount,
    violationsLog,
    setViolationsLog,
    isRecoveryModalOpen,
    setIsRecoveryModalOpen,
    isRecoveryModalOpenRef,
    recoveryReason,
    recoveryTimestamp,
    isReverifying,
    verificationError,
    isTerminated,
    setIsTerminated,
    autoSubmissionReason,
    setAutoSubmissionReason,
    incidentManagerRef,
    immunityUntilRef,
    isSubmittedRef,
    isFinalizingRef,
    showConfirmModalRef,
    stopAllProctoringMedia,
    logProctoringAnomaly,
    handleResumeAssessment,
  };
}

export default useProctoredExamController;
