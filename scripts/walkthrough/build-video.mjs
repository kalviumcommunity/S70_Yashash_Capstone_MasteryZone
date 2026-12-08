import fs from "fs";
import path from "path";
import { execFileSync } from "child_process";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "../..");
const RAW_VIDEOS_DIR = path.join(__dirname, "raw_videos");
const AUDIO_DIR = path.join(__dirname, "audio");
const SEGMENTS_DIR = path.join(__dirname, "segments");
const PUBLIC_VIDEOS_DIR = path.join(ROOT_DIR, "client/public/videos");
const FFMPEG_BIN = path.join(ROOT_DIR, "server/node_modules/@ffmpeg-installer/darwin-arm64/ffmpeg");
const FFPROBE_BIN = path.join(ROOT_DIR, "server/node_modules/@ffprobe-installer/darwin-arm64/ffprobe");

fs.rmSync(SEGMENTS_DIR, { recursive: true, force: true });
fs.mkdirSync(SEGMENTS_DIR, { recursive: true });
fs.mkdirSync(PUBLIC_VIDEOS_DIR, { recursive: true });

function getDurationSec(filePath) {
  try {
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
    return Number.parseFloat(out) || 0;
  } catch {
    return 0;
  }
}

function formatVttTime(sec) {
  const hrs = Math.floor(sec / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  const secs = Math.floor(sec % 60);
  const ms = Math.round((sec - Math.floor(sec)) * 1000);
  const pad = (n, w = 2) => String(n).padStart(w, "0");
  return `${pad(hrs)}:${pad(mins)}:${pad(secs)}.${pad(ms, 3)}`;
}

function renderBeatSegment(beatEntry, beatAudioFile, isFirst, isLast) {
  const rawWebm = path.join(RAW_VIDEOS_DIR, beatEntry.videoFile);
  const voiceWav = path.join(AUDIO_DIR, beatAudioFile);
  const clickWav = path.join(AUDIO_DIR, "click.wav");
  const outMp4 = path.join(SEGMENTS_DIR, `${beatEntry.beatId}.mp4`);

  const targetDur = beatEntry.duration;
  const trimStart = Math.max(0, beatEntry.trimStartSec || 0);
  const rawDur = getDurationSec(rawWebm);
  const actualRecDur = Math.max(1.5, rawDur - trimStart);
  const speedScale = actualRecDur > targetDur * 1.03 ? targetDur / actualRecDur : 1;
  const clicks = (beatEntry.clickTimestampsMs || [])
    .map((ms) => Math.round(ms * speedScale))
    .filter((ms) => ms > 100 && ms < targetDur * 1000 - 200)
    .slice(0, 4);

  const inputs = ["-ss", String(trimStart), "-i", rawWebm, "-i", voiceWav];
  const ptsFilter =
    speedScale < 0.999 ? `setpts=${speedScale.toFixed(5)}*(PTS-STARTPTS)` : `setpts=PTS-STARTPTS`;

  const fadeIn = isFirst ? "" : ",fade=t=in:st=0:d=0.25";
  const fadeOut = isLast
    ? `,fade=t=out:st=${Math.max(0, targetDur - 0.55).toFixed(2)}:d=0.55`
    : `,fade=t=out:st=${Math.max(0, targetDur - 0.25).toFixed(2)}:d=0.25`;

  const filterParts = [
    `[0:v]${ptsFilter},tpad=stop_mode=clone:stop_duration=8,trim=0:${targetDur},setpts=PTS-STARTPTS${fadeIn}${fadeOut},scale=3840:2160:flags=fast_bilinear,fps=60,format=yuv420p[vout]`,
  ];

  let audioOut = "1:a";
  if (clicks.length > 0) {
    clicks.forEach((ms, idx) => {
      inputs.push("-i", clickWav);
      const inIdx = 2 + idx;
      filterParts.push(`[${inIdx}:a]adelay=${ms}|${ms},volume=0.42[c${idx}]`);
    });
    const mixInputs = `[1:a]` + clicks.map((_, idx) => `[c${idx}]`).join("");
    filterParts.push(
      `${mixInputs}amix=inputs=${1 + clicks.length}:duration=first:dropout_transition=0:normalize=0[aout]`
    );
    audioOut = "[aout]";
  }

  execFileSync(
    FFMPEG_BIN,
    [
      "-y",
      ...inputs,
      "-filter_complex",
      filterParts.join(";"),
      "-map",
      "[vout]",
      "-map",
      audioOut,
      "-c:v",
      "libx264",
      "-preset",
      "ultrafast",
      "-crf",
      "20",
      "-r",
      "60",
      "-pix_fmt",
      "yuv420p",
      "-c:a",
      "aac",
      "-b:a",
      "192k",
      "-t",
      String(targetDur),
      outMp4,
    ],
    { stdio: "inherit" }
  );

  return outMp4;
}

async function run() {
  const manifestPath = path.join(RAW_VIDEOS_DIR, "live_manifest.json");
  const chaptersPath = path.join(PUBLIC_VIDEOS_DIR, "mastery-zone-chapters.json");

  if (!fs.existsSync(manifestPath)) throw new Error("Missing raw_videos/live_manifest.json.");
  if (!fs.existsSync(chaptersPath)) throw new Error("Missing mastery-zone-chapters.json.");

  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  const chaptersData = JSON.parse(fs.readFileSync(chaptersPath, "utf8"));

  const beatAudioMap = new Map();
  chaptersData.chapters.forEach((ch) => {
    (ch.beats || []).forEach((b) => {
      beatAudioMap.set(`${ch.id}_b${b.index}`, b);
    });
  });

  const beatSegments = [];
  console.log(`🎞️ Mastering ${manifest.beats.length} beat-synced clips to 4K (3840x2160) @ 60 FPS...`);
  for (let i = 0; i < manifest.beats.length; i++) {
    const bEntry = manifest.beats[i];
    const bMeta = beatAudioMap.get(bEntry.beatId);
    console.log(`  🎬 [${i + 1}/${manifest.beats.length}] ${bEntry.beatId} (${bEntry.duration}s)...`);
    const segPath = renderBeatSegment(
      bEntry,
      bMeta.audioFile,
      i === 0,
      i === manifest.beats.length - 1
    );
    beatSegments.push({ ...bEntry, segPath, caption: bMeta.caption });
  }

  // Recompute exact timestamps from rendered beat segments
  let cursor = 0;
  const vttLines = ["WEBVTT", ""];
  const chDurations = new Map();

  beatSegments.forEach((seg) => {
    const dur = Number(getDurationSec(seg.segPath).toFixed(2)) || seg.duration;
    const cStart = cursor + 0.12;
    const cEnd = cursor + dur - 0.12;
    vttLines.push(`${formatVttTime(cStart)} --> ${formatVttTime(cEnd)}`);
    vttLines.push(seg.caption);
    vttLines.push("");

    if (!chDurations.has(seg.chId)) {
      chDurations.set(seg.chId, { startTime: Number(cursor.toFixed(2)), dur: 0 });
    }
    chDurations.get(seg.chId).dur += dur;
    cursor += dur;
  });

  const updatedChapters = chaptersData.chapters.map((ch) => {
    const info = chDurations.get(ch.id) || { startTime: ch.startTime, dur: ch.duration };
    const startTime = Number(info.startTime.toFixed(2));
    const actualDur = Number(info.dur.toFixed(2));
    return { ...ch, startTime, endTime: Number((startTime + actualDur).toFixed(2)), duration: actualDur };
  });

  // Concat all beat segments losslessly
  const concatListPath = path.join(SEGMENTS_DIR, "concat.txt");
  fs.writeFileSync(concatListPath, beatSegments.map((s) => `file '${s.segPath.replace(/'/g, "'\\''")}'`).join("\n"));

  const rawConcatMp4 = path.join(SEGMENTS_DIR, "concat_4k.mp4");
  console.log("🔗 Concatenating all 22 beat-synced 4K 60fps clips...");
  execFileSync(FFMPEG_BIN, ["-y", "-f", "concat", "-safe", "0", "-i", concatListPath, "-c", "copy", rawConcatMp4], {
    stdio: "inherit",
  });

  // Mix gentle low-volume background music underneath & +faststart
  const finalMp4 = path.join(PUBLIC_VIDEOS_DIR, "mastery-zone-platform-tour.mp4");
  const ambientWav = path.join(AUDIO_DIR, "ambient.wav");
  console.log("🎧 Mixing warm low-volume background music & finalizing 4K MP4 (+faststart)...");
  execFileSync(
    FFMPEG_BIN,
    [
      "-y",
      "-i",
      rawConcatMp4,
      "-i",
      ambientWav,
      "-filter_complex",
      "[0:a][1:a]amix=inputs=2:duration=first:dropout_transition=0:normalize=0,alimiter=limit=0.95[afinal]",
      "-map",
      "0:v",
      "-map",
      "[afinal]",
      "-c:v",
      "copy",
      "-c:a",
      "aac",
      "-b:a",
      "192k",
      "-movflags",
      "+faststart",
      finalMp4,
    ],
    { stdio: "inherit" }
  );

  const finalTotalDur = Number(getDurationSec(finalMp4).toFixed(2)) || Number(cursor.toFixed(2));
  fs.writeFileSync(
    chaptersPath,
    JSON.stringify(
      {
        ...chaptersData,
        totalDuration: finalTotalDur,
        generatedAt: new Date().toISOString(),
        chapters: updatedChapters,
      },
      null,
      2
    )
  );
  fs.writeFileSync(path.join(PUBLIC_VIDEOS_DIR, "mastery-zone-platform-tour.vtt"), vttLines.join("\n"));

  const probe = execFileSync(FFPROBE_BIN, [
    "-v",
    "error",
    "-show_entries",
    "stream=codec_type,codec_name,width,height,r_frame_rate:format=duration,size",
    "-of",
    "json",
    finalMp4,
  ]).toString();

  console.log("\n✅ Final Beat-Synced 4K 60fps Walkthrough Ready:", finalMp4);
  console.log(probe);
}

run().catch((err) => {
  console.error("❌ Video assembly failed:", err);
  process.exit(1);
});
