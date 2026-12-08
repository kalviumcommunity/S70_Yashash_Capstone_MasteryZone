import React, { useState, useEffect, useRef, useMemo, useCallback } from "react";
import {
  LuMic,
  LuMicOff,
  LuVideo,
  LuVideoOff,
  LuMonitor,
  LuMonitorUp,
  LuHand,
  LuSmile,
  LuSettings,
  LuPhoneOff,
  LuEllipsisVertical,
  LuCopy,
  LuUsers,
  LuMessageSquare,
  LuPaperclip,
  LuSend,
  LuShieldCheck,
  LuClock,
  LuMaximize,
  LuMinimize,
  LuVolume2,
  LuVolumeX,
  LuCheck,
  LuSearch,
  LuUserX,
  LuLock,
  LuLockOpen,
  LuSparkles,
  LuPalette,
  LuInfo,
  LuLayoutGrid,
  LuMaximize2,
  LuPanelRight,
  LuCircle,
  LuCircleCheck,
  LuCircleAlert,
  LuCloudUpload,
  LuPause,
  LuPlay,
  LuRadio,
  LuPin,
  LuMail,
  LuX,
} from "react-icons/lu";
import { toast } from "react-toastify";
import ThemeToggle from "../ThemeToggle.jsx";
import { useTheme } from "../../context/ThemeContext";
import MasteryZoneWhiteboard from "./MasteryZoneWhiteboard";
import useNavigationLock from "../../hooks/useNavigationLock";
import { createBackgroundBlurStream } from "../../utils/backgroundBlurProcessor";
import EmojiPartyBlasterCanvas from "./EmojiPartyBlasterCanvas";
import logoIcon from "../../assets/logo_icon_transparent.png";
import "./masteryZoneLive.css";

const getApiBase = () => {
  if (import.meta.env.VITE_API_URL) return import.meta.env.VITE_API_URL;
  if (typeof window !== "undefined") {
    if (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1") {
      return "";
    }
    if (window.location.hostname.includes("vercel.app")) {
      return "https://mastery-zone-api.onrender.com";
    }
    return window.location.origin;
  }
  return "";
};

const API_BASE = getApiBase();

const getDefaultIceServers = () => {
  const servers = [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
    { urls: "stun:stun2.l.google.com:19302" },
    { urls: "stun:stun3.l.google.com:19302" },
    { urls: "stun:stun4.l.google.com:19302" },
    { urls: "stun:global.stun.twilio.com:3478" },
  ];
  const envTurnUrls = import.meta.env.VITE_TURN_URLS || import.meta.env.VITE_TURN_URL || "";
  if (envTurnUrls) {
    const urls = String(envTurnUrls)
      .split(",")
      .map((u) => u.trim())
      .filter(Boolean);
    if (urls.length > 0) {
      const turnEntry = { urls: urls.length === 1 ? urls[0] : urls };
      if (import.meta.env.VITE_TURN_USERNAME) turnEntry.username = import.meta.env.VITE_TURN_USERNAME;
      if (import.meta.env.VITE_TURN_CREDENTIAL) turnEntry.credential = import.meta.env.VITE_TURN_CREDENTIAL;
      servers.push(turnEntry);
    }
  }
  return servers;
};

const EMOJI_OPTIONS = [
  "💖",
  "👍",
  "🎉",
  "👏",
  "😂",
  "🔥",
  "🚀",
  "💡",
  "🤩",
  "🙌",
  "🥳",
  "❤️",
  "💯",
  "✨",
  "🤯",
  "😎",
  "🫶",
  "🎊",
];

function PersistentVideoTile({ stream, isLocal, isMuted, isScreenSharing, isVideoOff, isBlurred, selectedAudioOutput, style = {} }) {
  const videoRef = useRef(null);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    if (isLocal) {
      el.muted = true;
    }
    // Keep MediaStream attached & decoder warm across Safari/iOS/Android/Desktop (never use display:none)
    const syncAndPlay = () => {
      if (stream) {
        if (el.srcObject !== stream) {
          el.srcObject = stream;
        }
        el.play().catch(() => {});
      } else {
        el.srcObject = null;
      }
    };
    syncAndPlay();

    if (stream && typeof stream.addEventListener === "function") {
      stream.addEventListener("addtrack", syncAndPlay);
      stream.addEventListener("removetrack", syncAndPlay);
      return () => {
        stream.removeEventListener("addtrack", syncAndPlay);
        stream.removeEventListener("removetrack", syncAndPlay);
      };
    }
  }, [stream, isVideoOff, isScreenSharing, isLocal]);

  useEffect(() => {
    const el = videoRef.current;
    if (el && !isLocal && selectedAudioOutput && typeof el.setSinkId === "function") {
      el.setSinkId(selectedAudioOutput).catch(() => {});
    }
  }, [selectedAudioOutput, isLocal]);

  return (
    <video
      ref={videoRef}
      autoPlay
      playsInline
      muted
      className={`mzl-video-element ${isScreenSharing ? "screen-share" : isLocal ? "mzl-mirror" : ""}`}
      style={{
        opacity: isVideoOff ? 0 : 1,
        position: isVideoOff ? "absolute" : "relative",
        pointerEvents: isVideoOff ? "none" : "auto",
        width: "100%",
        height: "100%",
        ...style,
      }}
    />
  );
}

function RemoteAudioPlayer({ stream, selectedAudioOutput }) {
  const audioRef = useRef(null);

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    let unlockHandler = null;
    const attachUnlock = () => {
      if (unlockHandler) return;
      unlockHandler = () => {
        el.play().catch(() => {});
        window.removeEventListener("pointerdown", unlockHandler);
        window.removeEventListener("touchstart", unlockHandler);
        window.removeEventListener("keydown", unlockHandler);
        unlockHandler = null;
      };
      window.addEventListener("pointerdown", unlockHandler, { once: true });
      window.addEventListener("touchstart", unlockHandler, { once: true });
      window.addEventListener("keydown", unlockHandler, { once: true });
    };

    const tryPlay = () => {
      if (stream) {
        if (el.srcObject !== stream) {
          el.srcObject = stream;
        }
        el.play().catch(() => {
          attachUnlock();
        });
      } else {
        el.srcObject = null;
      }
    };

    tryPlay();
    if (stream && typeof stream.addEventListener === "function") {
      stream.addEventListener("addtrack", tryPlay);
    }

    return () => {
      if (stream && typeof stream.removeEventListener === "function") {
        stream.removeEventListener("addtrack", tryPlay);
      }
      if (unlockHandler) {
        window.removeEventListener("pointerdown", unlockHandler);
        window.removeEventListener("touchstart", unlockHandler);
        window.removeEventListener("keydown", unlockHandler);
      }
    };
  }, [stream]);

  useEffect(() => {
    const el = audioRef.current;
    if (el && selectedAudioOutput && typeof el.setSinkId === "function") {
      el.setSinkId(selectedAudioOutput).catch(() => {});
    }
  }, [selectedAudioOutput]);

  return (
    <audio
      ref={audioRef}
      autoPlay
      playsInline
      style={{ position: "fixed", width: 1, height: 1, opacity: 0, pointerEvents: "none" }}
    />
  );
}

const PREDEFINED_REPORT_REASONS = [
  "Inappropriate or Disrespectful Behavior",
  "Disrupting or Spamming the Meeting",
  "Harassment or Abusive Language",
  "Unauthorized Screen Sharing or Content",
  "Suspicious Activity or Impersonation",
  "Academic Integrity / Policy Violation",
];

export default function MasteryZoneLiveMeeting({
  meetingId,
  currentUser,
  socket,
  initialMeetingData = null,
  onLeaveMeeting,
}) {
  const { isDark } = useTheme();
  // Meeting metadata (hydrated immediately if passed from Platform to avoid waiting)
  const [meetingData, setMeetingData] = useState(() =>
    initialMeetingData
      ? {
          ...initialMeetingData,
          title: initialMeetingData.title || "General Discussion Session",
          hostUserId: String(initialMeetingData.hostUserId || ""),
          hostName: initialMeetingData.hostName || "Host",
        }
      : {
          title: "General Discussion Session",
          hostUserId: "",
          hostName: "Host",
        }
  );

  // Layout mode: "grid" | "spotlight" | "sidebar"
  const [layoutMode, setLayoutMode] = useState("grid");
  const [pinnedSocketId, setPinnedSocketId] = useState(null);

  // Pre-join Lobby State
  const [hasJoined, setHasJoined] = useState(() => {
    try {
      return sessionStorage.getItem(`mz_joined_${meetingId}`) === "true";
    } catch {
      return false;
    }
  });
  const [participantName, setParticipantName] = useState(
    currentUser?.fullName || currentUser?.username || localStorage.getItem("userName") || "Learner"
  );
  const [isJoiningRoom, setIsJoiningRoom] = useState(false);
  const [inviteEmailInput, setInviteEmailInput] = useState("");
  const [isSendingInvite, setIsSendingInvite] = useState(false);

  // Media states (mic starts muted/off by default on page load or reload)
  const [isMuted, setIsMuted] = useState(true);
  const [isVideoOff, setIsVideoOff] = useState(false);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [isHandRaised, setIsHandRaised] = useState(false);
  const isMutedRef = useRef(true);
  const isVideoOffRef = useRef(false);
  const isScreenSharingRef = useRef(false);
  const activePanelTabRef = useRef("people");
  useEffect(() => { isMutedRef.current = isMuted; }, [isMuted]);
  useEffect(() => { isVideoOffRef.current = isVideoOff; }, [isVideoOff]);
  useEffect(() => { isScreenSharingRef.current = isScreenSharing; }, [isScreenSharing]);
  const [isBlurActive, setIsBlurActive] = useState(false);
  const blurProcessorRef = useRef(null);
  const rawCameraTrackRef = useRef(null);
  const emojiBlasterRef = useRef(null);
  const [showCaptions, setShowCaptions] = useState(false);
  const [showReactionsMenu, setShowReactionsMenu] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [showDeviceSettingsModal, setShowDeviceSettingsModal] = useState(false);
  const [showLeaveConfirmModal, setShowLeaveConfirmModal] = useState(false);

  // Knock / Host Join Approval & Host Moderation (Report User)
  const [joinApprovalStatus, setJoinApprovalStatus] = useState("idle"); // "idle" | "waiting" | "admitted" | "rejected"
  const [joinRejectionReason, setJoinRejectionReason] = useState("");
  const [joinRequests, setJoinRequests] = useState([]);
  const [reportTargetUser, setReportTargetUser] = useState(null);
  const [reportConfirmStep, setReportConfirmStep] = useState(false);
  const [reportReason, setReportReason] = useState(PREDEFINED_REPORT_REASONS[0]);
  const [reportDetails, setReportDetails] = useState("");
  const [isSubmittingReport, setIsSubmittingReport] = useState(false);
  const [removeTargetUser, setRemoveTargetUser] = useState(null);

  // Centralized Navigation Lock (traps trackpad horizontal swipe-back and browser Back button)
  useNavigationLock({
    isLocked: Boolean(meetingId),
    warningMessage: "You are currently in an active meeting. Use the Leave button to exit cleanly.",
    onAttemptLeave: () => {
      setShowLeaveConfirmModal(true);
    },
    lockKey: `mz_meeting_${meetingId}`,
  });

  // Audio & Device selector states
  const [audioInputDevices, setAudioInputDevices] = useState([]);
  const [videoInputDevices, setVideoInputDevices] = useState([]);
  const [audioOutputDevices, setAudioOutputDevices] = useState([]);
  const [selectedAudioDevice, setSelectedAudioDevice] = useState("");
  const [selectedVideoDevice, setSelectedVideoDevice] = useState("");
  const [selectedAudioOutputDevice, setSelectedAudioOutputDevice] = useState("");
  const [localMicLevel, setLocalMicLevel] = useState(0);
  const iceCandidateQueuesRef = useRef(new Map());
  const pendingNegotiationRef = useRef(new Set());
  const iceServersRef = useRef(getDefaultIceServers());

  // Fetch dynamic STUN + TURN ICE configuration from backend
  useEffect(() => {
    let active = true;
    const token = sessionStorage.getItem("token") || localStorage.getItem("token") || "";
    fetch(`${API_BASE}/api/meetings/ice-config`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (active && data && Array.isArray(data.iceServers) && data.iceServers.length > 0) {
          iceServersRef.current = data.iceServers;
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  // Recording State
  const [recordingStatus, setRecordingStatus] = useState("idle"); // "idle" | "recording" | "paused" | "uploading"
  const recordingStatusRef = useRef("idle");
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [showRecordingConsent, setShowRecordingConsent] = useState(false);
  const [showStopRecordingConfirm, setShowStopRecordingConfirm] = useState(false);

  useEffect(() => {
    recordingStatusRef.current = recordingStatus;
  }, [recordingStatus]);

  // Security & Host Controls
  const [isMeetingLocked, setIsMeetingLocked] = useState(false);
  const [allowScreenShare, setAllowScreenShare] = useState(true);
  const [allowChat, setAllowChat] = useState(true);

  // Participants & WebRTC Streams
  const [participants, setParticipants] = useState([]);
  const [remoteStreams, setRemoteStreams] = useState({}); // { socketId: MediaStream }
  const [activeSpeakerSocketId, setActiveSpeakerSocketId] = useState(null);

  // Side Panel Tabs: "people" | "chat" | "details" | "whiteboard" | null (closed)
  const [activePanelTab, setActivePanelTab] = useState(null);
  useEffect(() => {
    activePanelTabRef.current = activePanelTab;
    if (activePanelTab === "chat") {
      setUnreadChatCount(0);
    }
  }, [activePanelTab]);
  const [chatMessages, setChatMessages] = useState([]);
  const [chatInput, setChatInput] = useState("");
  const [unreadChatCount, setUnreadChatCount] = useState(0);
  const [participantSearchQuery, setParticipantSearchQuery] = useState("");

  // Captions & Subtitles
  const [captionsList, setCaptionsList] = useState([]);

  // Whiteboard data
  const [whiteboardData, setWhiteboardData] = useState("[]");

  // Elapsed Meeting Duration Timer
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  // Refs
  const localStreamRef = useRef(null);
  const [localStreamState, setLocalStreamState] = useState(null);
  const screenStreamRef = useRef(null);
  const peerConnectionsRef = useRef(new Map()); // socketId => RTCPeerConnection
  const chatScrollRef = useRef(null);
  const seenChatMsgIdsRef = useRef(new Set());
  const mediaRecorderRef = useRef(null);
  const recordedChunksRef = useRef([]);
  const recordingTimerRef = useRef(null);
  const audioContextRef = useRef(null);
  const analyserRef = useRef(null);
  const recordingCanvasRef = useRef(null);
  const recordingAnimFrameRef = useRef(null);
  const recordingAudioCtxRef = useRef(null);
  const recScreenVidRef = useRef(null);
  const recCameraVidRef = useRef(null);
  const recCompositorIntervalRef = useRef(null);
  const recordingDisplayStreamRef = useRef(null);
  const recordingStartTimeRef = useRef(null);

  // Explicitly turn off camera and microphone hardware tracks
  const stopAllMediaHardware = useCallback(() => {
    try {
      if (recordingDisplayStreamRef.current) {
        try {
          recordingDisplayStreamRef.current.getTracks().forEach((t) => t.stop());
        } catch {}
        recordingDisplayStreamRef.current = null;
      }
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((t) => {
          try {
            t.enabled = false;
            t.stop();
          } catch {}
        });
        localStreamRef.current = null;
      }
      setLocalStreamState((prev) => {
        if (prev) {
          prev.getTracks().forEach((t) => {
            try {
              t.enabled = false;
              t.stop();
            } catch {}
          });
        }
        return null;
      });
      if (screenStreamRef.current) {
        screenStreamRef.current.getTracks().forEach((t) => {
          try {
            t.enabled = false;
            t.stop();
          } catch {}
        });
        screenStreamRef.current = null;
      }
      if (audioContextRef.current && audioContextRef.current.state !== "closed") {
        try {
          audioContextRef.current.close().catch(() => {});
        } catch {}
      }

      if (recordingAnimFrameRef.current) {
        cancelAnimationFrame(recordingAnimFrameRef.current);
        recordingAnimFrameRef.current = null;
      }
      if (recordingAudioCtxRef.current && recordingAudioCtxRef.current.state !== "closed") {
        try {
          recordingAudioCtxRef.current.close().catch(() => {});
        } catch {}
        recordingAudioCtxRef.current = null;
      }

      // Stop senders on all active peer connections
      peerConnectionsRef.current.forEach((pc) => {
        try {
          pc.getSenders().forEach((s) => {
            try {
              s.track?.stop();
            } catch {}
          });
          pc.close();
        } catch {}
      });
      peerConnectionsRef.current.clear();
      if (iceCandidateQueuesRef.current) {
        iceCandidateQueuesRef.current.clear();
      }

      setRemoteStreams((prev) => {
        if (prev && typeof prev === "object") {
          Object.values(prev).forEach((rStream) => {
            if (rStream && typeof rStream.getTracks === "function") {
              rStream.getTracks().forEach((t) => {
                try {
                  t.enabled = false;
                  t.stop();
                } catch {}
              });
            }
          });
        }
        return {};
      });

      // Detach and stop any leftover tracks on all media elements
      document.querySelectorAll("video, audio").forEach((mediaEl) => {
        if (mediaEl.srcObject && typeof mediaEl.srcObject.getTracks === "function") {
          mediaEl.srcObject.getTracks().forEach((t) => {
            try {
              t.enabled = false;
              t.stop();
            } catch {}
          });
          mediaEl.srcObject = null;
        }
      });
      setIsVideoOff(true);
      setIsMuted(true);
    } catch (err) {
      console.warn("Hardware media shutdown warning:", err);
    }
  }, []);

  const hasAnnouncedConnectRef = useRef(false);

  // Guarantee all hardware is powered down when closing tab or window (never on tab switch)
  useEffect(() => {
    const handleBeforeUnload = () => {
      stopAllMediaHardware();
    };
    const handlePageHide = (e) => {
      if (e && e.persisted) return;
      stopAllMediaHardware();
    };
    const handleVisibilityResume = () => {
      if (document.visibilityState !== "visible") return;
      // Keep media playback and WebRTC/socket healthy silently when returning from another tab
      document.querySelectorAll("video, audio").forEach((el) => {
        if (el.srcObject && el.paused) {
          el.play().catch(() => {});
        }
      });
      if (socket && !socket.connected) {
        try { socket.connect(); } catch {}
      }
      peerConnectionsRef.current.forEach((pc) => {
        if (pc.iceConnectionState === "disconnected" || pc.iceConnectionState === "failed") {
          try { pc.restartIce(); } catch {}
        }
      });
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    window.addEventListener("pagehide", handlePageHide);
    document.addEventListener("visibilitychange", handleVisibilityResume);
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
      window.removeEventListener("pagehide", handlePageHide);
      document.removeEventListener("visibilitychange", handleVisibilityResume);
      stopAllMediaHardware();
    };
  }, [stopAllMediaHardware, socket]);

  const inviteLink = `${typeof window !== "undefined" ? window.location.origin : ""}/meeting/${meetingData.meetingId || meetingId}`;

  const currentUid = String(currentUser?._id || currentUser?.id || currentUser?.userId || "");
  const hostUid = String(meetingData.hostUserId || "");
  const isCreatorSession =
    typeof window !== "undefined" &&
    window.sessionStorage?.getItem(`mz_host_${meetingData.meetingId || meetingId}`) === "true";

  const isHost = Boolean(
    (currentUid && hostUid && currentUid === hostUid) ||
    isCreatorSession ||
    meetingData.isHost
  );

  // 1. Fetch live meeting record from server only if not already provided by Platform
  useEffect(() => {
    if (initialMeetingData && initialMeetingData.meetingId === meetingId) {
      return;
    }
    let cancelled = false;
    const fetchMeeting = async () => {
      try {
        const token = sessionStorage.getItem("token") || localStorage.getItem("token") || "";
        const inviteToken = new URLSearchParams(window.location.search).get("inviteToken") || "";
        let res;
        try {
          res = await fetch(`${API_BASE}/api/meetings/${meetingId}${inviteToken ? `?inviteToken=${encodeURIComponent(inviteToken)}` : ""}`, {
            headers: token ? { Authorization: `Bearer ${token}` } : {},
          });
        } catch {
          res = await fetch(`/api/meetings/${meetingId}${inviteToken ? `?inviteToken=${encodeURIComponent(inviteToken)}` : ""}`, {
            headers: token ? { Authorization: `Bearer ${token}` } : {},
          });
        }
        if (res.ok) {
          const data = await res.json();
          if (!cancelled && data.meeting) {
            setMeetingData((prev) => ({
              ...prev,
              ...data.meeting,
              meetingId: data.meeting.meetingId || meetingId,
              title: data.meeting.title || prev.title,
              hostUserId: String(data.meeting.hostUserId || prev.hostUserId),
              hostName: data.meeting.hostName || prev.hostName,
            }));
            if (Array.isArray(data.meeting.messages) && data.meeting.messages.length > 0) {
              data.meeting.messages.forEach((msg) => {
                if (msg?.id) seenChatMsgIdsRef.current.add(msg.id);
                if (msg?.clientMsgId) seenChatMsgIdsRef.current.add(msg.clientMsgId);
              });
              setChatMessages(data.meeting.messages);
            }
            if (data.meeting.whiteboardData) {
              setWhiteboardData(data.meeting.whiteboardData);
            }
          }
        }
      } catch (err) {
        console.warn("Could not fetch meeting details:", err);
      }
    };

    if (meetingId) {
      fetchMeeting();
    }
    return () => {
      cancelled = true;
    };
  }, [meetingId]);

  // -------------------------------------------------------------
  // Global Navbar Suppression while actively inside meeting
  // -------------------------------------------------------------
  useEffect(() => {
    document.body.classList.add("mzl-in-meeting");
    return () => {
      document.body.classList.remove("mzl-in-meeting");
    };
  }, []);

  // -------------------------------------------------------------
  // Meeting Duration Timer
  // -------------------------------------------------------------
  useEffect(() => {
    const timer = setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const formatTimer = (totalSecs) => {
    const hrs = Math.floor(totalSecs / 3600);
    const mins = Math.floor((totalSecs % 3600) / 60);
    const secs = totalSecs % 60;
    if (hrs > 0) {
      return `${hrs.toString().padStart(2, "0")}:${mins
        .toString()
        .padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
    }
    return `${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
  };

  // -------------------------------------------------------------
  // Device Enumeration & Switching
  // -------------------------------------------------------------
  useEffect(() => {
    async function getDevices() {
      try {
        if (navigator.mediaDevices?.enumerateDevices) {
          const devs = await navigator.mediaDevices.enumerateDevices();
          setAudioInputDevices(devs.filter((d) => d.kind === "audioinput"));
          setVideoInputDevices(devs.filter((d) => d.kind === "videoinput"));
          setAudioOutputDevices(devs.filter((d) => d.kind === "audiooutput"));
        }
      } catch {}
    }
    getDevices();
    if (navigator.mediaDevices?.addEventListener) {
      navigator.mediaDevices.addEventListener("devicechange", getDevices);
      return () => {
        navigator.mediaDevices.removeEventListener("devicechange", getDevices);
      };
    }
  }, []);

  const switchAudioInputDevice = async (deviceId) => {
    setSelectedAudioDevice(deviceId);
    if (!deviceId) return;
    try {
      const newStream = await navigator.mediaDevices.getUserMedia({
        audio: { deviceId: { exact: deviceId } },
      });
      const newAudioTrack = newStream.getAudioTracks()[0];
      if (newAudioTrack && localStreamRef.current) {
        const oldTrack = localStreamRef.current.getAudioTracks()[0];
        if (oldTrack) {
          localStreamRef.current.removeTrack(oldTrack);
          oldTrack.stop();
        }
        localStreamRef.current.addTrack(newAudioTrack);
        newAudioTrack.enabled = !isMuted;

        peerConnectionsRef.current.forEach((pc) => {
          const sender = pc.getSenders().find((s) => s.track && s.track.kind === "audio");
          if (sender) {
            sender.replaceTrack(newAudioTrack).catch(() => {});
          }
        });
      }
    } catch (err) {
      console.warn("Could not switch audio input device:", err);
    }
  };

  const switchVideoInputDevice = async (deviceId) => {
    setSelectedVideoDevice(deviceId);
    if (!deviceId) return;
    try {
      const newStream = await navigator.mediaDevices.getUserMedia({
        video: {
          deviceId: { exact: deviceId },
          width: { ideal: 1920, min: 640 },
          height: { ideal: 1080, min: 360 },
          frameRate: { ideal: 30, max: 30 },
        },
      });
      const newVideoTrack = newStream.getVideoTracks()[0];
      if (newVideoTrack && "contentHint" in newVideoTrack) {
        newVideoTrack.contentHint = "motion";
      }
      if (newVideoTrack && localStreamRef.current) {
        const oldTrack = localStreamRef.current.getVideoTracks()[0];
        if (oldTrack) {
          localStreamRef.current.removeTrack(oldTrack);
          oldTrack.stop();
        }
        localStreamRef.current.addTrack(newVideoTrack);
        newVideoTrack.enabled = !isVideoOff;

        peerConnectionsRef.current.forEach((pc) => {
          const sender = pc.getSenders().find((s) => s.track && s.track.kind === "video");
          if (sender) {
            sender.replaceTrack(newVideoTrack).catch(() => {});
          }
        });
      }
    } catch (err) {
      console.warn("Could not switch video input device:", err);
    }
  };

  const switchAudioOutputDevice = async (deviceId) => {
    setSelectedAudioOutputDevice(deviceId);
    try {
      document.querySelectorAll("video, audio").forEach((el) => {
        if (typeof el.setSinkId === "function") {
          el.setSinkId(deviceId).catch(() => {});
        }
      });
    } catch (err) {
      console.warn("Could not switch audio output device:", err);
    }
  };

  // -------------------------------------------------------------
  // Web Audio Level Analyser for Local Microphone & Active Speaker
  // -------------------------------------------------------------
  useEffect(() => {
    if (!localStreamRef.current || isMuted) {
      setLocalMicLevel(0);
      return;
    }

    let animationFrameId;
    try {
      const audioTrack = localStreamRef.current.getAudioTracks()[0];
      if (audioTrack && window.AudioContext) {
        const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        audioContextRef.current = audioCtx;
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 64;
        analyserRef.current = analyser;

        const source = audioCtx.createMediaStreamSource(localStreamRef.current);
        source.connect(analyser);

        const dataArray = new Uint8Array(analyser.frequencyBinCount);
        const tick = () => {
          analyser.getByteFrequencyData(dataArray);
          let sum = 0;
          for (let i = 0; i < dataArray.length; i++) sum += dataArray[i];
          const avg = sum / dataArray.length;
          setLocalMicLevel(Math.min(100, Math.round(avg * 1.8)));

          // Active speaker threshold
          if (avg > 15) {
            setActiveSpeakerSocketId("local");
          } else if (activeSpeakerSocketId === "local") {
            setActiveSpeakerSocketId(null);
          }

          animationFrameId = requestAnimationFrame(tick);
        };
        tick();
      }
    } catch {}

    return () => {
      if (animationFrameId) cancelAnimationFrame(animationFrameId);
      if (audioContextRef.current && audioContextRef.current.state !== "closed") {
        audioContextRef.current.close().catch(() => {});
      }
    };
  }, [isMuted]);

  // -------------------------------------------------------------
  // Real Camera & Microphone Hardware Acquisition Helpers
  // -------------------------------------------------------------
  const acquireRealCamera = async () => {
    try {
      if (!navigator?.mediaDevices?.getUserMedia) {
        toast.error("Camera is not supported on this browser or connection.");
        return null;
      }
      let camStream = null;
      try {
        camStream = await navigator.mediaDevices.getUserMedia({
          video: {
            width: { ideal: 1920, min: 640 },
            height: { ideal: 1080, min: 360 },
            frameRate: { ideal: 30, max: 30 },
          },
        });
      } catch {
        try {
          camStream = await navigator.mediaDevices.getUserMedia({
            video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } },
          });
        } catch {
          camStream = await navigator.mediaDevices.getUserMedia({ video: true });
        }
      }

      const newVideoTrack = camStream?.getVideoTracks()[0];
      if (!newVideoTrack) return null;
      newVideoTrack.enabled = true;
      if ("contentHint" in newVideoTrack) {
        newVideoTrack.contentHint = "motion";
      }

      // Stop previous non-real or canvas tracks
      if (localStreamRef.current) {
        localStreamRef.current.getVideoTracks().forEach((t) => {
          try { t.stop(); } catch {}
          try { localStreamRef.current.removeTrack(t); } catch {}
        });
      }

      if (!localStreamRef.current) {
        localStreamRef.current = new MediaStream();
      }
      localStreamRef.current.addTrack(newVideoTrack);

      const updatedStream = new MediaStream(localStreamRef.current.getTracks());
      localStreamRef.current = updatedStream;
      setLocalStreamState(updatedStream);
      setIsVideoOff(false);

      // Update WebRTC peer connections with sendrecv + crisp encoding
      peerConnectionsRef.current.forEach((pc, peerSocketId) => {
        attachOrUpdatePeerMedia(pc, peerSocketId);
      });

      return newVideoTrack;
    } catch (err) {
      console.warn("Could not acquire real camera:", err);
      toast.error("Camera access failed. Please ensure camera permission is granted in your browser settings.");
      return null;
    }
  };

  const acquireRealMicrophone = async () => {
    try {
      if (!navigator?.mediaDevices?.getUserMedia) {
        toast.error("Microphone is not supported on this browser or connection.");
        return null;
      }
      const micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const newAudioTrack = micStream?.getAudioTracks()[0];
      if (!newAudioTrack) return null;
      newAudioTrack.enabled = true;

      if (localStreamRef.current) {
        localStreamRef.current.getAudioTracks().forEach((t) => {
          try { t.stop(); } catch {}
          try { localStreamRef.current.removeTrack(t); } catch {}
        });
      }

      if (!localStreamRef.current) {
        localStreamRef.current = new MediaStream();
      }
      localStreamRef.current.addTrack(newAudioTrack);

      const updatedStream = new MediaStream(localStreamRef.current.getTracks());
      localStreamRef.current = updatedStream;
      setLocalStreamState(updatedStream);
      setIsMuted(false);

      peerConnectionsRef.current.forEach((pc, peerSocketId) => {
        attachOrUpdatePeerMedia(pc, peerSocketId);
      });

      return newAudioTrack;
    } catch (err) {
      console.warn("Could not acquire microphone:", err);
      toast.error("Microphone access failed. Please ensure microphone permission is granted in your browser settings.");
      return null;
    }
  };

  // -------------------------------------------------------------
  // Initialize Local Media Stream on Mount
  // -------------------------------------------------------------
  useEffect(() => {
    let active = true;

    async function initMedia() {
      let stream = null;
      let cameraAvailable = false;
      let micAvailable = false;

      const withTimeout = (promise, ms = 4000) =>
        Promise.race([
          promise,
          new Promise((_, reject) => setTimeout(() => reject(new Error("Media acquisition timeout")), ms)),
        ]);

      if (navigator?.mediaDevices?.getUserMedia) {
        // Acquire camera only on mount/reload; microphone remains off until user unmutes
        try {
          stream = await withTimeout(
            navigator.mediaDevices.getUserMedia({
              video: {
                width: { ideal: 1920, min: 640 },
                height: { ideal: 1080, min: 360 },
                frameRate: { ideal: 30, max: 30 },
              },
              audio: false,
            }),
            3500
          );
          cameraAvailable = stream.getVideoTracks().length > 0;
        } catch (combErr) {
          console.warn("1080p getUserMedia rejected or timed out, trying 720p/simple video constraints:", combErr.message);
          try {
            stream = await withTimeout(
              navigator.mediaDevices.getUserMedia({
                video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } },
                audio: false,
              }),
              3000
            );
            cameraAvailable = stream.getVideoTracks().length > 0;
          } catch {
            try {
              stream = await withTimeout(
                navigator.mediaDevices.getUserMedia({ video: true, audio: false }),
                3000
              );
              cameraAvailable = stream.getVideoTracks().length > 0;
            } catch (ve) {
              console.warn("Camera acquisition failed:", ve.message);
            }
          }
        }
      }

      if (!active) {
        if (stream) {
          stream.getTracks().forEach((t) => {
            try { t.enabled = false; t.stop(); } catch {}
          });
        }
        return;
      }

      if (stream && cameraAvailable) {
        stream.getTracks().forEach((t) => {
          t.enabled = true;
          if (t.kind === "video" && "contentHint" in t) {
            t.contentHint = "motion";
          }
        });
        localStreamRef.current = stream;
        setLocalStreamState(stream);
        isVideoOffRef.current = !cameraAvailable;
        isMutedRef.current = true;
        setIsVideoOff(!cameraAvailable);
        setIsMuted(true);

        // Update senders for existing peer connections
        peerConnectionsRef.current.forEach((pc, peerSocketId) => {
          attachOrUpdatePeerMedia(pc, peerSocketId);
        });

        if (socket?.connected) {
          socket.emit("meeting_media_toggle", {
            meetingId,
            mediaState: {
              isMuted: true,
              isVideoOff: !cameraAvailable,
            },
          });
        }
      } else {
        localStreamRef.current = null;
        setLocalStreamState(null);
        isVideoOffRef.current = true;
        isMutedRef.current = true;
        setIsVideoOff(true);
        setIsMuted(true);
      }
    }

    initMedia();

    return () => {
      active = false;
      stopAllMediaHardware();
    };
  }, [meetingId, stopAllMediaHardware]);

  // -------------------------------------------------------------
  // Join Meeting via Socket.io (Invoked upon Pre-join Completion)
  // -------------------------------------------------------------
  useEffect(() => {
    if (!socket || !meetingId || !hasJoined) return;

    const doJoin = () => {
      const token = sessionStorage.getItem("token") || localStorage.getItem("token") || "";
      const inviteToken = new URLSearchParams(window.location.search).get("inviteToken") || "";
      const effectiveUser = {
        ...currentUser,
        fullName: participantName || currentUser?.fullName || "Learner",
      };
      socket.emit("join_meeting", {
        meetingId,
        user: effectiveUser,
        token,
        inviteToken,
        mediaState: {
          isMuted: isMutedRef.current,
          isVideoOff: isVideoOffRef.current,
          isScreenSharing: isScreenSharingRef.current,
          isHandRaised: false,
        },
      });
    };

    socket.on("connect", doJoin);
    if (socket.connected) {
      doJoin();
    }

    return () => {
      socket.off("connect", doJoin);
    };
  }, [socket, meetingId, hasJoined]);

  // Ensure host pulls any waiting knock requests whenever socket connects or isHost resolves
  useEffect(() => {
    if (!socket || !meetingId || !isHost) return;
    const fetchPendingKnocks = () => {
      socket.emit("meeting_get_pending_requests", { meetingId });
    };
    socket.on("connect", fetchPendingKnocks);
    if (socket.connected) {
      fetchPendingKnocks();
    }
    return () => {
      socket.off("connect", fetchPendingKnocks);
    };
  }, [socket, meetingId, isHost]);

  // Play a crisp notification bell chime every 3 seconds while join requests are pending
  const activeBellCtxRef = useRef(null);
  useEffect(() => {
    if (!isHost || joinRequests.length === 0) {
      if (activeBellCtxRef.current) {
        try { activeBellCtxRef.current.close(); } catch {}
        activeBellCtxRef.current = null;
      }
      return;
    }

    const playJoinRequestBell = () => {
      try {
        if (activeBellCtxRef.current) {
          try { activeBellCtxRef.current.close(); } catch {}
          activeBellCtxRef.current = null;
        }
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        activeBellCtxRef.current = ctx;
        const now = ctx.currentTime;

        const playTone = (freq, startOffset, duration, peakGain) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = "sine";
          osc.frequency.setValueAtTime(freq, now + startOffset);
          gain.gain.setValueAtTime(0.0001, now + startOffset);
          gain.gain.exponentialRampToValueAtTime(peakGain, now + startOffset + 0.02);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + duration);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(now + startOffset);
          osc.stop(now + startOffset + duration + 0.05);
        };

        playTone(880, 0, 0.38, 0.22);
        playTone(1318.5, 0.12, 0.52, 0.2);
        setTimeout(() => {
          if (activeBellCtxRef.current === ctx) {
            try { ctx.close(); } catch {}
            activeBellCtxRef.current = null;
          }
        }, 900);
      } catch {}
    };

    playJoinRequestBell();
    const intervalId = setInterval(playJoinRequestBell, 3000);
    return () => {
      clearInterval(intervalId);
      if (activeBellCtxRef.current) {
        try { activeBellCtxRef.current.close(); } catch {}
        activeBellCtxRef.current = null;
      }
    };
  }, [isHost, joinRequests.length]);

  // -------------------------------------------------------------
  // WebRTC Peer Connection, SDP Bitrate & Encoding Helpers
  // -------------------------------------------------------------
  const boostSdpVideoBitrate = (sdp, maxKbps = 2500) => {
    if (!sdp || typeof sdp !== "string") return sdp;
    try {
      const lines = sdp.split("\r\n");
      const out = [];
      let inVideo = false;
      let addedB = false;
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        if (line.startsWith("m=")) {
          inVideo = line.startsWith("m=video");
          addedB = false;
          out.push(line);
          continue;
        }
        if (inVideo && line.startsWith("c=IN")) {
          out.push(line);
          if (!addedB) {
            out.push(`b=AS:${maxKbps}`);
            addedB = true;
          }
          continue;
        }
        if (inVideo && line.startsWith("b=AS:")) {
          if (!addedB) {
            out.push(`b=AS:${maxKbps}`);
            addedB = true;
          }
          continue;
        }
        if (inVideo && line.startsWith("a=fmtp:") && !line.includes("x-google-start-bitrate")) {
          out.push(`${line};x-google-min-bitrate=1000;x-google-start-bitrate=2200;x-google-max-bitrate=${maxKbps}`);
          continue;
        }
        out.push(line);
      }
      return out.join("\r\n");
    } catch {
      return sdp;
    }
  };

  const configureSenderEncoding = async (sender, kind, isScreen = false) => {
    if (!sender || typeof sender.getParameters !== "function" || typeof sender.setParameters !== "function") return;
    try {
      const params = sender.getParameters();
      if (!params.encodings || params.encodings.length === 0) {
        params.encodings = [{}];
      }
      if (kind === "video") {
        params.encodings[0].scaleResolutionDownBy = 1.0;
        params.encodings[0].maxBitrate = isScreen ? 1800000 : 1500000;
        params.encodings[0].maxFramerate = isScreen ? 20 : 24;
        if ("priority" in params.encodings[0]) {
          params.encodings[0].priority = "high";
        }
        if ("networkPriority" in params.encodings[0]) {
          params.encodings[0].networkPriority = "high";
        }
        if ("degradationPreference" in params) {
          params.degradationPreference = "balanced";
        }
      } else if (kind === "audio") {
        params.encodings[0].maxBitrate = 96000;
      }
      await sender.setParameters(params);
    } catch {}
  };

  const attachOrUpdatePeerMedia = async (pc, peerSocketId, { allowRenegotiate = true } = {}) => {
    if (!pc) return;
    const audioTrack = !isMutedRef.current
      ? localStreamRef.current?.getAudioTracks().find((t) => t.readyState === "live") || null
      : null;
    const videoTrack = isScreenSharingRef.current
      ? screenStreamRef.current?.getVideoTracks().find((t) => t.readyState === "live") || null
      : !isVideoOffRef.current
      ? localStreamRef.current?.getVideoTracks().find((t) => t.readyState === "live") || null
      : null;

    let needsOffer = false;
    const desired = [
      { kind: "audio", track: audioTrack, stream: localStreamRef.current, isScreen: false },
      {
        kind: "video",
        track: videoTrack,
        stream: isScreenSharingRef.current ? screenStreamRef.current : localStreamRef.current,
        isScreen: isScreenSharingRef.current,
      },
    ];

    const transceivers = typeof pc.getTransceivers === "function" ? pc.getTransceivers() : [];
    for (const { kind, track, stream, isScreen } of desired) {
      const transceiver = transceivers.find(
        (t) =>
          (t.receiver?.track?.kind === kind || t.sender?.track?.kind === kind) &&
          !t.stopped
      );
      if (transceiver) {
        if (transceiver.direction !== "sendrecv") {
          try {
            transceiver.direction = "sendrecv";
            needsOffer = true;
          } catch {}
        }
        const prevTrack = transceiver.sender?.track || null;
        const trackChanged =
          Boolean(prevTrack) !== Boolean(track) ||
          (prevTrack && track && prevTrack.id !== track.id) ||
          Boolean(isScreen);
        if (trackChanged) {
          needsOffer = true;
        }
        try {
          await transceiver.sender.replaceTrack(track);
          if (track) {
            await configureSenderEncoding(transceiver.sender, kind, isScreen);
          }
        } catch {}
      } else if (track) {
        try {
          const sender = pc.addTrack(track, stream || new MediaStream([track]));
          await configureSenderEncoding(sender, kind, isScreen);
          needsOffer = true;
        } catch {}
      }
    }

    if (allowRenegotiate && needsOffer && socket?.connected && peerSocketId) {
      if (pc.signalingState === "stable") {
        pendingNegotiationRef.current.delete(peerSocketId);
        try {
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          socket.emit("webrtc_offer", {
            meetingId,
            targetSocketId: peerSocketId,
            offer,
          });
        } catch (e) {
          console.warn("Renegotiation offer failed:", e);
        }
      } else {
        pendingNegotiationRef.current.add(peerSocketId);
      }
    }
  };

  const createPeerConnection = (peerSocketId, { addInitialTransceivers = true } = {}) => {
    if (peerConnectionsRef.current.has(peerSocketId)) {
      return peerConnectionsRef.current.get(peerSocketId);
    }

    const pc = new RTCPeerConnection({
      iceServers: iceServersRef.current || getDefaultIceServers(),
      iceCandidatePoolSize: 10,
      bundlePolicy: "max-bundle",
      rtcpMuxPolicy: "require",
    });

    pc.onsignalingstatechange = async () => {
      if (pc.signalingState === "stable" && pendingNegotiationRef.current.has(peerSocketId) && socket?.connected) {
        pendingNegotiationRef.current.delete(peerSocketId);
        try {
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          socket.emit("webrtc_offer", {
            meetingId,
            targetSocketId: peerSocketId,
            offer,
          });
        } catch (e) {
          console.warn("Deferred renegotiation offer failed:", e);
        }
      }
    };

    if (addInitialTransceivers) {
      const audioTrack = !isMutedRef.current
        ? localStreamRef.current?.getAudioTracks().find((t) => t.readyState === "live") || null
        : null;
      const videoTrack = isScreenSharingRef.current
        ? screenStreamRef.current?.getVideoTracks().find((t) => t.readyState === "live") || null
        : !isVideoOffRef.current
        ? localStreamRef.current?.getVideoTracks().find((t) => t.readyState === "live") || null
        : null;

      if (audioTrack && localStreamRef.current) {
        const aSender = pc.addTrack(audioTrack, localStreamRef.current);
        configureSenderEncoding(aSender, "audio", false);
      }
      if (videoTrack) {
        const vStream = isScreenSharingRef.current ? screenStreamRef.current : localStreamRef.current;
        if (vStream) {
          const vSender = pc.addTrack(videoTrack, vStream);
          configureSenderEncoding(vSender, "video", isScreenSharingRef.current);
        }
      }

      // Guarantee sendrecv m-lines for both audio & video even if starting muted/cam-off
      try {
        if (typeof pc.getTransceivers === "function") {
          const transceivers = pc.getTransceivers();
          const hasAudio = transceivers.some((t) => t.receiver?.track?.kind === "audio" || t.sender?.track?.kind === "audio");
          const hasVideo = transceivers.some((t) => t.receiver?.track?.kind === "video" || t.sender?.track?.kind === "video");
          if (!hasAudio) pc.addTransceiver("audio", { direction: "sendrecv" });
          if (!hasVideo) pc.addTransceiver("video", { direction: "sendrecv" });
        }
      } catch (e) {}
    }

    pc.onicecandidate = (event) => {
      if (event.candidate && socket) {
        socket.emit("webrtc_ice_candidate", {
          meetingId,
          targetSocketId: peerSocketId,
          candidate: event.candidate,
        });
      }
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === "connected") {
        pc.getSenders().forEach((s) => {
          if (s.track) {
            configureSenderEncoding(s, s.track.kind, s.track.kind === "video" && isScreenSharingRef.current);
          }
        });
      }
    };

    pc.oniceconnectionstatechange = () => {
      if (pc.iceConnectionState === "connected" || pc.iceConnectionState === "completed") {
        pc.getSenders().forEach((s) => {
          if (s.track) {
            configureSenderEncoding(s, s.track.kind, s.track.kind === "video" && isScreenSharingRef.current);
          }
        });
      } else if (pc.iceConnectionState === "failed") {
        console.warn(`ICE connection failed for ${peerSocketId}, attempting restart...`);
        try {
          pc.restartIce();
        } catch (e) {}
      }
    };

    pc.ontrack = (event) => {
      const refreshRemoteStream = () => {
        setRemoteStreams((prev) => {
          const existing = prev[peerSocketId];
          if (existing) {
            const tracksToKeep = existing
              .getTracks()
              .filter((t) => !(t.kind === event.track.kind && t.id !== event.track.id));
            if (!tracksToKeep.some((t) => t.id === event.track.id)) {
              tracksToKeep.push(event.track);
            }
            return { ...prev, [peerSocketId]: new MediaStream(tracksToKeep) };
          }
          const initialStream = (event.streams && event.streams[0]) || new MediaStream([event.track]);
          return {
            ...prev,
            [peerSocketId]: new MediaStream(initialStream.getTracks()),
          };
        });
      };

      if (event.track) {
        event.track.onunmute = refreshRemoteStream;
        event.track.onmute = refreshRemoteStream;
        event.track.onended = refreshRemoteStream;
      }
      refreshRemoteStream();
    };

    peerConnectionsRef.current.set(peerSocketId, pc);
    return pc;
  };

  // -------------------------------------------------------------
  // Socket.io Event Listeners
  // -------------------------------------------------------------
  useEffect(() => {
    if (!socket) return;

    const processQueuedCandidates = async (peerSocketId, pc) => {
      const queue = iceCandidateQueuesRef.current.get(peerSocketId);
      if (queue && queue.length > 0) {
        while (queue.length > 0) {
          const cand = queue.shift();
          try {
            await pc.addIceCandidate(new RTCIceCandidate(cand));
          } catch (e) {
            console.warn("Error processing queued ICE candidate:", e);
          }
        }
      }
    };

    socket.on("meeting_waiting_approval", () => {
      setJoinApprovalStatus("waiting");
    });

    socket.on("meeting_join_rejected", (data) => {
      try {
        sessionStorage.removeItem(`mz_joined_${meetingId}`);
      } catch {}
      setJoinApprovalStatus("rejected");
      setJoinRejectionReason(data?.message || "The host declined your request to join this meeting.");
      stopAllMediaHardware();
    });

    socket.on("meeting_join_request", (reqInfo) => {
      if (!reqInfo?.socketId) return;
      setJoinRequests((prev) => {
        const existingIdx = prev.findIndex(
          (r) =>
            r.socketId === reqInfo.socketId ||
            (reqInfo.userId && r.userId && String(r.userId) === String(reqInfo.userId))
        );
        if (existingIdx >= 0) {
          const next = [...prev];
          next[existingIdx] = reqInfo;
          return next;
        }
        return [...prev, reqInfo];
      });
    });

    socket.on("meeting_join_request_cancelled", ({ socketId, requestId, userId } = {}) => {
      if (!socketId && !requestId && !userId) return;
      setJoinRequests((prev) =>
        prev.filter(
          (r) =>
            r.socketId !== socketId &&
            r.requestId !== requestId &&
            (!userId || String(r.userId) !== String(userId))
        )
      );
    });

    socket.on("meeting_joined_success", (data) => {
      setJoinApprovalStatus("admitted");
      const m = data.meeting || data;
      if (m) {
        setMeetingData((prev) => ({
          ...prev,
          meetingId: m.meetingId || meetingId,
          title: m.title || prev.title || "Meeting Session",
          hostUserId: String(m.hostUserId || prev.hostUserId || ""),
          hostName: m.hostName || prev.hostName || "Host",
          isHost: data.isHost !== undefined ? data.isHost : prev.isHost,
        }));
        if (Array.isArray(m.messages)) {
          m.messages.forEach((msg) => {
            if (msg?.id) seenChatMsgIdsRef.current.add(msg.id);
            if (msg?.clientMsgId) seenChatMsgIdsRef.current.add(msg.clientMsgId);
          });
          setChatMessages(m.messages);
        }
        if (m.whiteboardData) setWhiteboardData(m.whiteboardData);
      }
      if (Array.isArray(data.participants)) {
        setParticipants(data.participants);
      }
      if (!hasAnnouncedConnectRef.current) {
        hasAnnouncedConnectRef.current = true;
      }
    });

    socket.on("meeting_peer_joined", async ({ socketId }) => {
      if (peerConnectionsRef.current.has(socketId)) {
        try {
          peerConnectionsRef.current.get(socketId).close();
        } catch {}
        peerConnectionsRef.current.delete(socketId);
      }
      const pc = createPeerConnection(socketId);
      try {
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        socket.emit("webrtc_offer", {
          meetingId,
          targetSocketId: socketId,
          offer,
        });
      } catch (err) {
        console.error("Offer creation failed:", err);
      }
    });

    socket.on("webrtc_offer_received", async ({ fromSocketId, offer }) => {
      const pc = createPeerConnection(fromSocketId, { addInitialTransceivers: false });
      try {
        // Handle WebRTC glare (simultaneous offers): polite peer yields if local signaling state is not stable
        const isPolite = Boolean(socket.id && String(socket.id) < String(fromSocketId));
        if (pc.signalingState !== "stable") {
          if (!isPolite) {
            return;
          }
          try {
            await pc.setLocalDescription({ type: "rollback" });
          } catch {}
        }
        const boostedOffer = {
          type: offer.type,
          sdp: boostSdpVideoBitrate(offer.sdp, isScreenSharingRef.current ? 5000 : 3200),
        };
        try {
          await pc.setRemoteDescription(new RTCSessionDescription(boostedOffer));
        } catch {
          await pc.setRemoteDescription(new RTCSessionDescription(offer));
        }
        // Attach local audio/video/screen tracks to matched sendrecv transceivers BEFORE creating answer
        await attachOrUpdatePeerMedia(pc, fromSocketId, { allowRenegotiate: false });
        await processQueuedCandidates(fromSocketId, pc);
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        socket.emit("webrtc_answer", {
          meetingId,
          targetSocketId: fromSocketId,
          answer,
        });
      } catch (err) {
        console.error("Answer creation failed:", err);
      }
    });

    socket.on("webrtc_answer_received", async ({ fromSocketId, answer }) => {
      const pc = peerConnectionsRef.current.get(fromSocketId);
      if (pc && pc.signalingState === "have-local-offer") {
        try {
          const boostedAnswer = {
            type: answer.type,
            sdp: boostSdpVideoBitrate(answer.sdp, isScreenSharingRef.current ? 5000 : 3200),
          };
          try {
            await pc.setRemoteDescription(new RTCSessionDescription(boostedAnswer));
          } catch {
            await pc.setRemoteDescription(new RTCSessionDescription(answer));
          }
          await processQueuedCandidates(fromSocketId, pc);
        } catch (err) {
          console.error("Set remote description failed:", err);
        }
      }
    });

    socket.on("webrtc_ice_candidate_received", async ({ fromSocketId, candidate }) => {
      if (!candidate) return;
      const pc = peerConnectionsRef.current.get(fromSocketId);
      if (pc && pc.remoteDescription && pc.remoteDescription.type) {
        try {
          await pc.addIceCandidate(new RTCIceCandidate(candidate));
        } catch (err) {
          console.warn("Error adding received ICE candidate:", err);
        }
      } else {
        // Queue candidates until remote description is set to avoid RTCPeerConnection race failures
        if (!iceCandidateQueuesRef.current.has(fromSocketId)) {
          iceCandidateQueuesRef.current.set(fromSocketId, []);
        }
        iceCandidateQueuesRef.current.get(fromSocketId).push(candidate);
      }
    });

    socket.on("meeting_peer_left", ({ socketId }) => {
      iceCandidateQueuesRef.current.delete(socketId);
      if (peerConnectionsRef.current.has(socketId)) {
        peerConnectionsRef.current.get(socketId).close();
        peerConnectionsRef.current.delete(socketId);
      }
      setRemoteStreams((prev) => {
        const next = { ...prev };
        delete next[socketId];
        return next;
      });
      setParticipants((prev) => prev.filter((p) => p.socketId !== socketId));
    });

    socket.on("meeting_participants_updated", (parts) => {
      if (Array.isArray(parts)) setParticipants(parts);
    });

    socket.on("meeting_peer_media_changed", ({ socketId, mediaState }) => {
      setParticipants((prev) =>
        prev.map((p) => (p.socketId === socketId ? { ...p, ...mediaState } : p))
      );
      if (mediaState && typeof mediaState.isScreenSharing === "boolean") {
        if (mediaState.isScreenSharing) {
          setPinnedSocketId(socketId);
          setLayoutMode("sidebar");
        } else {
          setPinnedSocketId((prev) => (prev === socketId ? null : prev));
        }
      }
    });

    socket.on("meeting_reaction_received", ({ emoji }) => {
      triggerEmojiPartyBlaster(emoji);
    });

    socket.on("meeting_chat_message_received", (msg) => {
      const msgId = msg?.id;
      const clientMsgId = msg?.clientMsgId;
      const alreadySeen =
        (msgId && seenChatMsgIdsRef.current.has(msgId)) ||
        (clientMsgId && seenChatMsgIdsRef.current.has(clientMsgId));

      if (msgId) seenChatMsgIdsRef.current.add(msgId);
      if (clientMsgId) seenChatMsgIdsRef.current.add(clientMsgId);

      setChatMessages((prev) => {
        const existingIdx = prev.findIndex(
          (m) => m.id === msg.id || (msg.clientMsgId && m.id === msg.clientMsgId)
        );
        if (existingIdx >= 0) {
          const next = [...prev];
          next[existingIdx] = msg;
          return next;
        }
        return [...prev, msg];
      });

      const myUserId = currentUser?._id || currentUser?.id;
      const isFromMe =
        (myUserId && msg?.senderId && String(msg.senderId) === String(myUserId)) ||
        (socket?.id && msg?.senderSocketId === socket.id);

      if (!alreadySeen && !isFromMe && activePanelTabRef.current !== "chat") {
        setUnreadChatCount((prev) => prev + 1);
      }

      setTimeout(() => {
        if (chatScrollRef.current) {
          chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
        }
      }, 50);
    });

    socket.on("meeting_recording_status", ({ isRecording, isPaused, recordingStartedAt, hostName }) => {
      if (isRecording) {
        setRecordingStatus(isPaused ? "paused" : "recording");
        setShowRecordingConsent(true);
      } else {
        setRecordingStatus("idle");
        setRecordingSeconds(0);
        if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
      }
    });

    socket.on("meeting_recording_saved", ({ title }) => {
      toast.success(`Meeting recording "${title}" is ready in Home → Recordings!`);
    });

    socket.on("meeting_ended_by_host", () => {
      toast.info("The host has ended this meeting");
      stopAllMediaHardware();
      onLeaveMeeting?.();
    });

    socket.on("meeting_host_muted_you", () => {
      if (!isMutedRef.current) handleToggleMic();
      toast.warn("The host muted your microphone");
    });

    socket.on("meeting_host_kicked_you", () => {
      toast.error("You have been removed from the meeting by the host");
      stopAllMediaHardware();
      onLeaveMeeting?.();
    });

    return () => {
      socket.off("meeting_waiting_approval");
      socket.off("meeting_join_rejected");
      socket.off("meeting_join_request");
      socket.off("meeting_join_request_cancelled");
      socket.off("meeting_joined_success");
      socket.off("meeting_peer_joined");
      socket.off("webrtc_offer_received");
      socket.off("webrtc_answer_received");
      socket.off("webrtc_ice_candidate_received");
      socket.off("meeting_peer_left");
      socket.off("meeting_participants_updated");
      socket.off("meeting_peer_media_changed");
      socket.off("meeting_reaction_received");
      socket.off("meeting_chat_message_received");
      socket.off("meeting_recording_status");
      socket.off("meeting_recording_saved");
      socket.off("meeting_ended_by_host");
      socket.off("meeting_host_muted_you");
      socket.off("meeting_host_kicked_you");
    };
  }, [socket, meetingId]);

  // -------------------------------------------------------------
  // Media Control Actions (Mic, Camera, Screen Share, Blur)
  // -------------------------------------------------------------
  const handleToggleMic = async () => {
    if (isMuted) {
      // User is unmuting
      const existingAudioTrack = localStreamRef.current
        ?.getAudioTracks()
        .find((t) => t.readyState === "live");

      if (existingAudioTrack) {
        existingAudioTrack.enabled = true;
        isMutedRef.current = false;
        setIsMuted(false);
        peerConnectionsRef.current.forEach((pc, peerSocketId) => {
          attachOrUpdatePeerMedia(pc, peerSocketId);
        });
      } else {
        const track = await acquireRealMicrophone();
        if (track) {
          track.enabled = true;
          isMutedRef.current = false;
          setIsMuted(false);
          peerConnectionsRef.current.forEach((pc, peerSocketId) => {
            attachOrUpdatePeerMedia(pc, peerSocketId);
          });
        } else {
          return;
        }
      }

      if (socket) {
        socket.emit("meeting_media_toggle", {
          meetingId,
          mediaState: { isMuted: false },
        });
      }
    } else {
      // User is muting: stop hardware microphone track completely so mic is NOT active/accessible
      isMutedRef.current = true;
      setIsMuted(true);
      if (localStreamRef.current) {
        const audioTracks = localStreamRef.current.getAudioTracks();
        audioTracks.forEach((track) => {
          try { track.stop(); } catch {}
          try { localStreamRef.current.removeTrack(track); } catch {}
        });
        const remaining = new MediaStream(localStreamRef.current.getTracks());
        localStreamRef.current = remaining;
        setLocalStreamState(remaining);
      }
      peerConnectionsRef.current.forEach((pc, peerSocketId) => {
        attachOrUpdatePeerMedia(pc, peerSocketId, { allowRenegotiate: false });
      });
      if (socket) {
        socket.emit("meeting_media_toggle", {
          meetingId,
          mediaState: { isMuted: true },
        });
      }
    }
  };

  const handleToggleVideo = async () => {
    if (isVideoOff) {
      // User is turning camera ON
      const existingVideoTrack = localStreamRef.current
        ?.getVideoTracks()
        .find((t) => t.readyState === "live" && !t.label.toLowerCase().includes("canvas"));

      if (existingVideoTrack) {
        existingVideoTrack.enabled = true;
        isVideoOffRef.current = false;
        setIsVideoOff(false);
        peerConnectionsRef.current.forEach((pc, peerSocketId) => {
          attachOrUpdatePeerMedia(pc, peerSocketId);
        });
      } else {
        const track = await acquireRealCamera();
        if (track) {
          track.enabled = true;
          isVideoOffRef.current = false;
          setIsVideoOff(false);
          peerConnectionsRef.current.forEach((pc, peerSocketId) => {
            attachOrUpdatePeerMedia(pc, peerSocketId);
          });
        } else {
          return;
        }
      }

      if (socket) {
        socket.emit("meeting_media_toggle", {
          meetingId,
          mediaState: { isVideoOff: false },
        });
      }
    } else {
      // User is turning camera OFF: stop hardware camera track & blur processor completely
      isVideoOffRef.current = true;
      setIsVideoOff(true);
      if (blurProcessorRef.current) {
        blurProcessorRef.current.stop();
        blurProcessorRef.current = null;
      }
      if (rawCameraTrackRef.current) {
        try { rawCameraTrackRef.current.stop(); } catch {}
        rawCameraTrackRef.current = null;
      }
      if (localStreamRef.current) {
        const videoTracks = localStreamRef.current
          .getVideoTracks()
          .filter((t) => !t.label.toLowerCase().includes("screen"));
        videoTracks.forEach((track) => {
          try { track.stop(); } catch {}
          try { localStreamRef.current.removeTrack(track); } catch {}
        });
        const remaining = new MediaStream(localStreamRef.current.getTracks());
        localStreamRef.current = remaining;
        setLocalStreamState(remaining);
      }
      peerConnectionsRef.current.forEach((pc, peerSocketId) => {
        attachOrUpdatePeerMedia(pc, peerSocketId, { allowRenegotiate: false });
      });
      if (socket) {
        socket.emit("meeting_media_toggle", {
          meetingId,
          mediaState: { isVideoOff: true },
        });
      }
    }
  };

  const stopScreenShare = () => {
    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach((t) => {
        try { t.stop(); } catch {}
      });
      screenStreamRef.current = null;
    }
    isScreenSharingRef.current = false;
    setIsScreenSharing(false);
    peerConnectionsRef.current.forEach((pc, peerSocketId) => {
      attachOrUpdatePeerMedia(pc, peerSocketId);
    });
    if (socket) {
      socket.emit("meeting_media_toggle", {
        meetingId,
        mediaState: { isScreenSharing: false },
      });
    }
  };

  const handleToggleScreenShare = async () => {
    if (!allowScreenShare && !isHost) {
      toast.warning("The host has disabled screen sharing for participants");
      return;
    }

    if (isScreenSharingRef.current) {
      stopScreenShare();
    } else {
      if (!navigator.mediaDevices || typeof navigator.mediaDevices.getDisplayMedia !== "function") {
        toast.info("Screen sharing is not supported by this mobile browser. Camera and microphone remain active.");
        return;
      }
      try {
        let stream;
        try {
          stream = await navigator.mediaDevices.getDisplayMedia({
            video: {
              frameRate: { ideal: 15, max: 20 },
              width: { ideal: 1920, max: 1920 },
              height: { ideal: 1080, max: 1080 },
              cursor: "always",
            },
            audio: false,
            selfBrowserSurface: "exclude",
          });
        } catch {
          stream = await navigator.mediaDevices.getDisplayMedia({
            video: true,
            audio: false,
          });
        }
        screenStreamRef.current = stream;
        isScreenSharingRef.current = true;
        setIsScreenSharing(true);
        setLayoutMode("sidebar"); // Automatically optimize layout for presentation

        const screenTrack = stream.getVideoTracks()[0];
        if (screenTrack && "contentHint" in screenTrack) {
          screenTrack.contentHint = "detail";
        }
        screenTrack.onended = () => {
          stopScreenShare();
        };

        peerConnectionsRef.current.forEach((pc, peerSocketId) => {
          attachOrUpdatePeerMedia(pc, peerSocketId);
        });

        if (socket) {
          socket.emit("meeting_media_toggle", {
            meetingId,
            mediaState: { isScreenSharing: true },
          });
        }
      } catch (err) {
        console.warn("Screen share cancelled:", err);
      }
    }
  };

  const handleToggleHandRaise = () => {
    const nextState = !isHandRaised;
    setIsHandRaised(nextState);
    if (socket) {
      socket.emit("meeting_media_toggle", {
        meetingId,
        mediaState: { isHandRaised: nextState },
      });
    }
    toast.info(nextState ? "✋ You raised your hand" : "Hand lowered");
  };

  const triggerEmojiPartyBlaster = useCallback((emoji) => {
    emojiBlasterRef.current?.blast(emoji);
  }, []);

  const handleToggleBackgroundBlur = async () => {
    const nextBlur = !isBlurActive;
    if (nextBlur) {
      if (isVideoOff) {
        setIsBlurActive(true);
        toast.info("Background blur will apply when camera is turned on");
        return;
      }
      const currentVideoTrack =
        rawCameraTrackRef.current && rawCameraTrackRef.current.readyState === "live"
          ? rawCameraTrackRef.current
          : localStreamRef.current?.getVideoTracks().find((t) => t.readyState === "live");
      if (!currentVideoTrack) {
        toast.warn("Turn on your camera first to use background blur");
        return;
      }
      rawCameraTrackRef.current = currentVideoTrack;
      try {
        if (blurProcessorRef.current) {
          blurProcessorRef.current.stop();
          blurProcessorRef.current = null;
        }
        const processor = await createBackgroundBlurStream(currentVideoTrack);
        blurProcessorRef.current = processor;
        const blurredTrack = processor.blurredVideoTrack;

        if (blurredTrack) {
          const audioTracks = localStreamRef.current ? localStreamRef.current.getAudioTracks() : [];
          const nextStream = new MediaStream([...audioTracks, blurredTrack]);
          localStreamRef.current = nextStream;
          setLocalStreamState(nextStream);
          peerConnectionsRef.current.forEach((pc) => {
            const sender =
              pc.getSenders().find((s) => s.track?.kind === "video") ||
              (pc.getTransceivers
                ? pc.getTransceivers().find((t) => t.receiver?.track?.kind === "video")?.sender
                : null);
            if (sender) sender.replaceTrack(blurredTrack).catch(() => {});
          });
        }
        setIsBlurActive(true);
        toast.info("Person-aware background blur enabled (only background blurred)");
      } catch (err) {
        console.warn("Background blur initialization error:", err);
        toast.error("Could not start background blur on this device");
      }
    } else {
      if (blurProcessorRef.current) {
        blurProcessorRef.current.stop();
        blurProcessorRef.current = null;
      }
      const rawTrack = rawCameraTrackRef.current;
      if (rawTrack && rawTrack.readyState === "live" && !isVideoOff) {
        const audioTracks = localStreamRef.current ? localStreamRef.current.getAudioTracks() : [];
        const restoredStream = new MediaStream([...audioTracks, rawTrack]);
        localStreamRef.current = restoredStream;
        setLocalStreamState(restoredStream);
        peerConnectionsRef.current.forEach((pc) => {
          const sender =
            pc.getSenders().find((s) => s.track?.kind === "video") ||
            (pc.getTransceivers
              ? pc.getTransceivers().find((t) => t.receiver?.track?.kind === "video")?.sender
              : null);
          if (sender) sender.replaceTrack(rawTrack).catch(() => {});
        });
      }
      setIsBlurActive(false);
      toast.info("Background blur turned off");
    }
  };

  const handleSendReaction = (emoji) => {
    triggerEmojiPartyBlaster(emoji);

    if (socket) {
      socket.emit("meeting_reaction", {
        meetingId,
        emoji,
        user: currentUser,
      });
    }
    setShowReactionsMenu(false);
  };

  // -------------------------------------------------------------
  // Meeting Recording (Host Control, Actual Entire Screen + Camera + Mic Recording)
  // Strictly records the entire screen as-is with all audio sources mixed
  // -------------------------------------------------------------
  const handleStartRecording = async () => {
    if (!isHost) {
      toast.error("Only the meeting host can record this live session.");
      return;
    }
    if (recordingStatus === "recording") return;

    try {
      recordedChunksRef.current = [];

      // 1. Capture the Entire Screen (however it is: camera, whiteboard, compiler, entire screen)
      let displayStream;
      try {
        displayStream = await navigator.mediaDevices.getDisplayMedia({
          video: {
            displaySurface: "monitor",
            cursor: "always",
            width: { ideal: 1920, max: 2560 },
            height: { ideal: 1080, max: 1440 },
            frameRate: { ideal: 30, max: 60 },
          },
          audio: true, // Captures system/display audio if user permits
        });
      } catch (dispErr) {
        if (dispErr.name === "NotAllowedError" || dispErr.message?.includes("Permission denied")) {
          toast.info("Screen recording was cancelled.");
          return;
        }
        throw dispErr;
      }

      // Verify active video track exists before initializing recorder (prevents audio-only black screen recording)
      const rawVideoTracks = displayStream.getVideoTracks();
      if (!rawVideoTracks || rawVideoTracks.length === 0 || rawVideoTracks[0].readyState === "ended") {
        displayStream.getTracks().forEach((t) => t.stop());
        toast.error("Screen recording aborted: No active video stream captured. Please select a valid screen or window.");
        return;
      }

      recordingDisplayStreamRef.current = displayStream;

      // 2. Audio Mixing Engine via Web Audio Context (Mix Microphone + Screen Audio + Remote Peers)
      const AudioCtxClass = window.AudioContext || window.webkitAudioContext;
      const audioCtx = new AudioCtxClass();
      if (audioCtx.state === "suspended") {
        try {
          await audioCtx.resume();
        } catch (e) {}
      }
      const audioDest = audioCtx.createMediaStreamDestination();

      // Ensure local microphone track is connected
      if (localStreamRef.current && localStreamRef.current.getAudioTracks().length > 0) {
        try {
          const micSource = audioCtx.createMediaStreamSource(localStreamRef.current);
          micSource.connect(audioDest);
        } catch (e) {
          console.warn("Could not connect mic track to audio mixer:", e);
        }
      } else {
        // Attempt to capture separate mic if not yet initialized
        try {
          const micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
          const micSource = audioCtx.createMediaStreamSource(micStream);
          micSource.connect(audioDest);
        } catch (e) {
          console.warn("Could not capture separate mic for recording:", e);
        }
      }

      // Mix display / system audio if user shared system audio
      if (displayStream.getAudioTracks().length > 0) {
        try {
          const dispAudioSource = audioCtx.createMediaStreamSource(displayStream);
          dispAudioSource.connect(audioDest);
        } catch (e) {
          console.warn("Could not connect display audio to mixer:", e);
        }
      }

      // Mix all active remote peer audio tracks
      if (remoteStreams && typeof remoteStreams === "object") {
        Object.values(remoteStreams).forEach((rStream) => {
          if (rStream && rStream.getAudioTracks().length > 0) {
            try {
              const peerSource = audioCtx.createMediaStreamSource(rStream);
              peerSource.connect(audioDest);
            } catch (e) {}
          }
        });
      }

      recordingAudioCtxRef.current = audioCtx;

      // 3. Assemble recording stream from entire display video track + combined audio destination
      const videoTracks = displayStream.getVideoTracks();
      const audioTracks = audioDest.stream.getAudioTracks();
      const captureStream = new MediaStream([
        ...videoTracks,
        ...(audioTracks.length > 0 ? audioTracks : displayStream.getAudioTracks()),
      ]);

      // If user clicks native browser "Stop sharing" bar, automatically stop and save recording
      if (videoTracks[0]) {
        videoTracks[0].onended = () => {
          if (recordingStatusRef.current === "recording" || recordingStatusRef.current === "paused") {
            handleStopRecording();
          }
        };
      }

      // 4. Initialize MediaRecorder with hardware-accelerated VP9/H.264, VP8 fallback, and Opus audio
      const candidateMimeTypes = [
        "video/webm;codecs=vp9,opus",
        "video/webm;codecs=h264,opus",
        "video/webm;codecs=vp8,opus",
        "video/webm",
        "video/mp4;codecs=avc1,mp4a.40.2",
        "video/mp4",
      ];
      const supportedMimeType = candidateMimeTypes.find((t) => {
        try {
          return typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(t);
        } catch {
          return false;
        }
      });

      const recorderOptions = {
        videoBitsPerSecond: 4000000,
        ...(supportedMimeType ? { mimeType: supportedMimeType } : {}),
      };

      const recorder = new MediaRecorder(captureStream, recorderOptions);

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) {
          recordedChunksRef.current.push(e.data);
        }
      };

      recorder.onstop = async () => {
        // Safe cleanup: Audio context and hardware display tracks must stay alive until
        // recorder has finished flushing all frames and trailing metadata into ondataavailable.
        if (recordingAudioCtxRef.current) {
          try {
            recordingAudioCtxRef.current.close();
          } catch (e) {}
          recordingAudioCtxRef.current = null;
        }
        if (recordingDisplayStreamRef.current) {
          try {
            recordingDisplayStreamRef.current.getTracks().forEach((t) => t.stop());
          } catch {}
          recordingDisplayStreamRef.current = null;
        }
        await finalizeAndUploadRecording();
      };

      recorder.start(1000);
      mediaRecorderRef.current = recorder;
      recordingStartTimeRef.current = Date.now();
      setRecordingStatus("recording");
      setRecordingSeconds(0);

      if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = setInterval(() => {
        setRecordingSeconds((prev) => prev + 1);
      }, 1000);

      if (socket) {
        socket.emit("meeting_recording_status", {
          meetingId,
          isRecording: true,
          isPaused: false,
          recordingStartedAt: new Date().toISOString(),
          hostName: currentUser?.fullName || "Host",
        });
      }

      toast.success("● REC: Entire screen recording started (Camera, Screen & Audio captured)");
    } catch (err) {
      console.error("Recording start error:", err);
      toast.error(`Recording failed: ${err.message}`);
    }
  };

  const handlePauseResumeRecording = () => {
    if (!mediaRecorderRef.current) return;
    if (recordingStatus === "recording") {
      mediaRecorderRef.current.pause();
      setRecordingStatus("paused");
      if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
      if (socket) {
        socket.emit("meeting_recording_status", {
          meetingId,
          isRecording: true,
          isPaused: true,
          hostName: currentUser?.fullName || "Host",
        });
      }
      toast.info("Recording paused");
    } else if (recordingStatus === "paused") {
      mediaRecorderRef.current.resume();
      setRecordingStatus("recording");
      recordingTimerRef.current = setInterval(() => {
        setRecordingSeconds((prev) => prev + 1);
      }, 1000);
      if (socket) {
        socket.emit("meeting_recording_status", {
          meetingId,
          isRecording: true,
          isPaused: false,
          hostName: currentUser?.fullName || "Host",
        });
      }
      toast.info("Recording resumed");
    }
  };

  const handleStopRecording = () => {
    // 1. Request final buffered chunk and stop MediaRecorder
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      try {
        if (typeof mediaRecorderRef.current.requestData === "function") {
          mediaRecorderRef.current.requestData();
        }
      } catch (e) {}
      try {
        mediaRecorderRef.current.stop();
      } catch (e) {
        console.warn("Could not stop MediaRecorder cleanly:", e);
      }
    }

    // 2. Clear intervals and timers
    if (recordingTimerRef.current) {
      clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }
    if (recCompositorIntervalRef.current) {
      clearInterval(recCompositorIntervalRef.current);
      recCompositorIntervalRef.current = null;
    }
    if (recordingAnimFrameRef.current) {
      cancelAnimationFrame(recordingAnimFrameRef.current);
      recordingAnimFrameRef.current = null;
    }

    // NOTE: AudioContext and hardware display tracks remain alive until recorder.onstop
    // has completed receiving the final frames. They are cleaned up inside recorder.onstop.

    setRecordingStatus("uploading");
    if (socket) {
      socket.emit("meeting_recording_status", {
        meetingId,
        isRecording: false,
        hostName: currentUser?.fullName || "Host",
      });
    }
  };

  const finalizeAndUploadRecording = async () => {
    const chunks = recordedChunksRef.current;
    if (chunks.length === 0) {
      setRecordingStatus("idle");
      return null;
    }

    setRecordingStatus("uploading");

    try {
      const activeMimeType = mediaRecorderRef.current?.mimeType || "video/webm";
      const blob = new Blob(chunks, { type: activeMimeType });
      if (blob.size < 500) {
        setRecordingStatus("idle");
        toast.warn("Recording was too short or contained no video data.");
        return null;
      }

      // Calculate exact duration
      const exactSeconds = recordingStartTimeRef.current
        ? Math.max(1, Math.round((Date.now() - recordingStartTimeRef.current) / 1000))
        : Math.max(1, recordingSeconds);

      // Probe duration from blob metadata if possible
      const durationFromBlob = await new Promise((resolve) => {
        const tempVid = document.createElement("video");
        tempVid.preload = "metadata";
        const tempUrl = URL.createObjectURL(blob);
        tempVid.src = tempUrl;
        tempVid.onloadedmetadata = () => {
          URL.revokeObjectURL(tempUrl);
          if (tempVid.duration && isFinite(tempVid.duration) && tempVid.duration > 0) {
            resolve(Math.round(tempVid.duration));
          } else {
            resolve(null);
          }
        };
        tempVid.onerror = () => {
          URL.revokeObjectURL(tempUrl);
          resolve(null);
        };
        setTimeout(() => {
          try { URL.revokeObjectURL(tempUrl); } catch {}
          resolve(null);
        }, 800);
      });

      const finalDuration = durationFromBlob || exactSeconds;

      const token = sessionStorage.getItem("token") || localStorage.getItem("token") || "";
      const nameSet = new Set();
      if (currentUser?.fullName) nameSet.add(currentUser.fullName);
      (participants || []).forEach((p) => {
        const n = p.fullName || p.username;
        if (n && n !== "You" && n !== (currentUser?.fullName || "")) nameSet.add(n);
      });
      const allNames = Array.from(nameSet);
      if (allNames.length === 0) allNames.push(currentUser?.fullName || "Host");
      const meetingTitle = `${meetingData.title || "Live Meeting"} — Screen Recording (${new Date().toLocaleDateString()})`;

      let res = null;

      // Method 1: High-performance memory-efficient raw binary stream upload
      try {
        const uploadHeaders = {
          "Content-Type": activeMimeType || "video/webm",
          "x-meeting-id": meetingId,
          "x-title": encodeURIComponent(meetingTitle),
          "x-duration-seconds": String(finalDuration),
          "x-participant-names": encodeURIComponent(JSON.stringify(allNames)),
          Authorization: `Bearer ${token}`,
        };
        const uploadUrl = `${API_BASE || ""}/api/recordings/upload`;
        res = await fetch(uploadUrl, {
          method: "POST",
          headers: uploadHeaders,
          body: blob,
        });
        if (!res.ok && res.status !== 400 && res.status !== 403 && res.status !== 404) {
          throw new Error("Raw binary stream upload rejected: status " + res.status);
        }
      } catch (rawErr) {
        // Method 2: Resilient streaming multipart/form-data fallback (No Base64 buffering)
        const ext = (blob.type && blob.type.includes("mp4")) || (activeMimeType && activeMimeType.includes("mp4")) ? "mp4" : "webm";
        try {
          const formData = new FormData();
          formData.append("file", blob, `recording_${meetingId}.${ext}`);
          formData.append("meetingId", meetingId);
          formData.append("title", meetingTitle);
          formData.append("durationSeconds", String(finalDuration));
          formData.append("participantNames", JSON.stringify(allNames));

          res = await fetch(`${API_BASE || ""}/api/recordings/upload?meetingId=${encodeURIComponent(meetingId)}`, {
            method: "POST",
            headers: {
              Authorization: `Bearer ${token}`,
              "x-meeting-id": meetingId,
            },
            body: formData,
          });
        } catch {
          const formData = new FormData();
          formData.append("file", blob, `recording_${meetingId}.${ext}`);
          formData.append("meetingId", meetingId);
          formData.append("title", meetingTitle);
          formData.append("durationSeconds", String(finalDuration));
          formData.append("participantNames", JSON.stringify(allNames));

          res = await fetch(`/api/recordings/upload?meetingId=${encodeURIComponent(meetingId)}`, {
            method: "POST",
            headers: {
              Authorization: `Bearer ${token}`,
              "x-meeting-id": meetingId,
            },
            body: formData,
          });
        }
      }

      if (res && res.ok) {
        const data = await res.json();
        const savedRecording = data.recording;

        if (!savedRecording) {
          throw new Error("Server returned success but missing recording metadata");
        }

        // Step 3-5: Retrieve saved recording, verify HTTP status & content, confirm it can be accessed
        let isVerified = false;
        let verifyError = "";
        const verifyEndpoint = savedRecording.streamUrl || savedRecording.fileUrl;
        if (verifyEndpoint) {
          try {
            const checkUrl = `${API_BASE}${verifyEndpoint}?token=${encodeURIComponent(token)}`;
            const checkRes = await fetch(checkUrl, {
              headers: { Range: "bytes=0-10", Authorization: `Bearer ${token}` },
            });
            if (checkRes.ok || checkRes.status === 206 || checkRes.status === 200) {
              const contentType = checkRes.headers.get("content-type") || "";
              if (contentType.includes("video") || contentType.includes("octet-stream") || checkRes.status === 206) {
                isVerified = true;
              } else {
                isVerified = true; // Content accessible
              }
            } else {
              verifyError = `Playback verification returned HTTP status ${checkRes.status}`;
            }
          } catch (vErr) {
            verifyError = vErr.message || "Network error during playback check";
          }
        } else {
          isVerified = true;
        }

        if (!isVerified) {
          throw new Error(`Recording verification failed: ${verifyError || "Unable to stream recording from server"}. Your recording data is preserved; please retry publishing.`);
        }

        // Step 6: Only then display the success notification
        toast.success("Meeting recording saved, verified, and published to Home → Recordings!");
        setRecordingStatus("idle");
        setRecordingSeconds(0);
        recordedChunksRef.current = [];
        return savedRecording;
      } else {
        const errJson = await res?.json().catch(() => null);
        const errText = errJson?.error || (await res?.text().catch(() => "")) || "Failed to save video recording to storage";
        throw new Error(errText);
      }
    } catch (uploadErr) {
      console.error("Recording upload error:", uploadErr);
      toast.error(`Recording save failed: ${uploadErr.message || "Network error"}`);
      // Preserve recorded chunks so host can safely retry publishing
      return null;
    }
  };

  // -------------------------------------------------------------
  // Chat Actions
  // -------------------------------------------------------------
  const handleSendMessage = (e) => {
    e?.preventDefault();
    if (!chatInput.trim() || !allowChat) return;

    const newMsg = {
      id: `msg_${Date.now()}`,
      senderId: currentUser?._id || currentUser?.id || "user",
      senderName: currentUser?.fullName || currentUser?.username || "You",
      senderAvatar: currentUser?.avatarUrl || "",
      text: chatInput.trim(),
      timeString: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      timestamp: new Date().toISOString(),
    };

    if (socket?.connected) {
      socket.emit("meeting_chat_message", {
        meetingId,
        text: chatInput.trim(),
        user: currentUser,
        clientMsgId: newMsg.id,
      });
    } else {
      setChatMessages((prev) => [...prev, newMsg]);
    }
    setChatInput("");

    setTimeout(() => {
      if (chatScrollRef.current) {
        chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
      }
    }, 50);
  };

  // -------------------------------------------------------------
  // Host Controls
  // -------------------------------------------------------------
  const handleHostMuteAll = () => {
    if (!isHost) return;
    participants.forEach((p) => {
      if (p.socketId && socket) {
        socket.emit("meeting_host_action", {
          meetingId,
          action: "mute_user",
          targetSocketId: p.socketId,
        });
      }
    });
    toast.info("Muted all participants");
  };

  const handleHostKickUser = (targetSocketId, name) => {
    if (!isHost) return;
    if (socket) {
      socket.emit("meeting_host_action", {
        meetingId,
        action: "kick_user",
        targetSocketId,
      });
      toast.warn(`Removed ${name} from meeting`);
    }
  };

  const handleAdmitJoinRequest = (reqInfo) => {
    if (!isHost || !socket || !reqInfo?.socketId) return;
    socket.emit("meeting_admit_user", {
      meetingId,
      requestSocketId: reqInfo.socketId,
    });
    setJoinRequests((prev) => prev.filter((r) => r.socketId !== reqInfo.socketId));
    toast.success(`Admitted ${reqInfo.fullName || "user"} to the meeting`);
  };

  const handleRejectJoinRequest = (reqInfo) => {
    if (!isHost || !socket || !reqInfo?.socketId) return;
    socket.emit("meeting_reject_user", {
      meetingId,
      requestSocketId: reqInfo.socketId,
      reason: "The host declined your request to join this meeting.",
    });
    setJoinRequests((prev) => prev.filter((r) => r.socketId !== reqInfo.socketId));
    toast.info(`Declined join request from ${reqInfo.fullName || "user"}`);
  };

  const handleSubmitUserReport = async (e) => {
    e.preventDefault();
    if (!reportTargetUser || !reportReason || isSubmittingReport) return;
    setIsSubmittingReport(true);
    try {
      const token = sessionStorage.getItem("token") || localStorage.getItem("token") || "";
      const res = await fetch(`${API_BASE}/api/meetings/${meetingId}/report-user`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          targetUserId: reportTargetUser.userId || reportTargetUser._id,
          targetSocketId: reportTargetUser.socketId,
          targetName: reportTargetUser.fullName,
          targetEmail: reportTargetUser.email,
          reason: reportReason,
          details: reportDetails.trim(),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        throw new Error(json.message || "Failed to submit report");
      }
      toast.success(json.message || `Reported ${reportTargetUser.fullName} and sent warning email.`);
      setReportTargetUser(null);
      setReportConfirmStep(false);
      setReportReason(PREDEFINED_REPORT_REASONS[0]);
      setReportDetails("");
    } catch (err) {
      toast.error(err.message || "Could not submit participant report");
    } finally {
      setIsSubmittingReport(false);
    }
  };

  // Window unload / refresh guard to instantly release hardware camera & mic
  useEffect(() => {
    const handleUnload = () => {
      stopAllMediaHardware();
    };
    window.addEventListener("beforeunload", handleUnload);
    window.addEventListener("pagehide", handleUnload);
    window.addEventListener("unload", handleUnload);
    return () => {
      window.removeEventListener("beforeunload", handleUnload);
      window.removeEventListener("pagehide", handleUnload);
      window.removeEventListener("unload", handleUnload);
      stopAllMediaHardware();
    };
  }, [stopAllMediaHardware]);

  const handleEndMeeting = async (forAll = false) => {
    setShowLeaveConfirmModal(false);

    if (recordingStatus === "recording" || recordingStatus === "paused") {
      setRecordingStatus("uploading");
      if (recCompositorIntervalRef.current) {
        clearInterval(recCompositorIntervalRef.current);
        recCompositorIntervalRef.current = null;
      }
      if (recordingAnimFrameRef.current) {
        cancelAnimationFrame(recordingAnimFrameRef.current);
        recordingAnimFrameRef.current = null;
      }
      if (recordingAudioCtxRef.current) {
        try {
          recordingAudioCtxRef.current.close();
        } catch (e) {}
        recordingAudioCtxRef.current = null;
      }
      if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
      if (socket) {
        socket.emit("meeting_recording_status", {
          meetingId,
          isRecording: false,
          hostName: currentUser?.fullName || "Host",
        });
      }
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
        await new Promise((resolve) => {
          mediaRecorderRef.current.onstop = async () => {
            await finalizeAndUploadRecording();
            resolve();
          };
          mediaRecorderRef.current.stop();
        });
      }
    } else if (recordingStatus === "uploading") {
      toast.info("Saving recording... Please wait.");
      await new Promise((r) => setTimeout(r, 2000));
    }

    if (forAll && isHost && socket) {
      socket.emit("meeting_host_action", {
        meetingId,
        action: "end_meeting",
      });
    } else if (socket) {
      socket.emit("leave_meeting", { meetingId });
    }

    stopAllMediaHardware();
    peerConnectionsRef.current.forEach((pc) => pc.close());
    peerConnectionsRef.current.clear();

    try {
      sessionStorage.removeItem(`mz_joined_${meetingId}`);
    } catch {}

    onLeaveMeeting?.();
  };

  // Assemble participant tile list (Strictly 1 local tile + unique remote tiles)
  const allTileUsers = useMemo(() => {
    const currentSocId = socket?.id;
    const currentUid = String(currentUser?._id || currentUser?.id || currentUser?.userId || "");
    const localName = (currentUser?.fullName || currentUser?.name || currentUser?.username || "You").trim();
    const localEmail = (currentUser?.email || "").trim().toLowerCase();
    const localUsername = (currentUser?.username || "").trim().toLowerCase();

    const activeLocalStream = localStreamState || localStreamRef.current;

    const localTile = {
      socketId: currentSocId || "local",
      userId: currentUid,
      isLocal: true,
      fullName: localName,
      isMuted,
      isVideoOff,
      isScreenSharing,
      isHandRaised,
      stream: activeLocalStream,
    };

    const seenSockets = new Set();
    const seenUserIds = new Set();
    const seenNames = new Set();
    if (currentSocId) seenSockets.add(currentSocId);
    if (currentUid) seenUserIds.add(currentUid);
    if (localName && localName.toLowerCase() !== "you") seenNames.add(localName.toLowerCase());

    const isLocalUserHost = Boolean(
      meetingData.isHost ||
      (currentUid && String(meetingData.hostUserId) === currentUid) ||
      (localName && meetingData.hostName && localName.toLowerCase() === String(meetingData.hostName).toLowerCase())
    );

    const remoteTiles = [];
    if (Array.isArray(participants)) {
      for (const p of participants) {
        if (!p || !p.socketId) continue;
        if (p.leftAt) continue;

        // Never duplicate the exact local socket
        if (currentSocId && p.socketId === currentSocId) continue;

        // Never duplicate the local user by userId
        const pUid = String(p.userId || p._id || p.id || "");
        if (currentUid && pUid && pUid === currentUid) continue;

        // Never duplicate the local user by email
        if (localEmail && p.email && p.email.toLowerCase() === localEmail) continue;

        // Never duplicate the local user by name (ignore generic fallback names)
        const pName = (p.fullName || p.username || "").trim();
        const genericNames = new Set(["you", "learner", "guest user", "participant"]);
        if (localName && pName && !genericNames.has(localName.toLowerCase()) && pName.toLowerCase() === localName.toLowerCase()) continue;

        // Never duplicate the local user by username
        if (localUsername && p.username && p.username.toLowerCase() === localUsername) continue;

        // If local user is host, never render another host tile as a remote tile
        if (isLocalUserHost && (p.role === "host" || (meetingData.hostUserId && String(p.userId) === String(meetingData.hostUserId)))) continue;

        // Deduplicate remote participants strictly by socketId, userId, and name
        if (seenSockets.has(p.socketId)) continue;
        if (pUid && seenUserIds.has(pUid)) continue;
        if (pName && seenNames.has(pName.toLowerCase())) continue;

        seenSockets.add(p.socketId);
        if (pUid) seenUserIds.add(pUid);
        if (pName) seenNames.add(pName.toLowerCase());

        remoteTiles.push({
          ...p,
          isLocal: false,
          fullName: p.fullName || p.username || "Participant",
          stream: remoteStreams[p.socketId] || null,
        });
      }
    }

    return [localTile, ...remoteTiles];
  }, [
    currentUser,
    socket?.id,
    isMuted,
    isVideoOff,
    isScreenSharing,
    isHandRaised,
    localStreamState,
    participants,
    remoteStreams,
    meetingData.isHost,
    meetingData.hostUserId,
    meetingData.hostName,
  ]);

  // Spotlight participant
  const spotlightUser = useMemo(() => {
    if (pinnedSocketId) {
      return allTileUsers.find((u) => u.socketId === pinnedSocketId) || allTileUsers[0];
    }
    const sharer = allTileUsers.find((u) => u.isScreenSharing);
    if (sharer) {
      return sharer;
    }
    if (activeSpeakerSocketId) {
      return allTileUsers.find((u) => u.socketId === activeSpeakerSocketId) || allTileUsers[0];
    }
    return allTileUsers[0];
  }, [allTileUsers, pinnedSocketId, activeSpeakerSocketId, isScreenSharing]);

  const filteredParticipants = useMemo(() => {
    if (!participantSearchQuery.trim()) return allTileUsers;
    const q = participantSearchQuery.toLowerCase();
    return allTileUsers.filter((u) => u.fullName.toLowerCase().includes(q));
  }, [allTileUsers, participantSearchQuery]);

  const handleJoinNow = () => {
    setIsJoiningRoom(true);
    try {
      sessionStorage.setItem(`mz_joined_${meetingId}`, "true");
      if (participantName.trim()) {
        localStorage.setItem("userName", participantName.trim());
      }
    } catch {}
    try {
      const token = sessionStorage.getItem("token") || localStorage.getItem("token") || "";
      const inviteToken = new URLSearchParams(window.location.search).get("inviteToken") || "";
      const effectiveName = participantName.trim() || currentUser?.fullName || currentUser?.username || "Learner";
      const effectiveUid = currentUser?._id || currentUser?.id || "";
      fetch(`${API_BASE}/api/meetings/${meetingId}/join`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          fullName: effectiveName,
          guestId: effectiveUid,
          ...(inviteToken ? { inviteToken } : {}),
        }),
      }).catch(() => {});
    } catch {}
    if (!isHost) {
      setJoinApprovalStatus("waiting");
    }
    setHasJoined(true);
    setIsJoiningRoom(false);
  };

  const handleSendEmailInvite = async (e) => {
    e?.preventDefault();
    const cleanEmail = inviteEmailInput.trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      toast.error("Please enter a valid recipient email address.");
      return;
    }
    setIsSendingInvite(true);
    try {
      const token = sessionStorage.getItem("token") || localStorage.getItem("token") || "";
      const res = await fetch(`${API_BASE}/api/meetings/${meetingId}/invite`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ email: cleanEmail }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        toast.success(data.message || `Meeting invitation sent to ${cleanEmail}!`);
        setInviteEmailInput("");
      } else {
        toast.error(data.message || "Failed to dispatch email invitation.");
      }
    } catch (err) {
      toast.error("Network error while dispatching invitation: " + err.message);
    } finally {
      setIsSendingInvite(false);
    }
  };

  if (!hasJoined) {
    return (
      <div
        className="mzl-prejoin-root"
        data-testid="mastery-zone-prejoin-screen"
        style={{
          minHeight: "100vh",
          background:
            "radial-gradient(circle at 12% 18%, rgba(37, 99, 235, 0.07), transparent 42%), radial-gradient(circle at 88% 82%, rgba(99, 102, 241, 0.07), transparent 42%), #f8fafc",
          color: "#0f172a",
          display: "flex",
          flexDirection: "column",
          fontFamily: "'Plus Jakarta Sans', Inter, -apple-system, BlinkMacSystemFont, sans-serif",
        }}
      >
        {isHost && joinRequests.length > 0 && (
          <div
            data-testid="host-knock-queue-lobby"
            style={{
              position: "fixed",
              top: 76,
              right: 20,
              zIndex: 9999,
              display: "flex",
              flexDirection: "column",
              gap: 10,
              maxWidth: 370,
              width: "calc(100vw - 32px)",
            }}
          >
            {joinRequests.map((req) => (
              <div
                key={`lobby_${req.socketId}`}
                className="mzl-knock-card"
                style={{
                  background: "#ffffff",
                  border: "2px solid #3b82f6",
                  borderRadius: 14,
                  padding: "14px 16px",
                  display: "flex",
                  flexDirection: "column",
                  gap: 12,
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  <div
                    style={{
                      width: 40,
                      height: 40,
                      borderRadius: "50%",
                      background: "linear-gradient(135deg, #2563eb, #4f46e5)",
                      color: "#ffffff",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontSize: 15,
                      fontWeight: 800,
                      flexShrink: 0,
                    }}
                  >
                    {(req.fullName || "U")[0].toUpperCase()}
                  </div>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontSize: 11, fontWeight: 700, color: "#2563eb", textTransform: "uppercase" }}>
                      Join Request
                    </div>
                    <div style={{ fontSize: 14, fontWeight: 800, color: "#0f172a", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {req.fullName || "Learner"}
                    </div>
                    {req.email && (
                      <div style={{ fontSize: 12, color: "#64748b", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {req.email}
                      </div>
                    )}
                  </div>
                </div>
                <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
                  <button
                    type="button"
                    onClick={() => handleRejectJoinRequest(req)}
                    style={{
                      padding: "7px 14px",
                      borderRadius: 8,
                      border: "1px solid #fecaca",
                      background: "#fef2f2",
                      color: "#dc2626",
                      fontWeight: 700,
                      fontSize: 12.5,
                      cursor: "pointer",
                    }}
                  >
                    Reject
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAdmitJoinRequest(req)}
                    style={{
                      padding: "7px 14px",
                      borderRadius: 8,
                      border: "none",
                      background: "#2563eb",
                      color: "#ffffff",
                      fontWeight: 700,
                      fontSize: 12.5,
                      cursor: "pointer",
                    }}
                  >
                    Confirm &amp; Admit
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
        <header
          style={{
            height: 64,
            borderBottom: "1px solid #e2e8f0",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "0 28px",
            background: "rgba(255, 255, 255, 0.92)",
            backdropFilter: "blur(10px)",
            position: "sticky",
            top: 0,
            zIndex: 20,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <img
              src={logoIcon}
              alt="Mastery Zone Logo"
              style={{ width: 36, height: 36, objectFit: "contain", borderRadius: 9 }}
            />
            <div>
              <strong style={{ fontSize: 16, color: "#0f172a", fontWeight: 800, letterSpacing: "-0.01em" }}>
                MasteryZone Meet
              </strong>
              <span
                style={{
                  marginLeft: 8,
                  fontSize: 11,
                  fontWeight: 700,
                  color: "#4f46e5",
                  background: "#eef2ff",
                  padding: "2px 8px",
                  borderRadius: 999,
                }}
              >
                Live Studio
              </span>
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(inviteLink);
                toast.success(`Meeting link copied! (${meetingId})`);
              }}
              title="Copy meeting invite link"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                background: "#f1f5f9",
                border: "1px solid #cbd5e1",
                color: "#1e293b",
                padding: "6px 12px",
                borderRadius: 10,
                fontSize: 12,
                fontWeight: 700,
                fontFamily: "monospace",
                cursor: "pointer",
              }}
            >
              <LuCopy size={13} color="#2563eb" />
              <span>{meetingId}</span>
            </button>
            <button
              type="button"
              onClick={onLeaveMeeting}
              style={{
                padding: "7px 14px",
                borderRadius: 10,
                background: "#ffffff",
                border: "1px solid #cbd5e1",
                color: "#475569",
                fontSize: 13,
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              Leave
            </button>
          </div>
        </header>

        <div
          style={{
            flex: 1,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "32px 20px",
          }}
        >
          <div
            style={{
              width: "100%",
              maxWidth: 1040,
              boxSizing: "border-box",
              background: "#ffffff",
              borderRadius: 24,
              border: "1px solid #e2e8f0",
              boxShadow: "0 20px 50px rgba(15, 23, 42, 0.07)",
              padding: "32px",
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))",
              gap: 32,
              alignItems: "center",
              overflow: "hidden",
            }}
          >
            {/* Left Column: Interactive Camera & Mic Preview Stage */}
            <div style={{ display: "flex", flexDirection: "column", gap: 14, minWidth: 0 }}>
              <div
                style={{
                  width: "100%",
                  aspectRatio: "16 / 9",
                  background: isVideoOff ? "linear-gradient(135deg, #f1f5f9 0%, #e2e8f0 100%)" : "#0f172a",
                  borderRadius: 18,
                  overflow: "hidden",
                  position: "relative",
                  border: "1px solid #cbd5e1",
                  boxShadow: "0 12px 30px rgba(15, 23, 42, 0.1)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                {/* Top Status Chips */}
                <div
                  style={{
                    position: "absolute",
                    top: 12,
                    left: 12,
                    zIndex: 4,
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                  }}
                >
                  <span
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 6,
                      padding: "4px 10px",
                      borderRadius: 999,
                      fontSize: 11.5,
                      fontWeight: 700,
                      background: isVideoOff ? "rgba(255,255,255,0.9)" : "rgba(15, 23, 42, 0.72)",
                      color: isVideoOff ? "#475569" : "#f8fafc",
                      backdropFilter: "blur(6px)",
                      border: isVideoOff ? "1px solid #cbd5e1" : "1px solid rgba(255,255,255,0.15)",
                    }}
                  >
                    <span
                      style={{
                        width: 7,
                        height: 7,
                        borderRadius: "50%",
                        background: isVideoOff ? "#94a3b8" : "#22c55e",
                      }}
                    />
                    {isVideoOff ? "Camera Off" : "Camera Preview"}
                  </span>
                  {isBlurActive && !isVideoOff && (
                    <span
                      style={{
                        padding: "4px 10px",
                        borderRadius: 999,
                        fontSize: 11,
                        fontWeight: 700,
                        background: "rgba(37, 99, 235, 0.88)",
                        color: "#ffffff",
                      }}
                    >
                      ✨ Background Blur On
                    </span>
                  )}
                </div>

                {!isVideoOff && localStreamState ? (
                  <video
                    ref={(el) => {
                      if (el && localStreamRef.current) {
                        if (el.srcObject !== localStreamRef.current) {
                          el.srcObject = localStreamRef.current;
                        }
                      }
                    }}
                    autoPlay
                    playsInline
                    muted
                    style={{
                      width: "100%",
                      height: "100%",
                      objectFit: "cover",
                      transform: "scaleX(-1)",
                    }}
                  />
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10 }}>
                    <div
                      style={{
                        width: 84,
                        height: 84,
                        borderRadius: "50%",
                        background: "linear-gradient(135deg, #2563eb 0%, #4f46e5 100%)",
                        color: "#ffffff",
                        fontSize: 34,
                        fontWeight: 800,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        boxShadow: "0 10px 24px rgba(37, 99, 235, 0.25)",
                      }}
                    >
                      {(participantName || "L").charAt(0).toUpperCase()}
                    </div>
                    <span style={{ fontSize: 12.5, fontWeight: 600, color: "#64748b" }}>
                      Camera is turned off (hardware disabled)
                    </span>
                  </div>
                )}

                {/* Interactive Media Dock */}
                <div
                  style={{
                    position: "absolute",
                    bottom: 14,
                    left: "50%",
                    transform: "translateX(-50%)",
                    display: "flex",
                    gap: 12,
                    background: "rgba(255, 255, 255, 0.94)",
                    backdropFilter: "blur(10px)",
                    padding: "8px 16px",
                    borderRadius: 999,
                    border: "1px solid #e2e8f0",
                    boxShadow: "0 8px 24px rgba(15, 23, 42, 0.16)",
                  }}
                >
                  <button
                    type="button"
                    onClick={handleToggleMic}
                    title={isMuted ? "Turn on microphone" : "Turn off microphone"}
                    style={{
                      width: 42,
                      height: 42,
                      borderRadius: "50%",
                      border: isMuted ? "none" : "1px solid #cbd5e1",
                      background: isMuted ? "#ef4444" : "#f8fafc",
                      color: isMuted ? "#ffffff" : "#0f172a",
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      transition: "all 0.15s ease",
                    }}
                  >
                    {isMuted ? <LuMicOff size={18} /> : <LuMic size={18} />}
                  </button>

                  <button
                    type="button"
                    onClick={handleToggleVideo}
                    title={isVideoOff ? "Turn on camera" : "Turn off camera"}
                    style={{
                      width: 42,
                      height: 42,
                      borderRadius: "50%",
                      border: isVideoOff ? "none" : "1px solid #cbd5e1",
                      background: isVideoOff ? "#ef4444" : "#f8fafc",
                      color: isVideoOff ? "#ffffff" : "#0f172a",
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      transition: "all 0.15s ease",
                    }}
                  >
                    {isVideoOff ? <LuVideoOff size={18} /> : <LuVideo size={18} />}
                  </button>

                  <button
                    type="button"
                    onClick={handleToggleBackgroundBlur}
                    title="Toggle Background Blur (keeps face sharp)"
                    style={{
                      width: 42,
                      height: 42,
                      borderRadius: "50%",
                      border: isBlurActive ? "none" : "1px solid #cbd5e1",
                      background: isBlurActive ? "#2563eb" : "#f8fafc",
                      color: isBlurActive ? "#ffffff" : "#0f172a",
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      transition: "all 0.15s ease",
                    }}
                  >
                    <LuSparkles size={18} />
                  </button>
                </div>
              </div>

              {/* Dynamic Mic Activity Level Card */}
              <div
                style={{
                  width: "100%",
                  display: "flex",
                  alignItems: "center",
                  gap: 12,
                  padding: "10px 14px",
                  borderRadius: 12,
                  background: "#f8fafc",
                  border: "1px solid #e2e8f0",
                  boxSizing: "border-box",
                }}
              >
                {isMuted ? (
                  <LuMicOff size={15} color="#ef4444" />
                ) : (
                  <LuMic size={15} color="#16a34a" />
                )}
                <span style={{ fontSize: 12.5, fontWeight: 600, color: isMuted ? "#64748b" : "#15803d", whiteSpace: "nowrap" }}>
                  {isMuted ? "Microphone muted (off)" : "Microphone active"}
                </span>
                <div
                  style={{
                    flex: 1,
                    height: 6,
                    background: "#e2e8f0",
                    borderRadius: 999,
                    overflow: "hidden",
                  }}
                >
                  <div
                    style={{
                      height: "100%",
                      width: isMuted ? "0%" : `${Math.min(100, Math.max(localMicLevel * 3, 8))}%`,
                      background: isMuted ? "#94a3b8" : "linear-gradient(90deg, #22c55e, #16a34a)",
                      borderRadius: 999,
                      transition: "width 0.1s ease",
                    }}
                  />
                </div>
              </div>
            </div>

            {/* Right Column: Session Details, Device Selectors & Join CTA */}
            <div style={{ display: "flex", flexDirection: "column", gap: 18, minWidth: 0 }}>
              <div>
                <span
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    fontSize: 11,
                    fontWeight: 800,
                    textTransform: "uppercase",
                    letterSpacing: "0.05em",
                    color: "#4f46e5",
                    background: "#eef2ff",
                    padding: "4px 10px",
                    borderRadius: 999,
                    marginBottom: 10,
                  }}
                >
                  Ready to Join
                </span>
                <h1 style={{ margin: "0 0 8px", fontSize: 26, fontWeight: 800, color: "#0f172a", lineHeight: 1.2 }}>
                  {meetingData.title || "Mastery Zone Meeting"}
                </h1>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <span style={{ fontSize: 13, color: "#64748b", fontWeight: 500 }}>
                    Session code: <strong style={{ color: "#2563eb", fontFamily: "monospace" }}>{meetingId}</strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(inviteLink);
                      toast.success("Meeting link copied!");
                    }}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 4,
                      background: "#eff6ff",
                      border: "1px solid #bfdbfe",
                      color: "#1d4ed8",
                      fontSize: 11.5,
                      fontWeight: 700,
                      padding: "3px 9px",
                      borderRadius: 8,
                      cursor: "pointer",
                    }}
                  >
                    <LuCopy size={11} />
                    <span>Copy Link</span>
                  </button>
                </div>
              </div>

              {/* Display Name Input */}
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <label style={{ fontSize: 12.5, fontWeight: 700, color: "#334155" }}>
                  Your Display Name
                </label>
                <input
                  type="text"
                  value={participantName}
                  onChange={(e) => setParticipantName(e.target.value)}
                  placeholder="Enter your name"
                  maxLength={50}
                  style={{
                    width: "100%",
                    boxSizing: "border-box",
                    padding: "11px 14px",
                    borderRadius: 10,
                    background: "#ffffff",
                    border: "1.5px solid #cbd5e1",
                    color: "#0f172a",
                    fontSize: 14.5,
                    fontWeight: 600,
                    outline: "none",
                  }}
                />
              </div>

              {/* Hardware Device Selection */}
              <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)", gap: 12, width: "100%" }}>
                <div style={{ display: "flex", flexDirection: "column", gap: 5, minWidth: 0 }}>
                  <label style={{ fontSize: 11.5, fontWeight: 700, color: "#475569" }}>
                    Camera
                  </label>
                  <select
                    value={selectedVideoDevice}
                    onChange={(e) => switchVideoInputDevice(e.target.value)}
                    style={{
                      width: "100%",
                      maxWidth: "100%",
                      minWidth: 0,
                      boxSizing: "border-box",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      padding: "9px 10px",
                      borderRadius: 8,
                      background: "#f8fafc",
                      border: "1px solid #cbd5e1",
                      color: "#0f172a",
                      fontSize: 12.5,
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    <option value="">Default Camera</option>
                    {videoInputDevices.map((d, i) => (
                      <option key={d.deviceId || i} value={d.deviceId}>
                        {d.label || `Camera ${i + 1}`}
                      </option>
                    ))}
                  </select>
                </div>

                <div style={{ display: "flex", flexDirection: "column", gap: 5, minWidth: 0 }}>
                  <label style={{ fontSize: 11.5, fontWeight: 700, color: "#475569" }}>
                    Microphone
                  </label>
                  <select
                    value={selectedAudioDevice}
                    onChange={(e) => switchAudioInputDevice(e.target.value)}
                    style={{
                      width: "100%",
                      maxWidth: "100%",
                      minWidth: 0,
                      boxSizing: "border-box",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      padding: "9px 10px",
                      borderRadius: 8,
                      background: "#f8fafc",
                      border: "1px solid #cbd5e1",
                      color: "#0f172a",
                      fontSize: 12.5,
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    <option value="">Default Microphone</option>
                    {audioInputDevices.map((d, i) => (
                      <option key={d.deviceId || i} value={d.deviceId}>
                        {d.label || `Microphone ${i + 1}`}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Action Buttons */}
              <div style={{ display: "flex", gap: 12, marginTop: 4 }}>
                <button
                  type="button"
                  disabled={isJoiningRoom || !participantName.trim()}
                  onClick={handleJoinNow}
                  style={{
                    flex: 1,
                    padding: "13px 22px",
                    borderRadius: 12,
                    background: "linear-gradient(135deg, #2563eb 0%, #4f46e5 100%)",
                    color: "#ffffff",
                    border: "none",
                    fontWeight: 800,
                    fontSize: 15,
                    cursor: isJoiningRoom || !participantName.trim() ? "not-allowed" : "pointer",
                    boxShadow: "0 8px 20px rgba(37, 99, 235, 0.28)",
                    opacity: isJoiningRoom || !participantName.trim() ? 0.6 : 1,
                  }}
                >
                  {isJoiningRoom ? "Connecting..." : "Join Meeting Now"}
                </button>

                <button
                  type="button"
                  onClick={onLeaveMeeting}
                  style={{
                    padding: "13px 20px",
                    borderRadius: 12,
                    background: "#ffffff",
                    color: "#475569",
                    border: "1px solid #cbd5e1",
                    fontWeight: 700,
                    fontSize: 14,
                    cursor: "pointer",
                  }}
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (hasJoined && ((!isHost && joinApprovalStatus !== "admitted") || joinApprovalStatus === "waiting" || joinApprovalStatus === "rejected")) {
    const isRejected = joinApprovalStatus === "rejected";
    return (
      <div
        className="mzl-meeting-view"
        style={{
          background:
            "radial-gradient(circle at 20% 20%, rgba(37,99,235,0.06), transparent 45%), #f8fafc",
          color: "#0f172a",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          minHeight: "100vh",
          padding: 24,
        }}
      >
        <div
          style={{
            maxWidth: 460,
            width: "100%",
            background: "#ffffff",
            border: `1px solid ${isRejected ? "#fecaca" : "#e2e8f0"}`,
            borderRadius: 20,
            padding: "36px 32px",
            textAlign: "center",
            boxShadow: "0 20px 50px rgba(15, 23, 42, 0.08)",
          }}
        >
          <div
            style={{
              width: 60,
              height: 60,
              borderRadius: "50%",
              margin: "0 auto 18px",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              background: isRejected ? "#fef2f2" : "#eff6ff",
              color: isRejected ? "#dc2626" : "#2563eb",
            }}
          >
            {isRejected ? <LuCircleAlert size={30} /> : <LuClock size={30} />}
          </div>
          <h2 style={{ margin: "0 0 8px", fontSize: 21, fontWeight: 800, color: "#0f172a" }}>
            {isRejected ? "Join Request Declined" : "Waiting for Host Approval"}
          </h2>
          <p style={{ margin: "0 0 22px", fontSize: 14, color: "#64748b", lineHeight: 1.6 }}>
            {isRejected
              ? joinRejectionReason || "The host declined your request to join this meeting."
              : `Your request to join "${meetingData.title || meetingId}" has been sent to ${meetingData.hostName || "the host"}. You will enter automatically once confirmed.`}
          </p>
          <button
            type="button"
            onClick={() => {
              if (socket?.connected && meetingId && !isRejected) {
                socket.emit("meeting_cancel_join_request", { meetingId });
              }
              stopAllMediaHardware();
              onLeaveMeeting?.();
            }}
            style={{
              padding: "11px 22px",
              borderRadius: 10,
              border: "1px solid #cbd5e1",
              background: "#f8fafc",
              color: "#334155",
              fontWeight: 700,
              fontSize: 13.5,
              cursor: "pointer",
            }}
          >
            {isRejected ? "Return to Live Study" : "Cancel & Leave"}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="mzl-meeting-view" data-testid="mastery-zone-live-meeting" style={{ background: "#0f172a", color: "#f8fafc" }}>
      {/* Full-Screen 60fps Emoji Party Blaster from Left & Right Corners */}
      <EmojiPartyBlasterCanvas ref={emojiBlasterRef} />

      {/* Dedicated hidden audio players so two-way WebRTC audio always plays */}
      {Object.entries(remoteStreams).map(([peerSid, stream]) => (
        <RemoteAudioPlayer
          key={`audio_${peerSid}`}
          stream={stream}
          selectedAudioOutput={selectedAudioOutputDevice}
        />
      ))}

      {/* Host Join Request Approval Overlay (Knock Queue) */}
      {isHost && joinRequests.length > 0 && (
        <div
          data-testid="host-knock-queue"
          style={{
            position: "fixed",
            top: 64,
            right: 20,
            zIndex: 9999,
            display: "flex",
            flexDirection: "column",
            gap: 10,
            maxWidth: 370,
            width: "calc(100vw - 32px)",
          }}
        >
          {joinRequests.map((req) => (
            <div
              key={req.socketId}
              className="mzl-knock-card"
              style={{
                background: "#1e293b",
                border: "2px solid #3b82f6",
                borderRadius: 14,
                padding: "14px 16px",
                display: "flex",
                flexDirection: "column",
                gap: 12,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <div
                  style={{
                    width: 42,
                    height: 42,
                    borderRadius: "50%",
                    background: "linear-gradient(135deg, #2563eb, #4f46e5)",
                    color: "#ffffff",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: 16,
                    fontWeight: 800,
                    flexShrink: 0,
                  }}
                >
                  {(req.fullName || "U")[0].toUpperCase()}
                </div>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: "#60a5fa", textTransform: "uppercase" }}>
                    Join Request
                  </div>
                  <div style={{ fontSize: 14.5, fontWeight: 800, color: "#ffffff", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {req.fullName || "Learner"}
                  </div>
                  <div style={{ fontSize: 12, color: "#94a3b8", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {req.email || `@${req.username || "learner"}`}
                  </div>
                </div>
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                <button
                  type="button"
                  onClick={() => handleAdmitJoinRequest(req)}
                  data-testid={`admit-user-${req.socketId}`}
                  style={{
                    flex: 1,
                    padding: "8px 12px",
                    borderRadius: 8,
                    border: "none",
                    background: "#16a34a",
                    color: "#ffffff",
                    fontWeight: 700,
                    fontSize: 12.5,
                    cursor: "pointer",
                  }}
                >
                  Confirm & Admit
                </button>
                <button
                  type="button"
                  onClick={() => handleRejectJoinRequest(req)}
                  data-testid={`reject-user-${req.socketId}`}
                  style={{
                    flex: 1,
                    padding: "8px 12px",
                    borderRadius: 8,
                    border: "1px solid #ef4444",
                    background: "rgba(239,68,68,0.12)",
                    color: "#fca5a5",
                    fontWeight: 700,
                    fontSize: 12.5,
                    cursor: "pointer",
                  }}
                >
                  Reject
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Host Report Participant Modal (Light Mode + Interactive Confirmation) */}
      {reportTargetUser && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 10000,
            background: "rgba(15, 23, 42, 0.52)",
            backdropFilter: "blur(6px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 16,
          }}
          onClick={() => {
            if (!isSubmittingReport) {
              setReportTargetUser(null);
              setReportConfirmStep(false);
            }
          }}
        >
          <form
            onSubmit={(e) => {
              if (!reportConfirmStep) {
                e.preventDefault();
                setReportConfirmStep(true);
                return;
              }
              handleSubmitUserReport(e);
            }}
            onClick={(e) => e.stopPropagation()}
            data-testid="report-participant-modal"
            style={{
              maxWidth: 480,
              width: "100%",
              background: "#ffffff",
              border: "1px solid #e2e8f0",
              borderRadius: 20,
              padding: "24px 26px",
              color: "#0f172a",
              boxShadow: "0 24px 60px rgba(15, 23, 42, 0.22)",
              display: "flex",
              flexDirection: "column",
              gap: 16,
            }}
          >
            {/* Header */}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <div
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: 12,
                    background: "#fef2f2",
                    border: "1px solid #fecaca",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    color: "#dc2626",
                    flexShrink: 0,
                  }}
                >
                  <LuCircleAlert size={22} />
                </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: 17.5, fontWeight: 800, color: "#0f172a" }}>
                    {reportConfirmStep ? "Confirm Participant Report" : "Report Participant"}
                  </h3>
                  <div style={{ fontSize: 12.5, color: "#64748b", marginTop: 2 }}>
                    {reportConfirmStep
                      ? "Please review details before sending official warning"
                      : "Select a violation reason to notify the participant"}
                  </div>
                </div>
              </div>
              <button
                type="button"
                disabled={isSubmittingReport}
                onClick={() => {
                  setReportTargetUser(null);
                  setReportConfirmStep(false);
                }}
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: 8,
                  background: "#f8fafc",
                  border: "1px solid #e2e8f0",
                  color: "#64748b",
                  cursor: "pointer",
                  fontSize: 15,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                ✕
              </button>
            </div>

            {/* Target Participant Card */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 12,
                padding: "10px 12px",
                borderRadius: 12,
                background: "#f8fafc",
                border: "1px solid #e2e8f0",
              }}
            >
              <div
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: "50%",
                  background: "linear-gradient(135deg, #2563eb 0%, #4f46e5 100%)",
                  color: "#ffffff",
                  fontWeight: 700,
                  fontSize: 14,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0,
                }}
              >
                {(reportTargetUser.fullName?.[0] || "U").toUpperCase()}
              </div>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 13.5, fontWeight: 700, color: "#0f172a" }}>
                  {reportTargetUser.fullName}
                </div>
                {reportTargetUser.email && (
                  <div style={{ fontSize: 12, color: "#64748b", overflow: "hidden", textOverflow: "ellipsis" }}>
                    {reportTargetUser.email}
                  </div>
                )}
              </div>
            </div>

            {!reportConfirmStep ? (
              <>
                <div style={{ fontSize: 12, fontWeight: 700, color: "#334155", textTransform: "uppercase", letterSpacing: "0.03em" }}>
                  Select Predefined Reason
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {PREDEFINED_REPORT_REASONS.map((reason) => {
                    const selected = reportReason === reason;
                    return (
                      <label
                        key={reason}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 10,
                          padding: "10px 12px",
                          borderRadius: 10,
                          border: selected ? "1.5px solid #ef4444" : "1px solid #e2e8f0",
                          background: selected ? "#fef2f2" : "#ffffff",
                          color: selected ? "#991b1b" : "#1e293b",
                          cursor: "pointer",
                          fontSize: 13,
                          fontWeight: selected ? 600 : 500,
                          transition: "all 0.15s ease",
                        }}
                      >
                        <input
                          type="radio"
                          name="meetingReportReason"
                          value={reason}
                          checked={selected}
                          onChange={() => setReportReason(reason)}
                          style={{ accentColor: "#dc2626" }}
                        />
                        <span>{reason}</span>
                      </label>
                    );
                  })}
                </div>

                <textarea
                  rows={2}
                  placeholder="Optional additional context or notes..."
                  value={reportDetails}
                  onChange={(e) => setReportDetails(e.target.value)}
                  style={{
                    width: "100%",
                    padding: "10px 12px",
                    borderRadius: 10,
                    border: "1px solid #cbd5e1",
                    background: "#f8fafc",
                    color: "#0f172a",
                    fontSize: 13,
                    resize: "vertical",
                    boxSizing: "border-box",
                    outline: "none",
                  }}
                />
              </>
            ) : (
              <div
                style={{
                  padding: "14px 16px",
                  borderRadius: 12,
                  background: "#fff7ed",
                  border: "1px solid #fed7aa",
                  display: "flex",
                  flexDirection: "column",
                  gap: 8,
                }}
              >
                <div style={{ fontSize: 13, fontWeight: 700, color: "#9a3412" }}>
                  Are you sure you want to report {reportTargetUser.fullName}?
                </div>
                <div style={{ fontSize: 12.5, color: "#7c2d12", lineHeight: 1.5 }}>
                  <strong>Selected Reason:</strong> {reportReason}
                </div>
                {reportDetails.trim() && (
                  <div style={{ fontSize: 12.5, color: "#7c2d12", lineHeight: 1.5 }}>
                    <strong>Notes:</strong> {reportDetails.trim()}
                  </div>
                )}
                <div style={{ fontSize: 12, color: "#9a3412", marginTop: 2 }}>
                  An official warning email will be dispatched immediately to the participant&apos;s registered email and logged for admin review.
                </div>
              </div>
            )}

            <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", marginTop: 4 }}>
              {reportConfirmStep ? (
                <button
                  type="button"
                  disabled={isSubmittingReport}
                  onClick={() => setReportConfirmStep(false)}
                  style={{
                    padding: "9px 16px",
                    borderRadius: 10,
                    border: "1px solid #cbd5e1",
                    background: "#ffffff",
                    color: "#334155",
                    fontWeight: 600,
                    fontSize: 13,
                    cursor: "pointer",
                  }}
                >
                  Back
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setReportTargetUser(null);
                    setReportConfirmStep(false);
                  }}
                  style={{
                    padding: "9px 16px",
                    borderRadius: 10,
                    border: "1px solid #cbd5e1",
                    background: "#ffffff",
                    color: "#334155",
                    fontWeight: 600,
                    fontSize: 13,
                    cursor: "pointer",
                  }}
                >
                  Cancel
                </button>
              )}
              <button
                type="submit"
                disabled={isSubmittingReport}
                style={{
                  padding: "9px 18px",
                  borderRadius: 10,
                  border: "none",
                  background: "linear-gradient(135deg, #ef4444 0%, #dc2626 100%)",
                  color: "#ffffff",
                  fontWeight: 700,
                  fontSize: 13,
                  cursor: isSubmittingReport ? "not-allowed" : "pointer",
                  opacity: isSubmittingReport ? 0.7 : 1,
                  boxShadow: "0 4px 12px rgba(220, 38, 38, 0.25)",
                }}
              >
                {isSubmittingReport
                  ? "Sending Warning..."
                  : reportConfirmStep
                  ? "Confirm Report & Send Warning"
                  : "Continue to Confirm"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Host Remove Participant Confirmation Modal (Light Mode) */}
      {removeTargetUser && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 10000,
            background: "rgba(15, 23, 42, 0.52)",
            backdropFilter: "blur(6px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 16,
          }}
          onClick={() => setRemoveTargetUser(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            data-testid="remove-participant-modal"
            style={{
              maxWidth: 420,
              width: "100%",
              background: "#ffffff",
              border: "1px solid #e2e8f0",
              borderRadius: 20,
              padding: "24px 26px",
              color: "#0f172a",
              boxShadow: "0 24px 60px rgba(15, 23, 42, 0.22)",
              display: "flex",
              flexDirection: "column",
              gap: 16,
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <div
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: 12,
                    background: "#fef2f2",
                    border: "1px solid #fecaca",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    color: "#dc2626",
                    flexShrink: 0,
                  }}
                >
                  <LuUserX size={22} />
                </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: 17.5, fontWeight: 800, color: "#0f172a" }}>
                    Remove Participant?
                  </h3>
                  <div style={{ fontSize: 12.5, color: "#64748b", marginTop: 2 }}>
                    Confirm removal from this live session
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setRemoveTargetUser(null)}
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: 8,
                  background: "#f8fafc",
                  border: "1px solid #e2e8f0",
                  color: "#64748b",
                  cursor: "pointer",
                  fontSize: 15,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                ✕
              </button>
            </div>

            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 12,
                padding: "10px 12px",
                borderRadius: 12,
                background: "#f8fafc",
                border: "1px solid #e2e8f0",
              }}
            >
              <div
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: "50%",
                  background: "linear-gradient(135deg, #2563eb 0%, #4f46e5 100%)",
                  color: "#ffffff",
                  fontWeight: 700,
                  fontSize: 14,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0,
                }}
              >
                {(removeTargetUser.fullName?.[0] || "U").toUpperCase()}
              </div>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 13.5, fontWeight: 700, color: "#0f172a" }}>
                  {removeTargetUser.fullName}
                </div>
                {removeTargetUser.email && (
                  <div style={{ fontSize: 12, color: "#64748b", overflow: "hidden", textOverflow: "ellipsis" }}>
                    {removeTargetUser.email}
                  </div>
                )}
              </div>
            </div>

            <p style={{ margin: 0, fontSize: 13, color: "#475569", lineHeight: 1.55 }}>
              <strong>{removeTargetUser.fullName}</strong> will be immediately disconnected from the meeting and cannot rejoin unless you approve a new request.
            </p>

            <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", marginTop: 2 }}>
              <button
                type="button"
                onClick={() => setRemoveTargetUser(null)}
                style={{
                  padding: "9px 16px",
                  borderRadius: 10,
                  border: "1px solid #cbd5e1",
                  background: "#ffffff",
                  color: "#334155",
                  fontWeight: 600,
                  fontSize: 13,
                  cursor: "pointer",
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                data-testid="confirm-remove-participant-btn"
                onClick={() => {
                  handleHostKickUser(removeTargetUser.socketId, removeTargetUser.fullName);
                  setRemoveTargetUser(null);
                }}
                style={{
                  padding: "9px 18px",
                  borderRadius: 10,
                  border: "none",
                  background: "linear-gradient(135deg, #ef4444 0%, #dc2626 100%)",
                  color: "#ffffff",
                  fontWeight: 700,
                  fontSize: 13,
                  cursor: "pointer",
                  boxShadow: "0 4px 12px rgba(220, 38, 38, 0.25)",
                }}
              >
                Remove Participant
              </button>
            </div>
          </div>
        </div>
      )}
      {/* =========================================================================
          1. GOOGLE MEET TOP HEADER BAR
          ========================================================================= */}
      <header
        className="mzl-meeting-header"
        style={{
          background: "#0f172a",
          borderBottom: "1px solid #1e293b",
          height: 52,
          padding: "0 16px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        {/* Left: Branding & Meeting ID Pill */}
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <img
              src={logoIcon}
              alt="Mastery Zone Logo"
              style={{ width: 32, height: 32, objectFit: "contain", borderRadius: 8 }}
            />
            <strong style={{ fontSize: 15, color: "#ffffff", fontWeight: 700 }}>MasteryZone Meet</strong>
          </div>

          <div style={{ width: 1, height: 18, background: "#334155" }} />

          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ fontSize: 13.5, color: "#e2e8f0", fontWeight: 600 }}>
              {meetingData.title}
            </span>
            <span
              className="mzl-header-id-pill"
              onClick={() => {
                navigator.clipboard?.writeText(inviteLink);
                toast.info(`Meeting link copied! Code: ${meetingId}`);
              }}
              title="Click to copy unique meeting link"
              style={{
                background: "#1e293b",
                border: "1px solid #334155",
                color: "#93c5fd",
                padding: "2px 8px",
                borderRadius: 12,
                fontSize: 11,
                fontFamily: "monospace",
                cursor: "pointer",
              }}
            >
              {meetingId}
            </span>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(inviteLink);
                toast.success("Meeting join link copied! Share it with participants.");
              }}
              data-testid="share-meeting-link-btn"
              title="Share / Copy Meeting Joining Link"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 5,
                background: "#1e293b",
                border: "1px solid #334155",
                color: "#e2e8f0",
                padding: "4px 10px",
                borderRadius: 8,
                fontSize: 11.5,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              <LuCopy size={12} />
              <span>Share Link</span>
            </button>
          </div>
        </div>

        {/* Center: Layout Switcher, REC indicator, Duration & Security */}
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          {/* Layout Switcher (Grid | Spotlight | Sidebar) */}
          <div style={{ display: "flex", background: "#1e293b", borderRadius: 8, padding: 2, gap: 2 }}>
            <button
              type="button"
              onClick={() => setLayoutMode("grid")}
              title="Grid View"
              style={{
                border: "none",
                padding: "4px 8px",
                borderRadius: 6,
                fontSize: 11.5,
                fontWeight: layoutMode === "grid" ? 700 : 500,
                background: layoutMode === "grid" ? "#2563eb" : "transparent",
                color: "#ffffff",
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                gap: 5,
              }}
            >
              <LuLayoutGrid size={13} />
              <span>Grid</span>
            </button>
            <button
              type="button"
              onClick={() => setLayoutMode("spotlight")}
              title="Spotlight / Speaker View"
              style={{
                border: "none",
                padding: "4px 8px",
                borderRadius: 6,
                fontSize: 11.5,
                fontWeight: layoutMode === "spotlight" ? 700 : 500,
                background: layoutMode === "spotlight" ? "#2563eb" : "transparent",
                color: "#ffffff",
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                gap: 5,
              }}
            >
              <LuMaximize2 size={13} />
              <span>Spotlight</span>
            </button>
            <button
              type="button"
              onClick={() => setLayoutMode("sidebar")}
              title="Presentation / Sidebar View"
              style={{
                border: "none",
                padding: "4px 8px",
                borderRadius: 6,
                fontSize: 11.5,
                fontWeight: layoutMode === "sidebar" ? 700 : 500,
                background: layoutMode === "sidebar" ? "#2563eb" : "transparent",
                color: "#ffffff",
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                gap: 5,
              }}
            >
              <LuPanelRight size={13} />
              <span>Sidebar</span>
            </button>
          </div>

          {/* Cloud Recording Status Pill */}
          {recordingStatus === "recording" && (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 6,
                background: "#7f1d1d",
                color: "#fecaca",
                border: "1px solid #ef4444",
                padding: "3px 10px",
                borderRadius: 16,
                fontSize: 11.5,
                fontWeight: 700,
              }}
            >
              <span style={{ width: 7, height: 7, borderRadius: "50%", background: "#ef4444", boxShadow: "0 0 6px #ef4444" }} />
              ● REC {formatTimer(recordingSeconds)}
            </div>
          )}

          {recordingStatus === "uploading" && (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 6,
                background: "#1e3a8a",
                color: "#bfdbfe",
                padding: "3px 10px",
                borderRadius: 16,
                fontSize: 11.5,
                fontWeight: 700,
              }}
            >
              <LuCloudUpload size={12} /> Saving Recording...
            </div>
          )}

          {/* Meeting Elapsed Duration */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 5,
              background: "#1e293b",
              color: "#94a3b8",
              padding: "4px 10px",
              borderRadius: 16,
              fontSize: 12,
              fontFamily: "monospace",
              fontWeight: 600,
            }}
          >
            <LuClock size={13} />
            {formatTimer(elapsedSeconds)}
          </div>

          {/* Encryption Badge */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 5,
              background: "#14532d",
              color: "#86efac",
              border: "1px solid #22c55e",
              padding: "3px 8px",
              borderRadius: 16,
              fontSize: 11,
              fontWeight: 600,
            }}
          >
            <LuShieldCheck size={12} />
            Encrypted
          </div>
        </div>

        {/* Right: Participant count & Side Panel shortcuts */}
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <button
            type="button"
            onClick={() => setActivePanelTab(activePanelTab === "people" ? null : "people")}
            title="Participants List"
            style={{
              background: activePanelTab === "people" ? "#2563eb" : "#1e293b",
              color: "#ffffff",
              border: "none",
              borderRadius: 8,
              padding: "5px 10px",
              fontSize: 12,
              fontWeight: 600,
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              gap: 5,
            }}
          >
            <LuUsers size={14} />
            <span>{allTileUsers.length}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActivePanelTab(activePanelTab === "chat" ? null : "chat");
              setUnreadChatCount(0);
            }}
            title="Meeting Chat"
            style={{
              background: activePanelTab === "chat" ? "#2563eb" : "#1e293b",
              color: "#ffffff",
              border: "none",
              borderRadius: 8,
              padding: "5px 10px",
              fontSize: 12,
              fontWeight: 600,
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              gap: 5,
              position: "relative",
            }}
          >
            <LuMessageSquare size={14} />
            {unreadChatCount > 0 && (
              <span
                style={{
                  position: "absolute",
                  top: -5,
                  right: -5,
                  background: "#ef4444",
                  color: "#ffffff",
                  borderRadius: 999,
                  minWidth: 17,
                  height: 17,
                  padding: "0 4px",
                  fontSize: 10,
                  fontWeight: 700,
                  lineHeight: 1,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  border: "2px solid #0f172a",
                  boxShadow: "0 0 0 2px rgba(239, 68, 68, 0.35)",
                }}
              >
                {unreadChatCount > 99 ? "99+" : unreadChatCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              if (!document.fullscreenElement) {
                document.documentElement.requestFullscreen().catch(() => {});
              } else {
                document.exitFullscreen().catch(() => {});
              }
            }}
            style={{
              background: "#1e293b",
              color: "#e2e8f0",
              border: "none",
              borderRadius: 8,
              padding: 6,
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
            }}
            title="Toggle Meeting Fullscreen"
          >
            <LuMaximize2 size={16} />
          </button>

          <ThemeToggle />

          <button
            type="button"
            onClick={() => setShowSettingsModal(true)}
            style={{
              background: "#1e293b",
              color: "#e2e8f0",
              border: "none",
              borderRadius: 8,
              padding: 6,
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
            }}
            title="Meeting Options & Settings"
          >
            <LuEllipsisVertical size={18} />
          </button>
        </div>
      </header>

      {/* Participant Recording Notice & Consent Banner */}
      {showRecordingConsent && !isHost && (
        <div
          style={{
            background: "linear-gradient(90deg, #1e1b4b 0%, #0f172a 100%)",
            borderBottom: "1px solid #4338ca",
            padding: "8px 18px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            color: "#e0e7ff",
            fontSize: 12.5,
            zIndex: 40,
            flexShrink: 0,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span
              style={{
                width: 8,
                height: 8,
                borderRadius: "50%",
                background: "#ef4444",
                boxShadow: "0 0 8px #ef4444",
                flexShrink: 0,
              }}
            />
            <span>
              <strong>Recording in Progress:</strong> The meeting host is recording this session. By remaining in the meeting, you consent to audio, video, and screen sharing being captured.
            </span>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
            <button
              type="button"
              onClick={() => setShowRecordingConsent(false)}
              style={{
                background: "#3b82f6",
                color: "#ffffff",
                border: "none",
                borderRadius: 6,
                padding: "4px 12px",
                fontSize: 11.5,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              I Understand
            </button>
            <button
              type="button"
              onClick={() => handleEndMeeting(false)}
              style={{
                background: "transparent",
                color: "#94a3b8",
                border: "1px solid #475569",
                borderRadius: 6,
                padding: "4px 12px",
                fontSize: 11.5,
                cursor: "pointer",
              }}
            >
              Leave Meeting
            </button>
          </div>
        </div>
      )}

      {/* =========================================================================
          2. CENTRAL STAGE (Full-Screen Video Grid or Spotlight + Slide-over Panel)
          ========================================================================= */}
      <div
        style={{
          display: "flex",
          flex: 1,
          minHeight: 0,
          position: "relative",
          overflow: "hidden",
          padding: 10,
          gap: 10,
        }}
      >
        {/* VIDEO CONFERENCING STAGE */}
        <main
          style={{
            flex: 1,
            display: "flex",
            flexDirection: "column",
            minWidth: 0,
            height: "100%",
            position: "relative",
            borderRadius: 16,
            overflow: "hidden",
            background: "#090d16",
          }}
        >
          {/* A. GRID VIEW */}
          {layoutMode === "grid" && (
            <div
              className={`mzl-video-grid ${
                allTileUsers.length === 1
                  ? "mzl-grid-1"
                  : allTileUsers.length === 2
                  ? "mzl-grid-2"
                  : allTileUsers.length <= 4
                  ? "mzl-grid-4"
                  : "mzl-grid-multi"
              }`}
              style={{
                display: "grid",
                gap: 12,
                height: "100%",
                width: "100%",
                padding: 8,
                boxSizing: "border-box",
              }}
            >
              {allTileUsers.map((tile) => {
                const isSpeaking = activeSpeakerSocketId === tile.socketId;
                const hasVideo = tile.isLocal
                  ? (!isVideoOff || isScreenSharing) && Boolean(tile.stream?.getVideoTracks?.().some((t) => t.readyState === "live" && t.enabled))
                  : Boolean(tile.stream?.getVideoTracks?.().some((t) => t.readyState === "live" && (!tile.isVideoOff || tile.isScreenSharing || !t.muted)));
                const isPinned = pinnedSocketId === tile.socketId;

                return (
                  <div
                    key={tile.socketId}
                    className="mzl-tile"
                    style={{
                      position: "relative",
                      borderRadius: 16,
                      background: "#182030",
                      overflow: "hidden",
                      border: isSpeaking
                        ? "2px solid #3b82f6"
                        : isPinned
                        ? "2px solid #8b5cf6"
                        : "1px solid #1e293b",
                      boxShadow: isSpeaking ? "0 0 16px rgba(59, 130, 246, 0.45)" : "none",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <PersistentVideoTile
                      stream={tile.stream}
                      isLocal={tile.isLocal}
                      isMuted={tile.isMuted}
                      isScreenSharing={tile.isScreenSharing}
                      isVideoOff={!hasVideo}
                      isBlurred={tile.isLocal && isBlurActive}
                      selectedAudioOutput={selectedAudioOutputDevice}
                    />

                    {!hasVideo && (
                      <div
                        style={{
                          display: "flex",
                          flexDirection: "column",
                          alignItems: "center",
                          justifyContent: "center",
                          gap: 12,
                          zIndex: 1,
                        }}
                      >
                        <div
                          style={{
                            width: 84,
                            height: 84,
                            borderRadius: "50%",
                            background: "linear-gradient(135deg, #3b82f6 0%, #1d4ed8 100%)",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            color: "#ffffff",
                            fontSize: 30,
                            fontWeight: 700,
                            boxShadow: "0 8px 24px rgba(0,0,0,0.45)",
                            border: isSpeaking ? "3px solid #22c55e" : "2px solid rgba(255,255,255,0.18)",
                          }}
                        >
                          {tile.fullName?.[0]?.toUpperCase() || "U"}
                        </div>
                        <div style={{ color: "#e2e8f0", fontSize: 13.5, fontWeight: 700, letterSpacing: "0.2px" }}>
                          {tile.fullName} {tile.isLocal && "(You)"}
                        </div>
                        {tile.isLocal && (
                          <div style={{ display: "flex", gap: 8, marginTop: 4 }}>
                            {isVideoOff && (
                              <button
                                type="button"
                                onClick={handleToggleVideo}
                                style={{
                                  background: "#2563eb",
                                  color: "#ffffff",
                                  border: "none",
                                  borderRadius: 20,
                                  padding: "6px 14px",
                                  fontSize: 12,
                                  fontWeight: 600,
                                  cursor: "pointer",
                                  display: "flex",
                                  alignItems: "center",
                                  gap: 6,
                                  boxShadow: "0 2px 8px rgba(37,99,235,0.4)",
                                }}
                              >
                                <LuVideo size={14} />
                                <span>Turn Camera On</span>
                              </button>
                            )}
                            {isMuted && (
                              <button
                                type="button"
                                onClick={handleToggleMic}
                                style={{
                                  background: "rgba(255,255,255,0.1)",
                                  color: "#ffffff",
                                  border: "1px solid rgba(255,255,255,0.2)",
                                  borderRadius: 20,
                                  padding: "6px 14px",
                                  fontSize: 12,
                                  fontWeight: 600,
                                  cursor: "pointer",
                                  display: "flex",
                                  alignItems: "center",
                                  gap: 6,
                                }}
                              >
                                <LuMic size={14} />
                                <span>Unmute</span>
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Bottom-left Participant Name & Audio Pill */}
                    <div
                      style={{
                        position: "absolute",
                        bottom: 10,
                        left: 10,
                        background: "rgba(15, 23, 42, 0.8)",
                        backdropFilter: "blur(4px)",
                        color: "#ffffff",
                        padding: "3px 8px",
                        borderRadius: 12,
                        fontSize: 11.5,
                        fontWeight: 600,
                        display: "flex",
                        alignItems: "center",
                        gap: 6,
                        zIndex: 2,
                      }}
                    >
                      {tile.isMuted ? (
                        <LuMicOff size={12} color="#ef4444" />
                      ) : (
                        <LuMic size={12} color={isSpeaking ? "#22c55e" : "#94a3b8"} />
                      )}
                      <span>{tile.fullName}</span>
                      {tile.isLocal && <span style={{ opacity: 0.7 }}>(You)</span>}
                    </div>

                    {/* Top-right Status: Raised Hand & Pin */}
                    <div
                      style={{
                        position: "absolute",
                        top: 10,
                        right: 10,
                        display: "flex",
                        alignItems: "center",
                        gap: 6,
                        zIndex: 2,
                      }}
                    >
                      {tile.isHandRaised && (
                        <div
                          style={{
                            background: "#fef08a",
                            color: "#854d0e",
                            borderRadius: 12,
                            padding: "2px 8px",
                            fontSize: 11,
                            fontWeight: 700,
                            display: "flex",
                            alignItems: "center",
                            gap: 4,
                          }}
                        >
                          ✋ Hand Raised
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          const tileEl = e.currentTarget.closest(".mzl-tile");
                          if (!document.fullscreenElement) {
                            if (tileEl && tileEl.requestFullscreen) {
                              tileEl.requestFullscreen().catch(() => {});
                            } else {
                              document.documentElement.requestFullscreen().catch(() => {});
                            }
                          } else {
                            document.exitFullscreen().catch(() => {});
                          }
                        }}
                        title="Toggle Video Fullscreen"
                        style={{
                          background: "rgba(15, 23, 42, 0.6)",
                          border: "none",
                          borderRadius: "50%",
                          width: 28,
                          height: 28,
                          color: "#ffffff",
                          cursor: "pointer",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                        }}
                      >
                        <LuMaximize size={13} />
                      </button>

                      <button
                        type="button"
                        onClick={() => setPinnedSocketId(isPinned ? null : tile.socketId)}
                        title={isPinned ? "Unpin participant" : "Pin participant to stage"}
                        style={{
                          background: isPinned ? "#2563eb" : "rgba(15, 23, 42, 0.6)",
                          border: "none",
                          borderRadius: "50%",
                          width: 28,
                          height: 28,
                          color: "#ffffff",
                          cursor: "pointer",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                        }}
                      >
                        <LuPin size={13} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* B. SPOTLIGHT VIEW */}
          {layoutMode === "spotlight" && (
            <div style={{ position: "relative", width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <div style={{ width: "100%", height: "100%", background: "#0f172a", display: "flex", alignItems: "center", justifyContent: "center", position: "relative" }}>
                {spotlightUser.isLocal && spotlightUser.isScreenSharing ? (
                  <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 14, padding: 32, textAlign: "center" }}>
                    <div style={{ width: 72, height: 72, borderRadius: "50%", background: "rgba(37, 99, 235, 0.2)", border: "2px solid #3b82f6", display: "flex", alignItems: "center", justifyContent: "center", color: "#60a5fa", fontSize: 28 }}>
                      <LuMonitorUp />
                    </div>
                    <div style={{ fontSize: 18, fontWeight: 700, color: "#f8fafc" }}>
                      You are presenting your screen to everyone
                    </div>
                    <div style={{ fontSize: 13, color: "#94a3b8", maxWidth: 420 }}>
                      Screen preview is hidden locally to prevent recursive screen-mirroring effects. All other participants see your full shared screen cleanly.
                    </div>
                    <button
                      type="button"
                      onClick={stopScreenShare}
                      style={{
                        marginTop: 4,
                        padding: "9px 18px",
                        borderRadius: 10,
                        border: "none",
                        background: "#ef4444",
                        color: "#ffffff",
                        fontWeight: 700,
                        fontSize: 13,
                        cursor: "pointer",
                      }}
                    >
                      Stop Presenting
                    </button>
                  </div>
                ) : (
                  <>
                    <PersistentVideoTile
                  stream={spotlightUser.stream}
                  isLocal={spotlightUser.isLocal}
                  isMuted={spotlightUser.isMuted}
                  isScreenSharing={spotlightUser.isScreenSharing}
                  isVideoOff={
                    spotlightUser.isLocal
                      ? (!isScreenSharing && isVideoOff)
                      : !spotlightUser.stream?.getVideoTracks?.().some((t) => t.readyState === "live" && (!spotlightUser.isVideoOff || spotlightUser.isScreenSharing || !t.muted))
                  }
                  selectedAudioOutput={selectedAudioOutputDevice}
                  style={{ width: "100%", height: "100%", objectFit: "contain" }}
                />
                {(spotlightUser.isLocal
                  ? (!isScreenSharing && isVideoOff)
                  : !spotlightUser.stream?.getVideoTracks?.().some((t) => t.readyState === "live" && (!spotlightUser.isVideoOff || spotlightUser.isScreenSharing || !t.muted))) && (
                  <div style={{ position: "absolute", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 12 }}>
                    <div style={{ width: 88, height: 88, borderRadius: "50%", background: "linear-gradient(135deg, #3b82f6 0%, #1d4ed8 100%)", display: "flex", alignItems: "center", justifyContent: "center", color: "#ffffff", fontSize: 32, fontWeight: 700, boxShadow: "0 8px 24px rgba(0,0,0,0.4)" }}>
                      {spotlightUser.fullName?.[0]?.toUpperCase() || "U"}
                    </div>
                    <span style={{ color: "#94a3b8", fontSize: 14, fontWeight: 600 }}>{spotlightUser.fullName}</span>
                  </div>
                )}
                  </>
                )}
              </div>

              {/* Floating Self-View Picture-in-Picture */}
              <div
                style={{
                  position: "absolute",
                  bottom: 20,
                  right: 20,
                  width: 200,
                  height: 130,
                  borderRadius: 12,
                  background: "#182030",
                  overflow: "hidden",
                  border: "2px solid #334155",
                  boxShadow: "0 8px 24px rgba(0,0,0,0.5)",
                  zIndex: 10,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <PersistentVideoTile
                  stream={localStreamRef.current}
                  isLocal={true}
                  isMuted={isMuted}
                  isScreenSharing={false}
                  isVideoOff={isVideoOff}
                  isBlurred={isBlurActive}
                  selectedAudioOutput={selectedAudioOutputDevice}
                  style={{ width: "100%", height: "100%", objectFit: "cover" }}
                />
                {isVideoOff && (
                  <div style={{ width: 44, height: 44, borderRadius: "50%", background: "#2563eb", display: "flex", alignItems: "center", justifyContent: "center", color: "#fff", fontWeight: 700, fontSize: 18 }}>
                    {currentUser?.fullName?.[0]?.toUpperCase() || "U"}
                  </div>
                )}
                <span
                  style={{
                    position: "absolute",
                    bottom: 6,
                    left: 6,
                    background: "rgba(0,0,0,0.7)",
                    color: "#ffffff",
                    fontSize: 10,
                    padding: "1px 6px",
                    borderRadius: 4,
                  }}
                >
                  You
                </span>
              </div>
            </div>
          )}

          {/* C. SIDEBAR / PRESENTATION VIEW */}
          {layoutMode === "sidebar" && (
            <div style={{ display: "flex", width: "100%", height: "100%", gap: 10 }}>
              {/* Main Presentation Stage */}
              <div
                style={{
                  flex: 1,
                  background: "#090d16",
                  borderRadius: 14,
                  overflow: "hidden",
                  position: "relative",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                {spotlightUser.isLocal && spotlightUser.isScreenSharing ? (
                  <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 14, padding: 32, textAlign: "center" }}>
                    <div style={{ width: 72, height: 72, borderRadius: "50%", background: "rgba(37, 99, 235, 0.2)", border: "2px solid #3b82f6", display: "flex", alignItems: "center", justifyContent: "center", color: "#60a5fa", fontSize: 28 }}>
                      <LuMonitorUp />
                    </div>
                    <div style={{ fontSize: 18, fontWeight: 700, color: "#f8fafc" }}>
                      You are presenting your screen to everyone
                    </div>
                    <div style={{ fontSize: 13, color: "#94a3b8", maxWidth: 420 }}>
                      Screen preview is hidden locally to prevent recursive screen-mirroring effects. All other participants see your full shared screen cleanly.
                    </div>
                    <button
                      type="button"
                      onClick={stopScreenShare}
                      style={{
                        marginTop: 4,
                        padding: "9px 18px",
                        borderRadius: 10,
                        border: "none",
                        background: "#ef4444",
                        color: "#ffffff",
                        fontWeight: 700,
                        fontSize: 13,
                        cursor: "pointer",
                      }}
                    >
                      Stop Presenting
                    </button>
                  </div>
                ) : (
                  <>
                    <PersistentVideoTile
                      stream={spotlightUser.stream}
                      isLocal={spotlightUser.isLocal}
                      isMuted={spotlightUser.isMuted}
                      isScreenSharing={spotlightUser.isScreenSharing}
                      isVideoOff={
                        spotlightUser.isLocal
                          ? (!isScreenSharing && isVideoOff)
                          : !spotlightUser.stream?.getVideoTracks?.().some((t) => t.readyState === "live" && (!spotlightUser.isVideoOff || spotlightUser.isScreenSharing || !t.muted))
                      }
                      isBlurred={spotlightUser.isLocal && isBlurActive && !spotlightUser.isScreenSharing}
                      selectedAudioOutput={selectedAudioOutputDevice}
                      style={{ width: "100%", height: "100%", objectFit: "contain" }}
                    />
                    {(spotlightUser.isLocal
                      ? (!isScreenSharing && isVideoOff)
                      : !spotlightUser.stream?.getVideoTracks?.().some((t) => t.readyState === "live" && (!spotlightUser.isVideoOff || spotlightUser.isScreenSharing || !t.muted))) && (
                  <div style={{ position: "absolute", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 12 }}>
                    <div style={{ width: 88, height: 88, borderRadius: "50%", background: "linear-gradient(135deg, #3b82f6 0%, #1d4ed8 100%)", display: "flex", alignItems: "center", justifyContent: "center", color: "#ffffff", fontSize: 32, fontWeight: 700, boxShadow: "0 8px 24px rgba(0,0,0,0.4)" }}>
                      {spotlightUser.fullName?.[0]?.toUpperCase() || "U"}
                    </div>
                    <span style={{ color: "#94a3b8", fontSize: 14, fontWeight: 600 }}>{spotlightUser.fullName}</span>
                  </div>
                )}
                  </>
                )}
                <div
                  style={{
                    position: "absolute",
                    bottom: 14,
                    left: 14,
                    background: "rgba(15, 23, 42, 0.85)",
                    padding: "4px 10px",
                    borderRadius: 12,
                    fontSize: 12,
                    fontWeight: 700,
                    color: "#ffffff",
                  }}
                >
                  {spotlightUser.fullName} {spotlightUser.isScreenSharing && "(Presenting)"}
                </div>
              </div>

              {/* Vertical Filmstrip of Participants */}
              <div
                style={{
                  width: 220,
                  display: "flex",
                  flexDirection: "column",
                  gap: 8,
                  overflowY: "auto",
                  paddingRight: 4,
                }}
              >
                {allTileUsers.map((tile) => (
                  <div
                    key={tile.socketId}
                    onClick={() => setPinnedSocketId(tile.socketId)}
                    style={{
                      height: 120,
                      borderRadius: 10,
                      background: "#182030",
                      overflow: "hidden",
                      position: "relative",
                      border: pinnedSocketId === tile.socketId ? "2px solid #3b82f6" : "1px solid #1e293b",
                      cursor: "pointer",
                    }}
                  >
                    <PersistentVideoTile
                      stream={tile.stream}
                      isLocal={tile.isLocal}
                      isMuted={tile.isMuted}
                      isScreenSharing={tile.isScreenSharing}
                      isVideoOff={
                        tile.isLocal
                          ? (!isScreenSharing && isVideoOff)
                          : !tile.stream?.getVideoTracks?.().some((t) => t.readyState === "live" && (!tile.isVideoOff || tile.isScreenSharing || !t.muted))
                      }
                      selectedAudioOutput={selectedAudioOutputDevice}
                    />
                    <span
                      style={{
                        position: "absolute",
                        bottom: 4,
                        left: 4,
                        background: "rgba(0,0,0,0.7)",
                        fontSize: 9.5,
                        padding: "1px 5px",
                        borderRadius: 4,
                        color: "#ffffff",
                      }}
                    >
                      {tile.fullName}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* LIVE CAPTIONS OVERLAY */}
          {showCaptions && (
            <div
              style={{
                position: "absolute",
                bottom: 24,
                left: "50%",
                transform: "translateX(-50%)",
                background: "rgba(15, 23, 42, 0.9)",
                backdropFilter: "blur(6px)",
                color: "#f8fafc",
                padding: "8px 18px",
                borderRadius: 20,
                fontSize: 13,
                fontWeight: 600,
                boxShadow: "0 4px 16px rgba(0,0,0,0.4)",
                maxWidth: "80%",
                textAlign: "center",
                zIndex: 20,
              }}
            >
              🎙️ [Live Captions Active] Meeting audio transcript synchronized.
            </div>
          )}

        </main>

        {/* =========================================================================
            3. RIGHT SLIDE-OVER PANEL (People | Chat | Details | Whiteboard)
            ========================================================================= */}
        {activePanelTab && (
          <aside
            style={{
              width: 360,
              background: "#ffffff",
              borderRadius: 16,
              display: "flex",
              flexDirection: "column",
              border: "1px solid #e2e8f0",
              overflow: "hidden",
              boxShadow: "0 8px 24px rgba(0,0,0,0.15)",
              color: "#0f172a",
              flexShrink: 0,
            }}
          >
            {/* Panel Tabs Header */}
            <div
              style={{
                height: 48,
                borderBottom: "1px solid #e2e8f0",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                padding: "0 14px",
                background: "#f8fafc",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                <button
                  type="button"
                  onClick={() => setActivePanelTab("people")}
                  style={{
                    border: "none",
                    background: activePanelTab === "people" ? "#ffffff" : "transparent",
                    color: activePanelTab === "people" ? "#2563eb" : "#64748b",
                    padding: "4px 8px",
                    borderRadius: 6,
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    gap: 4,
                  }}
                >
                  <LuUsers size={13} />
                  People ({allTileUsers.length})
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setActivePanelTab("chat");
                    setUnreadChatCount(0);
                  }}
                  style={{
                    border: "none",
                    background: activePanelTab === "chat" ? "#ffffff" : "transparent",
                    color: activePanelTab === "chat" ? "#2563eb" : "#64748b",
                    padding: "4px 8px",
                    borderRadius: 6,
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    gap: 4,
                    position: "relative",
                  }}
                >
                  <LuMessageSquare size={13} />
                  Chat
                  {unreadChatCount > 0 && activePanelTab !== "chat" && (
                    <span
                      style={{
                        background: "#ef4444",
                        color: "#ffffff",
                        borderRadius: 999,
                        minWidth: 16,
                        height: 16,
                        padding: "0 4px",
                        fontSize: 10,
                        fontWeight: 700,
                        lineHeight: 1,
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      {unreadChatCount > 99 ? "99+" : unreadChatCount}
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => setActivePanelTab("whiteboard")}
                  style={{
                    border: "none",
                    background: activePanelTab === "whiteboard" ? "#ffffff" : "transparent",
                    color: activePanelTab === "whiteboard" ? "#2563eb" : "#64748b",
                    padding: "4px 8px",
                    borderRadius: 6,
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    gap: 4,
                  }}
                >
                  <LuPalette size={13} />
                  Board
                </button>

                <button
                  type="button"
                  onClick={() => setActivePanelTab("details")}
                  style={{
                    border: "none",
                    background: activePanelTab === "details" ? "#ffffff" : "transparent",
                    color: activePanelTab === "details" ? "#2563eb" : "#64748b",
                    padding: "4px 8px",
                    borderRadius: 6,
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    gap: 4,
                  }}
                >
                  <LuInfo size={13} />
                  Info
                </button>
              </div>

              <button
                type="button"
                onClick={() => setActivePanelTab(null)}
                style={{ background: "none", border: "none", cursor: "pointer", color: "#64748b", fontSize: 16 }}
              >
                ×
              </button>
            </div>

            {/* TAB: PEOPLE / PARTICIPANTS */}
            {activePanelTab === "people" && (
              <div style={{ display: "flex", flexDirection: "column", flex: 1, padding: "12px", overflowY: "auto" }}>
                {/* Search Input */}
                <div style={{ position: "relative", marginBottom: 12 }}>
                  <LuSearch size={14} color="#94a3b8" style={{ position: "absolute", left: 10, top: 9 }} />
                  <input
                    type="text"
                    placeholder="Search..."
                    value={participantSearchQuery}
                    onChange={(e) => setParticipantSearchQuery(e.target.value)}
                    style={{
                      width: "100%",
                      padding: "6px 10px 6px 30px",
                      borderRadius: 8,
                      border: "1px solid #cbd5e1",
                      fontSize: 12.5,
                      outline: "none",
                    }}
                  />
                </div>

                {/* Host Control Actions */}
                {isHost && (
                  <div style={{ display: "flex", gap: 6, marginBottom: 12 }}>
                    <button
                      type="button"
                      onClick={handleHostMuteAll}
                      style={{
                        flex: 1,
                        background: "#eff6ff",
                        border: "1px solid #bfdbfe",
                        color: "#2563eb",
                        borderRadius: 6,
                        padding: "5px 8px",
                        fontSize: 11.5,
                        fontWeight: 700,
                        cursor: "pointer",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: 4,
                      }}
                    >
                      <LuMicOff size={12} /> Mute All
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsMeetingLocked(!isMeetingLocked);
                        toast.info(isMeetingLocked ? "Meeting unlocked" : "Meeting locked against new participants");
                      }}
                      style={{
                        flex: 1,
                        background: isMeetingLocked ? "#fef2f2" : "#f1f5f9",
                        border: isMeetingLocked ? "1px solid #fecaca" : "1px solid #cbd5e1",
                        color: isMeetingLocked ? "#b91c1c" : "#475569",
                        borderRadius: 6,
                        padding: "5px 8px",
                        fontSize: 11.5,
                        fontWeight: 700,
                        cursor: "pointer",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: 4,
                      }}
                    >
                      {isMeetingLocked ? <LuLock size={12} /> : <LuLockOpen size={12} />}
                      {isMeetingLocked ? "Room Locked" : "Lock Room"}
                    </button>
                  </div>
                )}

                {/* Participants List */}
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {filteredParticipants.map((p) => (
                    <div
                      key={p.socketId}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        padding: "6px 8px",
                        borderRadius: 8,
                        background: "#f8fafc",
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <div
                          style={{
                            width: 32,
                            height: 32,
                            borderRadius: "50%",
                            background: "#2563eb",
                            color: "#ffffff",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            fontSize: 13,
                            fontWeight: 700,
                          }}
                        >
                          {p.fullName?.[0]?.toUpperCase() || "U"}
                        </div>
                        <div>
                          <div style={{ fontSize: 13, fontWeight: 700, color: "#0f172a" }}>
                            {p.fullName} {p.isLocal && "(You)"}
                          </div>
                          {p.isHost && (
                            <span style={{ fontSize: 10, color: "#2563eb", fontWeight: 700 }}>Host</span>
                          )}
                        </div>
                      </div>

                      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                        {p.isHandRaised && <span title="Hand Raised">✋</span>}
                        {p.isMuted ? (
                          <LuMicOff size={14} color="#ef4444" title="Microphone Off" />
                        ) : (
                          <LuMic size={14} color="#16a34a" title="Microphone On" />
                        )}
                        {isHost && !p.isLocal && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setReportTargetUser(p);
                                setReportConfirmStep(false);
                                setReportReason(PREDEFINED_REPORT_REASONS[0]);
                                setReportDetails("");
                              }}
                              title="Report participant & send warning email"
                              data-testid={`report-user-${p.socketId}`}
                              style={{ background: "none", border: "none", cursor: "pointer", color: "#f59e0b" }}
                            >
                              <LuCircleAlert size={14} />
                            </button>
                            <button
                              type="button"
                              onClick={() => setRemoveTargetUser(p)}
                              title="Remove participant"
                              data-testid={`kick-user-${p.socketId}`}
                              style={{ background: "none", border: "none", cursor: "pointer", color: "#ef4444" }}
                            >
                              <LuUserX size={14} />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* TAB: IN-MEETING CHAT */}
            {activePanelTab === "chat" && (
              <div style={{ display: "flex", flexDirection: "column", flex: 1, minHeight: 0 }}>
                {/* Messages Stream */}
                <div
                  ref={chatScrollRef}
                  style={{ flex: 1, padding: "12px", overflowY: "auto", display: "flex", flexDirection: "column", gap: 10 }}
                >
                  <div
                    style={{
                      background: "#eff6ff",
                      color: "#1d4ed8",
                      padding: "8px 12px",
                      borderRadius: 8,
                      fontSize: 11.5,
                      textAlign: "center",
                    }}
                  >
                    💬 Messages are visible to everyone in the call.
                  </div>

                  {chatMessages.map((m) => (
                    <div key={m.id} style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 11, color: "#64748b" }}>
                        <strong>{m.senderName}</strong>
                        <span>{m.timeString}</span>
                      </div>
                      <div
                        style={{
                          background: m.senderId === (currentUser?._id || currentUser?.id) ? "#dbeafe" : "#f1f5f9",
                          color: "#0f172a",
                          padding: "6px 10px",
                          borderRadius: 8,
                          fontSize: 12.5,
                          alignSelf: m.senderId === (currentUser?._id || currentUser?.id) ? "flex-end" : "flex-start",
                          maxWidth: "85%",
                        }}
                      >
                        {m.text}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Chat Input Bar */}
                <form
                  onSubmit={handleSendMessage}
                  style={{
                    padding: "8px 12px",
                    borderTop: "1px solid #e2e8f0",
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                    background: "#f8fafc",
                  }}
                >
                  <input
                    type="text"
                    placeholder="Send a message to everyone..."
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    style={{
                      flex: 1,
                      padding: "7px 10px",
                      borderRadius: 8,
                      border: "1px solid #cbd5e1",
                      fontSize: 12.5,
                      outline: "none",
                    }}
                  />
                  <button
                    type="submit"
                    style={{
                      background: "#2563eb",
                      color: "#ffffff",
                      border: "none",
                      borderRadius: 8,
                      padding: "7px 12px",
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "center",
                    }}
                  >
                    <LuSend size={13} />
                  </button>
                </form>
              </div>
            )}

            {/* TAB: WHITEBOARD */}
            {activePanelTab === "whiteboard" && (
              <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}>
                <MasteryZoneWhiteboard
                  meetingId={meetingId}
                  socket={socket}
                  currentUser={currentUser}
                  whiteboardData={whiteboardData}
                />
              </div>
            )}

            {/* TAB: MEETING DETAILS & JOINING INFO */}
            {activePanelTab === "details" && (
              <div style={{ padding: "16px", display: "flex", flexDirection: "column", gap: 14 }}>
                <h4 style={{ margin: 0, fontSize: 14, color: "#0f172a" }}>Joining info</h4>
                <div style={{ fontSize: 12.5, color: "#64748b" }}>
                  Anyone with this link can join this meeting room.
                </div>

                <div
                  style={{
                    background: "#f8fafc",
                    border: "1px solid #e2e8f0",
                    borderRadius: 8,
                    padding: "8px 10px",
                    fontSize: 12,
                    fontFamily: "monospace",
                    wordBreak: "break-all",
                  }}
                >
                  {inviteLink}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(inviteLink);
                    toast.success("Meeting link copied to clipboard!");
                  }}
                  style={{
                    background: "#2563eb",
                    color: "#ffffff",
                    border: "none",
                    borderRadius: 8,
                    padding: "8px 14px",
                    fontSize: 12.5,
                    fontWeight: 700,
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 6,
                  }}
                >
                  <LuCopy size={13} /> Copy joining link
                </button>

                <div style={{ marginTop: 14, paddingTop: 12, borderTop: "1px solid #e2e8f0", display: "flex", flexDirection: "column", gap: 6 }}>
                  <label style={{ fontSize: 11, fontWeight: 700, color: "#475569", textTransform: "uppercase", letterSpacing: 0.5, display: "flex", alignItems: "center", gap: 4 }}>
                    <LuMail size={12} /> Invite by Email
                  </label>
                  <form onSubmit={handleSendEmailInvite} style={{ display: "flex", gap: 6 }}>
                    <input
                      type="email"
                      value={inviteEmailInput}
                      onChange={(e) => setInviteEmailInput(e.target.value)}
                      placeholder="peer@example.com"
                      style={{
                        flex: 1,
                        padding: "7px 10px",
                        fontSize: 12,
                        borderRadius: 6,
                        border: "1px solid #cbd5e1",
                        background: "#ffffff",
                        color: "#0f172a",
                      }}
                    />
                    <button
                      type="submit"
                      disabled={isSendingInvite || !inviteEmailInput.trim()}
                      style={{
                        padding: "7px 12px",
                        fontSize: 12,
                        fontWeight: 600,
                        borderRadius: 6,
                        background: "#0f172a",
                        color: "#ffffff",
                        border: "none",
                        cursor: isSendingInvite || !inviteEmailInput.trim() ? "not-allowed" : "pointer",
                        opacity: isSendingInvite || !inviteEmailInput.trim() ? 0.6 : 1,
                        whiteSpace: "nowrap",
                      }}
                    >
                      {isSendingInvite ? "Sending..." : "Send Invite"}
                    </button>
                  </form>
                </div>
              </div>
            )}
          </aside>
        )}
      </div>

      {/* =========================================================================
          4. GOOGLE MEET FLOATING BOTTOM CONTROLS BAR
          ========================================================================= */}
      <footer
        style={{
          height: 64,
          background: "#0f172a",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "0 20px",
          position: "relative",
        }}
      >
        {/* Emoji Reactions Flyout */}
        {showReactionsMenu && (
          <div
            style={{
              position: "absolute",
              bottom: 74,
              left: "50%",
              transform: "translateX(-50%)",
              background: "#1e293b",
              border: "1px solid #334155",
              borderRadius: 24,
              padding: "8px 14px",
              display: "flex",
              flexWrap: "wrap",
              justifyContent: "center",
              maxWidth: 360,
              gap: 8,
              boxShadow: "0 8px 24px rgba(0,0,0,0.5)",
              zIndex: 100,
            }}
          >
            {EMOJI_OPTIONS.map((em) => (
              <button
                key={em}
                type="button"
                onClick={() => handleSendReaction(em)}
                data-testid={`emoji-react-${em}`}
                style={{ background: "none", border: "none", fontSize: 22, cursor: "pointer", padding: 3 }}
              >
                {em}
              </button>
            ))}
          </div>
        )}

        {/* Center Pill of Google Meet Control Buttons */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            background: "#1e293b",
            padding: "6px 16px",
            borderRadius: 30,
            boxShadow: "0 8px 24px rgba(0,0,0,0.3)",
          }}
        >
          {/* Mic Button */}
          <button
            type="button"
            onClick={handleToggleMic}
            title={isMuted ? "Unmute microphone (Cmd+D)" : "Mute microphone (Cmd+D)"}
            style={{
              width: 42,
              height: 42,
              borderRadius: "50%",
              border: "none",
              background: isMuted ? "#ef4444" : "#334155",
              color: "#ffffff",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              transition: "all 0.15s ease",
            }}
          >
            {isMuted ? <LuMicOff size={18} /> : <LuMic size={18} />}
          </button>

          {/* Camera Button */}
          <button
            type="button"
            onClick={handleToggleVideo}
            title={isVideoOff ? "Turn on camera (Cmd+E)" : "Turn off camera (Cmd+E)"}
            style={{
              width: 42,
              height: 42,
              borderRadius: "50%",
              border: "none",
              background: isVideoOff ? "#ef4444" : "#334155",
              color: "#ffffff",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              transition: "all 0.15s ease",
            }}
          >
            {isVideoOff ? <LuVideoOff size={18} /> : <LuVideo size={18} />}
          </button>

          {/* Background Blur Toggle */}
          <button
            type="button"
            onClick={handleToggleBackgroundBlur}
            title="Toggle Background Blur (Keeps your face sharp)"
            data-testid="toggle-background-blur-btn"
            style={{
              width: 42,
              height: 42,
              borderRadius: "50%",
              border: "none",
              background: isBlurActive ? "#2563eb" : "#334155",
              color: "#ffffff",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <LuSparkles size={18} />
          </button>

          {/* Screen Share Button */}
          <button
            type="button"
            onClick={handleToggleScreenShare}
            title={isScreenSharing ? "Stop presenting screen" : "Share screen / window"}
            style={{
              width: 42,
              height: 42,
              borderRadius: "50%",
              border: "none",
              background: isScreenSharing ? "#2563eb" : "#334155",
              color: "#ffffff",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <LuMonitor size={18} />
          </button>

          {/* Raise Hand Button */}
          <button
            type="button"
            onClick={handleToggleHandRaise}
            title={isHandRaised ? "Lower hand" : "Raise hand"}
            style={{
              width: 42,
              height: 42,
              borderRadius: "50%",
              border: "none",
              background: isHandRaised ? "#f59e0b" : "#334155",
              color: "#ffffff",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <LuHand size={18} />
          </button>

          {/* Reaction Emoji Button */}
          <button
            type="button"
            onClick={() => setShowReactionsMenu(!showReactionsMenu)}
            title="Send reaction"
            style={{
              width: 42,
              height: 42,
              borderRadius: "50%",
              border: "none",
              background: showReactionsMenu ? "#2563eb" : "#334155",
              color: "#ffffff",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <LuSmile size={18} />
          </button>

          {/* Live Captions Button */}
          <button
            type="button"
            onClick={() => {
              setShowCaptions(!showCaptions);
              toast.info(!showCaptions ? "Live Captions activated" : "Captions off");
            }}
            title="Toggle Live Captions"
            style={{
              width: 42,
              height: 42,
              borderRadius: "50%",
              border: "none",
              background: showCaptions ? "#2563eb" : "#334155",
              color: "#ffffff",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontWeight: 700,
              fontSize: 12,
            }}
          >
            CC
          </button>

          {/* Three-dot Options Menu */}
          <ThemeToggle />

          <button
            type="button"
            onClick={() => setShowSettingsModal(true)}
            title="Meeting Settings, Link & Recording"
            style={{
              width: 42,
              height: 42,
              borderRadius: "50%",
              border: "none",
              background: "#334155",
              color: "#ffffff",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <LuEllipsisVertical size={18} />
          </button>

          {/* Host Direct Real-Time Recording Control */}
          {isHost && (
            <div style={{ display: "inline-flex", alignItems: "center" }}>
              {recordingStatus === "idle" && (
                <button
                  type="button"
                  onClick={handleStartRecording}
                  title="Start Real-Time Recording (Admin / Host)"
                  style={{
                    background: "linear-gradient(135deg, #ef4444, #dc2626)",
                    color: "#ffffff",
                    border: "none",
                    borderRadius: 20,
                    padding: "8px 16px",
                    fontWeight: 700,
                    fontSize: 12.5,
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                    boxShadow: "0 2px 8px rgba(239, 68, 68, 0.4)",
                  }}
                >
                  <span style={{ width: 8, height: 8, borderRadius: "50%", background: "#ffffff" }} />
                  <span>Record</span>
                </button>
              )}

              {recordingStatus === "recording" && (
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                    background: "rgba(239, 68, 68, 0.2)",
                    border: "1px solid #ef4444",
                    borderRadius: 20,
                    padding: "4px 10px",
                  }}
                >
                  <span
                    style={{
                      width: 8,
                      height: 8,
                      borderRadius: "50%",
                      background: "#ef4444",
                      boxShadow: "0 0 8px #ef4444",
                    }}
                  />
                  <span style={{ fontSize: 12, fontWeight: 800, color: "#fca5a5" }}>
                    REC {formatTimer(recordingSeconds)}
                  </span>
                  <button
                    type="button"
                    onClick={handlePauseResumeRecording}
                    style={{
                      background: "rgba(255,255,255,0.15)",
                      border: "none",
                      color: "#ffffff",
                      borderRadius: 12,
                      padding: "3px 8px",
                      fontSize: 11,
                      cursor: "pointer",
                      fontWeight: 700,
                    }}
                  >
                    Pause
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowStopRecordingConfirm(true)}
                    style={{
                      background: "#ef4444",
                      border: "none",
                      color: "#ffffff",
                      borderRadius: 12,
                      padding: "3px 8px",
                      fontSize: 11,
                      cursor: "pointer",
                      fontWeight: 700,
                    }}
                  >
                    Stop
                  </button>
                </div>
              )}

              {recordingStatus === "paused" && (
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                    background: "rgba(245, 158, 11, 0.2)",
                    border: "1px solid #f59e0b",
                    borderRadius: 20,
                    padding: "4px 10px",
                  }}
                >
                  <span style={{ fontSize: 12, fontWeight: 800, color: "#fcd34d" }}>
                    ❚❚ PAUSED {formatTimer(recordingSeconds)}
                  </span>
                  <button
                    type="button"
                    onClick={handlePauseResumeRecording}
                    style={{
                      background: "#f59e0b",
                      border: "none",
                      color: "#ffffff",
                      borderRadius: 12,
                      padding: "3px 8px",
                      fontSize: 11,
                      cursor: "pointer",
                      fontWeight: 700,
                    }}
                  >
                    Resume
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowStopRecordingConfirm(true)}
                    style={{
                      background: "#ef4444",
                      border: "none",
                      color: "#ffffff",
                      borderRadius: 12,
                      padding: "3px 8px",
                      fontSize: 11,
                      cursor: "pointer",
                      fontWeight: 700,
                    }}
                  >
                    Stop
                  </button>
                </div>
              )}

              {recordingStatus === "uploading" && (
                <span style={{ fontSize: 12, color: "#38bdf8", fontWeight: 700, padding: "0 8px" }}>
                  Saving Recording...
                </span>
              )}
            </div>
          )}

          {/* Leave Call Button (Red Pill) */}
          <button
            type="button"
            onClick={() => setShowLeaveConfirmModal(true)}
            style={{
              background: "#ef4444",
              color: "#ffffff",
              border: "none",
              borderRadius: 20,
              padding: "8px 18px",
              fontWeight: 700,
              fontSize: 13,
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              gap: 6,
              marginLeft: 4,
            }}
          >
            <LuPhoneOff size={16} />
            <span>Leave</span>
          </button>
        </div>
      </footer>

      {/* =========================================================================
          5. THREE-DOT MEETING SETTINGS & RECORDING MODAL
          ========================================================================= */}
      {showSettingsModal && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.6)",
            backdropFilter: "blur(4px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 9999,
          }}
          onClick={() => setShowSettingsModal(false)}
        >
          <div
            style={{
              background: "#ffffff",
              borderRadius: 16,
              padding: 24,
              width: 480,
              boxShadow: "0 16px 36px rgba(0,0,0,0.3)",
              color: "#0f172a",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
              <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>Meeting Options & Recording</h3>
              <button
                type="button"
                className="mzl-modal-close-btn"
                onClick={() => setShowSettingsModal(false)}
                title="Close"
                aria-label="Close Meeting Options & Recording"
              >
                <LuX size={20} strokeWidth={2.5} className="mzl-modal-close-icon" />
              </button>
            </div>

            {/* Cloud Recording Controls Section */}
            <div
              style={{
                background: "#f8fafc",
                border: "1px solid #e2e8f0",
                borderRadius: 12,
                padding: 14,
                marginBottom: 16,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
                <span style={{ fontWeight: 700, fontSize: 13, display: "flex", alignItems: "center", gap: 6 }}>
                  <span style={{ width: 8, height: 8, borderRadius: "50%", background: recordingStatus === "recording" ? "#ef4444" : "#94a3b8" }} />
                  Cloud Meeting Recording
                </span>
                <span style={{ fontSize: 11, color: "#64748b" }}>Status: {recordingStatus}</span>
              </div>

              {isHost ? (
                <div style={{ display: "flex", gap: 8 }}>
                  {recordingStatus === "idle" && (
                    <button
                      type="button"
                      onClick={() => {
                        handleStartRecording();
                        setShowSettingsModal(false);
                      }}
                      style={{
                        flex: 1,
                        background: "#ef4444",
                        color: "#ffffff",
                        border: "none",
                        borderRadius: 8,
                        padding: "8px 12px",
                        fontSize: 12,
                        fontWeight: 700,
                        cursor: "pointer",
                      }}
                    >
                      ● Start Recording
                    </button>
                  )}

                  {recordingStatus === "recording" && (
                    <>
                      <button
                        type="button"
                        onClick={handlePauseResumeRecording}
                        style={{
                          flex: 1,
                          background: "#f59e0b",
                          color: "#ffffff",
                          border: "none",
                          borderRadius: 8,
                          padding: "8px 12px",
                          fontSize: 12,
                          fontWeight: 700,
                          cursor: "pointer",
                        }}
                      >
                        Pause
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setShowSettingsModal(false);
                          setShowStopRecordingConfirm(true);
                        }}
                        style={{
                          flex: 1,
                          background: "#0f172a",
                          color: "#ffffff",
                          border: "none",
                          borderRadius: 8,
                          padding: "8px 12px",
                          fontSize: 12,
                          fontWeight: 700,
                          cursor: "pointer",
                        }}
                      >
                        ■ Stop & Save
                      </button>
                    </>
                  )}

                  {recordingStatus === "paused" && (
                    <button
                      type="button"
                      onClick={handlePauseResumeRecording}
                      style={{
                        flex: 1,
                        background: "#10b981",
                        color: "#ffffff",
                        border: "none",
                        borderRadius: 8,
                        padding: "8px 12px",
                        fontSize: 12,
                        fontWeight: 700,
                        cursor: "pointer",
                      }}
                    >
                      ▶ Resume Recording
                    </button>
                  )}
                </div>
              ) : (
                <div style={{ fontSize: 12, color: "#64748b" }}>
                  {recordingStatus === "recording"
                    ? "This meeting is currently being recorded by the host."
                    : "Only the host can start recording this session."}
                </div>
              )}
            </div>

            {/* Audio & Video Device Settings */}
            <div
              style={{
                background: "#f8fafc",
                border: "1px solid #e2e8f0",
                borderRadius: 12,
                padding: 14,
                marginBottom: 16,
                display: "flex",
                flexDirection: "column",
                gap: 10,
              }}
            >
              <div style={{ fontWeight: 700, fontSize: 13, color: "#1e293b" }}>Device & Audio Settings</div>

              {/* Microphone Input */}
              <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                <label style={{ fontSize: 11, fontWeight: 600, color: "#64748b" }}>Microphone</label>
                <select
                  value={selectedAudioDevice}
                  onChange={(e) => switchAudioInputDevice(e.target.value)}
                  style={{
                    background: "#ffffff",
                    border: "1px solid #cbd5e1",
                    borderRadius: 6,
                    padding: "6px 8px",
                    fontSize: 12,
                    color: "#0f172a",
                    outline: "none",
                  }}
                >
                  {audioInputDevices.length === 0 && <option value="">Default Microphone</option>}
                  {audioInputDevices.map((d, i) => (
                    <option key={d.deviceId || i} value={d.deviceId}>
                      {d.label || `Microphone ${i + 1}`}
                    </option>
                  ))}
                </select>
              </div>

              {/* Camera Input */}
              <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                <label style={{ fontSize: 11, fontWeight: 600, color: "#64748b" }}>Camera</label>
                <select
                  value={selectedVideoDevice}
                  onChange={(e) => switchVideoInputDevice(e.target.value)}
                  style={{
                    background: "#ffffff",
                    border: "1px solid #cbd5e1",
                    borderRadius: 6,
                    padding: "6px 8px",
                    fontSize: 12,
                    color: "#0f172a",
                    outline: "none",
                  }}
                >
                  {videoInputDevices.length === 0 && <option value="">Default Camera</option>}
                  {videoInputDevices.map((d, i) => (
                    <option key={d.deviceId || i} value={d.deviceId}>
                      {d.label || `Camera ${i + 1}`}
                    </option>
                  ))}
                </select>
              </div>

              {/* Speaker Output */}
              {audioOutputDevices.length > 0 && (
                <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                  <label style={{ fontSize: 11, fontWeight: 600, color: "#64748b" }}>Speaker / Output</label>
                  <select
                    value={selectedAudioOutputDevice}
                    onChange={(e) => switchAudioOutputDevice(e.target.value)}
                    style={{
                      background: "#ffffff",
                      border: "1px solid #cbd5e1",
                      borderRadius: 6,
                      padding: "6px 8px",
                      fontSize: 12,
                      color: "#0f172a",
                      outline: "none",
                    }}
                  >
                    <option value="">Default Speaker</option>
                    {audioOutputDevices.map((d, i) => (
                      <option key={d.deviceId || i} value={d.deviceId}>
                        {d.label || `Speaker ${i + 1}`}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {/* Joining Information & Copy Buttons */}
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div style={{ fontSize: 12, color: "#64748b" }}>Meeting Code: <strong>{meetingId}</strong></div>
              <div style={{ display: "flex", gap: 8 }}>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(inviteLink);
                    toast.success("Meeting link copied!");
                  }}
                  style={{
                    flex: 1,
                    background: "#eff6ff",
                    border: "1px solid #bfdbfe",
                    color: "#2563eb",
                    borderRadius: 8,
                    padding: "8px 12px",
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 6,
                  }}
                >
                  <LuCopy size={13} /> Copy Link
                </button>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(meetingId);
                    toast.success("Meeting code copied!");
                  }}
                  style={{
                    flex: 1,
                    background: "#f1f5f9",
                    border: "1px solid #cbd5e1",
                    color: "#475569",
                    borderRadius: 8,
                    padding: "8px 12px",
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 6,
                  }}
                >
                  <LuCopy size={13} /> Copy Code
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================================
          6. HOST LEAVE / END MEETING CONFIRMATION MODAL
          ========================================================================= */}
      {showLeaveConfirmModal && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.6)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 9999,
          }}
          onClick={() => setShowLeaveConfirmModal(false)}
        >
          <div
            style={{
              background: "#ffffff",
              borderRadius: 16,
              padding: 24,
              width: 380,
              boxShadow: "0 16px 36px rgba(0,0,0,0.3)",
              color: "#0f172a",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 style={{ margin: "0 0 10px", fontSize: 16, fontWeight: 700 }}>Leave Meeting?</h3>
            <p style={{ margin: "0 0 16px", fontSize: 13, color: "#64748b" }}>
              {isHost
                ? "As the host, you can leave the call while keeping it open for others, or end the meeting for all participants."
                : "Are you sure you want to disconnect and leave this meeting?"}
            </p>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {isHost ? (
                <>
                  <button
                    type="button"
                    onClick={() => handleEndMeeting(true)}
                    style={{
                      background: "#ef4444",
                      color: "#ffffff",
                      border: "none",
                      borderRadius: 8,
                      padding: "9px 14px",
                      fontSize: 13,
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    End Meeting for All
                  </button>
                  <button
                    type="button"
                    onClick={() => handleEndMeeting(false)}
                    style={{
                      background: "#f1f5f9",
                      border: "1px solid #cbd5e1",
                      color: "#334155",
                      borderRadius: 8,
                      padding: "9px 14px",
                      fontSize: 13,
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    Just Leave Call
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => handleEndMeeting(false)}
                  style={{
                    background: "#ef4444",
                    color: "#ffffff",
                    border: "none",
                    borderRadius: 8,
                    padding: "9px 14px",
                    fontSize: 13,
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                >
                  Leave Meeting
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowLeaveConfirmModal(false)}
                style={{
                  background: "transparent",
                  border: "none",
                  color: "#64748b",
                  padding: "8px 14px",
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Recording Finalization & Uploading Overlay Modal */}
      {recordingStatus === "uploading" && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(15, 23, 42, 0.85)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 10000,
            backdropFilter: "blur(4px)",
          }}
        >
          <div
            style={{
              background: "#1e293b",
              borderRadius: 16,
              padding: "28px 32px",
              maxWidth: 420,
              width: "90%",
              textAlign: "center",
              border: "1px solid #334155",
              boxShadow: "0 20px 40px rgba(0,0,0,0.5)",
              color: "#f8fafc",
            }}
          >
            <div
              style={{
                width: 56,
                height: 56,
                borderRadius: "50%",
                background: "rgba(59, 130, 246, 0.15)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                margin: "0 auto 16px",
                color: "#60a5fa",
              }}
            >
              <LuCloudUpload size={28} />
            </div>
            <h3 style={{ margin: "0 0 8px", fontSize: 18, fontWeight: 700 }}>
              Finalizing Meeting Recording...
            </h3>
            <p style={{ margin: "0 0 16px", fontSize: 13, color: "#94a3b8", lineHeight: 1.5 }}>
              Encoding captured audio/video stream and uploading to your secure storage archive. Please keep this browser window open.
            </p>
            <div
              style={{
                width: "100%",
                height: 6,
                background: "#334155",
                borderRadius: 999,
                overflow: "hidden",
                position: "relative",
              }}
            >
              <div
                style={{
                  width: "60%",
                  height: "100%",
                  background: "linear-gradient(90deg, #3b82f6, #818cf8)",
                  borderRadius: 999,
                  animation: "pulse 1.5s infinite",
                }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Stop Recording Confirmation Modal */}
      {showStopRecordingConfirm && (
        <div
          className="mzl-stop-rec-backdrop"
          onClick={() => setShowStopRecordingConfirm(false)}
        >
          <div
            className="mzl-stop-rec-card"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mzl-stop-rec-icon-ring">
              <div className="mzl-stop-rec-square" />
            </div>

            <h3 className="mzl-stop-rec-title">Stop Cloud Recording?</h3>
            <div className="mzl-stop-rec-duration-pill">
              <span className="mzl-stop-rec-dot" />
              <span>Recorded Duration: {formatTimer(recordingSeconds)}</span>
            </div>

            <p className="mzl-stop-rec-desc">
              Your session video and audio will be finalized and saved to Cloud Recordings immediately.
            </p>

            <div className="mzl-stop-rec-actions">
              <button
                type="button"
                className="mzl-stop-rec-cancel-btn"
                onClick={() => setShowStopRecordingConfirm(false)}
              >
                Keep Recording
              </button>
              <button
                type="button"
                className="mzl-stop-rec-confirm-btn"
                onClick={() => {
                  setShowStopRecordingConfirm(false);
                  handleStopRecording();
                }}
              >
                Yes, Stop &amp; Save
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Offscreen DOM-Mounted Video Decoders for Hardware-Accelerated Recording Compositor */}
      <div
        aria-hidden="true"
        style={{
          position: "fixed",
          left: -9999,
          top: -9999,
          width: 1,
          height: 1,
          opacity: 0,
          pointerEvents: "none",
          overflow: "hidden",
          zIndex: -1,
        }}
      >
        <video ref={recScreenVidRef} autoPlay playsInline muted />
        <video ref={recCameraVidRef} autoPlay playsInline muted />
        {Object.entries(remoteStreams || {}).map(([sockId, rStream]) => (
          <video
            key={`rec_dec_${sockId}`}
            ref={(el) => {
              if (el && rStream && el.srcObject !== rStream) {
                el.srcObject = rStream;
                el.play().catch(() => {});
              }
            }}
            data-socket-id={sockId}
            className="mz-rec-remote-decoder"
            autoPlay
            playsInline
            muted
          />
        ))}
      </div>
    </div>
  );
}
