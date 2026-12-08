# Mastery Zone — 4K Platform Walkthrough Generator

This directory contains the standalone browser-automation, voiceover, caption, and FFmpeg assembly pipeline used to generate the official 4K (3840×2160 @ 60 FPS) Mastery Zone Platform Walkthrough video from the real running web application.

## Prerequisites
- Local Mastery Zone frontend running at `http://localhost:5174` (`npm --prefix client run dev`)
- Local Mastery Zone backend running at `http://localhost:5012` (`npm --prefix server run dev`)
- Google Chrome installed at `/Applications/Google Chrome.app/Contents/MacOS/Google Chrome` (or set `CHROME_PATH`)
- Bundled FFmpeg & FFprobe already installed in `server/node_modules/@ffmpeg-installer` and `@ffprobe-installer`

## Setup (one-time)
```bash
cd scripts/walkthrough
npm install
python3 -m venv .venv
.venv/bin/pip install edge-tts
```

## Regenerate the Walkthrough Video
Run the three steps in order from the repository root:

```bash
# 1. Capture native 4K (1920x1080 @2x = 3840x2160) real browser screenshots across all 11 chapters
node scripts/walkthrough/capture-walkthrough.mjs

# 2. Generate neural English voiceover (edge-tts), mouse-click SFX, quiet ambient bed, WebVTT captions, and chapters JSON
node scripts/walkthrough/generate-audio.mjs

# 3. Assemble the final 4K 60fps H.264/AAC MP4 with +faststart web streaming
node scripts/walkthrough/build-video.mjs
```

## Generated Deliverables
- `client/public/videos/mastery-zone-platform-tour.mp4` — Final 3840×2160 60fps H.264/AAC walkthrough video
- `client/public/videos/mastery-zone-platform-tour.vtt` — Synchronized WebVTT English subtitles
- `client/public/videos/mastery-zone-chapters.json` — Chapter timestamps and metadata loaded by `PlatformWalkthroughModal.jsx`
- `scripts/walkthrough/captures/` — Native 4K PNG captures from the real Mastery Zone website
