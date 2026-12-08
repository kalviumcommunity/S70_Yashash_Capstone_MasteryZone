import fs from "fs";
import path from "path";
import { execFileSync } from "child_process";
import { fileURLToPath } from "url";
import { CHAPTERS } from "./chapters.config.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "../..");
const AUDIO_DIR = path.join(__dirname, "audio");
const PUBLIC_VIDEOS_DIR = path.join(ROOT_DIR, "client/public/videos");
const EDGE_TTS_BIN = path.join(__dirname, ".venv/bin/edge-tts");
const FFMPEG_BIN = path.join(ROOT_DIR, "server/node_modules/@ffmpeg-installer/darwin-arm64/ffmpeg");
const FFPROBE_BIN = path.join(ROOT_DIR, "server/node_modules/@ffprobe-installer/darwin-arm64/ffprobe");

const VOICE = "en-US-AndrewMultilingualNeural";

fs.mkdirSync(AUDIO_DIR, { recursive: true });
fs.mkdirSync(PUBLIC_VIDEOS_DIR, { recursive: true });

function getDuration(filePath) {
  const out = execFileSync(FFPROBE_BIN, [
    "-v",
    "error",
    "-show_entries",
    "format=duration",
    "-of",
    "default=noprint_wrappers=1:nokey=1",
    filePath,
  ])
    .toString()
    .trim();
  return Math.max(1.5, Number.parseFloat(out) || 3.0);
}

function formatVttTime(sec) {
  const hrs = Math.floor(sec / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  const secs = Math.floor(sec % 60);
  const ms = Math.round((sec - Math.floor(sec)) * 1000);
  const pad = (n, w = 2) => String(n).padStart(w, "0");
  return `${pad(hrs)}:${pad(mins)}:${pad(secs)}.${pad(ms, 3)}`;
}

async function run() {
  console.log(`🎙️ Generating beat-synced neural English voiceover (${VOICE})...`);

  // 1. Subtle crisp click SFX
  const clickWav = path.join(AUDIO_DIR, "click.wav");
  execFileSync(
    FFMPEG_BIN,
    [
      "-y",
      "-f",
      "lavfi",
      "-i",
      "aevalsrc=0.45*sin(2*PI*1600*t)*exp(-110*t)+0.25*sin(2*PI*3400*t)*exp(-180*t):d=0.06:s=48000",
      "-ar",
      "48000",
      "-ac",
      "2",
      clickWav,
    ],
    { stdio: "ignore" }
  );

  const chapterMeta = [];
  const vttLines = ["WEBVTT", ""];
  let cursorTime = 0;

  for (let i = 0; i < CHAPTERS.length; i++) {
    const ch = CHAPTERS[i];
    const beats = ch.beats || [];
    const beatFiles = [];
    const beatMeta = [];
    let chOffset = 0;

    console.log(`  🗣️ [${i + 1}/${CHAPTERS.length}] ${ch.title} (${beats.length} beats)...`);

    for (let b = 0; b < beats.length; b++) {
      const beat = beats[b];
      const rawMp3 = path.join(AUDIO_DIR, `${ch.id}_b${b}_raw.mp3`);
      const beatWav = path.join(AUDIO_DIR, `${ch.id}_b${b}.wav`);

      if (!fs.existsSync(rawMp3) || fs.statSync(rawMp3).size < 1000) {
        let lastErr = null;
        for (let attempt = 1; attempt <= 4; attempt++) {
          try {
            execFileSync(EDGE_TTS_BIN, [
              "--voice",
              VOICE,
              "--rate=+3%",
              "--text",
              beat.narration,
              "--write-media",
              rawMp3,
            ]);
            lastErr = null;
            break;
          } catch (err) {
            lastErr = err;
            await new Promise((r) => setTimeout(r, 1200 * attempt));
          }
        }
        if (lastErr) throw lastErr;
      }

      const speechDur = getDuration(rawMp3);
      const paddedDur = Number((speechDur + 0.55).toFixed(2));
      execFileSync(
        FFMPEG_BIN,
        [
          "-y",
          "-i",
          rawMp3,
          "-af",
          `adelay=150|150,apad=pad_dur=0.4,loudnorm=I=-16:TP=-1.5:LRA=11`,
          "-t",
          String(paddedDur),
          "-ar",
          "48000",
          "-ac",
          "2",
          beatWav,
        ],
        { stdio: "ignore" }
      );

      const actualBeatDur = Number(getDuration(beatWav).toFixed(2));
      beatFiles.push(beatWav);
      beatMeta.push({
        index: b,
        duration: actualBeatDur,
        offsetInChapter: Number(chOffset.toFixed(2)),
        caption: beat.caption,
        narration: beat.narration,
        audioFile: `${ch.id}_b${b}.wav`,
      });

      const cueStart = cursorTime + chOffset + 0.1;
      const cueEnd = cursorTime + chOffset + actualBeatDur - 0.1;
      vttLines.push(`${formatVttTime(cueStart)} --> ${formatVttTime(cueEnd)}`);
      vttLines.push(beat.caption);
      vttLines.push("");

      chOffset += actualBeatDur;
    }

    // Concat chapter beats into <chapterId>.wav
    const chConcatTxt = path.join(AUDIO_DIR, `${ch.id}_concat.txt`);
    fs.writeFileSync(chConcatTxt, beatFiles.map((f) => `file '${f.replace(/'/g, "'\\''")}'`).join("\n"));
    const chWav = path.join(AUDIO_DIR, `${ch.id}.wav`);
    execFileSync(FFMPEG_BIN, ["-y", "-f", "concat", "-safe", "0", "-i", chConcatTxt, "-c", "copy", chWav], {
      stdio: "ignore",
    });

    const actualChDur = Number(getDuration(chWav).toFixed(2));
    const startTime = Number(cursorTime.toFixed(2));
    const endTime = Number((cursorTime + actualChDur).toFixed(2));

    chapterMeta.push({
      id: ch.id,
      index: i,
      title: ch.title,
      route: ch.route,
      description: ch.description,
      startTime,
      endTime,
      duration: actualChDur,
      audioFile: `${ch.id}.wav`,
      beats: beatMeta,
    });

    cursorTime += actualChDur;
  }

  const totalVideoDuration = Number(cursorTime.toFixed(2));
  const chaptersPayload = {
    title: "Mastery Zone — Official Platform Walkthrough",
    description:
      "A complete 4K guided tour of the real Mastery Zone learning, coding, live collaboration, project workspace, and proctored certification platform.",
    resolution: "3840x2160",
    fps: 60,
    totalDuration: totalVideoDuration,
    generatedAt: new Date().toISOString(),
    chapters: chapterMeta,
  };

  fs.writeFileSync(
    path.join(PUBLIC_VIDEOS_DIR, "mastery-zone-chapters.json"),
    JSON.stringify(chaptersPayload, null, 2)
  );
  fs.writeFileSync(
    path.join(PUBLIC_VIDEOS_DIR, "mastery-zone-platform-tour.vtt"),
    vttLines.join("\n")
  );

  console.log(`✅ Generated beat-synced voiceover for ${chapterMeta.length} chapters (total ${totalVideoDuration}s).`);
}

run().catch((err) => {
  console.error("❌ Audio generation failed:", err);
  process.exit(1);
});
