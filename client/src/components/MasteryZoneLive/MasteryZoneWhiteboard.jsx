import React, { useRef, useState, useEffect, useCallback } from "react";
import {
  LuPencil,
  LuEraser,
  LuSquare,
  LuCircle,
  LuMinus,
  LuTrash2,
  LuDownload,
  LuRotateCcw,
} from "react-icons/lu";

function toPx(val, dim, isNorm) {
  return isNorm ? val * dim : val;
}

function drawStroke(ctx, st, width, height) {
  if (!st) return;
  const isNorm = Boolean(st.norm);
  ctx.save();
  ctx.beginPath();
  ctx.strokeStyle = st.color || "#2563eb";
  ctx.lineWidth = st.width || 3;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  if (st.type === "free" && Array.isArray(st.points) && st.points.length > 0) {
    const pts = st.points;
    if (pts.length === 1) {
      ctx.fillStyle = st.color || "#2563eb";
      ctx.arc(toPx(pts[0].x, width, isNorm), toPx(pts[0].y, height, isNorm), (st.width || 3) / 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }
    ctx.moveTo(toPx(pts[0].x, width, isNorm), toPx(pts[0].y, height, isNorm));
    for (let i = 1; i < pts.length - 1; i++) {
      const x1 = toPx(pts[i].x, width, isNorm);
      const y1 = toPx(pts[i].y, height, isNorm);
      const x2 = toPx(pts[i + 1].x, width, isNorm);
      const y2 = toPx(pts[i + 1].y, height, isNorm);
      ctx.quadraticCurveTo(x1, y1, (x1 + x2) / 2, (y1 + y2) / 2);
    }
    const last = pts[pts.length - 1];
    ctx.lineTo(toPx(last.x, width, isNorm), toPx(last.y, height, isNorm));
    ctx.stroke();
  } else if (st.type === "line") {
    ctx.moveTo(toPx(st.x1, width, isNorm), toPx(st.y1, height, isNorm));
    ctx.lineTo(toPx(st.x2, width, isNorm), toPx(st.y2, height, isNorm));
    ctx.stroke();
  } else if (st.type === "rect") {
    ctx.strokeRect(
      toPx(st.x, width, isNorm),
      toPx(st.y, height, isNorm),
      toPx(st.w, width, isNorm),
      toPx(st.h, height, isNorm)
    );
  } else if (st.type === "circle") {
    const cx = toPx(st.cx, width, isNorm);
    const cy = toPx(st.cy, height, isNorm);
    const r = isNorm ? st.r * Math.min(width, height) : st.r;
    ctx.arc(cx, cy, Math.max(1, r || 1), 0, 2 * Math.PI);
    ctx.stroke();
  }
  ctx.restore();
}

export default function MasteryZoneWhiteboard({
  meetingId,
  socket,
  whiteboardData = "[]",
}) {
  const containerRef = useRef(null);
  const canvasRef = useRef(null);
  const [tool, setTool] = useState("pencil"); // "pencil" | "eraser" | "line" | "rect" | "circle"
  const [color, setColor] = useState("#2563eb");
  const [lineWidth, setLineWidth] = useState(3);
  const [strokes, setStrokes] = useState([]);

  const strokesRef = useRef([]);
  const isDrawingRef = useRef(false);
  const activeStrokeRef = useRef(null);
  const startPosRef = useRef({ x: 0, y: 0 });
  const rafRef = useRef(null);
  const sizeRef = useRef({ width: 320, height: 480 });

  const redrawAll = useCallback((strokeList, previewStroke = null) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const { width, height } = sizeRef.current;
    const ctx = canvas.getContext("2d");
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);

    for (let i = 0; i < strokeList.length; i++) {
      drawStroke(ctx, strokeList[i], width, height);
    }
    if (previewStroke) {
      drawStroke(ctx, previewStroke, width, height);
    }
    ctx.restore();
  }, []);

  // Dynamically match canvas dimensions to container so aspect ratio & cursor accuracy are exact
  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const syncCanvasSize = () => {
      const rect = container.getBoundingClientRect();
      const w = Math.max(200, Math.round(rect.width));
      const h = Math.max(240, Math.round(rect.height));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      if (sizeRef.current.width !== w || sizeRef.current.height !== h || canvas.width !== Math.round(w * dpr)) {
        sizeRef.current = { width: w, height: h };
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
        redrawAll(strokesRef.current, activeStrokeRef.current);
      }
    };

    syncCanvasSize();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(syncCanvasSize) : null;
    if (ro) ro.observe(container);
    window.addEventListener("resize", syncCanvasSize);
    return () => {
      if (ro) ro.disconnect();
      window.removeEventListener("resize", syncCanvasSize);
    };
  }, [redrawAll]);

  // Load existing strokes on mount or update
  useEffect(() => {
    try {
      const parsed = JSON.parse(whiteboardData);
      if (Array.isArray(parsed)) {
        strokesRef.current = parsed;
        setStrokes(parsed);
        redrawAll(parsed);
      }
    } catch {
      redrawAll([]);
    }
  }, [whiteboardData, redrawAll]);

  // Socket listener for peer strokes
  useEffect(() => {
    if (!socket) return;

    const handleRemoteUpdate = ({ stroke, clearAll, allStrokes }) => {
      if (clearAll) {
        strokesRef.current = [];
        setStrokes([]);
        redrawAll([]);
      } else if (Array.isArray(allStrokes) && !stroke) {
        strokesRef.current = allStrokes;
        setStrokes(allStrokes);
        redrawAll(allStrokes);
      } else if (stroke) {
        const updated = [...strokesRef.current, stroke];
        strokesRef.current = updated;
        setStrokes(updated);
        redrawAll(updated);
      }
    };

    socket.on("meeting_whiteboard_updated", handleRemoteUpdate);
    return () => {
      socket.off("meeting_whiteboard_updated", handleRemoteUpdate);
    };
  }, [socket, redrawAll]);

  const getNormPoint = (e) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width))),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height))),
    };
  };

  const scheduleRedraw = (previewStroke = null) => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(() => {
      redrawAll(strokesRef.current, previewStroke);
    });
  };

  const handlePointerDown = (e) => {
    if (e.button !== undefined && e.button !== 0 && e.pointerType === "mouse") return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {}

    const pt = getNormPoint(e);
    isDrawingRef.current = true;
    startPosRef.current = pt;

    if (tool === "pencil" || tool === "eraser") {
      const stroke = {
        type: "free",
        norm: true,
        color: tool === "eraser" ? "#ffffff" : color,
        width: tool === "eraser" ? Math.max(18, lineWidth * 4) : lineWidth,
        points: [pt],
      };
      activeStrokeRef.current = stroke;
      scheduleRedraw(stroke);
    } else if (tool === "line") {
      activeStrokeRef.current = {
        type: "line",
        norm: true,
        color,
        width: lineWidth,
        x1: pt.x,
        y1: pt.y,
        x2: pt.x,
        y2: pt.y,
      };
    } else if (tool === "rect") {
      activeStrokeRef.current = {
        type: "rect",
        norm: true,
        color,
        width: lineWidth,
        x: pt.x,
        y: pt.y,
        w: 0,
        h: 0,
      };
    } else if (tool === "circle") {
      activeStrokeRef.current = {
        type: "circle",
        norm: true,
        color,
        width: lineWidth,
        cx: pt.x,
        cy: pt.y,
        r: 0.005,
      };
    }
  };

  const handlePointerMove = (e) => {
    if (!isDrawingRef.current || !activeStrokeRef.current) return;
    const pt = getNormPoint(e);
    const active = activeStrokeRef.current;

    if (tool === "pencil" || tool === "eraser") {
      const pts = active.points;
      const last = pts[pts.length - 1];
      const dx = (pt.x - last.x) * sizeRef.current.width;
      const dy = (pt.y - last.y) * sizeRef.current.height;
      if (dx * dx + dy * dy < 2.25) return;
      pts.push(pt);
      scheduleRedraw(active);
    } else if (tool === "line") {
      active.x2 = pt.x;
      active.y2 = pt.y;
      scheduleRedraw(active);
    } else if (tool === "rect") {
      active.x = Math.min(startPosRef.current.x, pt.x);
      active.y = Math.min(startPosRef.current.y, pt.y);
      active.w = Math.abs(pt.x - startPosRef.current.x);
      active.h = Math.abs(pt.y - startPosRef.current.y);
      scheduleRedraw(active);
    } else if (tool === "circle") {
      const dx = (pt.x - startPosRef.current.x) * sizeRef.current.width;
      const dy = (pt.y - startPosRef.current.y) * sizeRef.current.height;
      const radiusPx = Math.sqrt(dx * dx + dy * dy);
      active.cx = startPosRef.current.x;
      active.cy = startPosRef.current.y;
      active.r = radiusPx / Math.max(1, Math.min(sizeRef.current.width, sizeRef.current.height));
      scheduleRedraw(active);
    }
  };

  const finishStroke = (e) => {
    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;
    const canvas = canvasRef.current;
    if (canvas && e?.pointerId !== undefined) {
      try {
        canvas.releasePointerCapture(e.pointerId);
      } catch {}
    }

    const finalStroke = activeStrokeRef.current;
    activeStrokeRef.current = null;
    if (!finalStroke) return;

    const updated = [...strokesRef.current, finalStroke];
    strokesRef.current = updated;
    setStrokes(updated);
    redrawAll(updated);

    if (socket) {
      socket.emit("meeting_whiteboard_stroke", {
        meetingId,
        stroke: finalStroke,
        allStrokes: updated,
      });
    }
  };

  const handleUndo = () => {
    if (strokesRef.current.length === 0) return;
    const updated = strokesRef.current.slice(0, -1);
    strokesRef.current = updated;
    setStrokes(updated);
    redrawAll(updated);
    if (socket) {
      socket.emit("meeting_whiteboard_stroke", {
        meetingId,
        allStrokes: updated,
      });
    }
  };

  const handleClear = () => {
    strokesRef.current = [];
    setStrokes([]);
    redrawAll([]);
    if (socket) {
      socket.emit("meeting_whiteboard_stroke", {
        meetingId,
        clearAll: true,
        allStrokes: [],
      });
    }
  };

  const handleDownload = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const link = document.createElement("a");
    link.download = `whiteboard_${meetingId}.png`;
    link.href = canvas.toDataURL("image/png");
    link.click();
  };

  return (
    <div className="mz-whiteboard-root">
      {/* Whiteboard Toolbar */}
      <div className="mz-wb-toolbar">
        <div className="mz-wb-tool-group">
          <button
            type="button"
            className={`mz-wb-btn ${tool === "pencil" ? "active" : ""}`}
            onClick={() => setTool("pencil")}
            title="Pen / Pencil"
          >
            <LuPencil size={14} />
          </button>
          <button
            type="button"
            className={`mz-wb-btn ${tool === "eraser" ? "active" : ""}`}
            onClick={() => setTool("eraser")}
            title="Eraser"
          >
            <LuEraser size={14} />
          </button>
          <button
            type="button"
            className={`mz-wb-btn ${tool === "line" ? "active" : ""}`}
            onClick={() => setTool("line")}
            title="Line"
          >
            <LuMinus size={14} />
          </button>
          <button
            type="button"
            className={`mz-wb-btn ${tool === "rect" ? "active" : ""}`}
            onClick={() => setTool("rect")}
            title="Rectangle"
          >
            <LuSquare size={14} />
          </button>
          <button
            type="button"
            className={`mz-wb-btn ${tool === "circle" ? "active" : ""}`}
            onClick={() => setTool("circle")}
            title="Circle"
          >
            <LuCircle size={14} />
          </button>

          {[2, 4, 8].map((sz) => (
            <button
              key={sz}
              type="button"
              className={`mz-wb-btn ${lineWidth === sz ? "active" : ""}`}
              onClick={() => setLineWidth(sz)}
              title={`Stroke size ${sz}px`}
              style={{ fontSize: 10.5, fontWeight: 700, width: 26, height: 28 }}
            >
              {sz === 2 ? "S" : sz === 4 ? "M" : "L"}
            </button>
          ))}
        </div>

        <div className="mz-wb-tool-group" style={{ width: "100%", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            {["#2563eb", "#10b981", "#ef4444", "#8b5cf6", "#f59e0b", "#0f172a"].map((c) => (
              <button
                key={c}
                type="button"
                aria-label={`Color ${c}`}
                className={`mz-wb-color-swatch ${color === c ? "active" : ""}`}
                style={{ background: c }}
                onClick={() => {
                  setColor(c);
                  if (tool === "eraser") setTool("pencil");
                }}
              />
            ))}
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
            <button
              type="button"
              className="mz-wb-btn"
              onClick={handleUndo}
              disabled={strokes.length === 0}
              title="Undo Last Stroke"
            >
              <LuRotateCcw size={14} />
            </button>
            <button type="button" className="mz-wb-btn danger" onClick={handleClear} title="Clear Board">
              <LuTrash2 size={14} />
            </button>
            <button type="button" className="mz-wb-btn" onClick={handleDownload} title="Export Board">
              <LuDownload size={14} />
            </button>
          </div>
        </div>
      </div>

      {/* Canvas */}
      <div
        ref={containerRef}
        className="mz-wb-canvas-container"
        style={{ background: "#ffffff", minHeight: 260 }}
      >
        <canvas
          ref={canvasRef}
          className="mz-wb-canvas"
          style={{
            width: "100%",
            height: "100%",
            touchAction: "none",
            cursor: tool === "eraser" ? "cell" : "crosshair",
            display: "block",
          }}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishStroke}
          onPointerCancel={finishStroke}
        />
      </div>
    </div>
  );
}
