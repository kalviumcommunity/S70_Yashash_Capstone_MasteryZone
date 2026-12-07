import React, { useEffect, useImperativeHandle, useRef, forwardRef } from "react";

const EmojiPartyBlasterCanvas = forwardRef(function EmojiPartyBlasterCanvas(_, ref) {
  const canvasRef = useRef(null);
  const particlesRef = useRef([]);
  const rafRef = useRef(null);
  const lastTimeRef = useRef(0);

  const runLoop = (now) => {
    const canvas = canvasRef.current;
    if (!canvas) {
      rafRef.current = null;
      return;
    }

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    if (canvas.width !== Math.floor(vw * dpr) || canvas.height !== Math.floor(vh * dpr)) {
      canvas.width = Math.floor(vw * dpr);
      canvas.height = Math.floor(vh * dpr);
    }

    const dt = lastTimeRef.current ? Math.min((now - lastTimeRef.current) / 16.667, 2.5) : 1;
    lastTimeRef.current = now;

    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, vw, vh);

    const nextParticles = [];
    for (let i = 0; i < particlesRef.current.length; i++) {
      const p = particlesRef.current[i];
      p.age += dt;
      if (p.age >= p.life) continue;

      // Smooth cannon physics: air drag + gentle gravity
      p.vx *= Math.pow(0.988, dt);
      p.vy = p.vy * Math.pow(0.988, dt) + p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vRot * dt;

      const progress = p.age / p.life;
      const alpha = progress < 0.12 ? progress / 0.12 : progress > 0.7 ? Math.max(0, (1 - progress) / 0.3) : 1;
      const scale = p.baseScale * (progress < 0.15 ? 0.65 + (progress / 0.15) * 0.45 : 1.1 - progress * 0.2);

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.scale(scale, scale);
      ctx.font = `${p.size}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(p.emoji, 0, 0);
      ctx.restore();

      nextParticles.push(p);
    }

    particlesRef.current = nextParticles;
    if (nextParticles.length > 0) {
      rafRef.current = requestAnimationFrame(runLoop);
    } else {
      rafRef.current = null;
      lastTimeRef.current = 0;
    }
  };

  useImperativeHandle(ref, () => ({
    blast(emoji) {
      const vw = typeof window !== "undefined" ? window.innerWidth : 1280;
      const vh = typeof window !== "undefined" ? window.innerHeight : 720;
      const baseSpeed = Math.max(15, Math.min(24, Math.hypot(vw, vh) * 0.015));

      const countPerSide = 16;
      for (let i = 0; i < countPerSide * 2; i++) {
        const fromLeft = i < countPerSide;
        // Left corner shoots up & right (-22 deg to -72 deg); Right corner shoots up & left (-108 deg to -158 deg)
        const angleDeg = fromLeft
          ? -22 - Math.random() * 50
          : -108 - Math.random() * 50;
        const rad = (angleDeg * Math.PI) / 180;
        const speed = baseSpeed * (0.72 + Math.random() * 0.58);

        particlesRef.current.push({
          emoji,
          x: fromLeft ? 20 + Math.random() * 20 : vw - 20 - Math.random() * 20,
          y: vh - 20 - Math.random() * 16,
          vx: Math.cos(rad) * speed,
          vy: Math.sin(rad) * speed,
          gravity: 0.34 + Math.random() * 0.12,
          rot: (Math.random() - 0.5) * 0.6,
          vRot: (fromLeft ? 1 : -1) * (0.03 + Math.random() * 0.06),
          size: 28 + Math.floor(Math.random() * 14),
          baseScale: 0.9 + Math.random() * 0.35,
          age: -Math.random() * 6,
          life: 110 + Math.random() * 35,
        });
      }

      if (particlesRef.current.length > 140) {
        particlesRef.current = particlesRef.current.slice(-140);
      }

      if (!rafRef.current) {
        lastTimeRef.current = 0;
        rafRef.current = requestAnimationFrame(runLoop);
      }
    },
  }));

  useEffect(() => {
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      data-testid="emoji-party-blaster"
      aria-hidden="true"
      style={{
        position: "fixed",
        inset: 0,
        width: "100vw",
        height: "100vh",
        pointerEvents: "none",
        zIndex: 99998,
      }}
    />
  );
});

export default EmojiPartyBlasterCanvas;
