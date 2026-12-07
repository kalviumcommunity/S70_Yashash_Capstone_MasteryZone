import React, { useRef, useState, useEffect, useCallback } from "react";
import {
  LuPencil,
  LuHighlighter,
  LuEraser,
  LuMinus,
  LuArrowUpRight,
  LuSquare,
  LuCircle,
  LuTriangle,
  LuDiamond,
  LuType,
  LuGrid3X3,
  LuRotateCcw,
  LuRotateCw,
  LuTrash2,
  LuDownload,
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
  ctx.fillStyle = st.color || "#2563eb";
  ctx.lineWidth = st.width || 3;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  if (st.alpha !== undefined) {
    ctx.globalAlpha = st.alpha;
  }

  if (st.type === "free" && Array.isArray(st.points) && st.points.length > 0) {
    const pts = st.points;
    if (pts.length === 1) {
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
  } else if (st.type === "arrow") {
    const x1 = toPx(st.x1, width, isNorm);
    const y1 = toPx(st.y1, height, isNorm);
    const x2 = toPx(st.x2, width, isNorm);
    const y2 = toPx(st.y2, height, isNorm);
    const headLen = Math.max(10, (st.width || 3) * 3.5);
    const angle = Math.atan2(y2 - y1, x2 - x1);
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.lineTo(x2 - headLen * Math.cos(angle - Math.PI / 6), y2 - headLen * Math.sin(angle - Math.PI / 6));
    ctx.moveTo(x2, y2);
    ctx.lineTo(x2 - headLen * Math.cos(angle + Math.PI / 6), y2 - headLen * Math.sin(angle + Math.PI / 6));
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
  } else if (st.type === "triangle") {
    const x = toPx(st.x, width, isNorm);
    const y = toPx(st.y, height, isNorm);
    const w = toPx(st.w, width, isNorm);
    const h = toPx(st.h, height, isNorm);
    ctx.moveTo(x + w / 2, y);
    ctx.lineTo(x + w, y + h);
    ctx.lineTo(x, y + h);
    ctx.closePath();
    ctx.stroke();
  } else if (st.type === "diamond") {
    const x = toPx(st.x, width, isNorm);
    const y = toPx(st.y, height, isNorm);
    const w = toPx(st.w, width, isNorm);
    const h = toPx(st.h, height, isNorm);
    ctx.moveTo(x + w / 2, y);
    ctx.lineTo(x + w, y + h / 2);
    ctx.lineTo(x + w / 2, y + h);
    ctx.lineTo(x, y + h / 2);
    ctx.closePath();
    ctx.stroke();
  } else if (st.type === "text" && st.text) {
    const tx = toPx(st.x, width, isNorm);
    const ty = toPx(st.y, height, isNorm);
    const fontSize = Math.max(13, (st.width || 3) * 4);
    ctx.font = `600 ${fontSize}px Inter, -apple-system, sans-serif`;
    ctx.textBaseline = "top";
    ctx.fillText(st.text, tx, ty);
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
  const [tool, setTool] = useState("pencil");
  const [color, setColor] = useState("#2563eb");
  const [lineWidth, setLineWidth] = useState(3);
  const [showGrid, setShowGrid] = useState(true);
  const [strokes, setStrokes] = useState([]);
  const [redoCount, setRedoCount] = useState(0);
  const [textDraft, setTextDraft] = useState(null); // { nx, ny, pxX, pxY, value }

  const strokesRef = useRef([]);
  const redoStackRef = useRef([]);
  const isDrawingRef = useRef(false);
  const activeStrokeRef = useRef(null);
  const startPosRef = useRef({ x: 0, y: 0 });
  const rafRef = useRef(null);
  const sizeRef = useRef({ width: 320, height: 480 });

  const redrawAll = useCallback(
    (strokeList, previewStroke = null) => {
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

      if (showGrid) {
        ctx.fillStyle = "#e2e8f0";
        const step = 22;
        for (let gx = step; gx < width; gx += step) {
          for (let gy = step; gy < height; gy += step) {
            ctx.fillRect(gx, gy, 1.5, 1.5);
          }
        }
      }

      for (let i = 0; i < strokeList.length; i++) {
        drawStroke(ctx, strokeList[i], width, height);
      }
      if (previewStroke) {
        drawStroke(ctx, previewStroke, width, height);
      }
      ctx.restore();
    },
    [showGrid]
  );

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

  // Redraw when grid toggle changes
  useEffect(() => {
    redrawAll(strokesRef.current, activeStrokeRef.current);
  }, [showGrid, redrawAll]);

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
        redoStackRef.current = [];
        setRedoCount(0);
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

  const commitStroke = (finalStroke) => {
    if (!finalStroke) return;
    redoStackRef.current = [];
    setRedoCount(0);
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

  const handlePointerDown = (e) => {
    if (e.button !== undefined && e.button !== 0 && e.pointerType === "mouse") return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const pt = getNormPoint(e);
    if (tool === "text") {
      setTextDraft({
        nx: pt.x,
        ny: pt.y,
        pxX: Math.min(sizeRef.current.width - 150, Math.max(8, pt.x * sizeRef.current.width)),
        pxY: Math.min(sizeRef.current.height - 42, Math.max(8, pt.y * sizeRef.current.height)),
        value: "",
      });
      return;
    }

    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {}

    isDrawingRef.current = true;
    startPosRef.current = pt;

    if (tool === "pencil" || tool === "highlighter" || tool === "eraser") {
      const stroke = {
        type: "free",
        norm: true,
        color: tool === "eraser" ? "#ffffff" : color,
        width:
          tool === "eraser"
            ? Math.max(18, lineWidth * 4)
            : tool === "highlighter"
            ? Math.max(14, lineWidth * 3.5)
            : lineWidth,
        alpha: tool === "highlighter" ? 0.35 : 1,
        points: [pt],
      };
      activeStrokeRef.current = stroke;
      scheduleRedraw(stroke);
    } else if (tool === "line" || tool === "arrow") {
      activeStrokeRef.current = {
        type: tool,
        norm: true,
        color,
        width: lineWidth,
        x1: pt.x,
        y1: pt.y,
        x2: pt.x,
        y2: pt.y,
      };
    } else if (tool === "rect" || tool === "triangle" || tool === "diamond") {
      activeStrokeRef.current = {
        type: tool,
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

    if (tool === "pencil" || tool === "highlighter" || tool === "eraser") {
      const pts = active.points;
      const last = pts[pts.length - 1];
      const dx = (pt.x - last.x) * sizeRef.current.width;
      const dy = (pt.y - last.y) * sizeRef.current.height;
      if (dx * dx + dy * dy < 2.25) return;
      pts.push(pt);
      scheduleRedraw(active);
    } else if (tool === "line" || tool === "arrow") {
      active.x2 = pt.x;
      active.y2 = pt.y;
      scheduleRedraw(active);
    } else if (tool === "rect" || tool === "triangle" || tool === "diamond") {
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
    commitStroke(finalStroke);
  };

  const handleConfirmText = (e) => {
    e?.preventDefault();
    if (!textDraft || !textDraft.value.trim()) {
      setTextDraft(null);
      return;
    }
    commitStroke({
      type: "text",
      norm: true,
      color,
      width: lineWidth,
      x: textDraft.nx,
      y: textDraft.ny,
      text: textDraft.value.trim(),
    });
    setTextDraft(null);
  };

  const handleUndo = () => {
    if (strokesRef.current.length === 0) return;
    const removed = strokesRef.current[strokesRef.current.length - 1];
    redoStackRef.current = [...redoStackRef.current, removed];
    setRedoCount(redoStackRef.current.length);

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

  const handleRedo = () => {
    if (redoStackRef.current.length === 0) return;
    const restored = redoStackRef.current[redoStackRef.current.length - 1];
    redoStackRef.current = redoStackRef.current.slice(0, -1);
    setRedoCount(redoStackRef.current.length);

    const updated = [...strokesRef.current, restored];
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
    redoStackRef.current = [];
    setRedoCount(0);
    setStrokes([]);
    setTextDraft(null);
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

  const toolButtons = [
    { id: "pencil", icon: <LuPencil size={14} />, title: "Pencil" },
    { id: "highlighter", icon: <LuHighlighter size={14} />, title: "Highlighter" },
    { id: "eraser", icon: <LuEraser size={14} />, title: "Eraser" },
    { id: "line", icon: <LuMinus size={14} />, title: "Line" },
    { id: "arrow", icon: <LuArrowUpRight size={14} />, title: "Arrow" },
    { id: "rect", icon: <LuSquare size={14} />, title: "Rectangle" },
    { id: "circle", icon: <LuCircle size={14} />, title: "Circle" },
    { id: "triangle", icon: <LuTriangle size={14} />, title: "Triangle" },
    { id: "diamond", icon: <LuDiamond size={14} />, title: "Diamond" },
    { id: "text", icon: <LuType size={14} />, title: "Add Text Note" },
  ];

  return (
    <div className="mz-whiteboard-root">
      {/* Whiteboard Toolbar */}
      <div className="mz-wb-toolbar">
        <div className="mz-wb-tool-group" style={{ width: "100%" }}>
          {toolButtons.map((tb) => (
            <button
              key={tb.id}
              type="button"
              className={`mz-wb-btn ${tool === tb.id ? "active" : ""}`}
              onClick={() => {
                setTool(tb.id);
                if (tb.id !== "text") setTextDraft(null);
              }}
              title={tb.title}
            >
              {tb.icon}
            </button>
          ))}
        </div>

        <div className="mz-wb-tool-group" style={{ width: "100%", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
            {["#2563eb", "#10b981", "#ef4444", "#8b5cf6", "#f59e0b", "#ec4899", "#0f172a"].map((c) => (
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

          <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
            {[2, 3, 6].map((sz, idx) => (
              <button
                key={sz}
                type="button"
                className={`mz-wb-btn ${lineWidth === sz ? "active" : ""}`}
                onClick={() => setLineWidth(sz)}
                title={`Size ${idx === 0 ? "Small" : idx === 1 ? "Medium" : "Large"}`}
                style={{ fontSize: 10.5, fontWeight: 700, width: 24, height: 26 }}
              >
                {idx === 0 ? "S" : idx === 1 ? "M" : "L"}
              </button>
            ))}
          </div>
        </div>

        <div className="mz-wb-tool-group" style={{ width: "100%", justifyContent: "space-between" }}>
          <button
            type="button"
            className={`mz-wb-btn ${showGrid ? "active" : ""}`}
            onClick={() => setShowGrid((g) => !g)}
            title={showGrid ? "Hide Dot Grid" : "Show Dot Grid"}
          >
            <LuGrid3X3 size={14} />
          </button>

          <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
            <button
              type="button"
              className="mz-wb-btn"
              onClick={handleUndo}
              disabled={strokes.length === 0}
              title="Undo"
            >
              <LuRotateCcw size={14} />
            </button>
            <button
              type="button"
              className="mz-wb-btn"
              onClick={handleRedo}
              disabled={redoCount === 0}
              title="Redo"
            >
              <LuRotateCw size={14} />
            </button>
            <button type="button" className="mz-wb-btn danger" onClick={handleClear} title="Clear Board">
              <LuTrash2 size={14} />
            </button>
            <button type="button" className="mz-wb-btn" onClick={handleDownload} title="Download PNG">
              <LuDownload size={14} />
            </button>
          </div>
        </div>
      </div>

      {/* Canvas */}
      <div
        ref={containerRef}
        className="mz-wb-canvas-container"
        style={{ background: "#ffffff", minHeight: 260, position: "relative" }}
      >
        <canvas
          ref={canvasRef}
          className="mz-wb-canvas"
          style={{
            width: "100%",
            height: "100%",
            touchAction: "none",
            cursor: tool === "eraser" ? "cell" : tool === "text" ? "text" : "crosshair",
            display: "block",
          }}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishStroke}
          onPointerCancel={finishStroke}
        />

        {textDraft && (
          <form
            onSubmit={handleConfirmText}
            style={{
              position: "absolute",
              left: textDraft.pxX,
              top: textDraft.pxY,
              zIndex: 10,
              display: "flex",
              gap: 4,
              background: "#ffffff",
              padding: 4,
              borderRadius: 8,
              border: "1.5px solid #2563eb",
              boxShadow: "0 8px 20px rgba(15,23,42,0.16)",
            }}
          >
            <input
              type="text"
              autoFocus
              placeholder="Type text..."
              value={textDraft.value}
              onChange={(e) => setTextDraft((prev) => ({ ...prev, value: e.target.value }))}
              onKeyDown={(e) => {
                if (e.key === "Escape") setTextDraft(null);
              }}
              style={{
                width: 115,
                fontSize: 12,
                padding: "3px 6px",
                border: "1px solid #cbd5e1",
                borderRadius: 5,
                outline: "none",
                color: "#0f172a",
              }}
            />
            <button
              type="submit"
              style={{
                padding: "3px 8px",
                borderRadius: 5,
                border: "none",
                background: "#2563eb",
                color: "#fff",
                fontSize: 11,
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              Add
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
