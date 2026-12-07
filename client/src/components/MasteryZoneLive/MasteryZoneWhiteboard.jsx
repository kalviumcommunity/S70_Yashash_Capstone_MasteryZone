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

const CANVAS_W = 1200;
const CANVAS_H = 800;

function drawStroke(ctx, st) {
  if (!st) return;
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
      ctx.arc(pts[0].x, pts[0].y, (st.width || 3) / 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length - 1; i++) {
      const midX = (pts[i].x + pts[i + 1].x) / 2;
      const midY = (pts[i].y + pts[i + 1].y) / 2;
      ctx.quadraticCurveTo(pts[i].x, pts[i].y, midX, midY);
    }
    const last = pts[pts.length - 1];
    ctx.lineTo(last.x, last.y);
    ctx.stroke();
  } else if (st.type === "line") {
    ctx.moveTo(st.x1, st.y1);
    ctx.lineTo(st.x2, st.y2);
    ctx.stroke();
  } else if (st.type === "rect") {
    ctx.strokeRect(st.x, st.y, st.w, st.h);
  } else if (st.type === "circle") {
    ctx.arc(st.cx, st.cy, Math.max(1, st.r || 1), 0, 2 * Math.PI);
    ctx.stroke();
  }
  ctx.restore();
}

export default function MasteryZoneWhiteboard({
  meetingId,
  socket,
  whiteboardData = "[]",
}) {
  const canvasRef = useRef(null);
  const [tool, setTool] = useState("pencil"); // "pencil" | "eraser" | "line" | "rect" | "circle"
  const [color, setColor] = useState("#2563eb");
  const [lineWidth, setLineWidth] = useState(4);
  const [strokes, setStrokes] = useState([]);

  const strokesRef = useRef([]);
  const isDrawingRef = useRef(false);
  const activeStrokeRef = useRef(null);
  const startPosRef = useRef({ x: 0, y: 0 });
  const rafRef = useRef(null);

  const redrawAll = useCallback((strokeList, previewStroke = null) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Subtle crisp white background so exported PNGs & eraser look clean
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    for (let i = 0; i < strokeList.length; i++) {
      drawStroke(ctx, strokeList[i]);
    }
    if (previewStroke) {
      drawStroke(ctx, previewStroke);
    }
  }, []);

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

  const getCanvasPoint = (e) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / Math.max(1, rect.width);
    const scaleY = canvas.height / Math.max(1, rect.height);
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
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

    const pt = getCanvasPoint(e);
    isDrawingRef.current = true;
    startPosRef.current = pt;

    if (tool === "pencil" || tool === "eraser") {
      const stroke = {
        type: "free",
        color: tool === "eraser" ? "#ffffff" : color,
        width: tool === "eraser" ? Math.max(22, lineWidth * 4) : lineWidth,
        points: [pt],
      };
      activeStrokeRef.current = stroke;
      scheduleRedraw(stroke);
    } else if (tool === "line") {
      activeStrokeRef.current = {
        type: "line",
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
        color,
        width: lineWidth,
        cx: pt.x,
        cy: pt.y,
        r: 1,
      };
    }
  };

  const handlePointerMove = (e) => {
    if (!isDrawingRef.current || !activeStrokeRef.current) return;
    const pt = getCanvasPoint(e);
    const active = activeStrokeRef.current;

    if (tool === "pencil" || tool === "eraser") {
      const pts = active.points;
      const last = pts[pts.length - 1];
      const dx = pt.x - last.x;
      const dy = pt.y - last.y;
      if (dx * dx + dy * dy < 2.25) return; // Smooth micro-jitter filter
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
      const dx = pt.x - startPosRef.current.x;
      const dy = pt.y - startPosRef.current.y;
      active.cx = startPosRef.current.x;
      active.cy = startPosRef.current.y;
      active.r = Math.sqrt(dx * dx + dy * dy);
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
      <div className="mz-wb-toolbar" style={{ flexWrap: "wrap", gap: 6 }}>
        <div className="mz-wb-tool-group">
          <button
            type="button"
            className={`mz-wb-btn ${tool === "pencil" ? "active" : ""}`}
            onClick={() => setTool("pencil")}
            title="Pen / Pencil"
          >
            <LuPencil size={15} />
          </button>
          <button
            type="button"
            className={`mz-wb-btn ${tool === "eraser" ? "active" : ""}`}
            onClick={() => setTool("eraser")}
            title="Eraser"
          >
            <LuEraser size={15} />
          </button>
          <button
            type="button"
            className={`mz-wb-btn ${tool === "line" ? "active" : ""}`}
            onClick={() => setTool("line")}
            title="Line"
          >
            <LuMinus size={15} />
          </button>
          <button
            type="button"
            className={`mz-wb-btn ${tool === "rect" ? "active" : ""}`}
            onClick={() => setTool("rect")}
            title="Rectangle"
          >
            <LuSquare size={15} />
          </button>
          <button
            type="button"
            className={`mz-wb-btn ${tool === "circle" ? "active" : ""}`}
            onClick={() => setTool("circle")}
            title="Circle"
          >
            <LuCircle size={15} />
          </button>
        </div>

        <div className="mz-wb-tool-group">
          {[2, 4, 8].map((sz) => (
            <button
              key={sz}
              type="button"
              className={`mz-wb-btn ${lineWidth === sz ? "active" : ""}`}
              onClick={() => setLineWidth(sz)}
              title={`Stroke size ${sz}px`}
              style={{ fontSize: 11, fontWeight: 700, padding: "4px 7px" }}
            >
              {sz === 2 ? "S" : sz === 4 ? "M" : "L"}
            </button>
          ))}
        </div>

        <div className="mz-wb-tool-group">
          {["#2563eb", "#10b981", "#ef4444", "#8b5cf6", "#f59e0b", "#0f172a"].map((c) => (
            <button
              key={c}
              type="button"
              className={`mz-wb-color-swatch ${color === c ? "active" : ""}`}
              style={{ background: c }}
              onClick={() => {
                setColor(c);
                if (tool === "eraser") setTool("pencil");
              }}
            />
          ))}
        </div>

        <div className="mz-wb-tool-group">
          <button
            type="button"
            className="mz-wb-btn"
            onClick={handleUndo}
            disabled={strokes.length === 0}
            title="Undo Last Stroke"
          >
            <LuRotateCcw size={15} />
          </button>
          <button type="button" className="mz-wb-btn danger" onClick={handleClear} title="Clear Board">
            <LuTrash2 size={15} />
          </button>
          <button type="button" className="mz-wb-btn" onClick={handleDownload} title="Export Board">
            <LuDownload size={15} />
          </button>
        </div>
      </div>

      {/* Canvas */}
      <div className="mz-wb-canvas-container" style={{ background: "#ffffff" }}>
        <canvas
          ref={canvasRef}
          width={CANVAS_W}
          height={CANVAS_H}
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
