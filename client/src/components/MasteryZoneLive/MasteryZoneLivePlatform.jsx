import React, { useState, useEffect, useRef } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { getSharedSocket, releaseSharedSocket } from "../../utils/socketClient";
import { toast } from "react-toastify";
import { LuCircleAlert } from "react-icons/lu";
import MasteryZoneLiveLanding from "./MasteryZoneLiveLanding";
import MasteryZoneLiveMeeting from "./MasteryZoneLiveMeeting";
import MasteryZoneGlobalLoader from "../MasteryZoneGlobalLoader";
import { deduplicatedFetch } from "../../utils/apiClient";
import "./masteryZoneLive.css";

const getBackendUrl = () => {
  if (import.meta.env.VITE_API_URL) return import.meta.env.VITE_API_URL;
  if (typeof window !== "undefined" && window.location.hostname.includes("vercel.app")) {
    return "https://mastery-zone-api.onrender.com";
  }
  return "";
};

const API_BASE = getBackendUrl();
const SOCKET_SERVER_URL = API_BASE || (typeof window !== "undefined" ? window.location.origin : "");

export default function MasteryZoneLivePlatform({ initialMeetingId = null }) {
  const params = useParams();
  const navigate = useNavigate();
  const meetingIdFromRoute = initialMeetingId || params?.meetingId || null;

  const [activeMeetingId, setActiveMeetingId] = useState(meetingIdFromRoute);
  const [validatedMeetingData, setValidatedMeetingData] = useState(null);
  const validatedForRouteRef = React.useRef("");
  const [currentUser, setCurrentUser] = useState(() => {
    try {
      const raw = sessionStorage.getItem("user") || localStorage.getItem("user");
      if (raw) {
        const u = JSON.parse(raw);
        const name = u.fullName || u.username || u.name || localStorage.getItem("userName") || "Learner";
        const email = u.email || localStorage.getItem("userEmail") || "learner@masteryzone.com";
        const avatar = u.avatar || u.avatarUrl || "";
        return { ...u, name, fullName: u.fullName || name, email, avatar };
      }
    } catch {}
    return null;
  });
  const [socket, setSocket] = useState(null);
  const [isLoadingUser, setIsLoadingUser] = useState(() => {
    try {
      return !(sessionStorage.getItem("user") || localStorage.getItem("user"));
    } catch {
      return true;
    }
  });
  const [isActionPending, setIsActionPending] = useState(false);
  const [meetingError, setMeetingError] = useState(null);
  const [isValidatingMeeting, setIsValidatingMeeting] = useState(
    Boolean(meetingIdFromRoute && !validatedForRouteRef.current)
  );

  // 1. Fetch authenticated user profile
  useEffect(() => {
    let active = true;
    const token = sessionStorage.getItem("token") || localStorage.getItem("token") || "";

    async function fetchUser() {
      try {
        if (token) {
          const res = await deduplicatedFetch(`${API_BASE}/auth/me`, {
            headers: { Authorization: `Bearer ${token}` },
            cacheTtlMs: 3500,
          });
          if (res.ok) {
            const data = await res.json();
            if (active && data?.user) {
              const u = data.user;
              const name = u.fullName || u.username || u.name || localStorage.getItem("userName") || "Learner";
              const email = u.email || localStorage.getItem("userEmail") || "learner@masteryzone.com";
              const avatar = u.avatar || u.avatarUrl || "";
              setCurrentUser({ ...u, name, fullName: u.fullName || name, email, avatar });
              setIsLoadingUser(false);
              return;
            }
          }
        }
      } catch (err) {
        console.warn("Could not load user profile:", err);
      }

      // Guest / Fallback user with persistent session identity
      if (active) {
        const storedUser = localStorage.getItem("user");
        if (storedUser) {
          try {
            const u = JSON.parse(storedUser);
            const name = u.fullName || u.username || u.name || localStorage.getItem("userName") || "Learner";
            const email = u.email || localStorage.getItem("userEmail") || "learner@masteryzone.com";
            const avatar = u.avatar || u.avatarUrl || "";
            setCurrentUser({ ...u, name, fullName: u.fullName || name, email, avatar });
            setIsLoadingUser(false);
            return;
          } catch {}
        }

        let persistentGuest = null;
        try {
          const raw = localStorage.getItem("mz_persistent_guest");
          if (raw) persistentGuest = JSON.parse(raw);
        } catch {}

        if (!persistentGuest || !persistentGuest._id) {
          persistentGuest = {
            _id: "guest_" + Math.random().toString(36).substring(2, 10),
            fullName: "Guest User",
            username: "guest_user",
            email: "guest@masteryzone.com",
          };
          localStorage.setItem("mz_persistent_guest", JSON.stringify(persistentGuest));
        }

        setCurrentUser(persistentGuest);
        setIsLoadingUser(false);
      }
    }

    fetchUser();
    return () => {
      active = false;
    };
  }, []);

  // 2. Initialize Socket.io connection via shared client
  useEffect(() => {
    const token = sessionStorage.getItem("token") || localStorage.getItem("token") || "";
    const s = getSharedSocket(SOCKET_SERVER_URL, {
      auth: { token },
    });

    const handleConnect = () => {
      console.log("⚡ Mastery Zone Live Socket connected:", s.id);
      if (currentUser) {
        s.emit("register_user_session", {
          token,
          userId: currentUser._id || currentUser.id,
        });
      }
    };

    s.on("connect", handleConnect);
    if (s.connected) {
      handleConnect();
    }

    setSocket(s);

    return () => {
      s.off("connect", handleConnect);
      releaseSharedSocket(s);
    };
  }, [currentUser?._id || currentUser?.id]);

  // Validate and sync route param changes for meeting links and browser refreshes
  useEffect(() => {
    let active = true;
    if (!meetingIdFromRoute) {
      validatedForRouteRef.current = "";
      setValidatedMeetingData(null);
      setActiveMeetingId(null);
      setMeetingError(null);
      setIsValidatingMeeting(false);
      return;
    }

    let cleanCode = String(meetingIdFromRoute || "").trim().split("?")[0].toLowerCase();
    if (cleanCode.includes("/meeting/")) {
      cleanCode = cleanCode.split("/meeting/").pop().split("?")[0].split("/")[0];
    }
    const alphanumeric = cleanCode.replace(/[^a-z0-9]/g, "");
    if (alphanumeric.length === 10) {
      cleanCode = `${alphanumeric.slice(0, 3)}-${alphanumeric.slice(3, 7)}-${alphanumeric.slice(7, 10)}`;
    }

    // Fast path: already created or joined via Landing/Platform in this navigation
    if (validatedForRouteRef.current === cleanCode && activeMeetingId === cleanCode) {
      setMeetingError(null);
      setIsValidatingMeeting(false);
      return;
    }

    async function validateAndJoinMeeting() {
      setIsValidatingMeeting(true);
      setMeetingError(null);
      try {
        const token = sessionStorage.getItem("token") || localStorage.getItem("token") || "";
        const inviteToken = new URLSearchParams(window.location.search).get("inviteToken") || "";
        const effectiveUserName = currentUser?.fullName || currentUser?.username || localStorage.getItem("userName") || "Learner";
        const effectiveUserId = currentUser?._id || currentUser?.id || localStorage.getItem("userId") || "";

        // Validate meeting existence, status, and host role without prematurely joining before Pre-Join Lobby
        let joinRes;
        try {
          joinRes = await fetch(`${API_BASE}/api/meetings/${cleanCode}${inviteToken ? `?inviteToken=${encodeURIComponent(inviteToken)}` : ""}`, {
            method: "GET",
            headers: {
              ...(token ? { Authorization: `Bearer ${token}` } : {}),
            },
          });
        } catch {
          joinRes = await fetch(`/api/meetings/${cleanCode}${inviteToken ? `?inviteToken=${encodeURIComponent(inviteToken)}` : ""}`, {
            method: "GET",
            headers: {
              ...(token ? { Authorization: `Bearer ${token}` } : {}),
            },
          });
        }

        if (!active) return;

        const data = await joinRes.json().catch(() => ({}));

        if (joinRes.status === 404) {
          setMeetingError({
            type: "not_found",
            title: "Meeting Not Found",
            message: data.message || "The meeting link or ID is invalid or does not exist. Please check your link or start a new meeting.",
          });
          setIsValidatingMeeting(false);
          return;
        }

        if (joinRes.status === 401) {
          setMeetingError({
            type: "unauthorized",
            title: "Authentication Required",
            message: data.message || "Please sign in to your Mastery Zone account to join this meeting.",
          });
          setIsValidatingMeeting(false);
          return;
        }

        if (joinRes.status === 410 || data.isEnded || data.meeting?.status === "ended") {
          const uid = currentUser?._id || currentUser?.id || localStorage.getItem("userId");
          const isHost = Boolean(data.isHost || (uid && String(data.meeting?.hostUserId) === String(uid)));
          if (!isHost) {
            setMeetingError({
              type: "ended",
              title: "Meeting Has Ended",
              message: data.message || "This live collaboration session has concluded and is no longer available to join.",
            });
            setIsValidatingMeeting(false);
            return;
          }
        }

        if (!joinRes.ok) {
          setMeetingError({
            type: joinRes.status === 403 ? "forbidden" : "error",
            title: joinRes.status === 403 ? "Private Meeting — Access Denied" : "Unable to Join Meeting",
            message: data.message || data.error || `Server returned HTTP ${joinRes.status} while validating the meeting.`,
          });
          setIsValidatingMeeting(false);
          return;
        }

        if (active) {
          const actualId = data.meeting?.meetingId || cleanCode;
          validatedForRouteRef.current = actualId;
          setValidatedMeetingData(data.meeting ? { ...data.meeting, isHost: data.isHost } : null);
          if (data.isHost) {
            sessionStorage.setItem(`mz_host_${actualId}`, "true");
          } else {
            sessionStorage.removeItem(`mz_host_${actualId}`);
          }
          setActiveMeetingId(actualId);
          setMeetingError(null);
          setIsValidatingMeeting(false);
        }
      } catch (err) {
        if (active) {
          setMeetingError({
            type: "error",
            title: "Unable to Join Meeting",
            message: err.message || "Failed to validate meeting link. Please check your network connection.",
          });
          setIsValidatingMeeting(false);
        }
      }
    }

    if (!isLoadingUser) {
      validateAndJoinMeeting();
    }
    return () => {
      active = false;
    };
  }, [meetingIdFromRoute, isLoadingUser]);

  // 3. Action Handlers
  const handleStartMeeting = async ({ title, groupKey }) => {
    if (isActionPending) return;
    setIsActionPending(true);
    try {
      const token = sessionStorage.getItem("token") || localStorage.getItem("token") || "";
      const effectiveUserId = currentUser?._id || currentUser?.id || localStorage.getItem("userId") || "";
      const effectiveHostName = currentUser?.fullName || currentUser?.username || localStorage.getItem("userName") || "Host";

      const payload = {
        title: title || "Live Practice Session",
        groupKey: groupKey || "dsa",
        userId: effectiveUserId,
        hostName: effectiveHostName,
      };

      let res;
      try {
        res = await fetch(`${API_BASE}/api/meetings/create`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify(payload),
        });
      } catch (directErr) {
        // Fallback to relative URL if direct API call had connection failure
        res = await fetch("/api/meetings/create", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify(payload),
        });
      }

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.message || errData.error || "Failed to create meeting session");
      }

      const data = await res.json().catch(() => ({}));
      const newId = data.meetingId || data.meeting?.meetingId;
      if (!newId) throw new Error("Invalid meeting id returned by server");

      validatedForRouteRef.current = newId;
      setValidatedMeetingData(data.meeting ? { ...data.meeting, isHost: true } : null);
      sessionStorage.setItem(`mz_host_${newId}`, "true");
      toast.success(`Meeting created: ${newId}`);
      setActiveMeetingId(newId);
      if (window.location.pathname.startsWith("/live") || window.location.pathname.startsWith("/meeting")) {
        navigate(`/meeting/${newId}`);
      }
      return data;
    } catch (err) {
      toast.error(err.message || "Failed to start meeting");
      throw err;
    } finally {
      setIsActionPending(false);
    }
  };

  const handleJoinMeetingById = async (code) => {
    if (isActionPending) return;
    setIsActionPending(true);
    try {
      const rawCode = String(code || "").trim();
      let inviteToken = "";
      try {
        if (rawCode.includes("?") && rawCode.includes("inviteToken=")) {
          inviteToken = new URLSearchParams(rawCode.split("?")[1] || "").get("inviteToken") || "";
        }
      } catch {}

      let cleanCode = rawCode.split("?")[0].trim().toLowerCase();
      if (cleanCode.includes("/meeting/")) {
        cleanCode = cleanCode.split("/meeting/").pop().split("?")[0].split("/")[0];
      }
      const alphanumeric = cleanCode.replace(/[^a-z0-9]/g, "");
      if (alphanumeric.length === 10) {
        cleanCode = `${alphanumeric.slice(0, 3)}-${alphanumeric.slice(3, 7)}-${alphanumeric.slice(7, 10)}`;
      }

      const token = sessionStorage.getItem("token") || localStorage.getItem("token") || "";
      const effectiveUserId = currentUser?._id || currentUser?.id || localStorage.getItem("userId") || "";
      const effectiveUserName = currentUser?.fullName || currentUser?.username || localStorage.getItem("userName") || "Learner";

      const payload = {
        fullName: effectiveUserName,
        guestId: effectiveUserId,
        ...(inviteToken ? { inviteToken } : {}),
      };

      let res;
      try {
        res = await fetch(`${API_BASE}/api/meetings/${cleanCode}/join`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify(payload),
        });
      } catch (directErr) {
        res = await fetch(`/api/meetings/${cleanCode}/join`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify(payload),
        });
      }

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.message || errData.error || "Could not join meeting");
      }

      const data = await res.json().catch(() => ({}));
      const actualMeetingId = data.meeting?.meetingId || cleanCode;
      validatedForRouteRef.current = actualMeetingId;
      setValidatedMeetingData(data.meeting ? { ...data.meeting, isHost: data.isHost } : null);
      if (data.isHost) {
        sessionStorage.setItem(`mz_host_${actualMeetingId}`, "true");
      } else {
        sessionStorage.removeItem(`mz_host_${actualMeetingId}`);
      }
      // Ensure joining via link/code always lands on the Pre-Join Lobby first
      sessionStorage.removeItem(`mz_joined_${actualMeetingId}`);
      setActiveMeetingId(actualMeetingId);
      if (window.location.pathname.startsWith("/live") || window.location.pathname.startsWith("/meeting")) {
        navigate(`/meeting/${actualMeetingId}${inviteToken ? `?inviteToken=${encodeURIComponent(inviteToken)}` : ""}`);
      }
    } catch (err) {
      toast.error(err.message || "Meeting code invalid or inactive");
    } finally {
      setIsActionPending(false);
    }
  };

  const handleLeaveMeeting = () => {
    try {
      document.querySelectorAll("video, audio").forEach((el) => {
        if (el.srcObject && typeof el.srcObject.getTracks === "function") {
          el.srcObject.getTracks().forEach((t) => {
            try { t.stop(); t.enabled = false; } catch {}
          });
          el.srcObject = null;
        }
      });
    } catch (e) {
      console.warn("Media shutdown warning:", e);
    }
    setActiveMeetingId(null);
    setMeetingError(null);
    if (window.location.pathname.startsWith("/meeting")) {
      const token = localStorage.getItem("token") || sessionStorage.getItem("token");
      if (token) {
        navigate("/live", { replace: true });
      } else {
        navigate("/", { replace: true });
      }
    }
  };

  const handleNavigateHome = () => {
    navigate("/home", { replace: true });
  };

  if (isLoadingUser || isValidatingMeeting) {
    return (
      <MasteryZoneGlobalLoader
        message={isValidatingMeeting ? "Joining secure meeting room..." : "Loading Mastery Zone Live..."}
      />
    );
  }

  if (meetingError) {
    return (
      <div className="mzl-container" style={{ alignItems: "center", justifyContent: "center", padding: 24, minHeight: "100vh" }}>
        <div style={{ maxWidth: 460, width: "100%", background: "#ffffff", border: "1px solid #e2e8f0", borderRadius: 16, padding: "36px 28px", textAlign: "center", boxShadow: "0 10px 30px rgba(15, 23, 42, 0.08)" }}>
          <div style={{ width: 56, height: 56, borderRadius: "50%", background: "#fee2e2", color: "#ef4444", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 16px" }}>
            <LuCircleAlert size={30} />
          </div>
          <h2 style={{ fontSize: 20, fontWeight: 800, color: "#0f172a", margin: "0 0 8px" }}>
            {meetingError.title}
          </h2>
          <p style={{ fontSize: 13.5, color: "#64748b", lineHeight: 1.5, margin: "0 0 24px" }}>
            {meetingError.message}
          </p>
          <div style={{ display: "flex", gap: 12 }}>
            <button
              type="button"
              onClick={() => {
                setMeetingError(null);
                navigate("/live", { replace: true });
              }}
              style={{ flex: 1, padding: "10px 16px", borderRadius: 8, background: "#2563eb", color: "#ffffff", border: "none", fontWeight: 700, cursor: "pointer", fontSize: 13 }}
            >
              Live Platform
            </button>
            <button
              type="button"
              onClick={() => navigate("/home", { replace: true })}
              style={{ flex: 1, padding: "10px 16px", borderRadius: 8, background: "#f1f5f9", color: "#334155", border: "1px solid #cbd5e1", fontWeight: 600, cursor: "pointer", fontSize: 13 }}
            >
              Dashboard
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mzl-platform-root">
      {activeMeetingId ? (
        <MasteryZoneLiveMeeting
          key={activeMeetingId}
          meetingId={activeMeetingId}
          currentUser={currentUser}
          socket={socket}
          initialMeetingData={validatedMeetingData}
          onLeaveMeeting={handleLeaveMeeting}
        />
      ) : (
        <MasteryZoneLiveLanding
          currentUser={currentUser}
          onStartMeeting={handleStartMeeting}
          onJoinMeetingById={handleJoinMeetingById}
          onNavigateHome={handleNavigateHome}
        />
      )}
    </div>
  );
}
