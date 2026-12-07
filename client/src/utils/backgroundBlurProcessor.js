// Person-aware background blur processor using MediaPipe Selfie Segmenter
// Preserves exact camera aspect ratio (no zoom) and keeps the user's face & body sharp.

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

  const sourceVideo = document.createElement("video");
  sourceVideo.muted = true;
  sourceVideo.playsInline = true;
  sourceVideo.autoplay = true;
  sourceVideo.srcObject = new MediaStream([rawVideoTrack]);

  // Wait for video metadata so we get the exact native aspect ratio (prevents zooming/cropping)
  await new Promise((resolve) => {
    if (sourceVideo.readyState >= 1 && sourceVideo.videoWidth > 0) {
      resolve();
      return;
    }
    const onMeta = () => {
      sourceVideo.removeEventListener("loadedmetadata", onMeta);
      resolve();
    };
    sourceVideo.addEventListener("loadedmetadata", onMeta);
    setTimeout(resolve, 600);
  });
  await sourceVideo.play().catch(() => {});

  const settings = rawVideoTrack.getSettings ? rawVideoTrack.getSettings() : {};
  const srcW = sourceVideo.videoWidth || settings.width || 1280;
  const srcH = sourceVideo.videoHeight || settings.height || 720;
  const targetWidth = Math.min(640, srcW);
  const targetHeight = Math.max(180, Math.round((targetWidth * srcH) / Math.max(1, srcW)));

  const outputCanvas = document.createElement("canvas");
  outputCanvas.width = targetWidth;
  outputCanvas.height = targetHeight;
  const outCtx = outputCanvas.getContext("2d");

  const fgCanvas = document.createElement("canvas");
  fgCanvas.width = targetWidth;
  fgCanvas.height = targetHeight;
  const fgCtx = fgCanvas.getContext("2d");

  const maskCanvas = document.createElement("canvas");
  maskCanvas.width = targetWidth;
  maskCanvas.height = targetHeight;
  const maskCtx = maskCanvas.getContext("2d");

  let segmenter = null;
  try {
    segmenter = await getSelfieSegmenter();
  } catch (err) {
    console.warn("MediaPipe ImageSegmenter unavailable, using face/portrait fallback:", err?.message || err);
  }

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

  const renderFrame = () => {
    if (stopped) return;
    if (sourceVideo.readyState >= 2 && sourceVideo.videoWidth > 0) {
      // Keep canvas aspect ratio locked to live video dimensions
      const curW = sourceVideo.videoWidth;
      const curH = sourceVideo.videoHeight;
      const desiredW = Math.min(640, curW);
      const desiredH = Math.max(180, Math.round((desiredW * curH) / Math.max(1, curW)));
      if (outputCanvas.width !== desiredW || outputCanvas.height !== desiredH) {
        outputCanvas.width = desiredW;
        outputCanvas.height = desiredH;
        fgCanvas.width = desiredW;
        fgCanvas.height = desiredH;
      }

      const w = outputCanvas.width;
      const h = outputCanvas.height;

      // 1. Draw blurred background
      outCtx.save();
      outCtx.filter = "blur(14px)";
      outCtx.drawImage(sourceVideo, 0, 0, w, h);
      outCtx.restore();

      if (segmenter) {
        try {
          const result = segmenter.segmentForVideo(sourceVideo, performance.now());
          const masks = result?.confidenceMasks || [];
          const confMask = masks.length >= 2 ? masks[1] : masks[0];

          if (confMask) {
            const maskFloats = confMask.getAsFloat32Array();
            const mw = confMask.width;
            const mh = confMask.height;

            if (maskCanvas.width !== mw || maskCanvas.height !== mh) {
              maskCanvas.width = mw;
              maskCanvas.height = mh;
            }

            // Detect if single-channel mask is background-confidence instead of person-confidence
            let invertMask = false;
            if (masks.length === 1) {
              const tl = maskFloats[2 * mw + 2] || 0;
              const tr = maskFloats[2 * mw + (mw - 3)] || 0;
              const center = maskFloats[Math.floor(mh * 0.45) * mw + Math.floor(mw * 0.5)] || 0;
              if ((tl + tr) / 2 > center + 0.15) {
                invertMask = true;
              }
            }

            const imgData = maskCtx.createImageData(mw, mh);
            const data = imgData.data;
            for (let i = 0; i < maskFloats.length; i++) {
              const raw = maskFloats[i];
              const personScore = invertMask ? 1 - raw : raw;
              // Generous threshold so person's face, hair & shoulders stay 100% sharp
              const alpha =
                personScore >= 0.52
                  ? 255
                  : personScore <= 0.22
                  ? 0
                  : Math.round(((personScore - 0.22) / 0.3) * 255);
              const idx = i * 4;
              data[idx] = 255;
              data[idx + 1] = 255;
              data[idx + 2] = 255;
              data[idx + 3] = alpha;
            }
            maskCtx.putImageData(imgData, 0, 0);

            // 2. Cut out sharp person foreground over the blurred background
            fgCtx.clearRect(0, 0, w, h);
            fgCtx.save();
            fgCtx.globalCompositeOperation = "source-over";
            fgCtx.filter = "blur(2px)";
            fgCtx.drawImage(maskCanvas, 0, 0, w, h);
            fgCtx.filter = "none";
            fgCtx.globalCompositeOperation = "source-in";
            fgCtx.drawImage(sourceVideo, 0, 0, w, h);
            fgCtx.restore();

            outCtx.drawImage(fgCanvas, 0, 0, w, h);
          } else {
            outCtx.drawImage(sourceVideo, 0, 0, w, h);
          }

          if (result && typeof result.close === "function") {
            result.close();
          }
        } catch {
          outCtx.drawImage(sourceVideo, 0, 0, w, h);
        }
      } else {
        // Offline/non-WASM fallback: keep detected face + shoulders sharp, blur outer background
        const now = performance.now();
        if (faceDetector && now - lastFaceCheck > 150) {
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

        const scaleX = w / curW;
        const scaleY = h / curH;
        const cx = lastFaceBox ? (lastFaceBox.x + lastFaceBox.width / 2) * scaleX : w / 2;
        const cy = lastFaceBox ? (lastFaceBox.y + lastFaceBox.height * 0.72) * scaleY : h * 0.52;
        const rx = lastFaceBox ? Math.max(w * 0.26, lastFaceBox.width * scaleX * 1.6) : w * 0.28;
        const ry = lastFaceBox ? Math.max(h * 0.42, lastFaceBox.height * scaleY * 2.2) : h * 0.44;

        fgCtx.clearRect(0, 0, w, h);
        fgCtx.save();
        const grad = fgCtx.createRadialGradient(cx, cy, Math.min(rx, ry) * 0.58, cx, cy, Math.max(rx, ry));
        grad.addColorStop(0, "rgba(255,255,255,1)");
        grad.addColorStop(0.72, "rgba(255,255,255,0.96)");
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
