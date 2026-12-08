import React, { useState, useEffect, useRef } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  LuBookOpen,
  LuZap,
  LuTrophy,
  LuRocket,
  LuShieldCheck,
  LuArrowRight,
  LuCirclePlay,
  LuCode,
  LuClock,
  LuCheck,
  LuX,
  LuCompass,
  LuGraduationCap,
  LuLayers,
  LuTerminal,
  LuFolderGit2,
  LuAward,
  LuMail,
  LuMessageSquare,
  LuLifeBuoy,
  LuPlay,
} from "react-icons/lu";

import logoIcon from "../assets/logo_icon_transparent.png";
import heroPedestalArt from "../assets/hero_laptop_4k.svg";
import bannerPython from "../assets/course_banner_python_opt.jpg";
import bannerJava from "../assets/course_banner_java_opt.jpg";
import bannerCpp from "../assets/course_banner_cpp_opt.jpg";
import bannerDsa from "../assets/course_banner_dsa_opt.jpg";
import ctaMortarboardCap from "../assets/cta_mortarboard_cap.png";

import "./LandingPage.css";
import { verifyActiveSession } from "../utils/sessionAuth.js";
import ThemeToggle from "./ThemeToggle.jsx";
import PlatformWalkthroughModal from "./PlatformWalkthroughModal.jsx";

const LandingPage = () => {
  const navigate = useNavigate();
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [supportModalOpen, setSupportModalOpen] = useState(false);
  const [tourModalOpen, setTourModalOpen] = useState(false);
  const [exploreIntroPhase, setExploreIntroPhase] = useState("idle"); // "idle" | "focusing" | "arrived" | "pressed"
  const [exploreSpot, setExploreSpot] = useState({ x: "50%", y: "50%", startX: "65%", startY: "70%" });
  const exploreBtnRef = useRef(null);
  const exploreTimersRef = useRef([]);

  const playSubtleClickSfx = () => {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(1450, now);
      osc.frequency.exponentialRampToValueAtTime(320, now + 0.045);
      gain.gain.setValueAtTime(0.16, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.055);
      setTimeout(() => ctx.close().catch(() => {}), 150);
    } catch {}
  };

  useEffect(() => {
    return () => {
      exploreTimersRef.current.forEach((id) => clearTimeout(id));
    };
  }, []);

  const handleExplorePlatformClick = () => {
    if (exploreIntroPhase !== "idle") return;
    const btn = exploreBtnRef.current;
    if (btn) {
      const rect = btn.getBoundingClientRect();
      const cx = Math.round(rect.left + rect.width / 2);
      const cy = Math.round(rect.top + rect.height / 2);
      setExploreSpot({
        x: `${cx}px`,
        y: `${cy}px`,
        startX: `${cx}px`,
        startY: `${cy}px`,
      });
    }
    exploreTimersRef.current.forEach((id) => clearTimeout(id));
    exploreTimersRef.current = [];
    setExploreIntroPhase("focusing");

    exploreTimersRef.current.push(
      setTimeout(() => {
        playSubtleClickSfx();
        setExploreIntroPhase("pressed");
      }, 340),
      setTimeout(() => {
        setExploreIntroPhase("idle");
        setTourModalOpen(true);
      }, 680)
    );
  };
  const [videoFailed, setVideoFailed] = useState(false);
  const [shouldRenderVideo, setShouldRenderVideo] = useState(() => {
    if (typeof window === "undefined") return false;
    const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    const isSmallMobile = window.matchMedia?.("(max-width: 768px)")?.matches;
    const saveData = Boolean(navigator.connection?.saveData);
    return !reducedMotion && !isSmallMobile && !saveData;
  });
  const bgVideoRef = useRef(null);

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    const mobileQuery = window.matchMedia("(max-width: 768px)");

    const updateVideoPreference = () => {
      const saveData = Boolean(navigator.connection?.saveData);
      setShouldRenderVideo(!motionQuery.matches && !mobileQuery.matches && !saveData);
    };

    updateVideoPreference();
    motionQuery.addEventListener?.("change", updateVideoPreference);
    mobileQuery.addEventListener?.("change", updateVideoPreference);
    return () => {
      motionQuery.removeEventListener?.("change", updateVideoPreference);
      mobileQuery.removeEventListener?.("change", updateVideoPreference);
    };
  }, []);

  useEffect(() => {
    const videoEl = bgVideoRef.current;
    if (!videoEl || !shouldRenderVideo || videoFailed) return;
    videoEl.muted = true;
    const playPromise = videoEl.play();
    if (playPromise && typeof playPromise.catch === "function") {
      playPromise.catch(() => {
        // Fallback gracefully to poster/gradient if browser blocks autoplay
      });
    }
  }, [shouldRenderVideo, videoFailed]);

  useEffect(() => {
    let isMounted = true;
    verifyActiveSession().then((isActive) => {
      if (isMounted) {
        setIsAuthenticated(isActive);
      }
    });
    return () => {
      isMounted = false;
    };
  }, []);

  // Dashboard navigation follows strict auth logic:
  // Authenticated -> /home (or /coding), Unauthenticated -> /login
  const handleDashboardClick = () => {
    if (isAuthenticated) {
      navigate("/home");
    } else {
      navigate("/login", { state: { from: { pathname: "/home" } } });
    }
  };

  const handleStartLearning = () => {
    if (isAuthenticated) {
      navigate("/coding");
    } else {
      navigate("/signup");
    }
  };

  const handleCourseClick = (trackId) => {
    if (isAuthenticated) {
      navigate(`/coding?track=${trackId}`);
    } else {
      navigate("/login", { state: { from: { pathname: `/coding?track=${trackId}` } } });
    }
  };

  const scrollToCourses = () => {
    const el = document.getElementById("courses");
    if (el) {
      el.scrollIntoView({ behavior: "smooth" });
    }
  };

  /* ══════════════════════════════════════════════════════════════
     PLATFORM FEATURE CARDS (EXACT 5 FROM REFERENCE)
     ══════════════════════════════════════════════════════════════ */
  const featureCards = [
    {
      id: "expert-courses",
      icon: <LuBookOpen size={22} color="#4f46e5" />,
      iconBg: "var(--mz-indigo-bg)",
      title: "Expert-Led Courses",
      description: "Master DSA and core programming concepts.",
      onClick: scrollToCourses,
    },
    {
      id: "coding-challenges",
      icon: <LuZap size={22} color="#2563eb" />,
      iconBg: "var(--mz-blue-bg)",
      title: "Coding Challenges",
      description: "Sharpen your problem-solving skills with real challenges.",
      onClick: () => navigate(isAuthenticated ? "/coding?tab=challenges" : "/login", { state: { from: { pathname: "/coding?tab=challenges" } } }),
    },
    {
      id: "coding-competitions",
      icon: <LuTrophy size={22} color="#d97706" />,
      iconBg: "var(--mz-amber-bg)",
      title: "Coding Competitions",
      description: "Test your skills in exciting competitions.",
      onClick: () => navigate(isAuthenticated ? "/certificates" : "/login", { state: { from: { pathname: "/certificates" } } }),
    },
    {
      id: "real-projects",
      icon: <LuRocket size={22} color="#7c3aed" />,
      iconBg: "var(--mz-purple-bg)",
      title: "Real Projects",
      description: "Build real-world projects and boost your portfolio.",
      onClick: () => navigate(isAuthenticated ? "/coding?tab=projects" : "/login", { state: { from: { pathname: "/coding?tab=projects" } } }),
    },
    {
      id: "secure-trusted",
      icon: <LuShieldCheck size={22} color="#16a34a" />,
      iconBg: "var(--mz-green-bg)",
      title: "Secure & Trusted",
      description: "A safe and reliable platform for your learning journey.",
      onClick: () => navigate("/verify/demo"),
    },
  ];

  /* ══════════════════════════════════════════════════════════════
     FEATURED CODING COURSES (EXACT 4 FROM REFERENCE)
     ══════════════════════════════════════════════════════════════ */
  const featuredCourses = [
    {
      id: "python",
      bannerImg: bannerPython,
      badge: "Popular",
      badgeBg: "#4f46e5",
      title: "Python Programming",
      description: "From basics to advanced",
      duration: "40+ hrs",
    },
    {
      id: "java",
      bannerImg: bannerJava,
      badge: "Trending",
      badgeBg: "#ea580c",
      title: "Java Development",
      description: "Build powerful applications",
      duration: "50+ hrs",
    },
    {
      id: "cpp",
      bannerImg: bannerCpp,
      title: "C++ Mastery",
      description: "Master C++ programming",
      duration: "45+ hrs",
    },
    {
      id: "dsa",
      bannerImg: bannerDsa,
      title: "Data Structures & Algorithms",
      description: "Crack DSA with ease",
      duration: "60+ hrs",
    },
  ];

  return (
    <div className="mz-ref-landing">
      {/* 4K Seamless Looping Animated Background Video */}
      {shouldRenderVideo && !videoFailed && (
        <div className="mz-bg-video-layer" aria-hidden="true">
          <video
            ref={bgVideoRef}
            className="mz-bg-video"
            src="/videos/mastery-zone-bg.mp4?v=2"
            poster="/videos/mastery-zone-bg-poster.jpg?v=2"
            autoPlay
            muted
            loop
            playsInline
            preload="metadata"
            onError={() => setVideoFailed(true)}
          />
          <div className="mz-bg-video-overlay" />
        </div>
      )}

      {/* Soft Ambient Radial Glows */}
      <div className="mz-ambient-glow glow-top" aria-hidden="true" />
      <div className="mz-ambient-glow glow-right" aria-hidden="true" />
      <div className="mz-ambient-glow glow-bottom" aria-hidden="true" />

      {/* Subtle Dot Grids (Decorative accents from reference) */}
      <div className="mz-dot-grid grid-top-left" aria-hidden="true" />
      <div className="mz-dot-grid grid-bottom-right" aria-hidden="true" />

      {/* =================================================================
          HEADER / NAVIGATION
          - Logo and branding on the left
          - Courses, Practice, Projects, Assessments, Help & Support
          - Prominent "Go to Dashboard ->" on the right
          ================================================================= */}
      <header className="mz-ref-navbar">
        <div className="mz-nav-wrapper">
          {/* Logo on Left */}
          <Link to="/" className="mz-ref-brand" aria-label="Mastery Zone Homepage">
            <img src={logoIcon} alt="Mastery Zone" className="mz-brand-icon" />
            <span className="mz-brand-text">Mastery Zone</span>
          </Link>

          {/* Center Navigation Links */}
          <nav className="mz-ref-nav-links" aria-label="Main Navigation">
            <button
              type="button"
              className="mz-ref-nav-item active"
              onClick={scrollToCourses}
            >
              Courses
            </button>
            <button
              type="button"
              className="mz-ref-nav-item"
              onClick={() => navigate(isAuthenticated ? "/coding?tab=challenges" : "/login", { state: { from: { pathname: "/coding?tab=challenges" } } })}
            >
              Practice
            </button>
            <button
              type="button"
              className="mz-ref-nav-item"
              onClick={() => navigate(isAuthenticated ? "/coding?tab=projects" : "/login", { state: { from: { pathname: "/coding?tab=projects" } } })}
            >
              Projects
            </button>
            <button
              type="button"
              className="mz-ref-nav-item"
              onClick={() => navigate(isAuthenticated ? "/certificates" : "/login", { state: { from: { pathname: "/certificates" } } })}
            >
              Assessments
            </button>
            <button
              type="button"
              className="mz-ref-nav-item"
              onClick={() => setSupportModalOpen(true)}
            >
              Help &amp; Support
            </button>
          </nav>

          {/* Prominent "Go to Dashboard" Button on Right */}
          <div className="mz-ref-nav-right">
            <ThemeToggle />
            <button
              type="button"
              className="mz-ref-dashboard-btn"
              onClick={handleDashboardClick}
            >
              <span>Go to Dashboard</span>
              <LuArrowRight size={15} className="mz-dash-arrow" />
            </button>
          </div>
        </div>
      </header>

      {/* =================================================================
          HERO SECTION
          - Soft white & pastel-purple background
          - Left: badge, headline with purple "Better" and curved underline,
            supporting text, Start Learning & Explore Platform buttons
          - Right: 3D perspective laptop on pedestal with code and floating elements
          ================================================================= */}
      <section className="mz-ref-hero">
        <div className="mz-hero-container">
          {/* Left Column: Hero Copy */}
          <div className="mz-hero-copy">
            <div className="mz-pill-badge">
              <span className="mz-pill-bolt">⚡</span>
              <span>Learn • Practice • Excel</span>
            </div>

            <h1 className="mz-hero-heading">
              Master Coding. <br />
              Build a{" "}
              <span className="mz-better-wrap">
                <span className="mz-better-text">Better</span>
                <svg
                  className="mz-better-curve"
                  viewBox="0 0 140 14"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg"
                  aria-hidden="true"
                >
                  <path
                    d="M3 10C42 2 98 2 137 10"
                    stroke="#6366f1"
                    strokeWidth="4"
                    strokeLinecap="round"
                  />
                </svg>
              </span>{" "}
              Tomorrow.
            </h1>

            <p className="mz-hero-description">
              Your complete coding platform to learn, practice and grow with
              structured courses, real challenges and hands-on projects.
            </p>

            <div className="mz-hero-cta-row">
              {/* Start Learning Button: Normal text with right arrow */}
              <button
                type="button"
                className="mz-btn-start-learning"
                onClick={handleStartLearning}
              >
                <span>Start Learning</span>
                <LuArrowRight size={15} />
              </button>

              {/* Explore Platform Button: Video symbol icon on button */}
              <button
                ref={exploreBtnRef}
                type="button"
                className={`mz-btn-explore-platform ${
                  exploreIntroPhase !== "idle" ? "mz-explore-spotlight-active" : ""
                } ${exploreIntroPhase === "pressed" ? "mz-explore-spotlight-pressed" : ""}`}
                onClick={handleExplorePlatformClick}
              >
                <LuCirclePlay size={18} className="mz-video-btn-icon" />
                <span>Explore Platform</span>
              </button>
            </div>
          </div>

          {/* Right Column: 3D Laptop on Pedestal with Floating Elements */}
          <div className="mz-hero-visual-col" aria-hidden="true">
            <div className="mz-pedestal-scene-stage">
              <img
                src={heroPedestalArt}
                alt="Mastery Zone 3D Interactive Platform"
                className="mz-hero-pedestal-art"
                loading="eager"
                decoding="async"
                width="540"
                height="387"
              />
            </div>
          </div>
        </div>
      </section>

      {/* =================================================================
          PLATFORM FEATURE CARDS (5 CLEAN CARDS ROW)
          ================================================================= */}
      <section className="mz-features-section">
        <div className="mz-features-grid">
          {featureCards.map((feat) => (
            <div
              key={feat.id}
              className={`mz-feature-card ${feat.id === "coding-challenges" ? "active-featured" : ""}`}
              style={feat.id === "coding-challenges" ? { border: "1.5px solid var(--mz-blue-border)" } : undefined}
              onClick={feat.onClick}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") feat.onClick();
              }}
            >
              <div className="mz-feature-icon-box" style={{ background: feat.iconBg }}>
                {feat.icon}
              </div>
              <h3 className="mz-feature-title">{feat.title}</h3>
              <p className="mz-feature-desc">{feat.description}</p>
            </div>
          ))}
        </div>
      </section>

      {/* =================================================================
          FEATURED CODING COURSES
          - Left: Explore Learning Paths badge, Featured Coding Courses,
            short description, Browse Courses button
          - Right: 4 course cards with visual banner, title, duration, arrow
          ================================================================= */}
      <section className="mz-courses-section" id="courses">
        <div className="mz-courses-layout">
          {/* Left Side: Header & Browse Action */}
          <div className="mz-courses-sidebar">
            <div className="mz-learning-paths-badge">
              <LuCompass size={14} color="#6366f1" />
              <span>Explore Learning Paths</span>
            </div>

            <h2 className="mz-courses-main-heading">
              Featured <span className="mz-heading-accent">Coding</span> Courses
            </h2>

            <p className="mz-courses-intro">
              Curated learning paths to help you master programming and advance
              your skills.
            </p>

            <button
              type="button"
              className="mz-btn-browse-courses"
              onClick={handleStartLearning}
            >
              <span>Browse Courses</span>
              <LuArrowRight size={15} />
            </button>
          </div>

          {/* Right Side: 4 Course Cards Grid */}
          <div className="mz-courses-grid-4">
            {featuredCourses.map((c) => (
              <div
                key={c.id}
                className="mz-ref-course-card"
                onClick={() => handleCourseClick(c.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") handleCourseClick(c.id);
                }}
              >
                {/* Visual Banner */}
                <div className="mz-course-banner-wrap" style={{ position: "relative" }}>
                  {c.badge && (
                    <span
                      style={{
                        position: "absolute",
                        top: 10,
                        left: 10,
                        zIndex: 2,
                        background: c.badgeBg || "#4f46e5",
                        color: "#ffffff",
                        fontSize: "11px",
                        fontWeight: 700,
                        padding: "3px 9px",
                        borderRadius: "9999px",
                        boxShadow: "0 2px 6px rgba(0,0,0,0.25)",
                        letterSpacing: "0.2px",
                      }}
                    >
                      {c.badge}
                    </span>
                  )}
                  <img
                    src={c.bannerImg}
                    alt={c.title}
                    className="mz-course-banner-img"
                    loading="eager"
                    decoding="async"
                    width="260"
                    height="140"
                  />
                </div>

                {/* Course Details */}
                <div className="mz-course-card-body">
                  <h3 className="mz-course-card-title">{c.title}</h3>
                  <p className="mz-course-card-sub">{c.description}</p>

                  <div className="mz-course-card-bottom">
                    <div className="mz-duration-pill">
                      <LuCirclePlay size={13} className="mz-duration-icon" />
                      <span>{c.duration}</span>
                    </div>

                    <div
                      className="mz-card-arrow-btn"
                      aria-label={`Open ${c.title}`}
                    >
                      <LuArrowRight size={13} />
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* =================================================================
          FINAL CTA BANNER
          - Ready to Start Your Coding Journey?
          - Join Mastery Zone today and unlock your potential...
          - Get Started Free button
          ================================================================= */}
      <section className="mz-final-cta-section">
        <div className="mz-final-cta-card">
          <div className="mz-cta-left-content">
            <div className="mz-cta-cap-icon-box">
              <img
                src={ctaMortarboardCap}
                alt="Mastery Zone Coding Certification"
                className="mz-cta-cap-img"
              />
            </div>

            <div className="mz-cta-text-block">
              <h3 className="mz-cta-heading">Ready to Start Your Coding Journey?</h3>
              <p className="mz-cta-description">
                Join Mastery Zone today and unlock your potential in the world of programming.
              </p>
            </div>
          </div>

          <div className="mz-cta-right-btn">
            <button
              type="button"
              className="mz-btn-get-started-free"
              onClick={handleStartLearning}
            >
              <span>Get Started Free</span>
              <LuArrowRight size={15} />
            </button>
          </div>
        </div>
      </section>

      {/* =================================================================
          EXPLORE PLATFORM INTRO SPOTLIGHT & PULSE OVERLAY (ZERO BLUR)
          ================================================================= */}
      {exploreIntroPhase !== "idle" && (
        <>
          <div
            className="mz-explore-intro-backdrop"
            style={{
              "--mz-spot-x": exploreSpot.x,
              "--mz-spot-y": exploreSpot.y,
            }}
          />
          <div
            className={`mz-explore-focus-ring ${exploreIntroPhase === "pressed" ? "burst" : ""}`}
            style={{
              "--mz-spot-x": exploreSpot.x,
              "--mz-spot-y": exploreSpot.y,
            }}
            aria-hidden="true"
          />
          {exploreIntroPhase === "pressed" && (
            <div
              className="mz-explore-click-ripple"
              style={{
                "--mz-spot-x": exploreSpot.x,
                "--mz-spot-y": exploreSpot.y,
              }}
              aria-hidden="true"
            />
          )}
        </>
      )}

      {/* =================================================================
          INTERACTIVE 4K PLATFORM WALKTHROUGH MODAL
          ================================================================= */}
      <PlatformWalkthroughModal
        isOpen={tourModalOpen}
        onClose={() => setTourModalOpen(false)}
        onStartLearning={handleStartLearning}
      />

      {/* =================================================================
          HELP & SUPPORT MODAL
          ================================================================= */}
      {supportModalOpen && (
        <div
          className="mz-modal-backdrop"
          onClick={() => setSupportModalOpen(false)}
        >
          <div
            className="mz-modal-dialog"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mz-modal-head">
              <div className="mz-modal-head-title">
                <LuLifeBuoy size={20} color="#4f46e5" />
                <h3>Mastery Zone Help &amp; Support</h3>
              </div>
              <button
                type="button"
                className="mz-modal-close"
                onClick={() => setSupportModalOpen(false)}
                aria-label="Close modal"
              >
                <LuX size={18} />
              </button>
            </div>
            <div className="mz-modal-content">
              <p className="mz-modal-desc">
                Need guidance on learning paths, coding challenges, or certificate verification? Our team is here to assist you.
              </p>
              <div className="mz-support-channels">
                <div className="mz-support-row">
                  <LuMail size={18} color="#4f46e5" />
                  <div>
                    <strong>Email Support</strong>
                    <p>
                      <a href="mailto:yashashyashash1@gmail.com" style={{ color: "inherit", textDecoration: "none" }}>
                        yashashyashash1@gmail.com
                      </a>
                    </p>
                  </div>
                </div>
                <div className="mz-support-row">
                  <LuTerminal size={18} color="#16a34a" />
                  <div>
                    <strong>Interactive Documentation</strong>
                    <p>Access our built-in coding guidelines and API references</p>
                  </div>
                </div>
                <div className="mz-support-row">
                  <LuShieldCheck size={18} color="#d97706" />
                  <div>
                    <strong>Proctored Examination Verification</strong>
                    <p>Instant verification at /verify/:certificateId</p>
                  </div>
                </div>
              </div>
              <div className="mz-modal-actions">
                <button
                  type="button"
                  className="mz-ref-dashboard-btn"
                  onClick={() => {
                    setSupportModalOpen(false);
                    handleDashboardClick();
                  }}
                >
                  <span>Go to Dashboard</span>
                  <LuArrowRight size={15} />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default LandingPage;
