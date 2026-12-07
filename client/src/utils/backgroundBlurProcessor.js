// Person-aware background blur processor using MediaPipe Selfie Segmenter
// Keeps the user's face & body completely sharp while blurring only the background.

let cachedSegmenterPromise = null;

async function getSelfieSegmenter() {
  if (cachedSegmenterPromise) return cachedSegmenterPromise;
  cachedSegmenterPromise = (async () => {
    const vision = await import("@mediapipe/tasks-vision");
    const { FilesetResolver, ImageSegmenter } = vision;
    const wasmFileset = await FilesetResolver.forVisionTasks(
      "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm"
    );
    const segmenter = await ImageSegmenter.createFromOptions(wasmFileset, {
      baseOptions: {
        modelAssetPath:
          "https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite",
        delegate: "GPU",
      },
      runningMode: "VIDEO",
      outputCategoryMask: false,
      outputConfidenceMasks: true,
    });
    return segmenter;
  })().catch((err) => {
    cachedSegmenterPromise = null;
    throw err;
  });
  return cachedSegmenterPromise;
}

/**
 * Starts a real-time background blur pipeline for a raw camera video track.
 * Returns { canvasStream, blurredVideoTrack, stop }.
 */
export async function createBackgroundBlurStream(rawVideoTrack) {
  if (!rawVideoTrack || rawVideoTrack.readyState !== "live") {
    throw new Error("Live camera track is required for background blur");
  }

  const settings = rawVideoTrack.getSettings ? rawVideoTrack.getSettings() : {};
  const width = Math.min(640, settings.width || 640);
  const height = Math.min(480, settings.height || 480);

  const sourceVideo = document.createElement("video");
  sourceVideo.muted = true;
  sourceVideo.playsInline = true;
  sourceVideo.autoplay = true;
  sourceVideo.srcObject = new MediaStream([rawVideoTrack]);
  await sourceVideo.play().catch(() => {});

  const outputCanvas = document.createElement("canvas");
  outputCanvas.width = width;
  outputCanvas.height = height;
  const outCtx = outputCanvas.getContext("2d");

  const fgCanvas = document.createElement("canvas");
  fgCanvas.width = width;
  fgCanvas.height = height;
  const fgCtx = fgCanvas.getContext("2d");

  const maskCanvas = document.createElement("canvas");
  maskCanvas.width = width;
  maskCanvas.height = height;
  const maskCtx = maskCanvas.getContext("2d");

  let segmenter = null;
  try {
    segmenter = await getSelfieSegmenter();
  } catch (err) {
    console.warn("MediaPipe ImageSegmenter unavailable, using face/portrait fallback:", err?.message || err);
  }

  // Optional native FaceDetector fallback if MediaPipe fails offline
  let faceDetector = null;
  if (!segmenter && typeof window !== "undefined" && "FaceDetector" in window) {
    try {
      faceDetector = new window.FaceDetector({ fastMode: true, maxDetectedFaces: 2 });
    } catch {}
  }

  let stopped = false;
  let rafId = null;
  let lastFaceBox = null;
  let lastFaceCheck = 0;

  const renderFrame = async () => {
    if (stopped) return;
    if (sourceVideo.readyState >= 2) {
      const w = outputCanvas.width;
      const h = outputCanvas.height;

      // 1. Draw blurred background onto outputCanvas
      outCtx.save();
      outCtx.filter = "blur(14px)";
      outCtx.drawImage(sourceVideo, 0, 0, w, h);
      outCtx.restore();

      if (segmenter) {
        try {
          const result = segmenter.segmentForVideo(sourceVideo, performance.now());
          const confMask = result?.confidenceMasks?.[0];
          if (confMask) {
            const maskFloats = confMask.getAsFloat32Array();
            const mw = confMask.width;
            const mh = confMask.height;

            if (maskCanvas.width !== mw || maskCanvas.height !== mh) {
              maskCanvas.width = mw;
              maskCanvas.height = mh;
            }
            const imgData = maskCtx.createImageData(mw, mh);
            const data = imgData.data;
            for (let i = 0; i < maskFloats.length; i++) {
              // Confidence score for person foreground (smooth alpha ramp for clean hair/edge feathering)
              const conf = maskFloats[i];
              const alpha = conf > 0.65 ? 255 : conf < 0.3 ? 0 : Math.round(((conf - 0.3) / 0.35) * 255);
              const idx = i * 4;
              data[idx] = 255;
              data[idx + 1] = 255;
              data[idx + 2] = 255;
              data[idx + 3] = alpha;
            }
            maskCtx.putImageData(imgData, 0, 0);

            // 2. Cut out sharp user foreground using feathered person mask
            fgCtx.clearRect(0, 0, w, h);
            fgCtx.save();
            fgCtx.globalCompositeOperation = "source-over";
            fgCtx.filter = "blur(3px)";
            fgCtx.drawImage(maskCanvas, 0, 0, w, h);
            fgCtx.filter = "none";
            fgCtx.globalCompositeOperation = "source-in";
            fgCtx.drawImage(sourceVideo, 0, 0, w, h);
            fgCtx.restore();

            // 3. Draw sharp person over blurred background
            outCtx.drawImage(fgCanvas, 0, 0, w, h);
          }
          if (result && typeof result.close === "function") {
            result.close();
          }
        } catch {
          // Fallback draw sharp frame if transient frame error occurs
          outCtx.drawImage(sourceVideo, 0, 0, w, h);
        }
      } else {
        // Offline/non-WASM fallback: keep detected face + shoulders sharp, blur outer background
        const now = performance.now();
        if (faceDetector && now - lastFaceCheck > 200) {
          lastFaceCheck = now;
          faceDetector
            .detect(sourceVideo)
            .then((faces) => {
              if (faces && faces[0]?.boundingBox) {
                lastFaceBox = faces[0].boundingBox;
              }
            })
            .catch(() => {});
        }

        const cx = lastFaceBox ? lastFaceBox.x + lastFaceBox.width / 2 : w / 2;
        const cy = lastFaceBox ? lastFaceBox.y + lastFaceBox.height * 0.75 : h * 0.52;
        const rx = lastFaceBox ? Math.max(w * 0.28, lastFaceBox.width * 1.45) : w * 0.28;
        const ry = lastFaceBox ? Math.max(h * 0.42, lastFaceBox.height * 2.1) : h * 0.42;

        fgCtx.clearRect(0, 0, w, h);
        fgCtx.save();
        const grad = fgCtx.createRadialGradient(cx, cy, Math.min(rx, ry) * 0.55, cx, cy, Math.max(rx, ry));
        grad.addColorStop(0, "rgba(255,255,255,1)");
        grad.addColorStop(0.7, "rgba(255,255,255,0.95)");
        grad.addColorStop(1, "rgba(255,255,255,0)");
        fgCtx.fillStyle = grad;
        fgCtx.fillRect(0, 0, w, h);
        fgCtx.globalCompositeOperation = "source-in";
        fgCtx.drawImage(sourceVideo, 0, 0, w, h);
        fgCtx.restore();

        outCtx.drawImage(fgCanvas, 0, 0, w, h);
      }
    }

    if (!stopped) {
      rafId = requestAnimationFrame(renderFrame);
    }
  };

  rafId = requestAnimationFrame(renderFrame);
  const canvasStream = outputCanvas.captureStream(24);
  const blurredVideoTrack = canvasStream.getVideoTracks()[0];

  return {
    canvasStream,
    blurredVideoTrack,
    stop: () => {
      stopped = true;
      if (rafId) cancelAnimationFrame(rafId);
      try {
        blurredVideoTrack?.stop();
      } catch {}
      try {
        sourceVideo.srcObject = null;
      } catch {}
    },
  };
}
