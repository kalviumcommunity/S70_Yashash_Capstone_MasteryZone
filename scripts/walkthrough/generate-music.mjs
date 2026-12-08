import fs from "fs";
import path from "path";
import { execFileSync } from "child_process";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "../..");
const AUDIO_DIR = path.join(__dirname, "audio");
const CHAPTERS_JSON_PATH = path.join(ROOT_DIR, "client/public/videos/mastery-zone-chapters.json");
const FFMPEG_BIN = path.join(ROOT_DIR, "server/node_modules/@ffmpeg-installer/darwin-arm64/ffmpeg");

fs.mkdirSync(AUDIO_DIR, { recursive: true });

// Generate a gentle, warm, non-irritating 4-chord Rhodes-like lo-fi progression (Cmaj7 -> Am7 -> Fmaj7 -> G6)
function buildWarmChordLoop() {
  const chords = [
    // [root, third, fifth, seventh] in Hz (warm lower-mid register)
    [130.81, 164.81, 196.0, 246.94], // Cmaj7
    [110.0, 164.81, 196.0, 261.63],  // Am7
    [87.31, 130.81, 164.81, 220.0],  // Fmaj7
    [98.0, 146.83, 196.0, 246.94],   // G6
  ];

  const chordFiles = [];
  chords.forEach((freqs, idx) => {
    const chordFile = path.join(AUDIO_DIR, `chord_${idx}.wav`);
    const [f1, f2, f3, f4] = freqs;
    // Soft bell/Rhodes envelope: smooth attack (1-exp(-5*t)), gentle warm decay (exp(-0.22*t)), subtle shimmer
    const expr =
      `(1-exp(-5*t))*exp(-0.22*t)*(` +
      `0.30*sin(2*PI*${f1}*t)+0.10*sin(4*PI*${f1}*t)+` +
      `0.24*sin(2*PI*${f2}*t)+` +
      `0.22*sin(2*PI*${f3}*t)+` +
      `0.18*sin(2*PI*${f4}*t))`;
    execFileSync(
      FFMPEG_BIN,
      [
        "-y",
        "-f",
        "lavfi",
        "-i",
        `aevalsrc=${expr}:d=4.0:s=48000`,
        "-af",
        "lowpass=f=850,highpass=f=70,afade=t=in:st=0:d=0.18,afade=t=out:st=3.6:d=0.4",
        "-ar",
        "48000",
        "-ac",
        "2",
        chordFile,
      ],
      { stdio: "ignore" }
    );
    chordFiles.push(chordFile);
  });

  const listPath = path.join(AUDIO_DIR, "chords_concat.txt");
  fs.writeFileSync(listPath, chordFiles.map((f) => `file '${f.replace(/'/g, "'\\''")}'`).join("\n"));

  const loopFile = path.join(AUDIO_DIR, "music_loop_16s.wav");
  execFileSync(FFMPEG_BIN, ["-y", "-f", "concat", "-safe", "0", "-i", listPath, "-c", "copy", loopFile], {
    stdio: "ignore",
  });
  return loopFile;
}

const chaptersData = JSON.parse(fs.readFileSync(CHAPTERS_JSON_PATH, "utf8"));
const totalDuration = Number(chaptersData.totalDuration || 185);

console.log(`🎵 Generating warm, gentle low-volume background music (${totalDuration}s)...`);
const loopFile = buildWarmChordLoop();
const ambientWav = path.join(AUDIO_DIR, "ambient.wav");

execFileSync(
  FFMPEG_BIN,
  [
    "-y",
    "-stream_loop",
    "-1",
    "-i",
    loopFile,
    "-t",
    String(totalDuration),
    "-af",
    `lowpass=f=820,volume=0.075,afade=t=in:st=0:d=1.5,afade=t=out:st=${Math.max(0, totalDuration - 2.5)}:d=2.5`,
    "-ar",
    "48000",
    "-ac",
    "2",
    ambientWav,
  ],
  { stdio: "ignore" }
);

console.log(`✅ Warm background music generated: ${ambientWav}`);
