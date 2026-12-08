import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { chromium } from "playwright-core";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "../..");
const RAW_VIDEOS_DIR = path.join(__dirname, "raw_videos");
const CHAPTERS_JSON_PATH = path.join(ROOT_DIR, "client/public/videos/mastery-zone-chapters.json");
const BASE_URL = process.env.WALKTHROUGH_BASE_URL || "http://localhost:5174";
const CHROME_PATH =
  process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const SAMPLE_CERT_ID = process.env.SAMPLE_CERT_ID || "MZ-DSA-2026-NWV75N";

fs.rmSync(RAW_VIDEOS_DIR, { recursive: true, force: true });
fs.mkdirSync(RAW_VIDEOS_DIR, { recursive: true });

const CURSOR_INIT_SCRIPT = () => {
  const ensureCursor = () => {
    if (!document.body) return;
    if (!document.getElementById("mz-live-cursor-style")) {
      const style = document.createElement("style");
      style.id = "mz-live-cursor-style";
      style.textContent = `
        #mz-live-cursor {
          position: fixed;
          top: 540px;
          left: 960px;
          width: 30px;
          height: 30px;
          pointer-events: none;
          z-index: 2147483647;
          transform: translate(-4px, -4px);
          filter: drop-shadow(0 4px 10px rgba(15, 23, 42, 0.45));
          transition: transform 110ms cubic-bezier(0.22, 1, 0.36, 1);
        }
        #mz-live-cursor.pressing {
          transform: translate(-4px, -4px) scale(0.82);
        }
        .mz-live-ripple {
          position: fixed;
          width: 24px;
          height: 24px;
          border-radius: 999px;
          border: 3px solid #6366f1;
          background: rgba(99, 102, 241, 0.25);
          pointer-events: none;
          z-index: 2147483646;
          transform: translate(-50%, -50%) scale(0.5);
          animation: mzLiveRippleAnim 520ms cubic-bezier(0.16, 1, 0.3, 1) forwards;
        }
        @keyframes mzLiveRippleAnim {
          0% { opacity: 0.95; transform: translate(-50%, -50%) scale(0.5); }
          100% { opacity: 0; transform: translate(-50%, -50%) scale(3.2); }
        }
        .mz-live-btn-pulse {
          outline: 3px solid rgba(99, 102, 241, 0.85) !important;
          outline-offset: 3px !important;
          box-shadow: 0 0 0 8px rgba(99, 102, 241, 0.22) !important;
          transition: outline 180ms ease, box-shadow 180ms ease !important;
        }
      `;
      document.head.appendChild(style);
    }
    if (!document.getElementById("mz-live-cursor")) {
      const c = document.createElement("div");
      c.id = "mz-live-cursor";
      c.innerHTML = `<svg viewBox="0 0 28 28" width="28" height="28" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M4 3L23 13.5L14.8 15.8L11.5 24L4 3Z" fill="#0F172A" stroke="#FFFFFF" stroke-width="2.2" stroke-linejoin="round"/></svg>`;
      document.body.appendChild(c);
    }
  };
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", ensureCursor);
  } else {
    ensureCursor();
  }
  window.__mzEnsureCursor = ensureCursor;
};

let lastX = 960;
let lastY = 540;

async function smoothMove(page, targetX, targetY, durationMs = 450) {
  await page.evaluate(() => window.__mzEnsureCursor && window.__mzEnsureCursor()).catch(() => {});
  const steps = Math.max(10, Math.round(durationMs / 20));
  const sx = lastX;
  const sy = lastY;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
    const cx = Math.round(sx + (targetX - sx) * ease);
    const cy = Math.round(sy + (targetY - sy) * ease);
    await page.mouse.move(cx, cy).catch(() => {});
    await page
      .evaluate(
        ({ x, y }) => {
          const el = document.getElementById("mz-live-cursor");
          if (el) {
            el.style.left = `${x}px`;
            el.style.top = `${y}px`;
          }
        },
        { x: cx, y: cy }
      )
      .catch(() => {});
    await page.waitForTimeout(16);
  }
  lastX = targetX;
  lastY = targetY;
}

async function animatedClickAt(page, x, y, clicksLog, beatStartMs) {
  await smoothMove(page, x, y, 380);
  clicksLog.push(Math.max(150, Date.now() - beatStartMs));
  await page
    .evaluate(
      ({ cx, cy }) => {
        const c = document.getElementById("mz-live-cursor");
        if (c) c.classList.add("pressing");
        const r = document.createElement("div");
        r.className = "mz-live-ripple";
        r.style.left = `${cx}px`;
        r.style.top = `${cy}px`;
        document.body.appendChild(r);
        setTimeout(() => {
          if (c) c.classList.remove("pressing");
        }, 140);
        setTimeout(() => r.remove(), 540);
      },
      { cx: x, cy: y }
    )
    .catch(() => {});
  await page.mouse.click(x, y).catch(() => {});
  await page.waitForTimeout(180);
}

async function animatedClickSelector(page, selector, clicksLog, beatStartMs, fallbackCoords = null) {
  const loc = page.locator(selector).first();
  if ((await loc.count()) > 0) {
    await loc.scrollIntoViewIfNeeded().catch(() => {});
    await page.waitForTimeout(140);
    const box = await loc.boundingBox().catch(() => null);
    if (box && box.width > 0 && box.height > 0) {
      const cx = Math.round(box.x + box.width / 2);
      const cy = Math.round(box.y + box.height / 2);
      await smoothMove(page, cx, cy, 380);
      await loc.evaluate((el) => el.classList.add("mz-live-btn-pulse")).catch(() => {});
      await page.waitForTimeout(140);
      clicksLog.push(Math.max(150, Date.now() - beatStartMs));
      await page
        .evaluate(
          ({ x, y }) => {
            const c = document.getElementById("mz-live-cursor");
            if (c) c.classList.add("pressing");
            const r = document.createElement("div");
            r.className = "mz-live-ripple";
            r.style.left = `${x}px`;
            r.style.top = `${y}px`;
            document.body.appendChild(r);
            setTimeout(() => {
              if (c) c.classList.remove("pressing");
            }, 140);
            setTimeout(() => r.remove(), 540);
          },
          { x: cx, y: cy }
        )
        .catch(() => {});
      await loc.click({ force: true }).catch(() => page.mouse.click(cx, cy).catch(() => {}));
      await page.waitForTimeout(180);
      await loc.evaluate((el) => el.classList.remove("mz-live-btn-pulse")).catch(() => {});
      return true;
    }
  }
  if (fallbackCoords) {
    await animatedClickAt(page, fallbackCoords[0], fallbackCoords[1], clicksLog, beatStartMs);
  }
  return false;
}

async function smoothScroll(page, targetY, durationMs = 1100) {
  const startY = await page.evaluate(() => window.scrollY).catch(() => 0);
  const steps = Math.max(12, Math.round(durationMs / 24));
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
    const y = Math.round(startY + (targetY - startY) * ease);
    await page.evaluate((pos) => window.scrollTo(0, pos), y).catch(() => {});
    await page.waitForTimeout(20);
  }
}

async function recordBeat(browser, storageState, beatId, targetDur, actionFn) {
  const ctx = await browser.newContext({
    viewport: { width: 1920, height: 1080 },
    storageState: storageState || undefined,
    permissions: ["camera", "microphone"],
    recordVideo: {
      dir: RAW_VIDEOS_DIR,
      size: { width: 1920, height: 1080 },
    },
  });
  await ctx.addInitScript(CURSOR_INIT_SCRIPT);
  if (storageState) {
    await ctx.addInitScript(() => {
      try {
        sessionStorage.setItem("mz_session_active", "true");
      } catch {}
    });
  }

  const page = await ctx.newPage();
  const video = page.video();
  const clicksMs = [];
  const ctxStartMs = Date.now();
  let trimStartSec = 0;
  let updatedState = storageState;
  let caughtErr = null;

  try {
    trimStartSec = await actionFn(page, ctxStartMs, clicksMs, targetDur);
    const beatStartMs = ctxStartMs + trimStartSec * 1000;
    const elapsed = (Date.now() - beatStartMs) / 1000;
    const rem = targetDur + 0.35 - elapsed;
    if (rem > 0.15) {
      await page.waitForTimeout(Math.round(rem * 1000));
    }
    updatedState = await ctx.storageState().catch(() => storageState);
  } catch (err) {
    caughtErr = err;
  } finally {
    await page.close();
    const rawPath = await video.path();
    await ctx.close();
    const destPath = path.join(RAW_VIDEOS_DIR, `${beatId}.webm`);
    if (fs.existsSync(rawPath)) {
      fs.renameSync(rawPath, destPath);
    }
  }

  if (caughtErr) throw caughtErr;

  return {
    storageState: updatedState,
    entry: {
      beatId,
      videoFile: `${beatId}.webm`,
      trimStartSec: Number(trimStartSec.toFixed(2)),
      clickTimestampsMs: clicksMs.map((ms) => Math.max(150, Math.round(ms - trimStartSec * 1000))),
    },
  };
}

async function run() {
  const chaptersData = JSON.parse(fs.readFileSync(CHAPTERS_JSON_PATH, "utf8"));
  const chMap = new Map(chaptersData.chapters.map((c) => [c.id, c]));

  console.log(`🎬 Recording beat-synced live interactive walkthrough (1920x1080)...`);
  const browser = await chromium.launch({
    executablePath: CHROME_PATH,
    headless: true,
    args: [
      "--no-sandbox",
      "--disable-gpu-sandbox",
      "--use-fake-ui-for-media-stream",
      "--use-fake-device-for-media-stream",
    ],
  });

  let storageState = null;
  const beatManifest = [];

  const rec = async (chId, bIdx, authState, fn) => {
    const ch = chMap.get(chId);
    const beat = ch.beats[bIdx];
    const beatId = `${chId}_b${bIdx}`;
    console.log(`  🎥 [${beatId}] (${beat.duration}s) ${beat.caption}`);
    const res = await recordBeat(browser, authState, beatId, beat.duration, fn);
    beatManifest.push({ chId, bIdx, duration: beat.duration, ...res.entry });
    return res;
  };

  const assertAuthed = async (page, label) => {
    if (page.url().includes("/login")) {
      throw new Error(`Beat "${label}" bounced to /login!`);
    }
  };

  try {
    // 01_welcome
    await rec("01_welcome", 0, null, async (page, ctxStart) => {
      await page.goto(`${BASE_URL}/`, { waitUntil: "networkidle" });
      await page.waitForTimeout(700);
      const trim = (Date.now() - ctxStart) / 1000;
      await smoothMove(page, 620, 440, 600);
      await smoothScroll(page, 720, 1800);
      await smoothScroll(page, 1380, 1800);
      return trim;
    });
    await rec("01_welcome", 1, null, async (page, ctxStart, clicks) => {
      await page.goto(`${BASE_URL}/`, { waitUntil: "networkidle" });
      await page.waitForTimeout(600);
      const trim = (Date.now() - ctxStart) / 1000;
      const loc = page.locator(".mz-btn-explore-platform").first();
      const box = await loc.boundingBox().catch(() => null);
      if (box) {
        await smoothMove(page, Math.round(box.x + box.width / 2), Math.round(box.y + box.height / 2), 700);
        await loc.evaluate((el) => el.classList.add("mz-live-btn-pulse")).catch(() => {});
        clicks.push(Date.now() - ctxStart);
        await page.waitForTimeout(900);
        await loc.evaluate((el) => el.classList.remove("mz-live-btn-pulse")).catch(() => {});
      }
      return trim;
    });

    // 02_auth: Beat 0 = Signup input filling, Beat 1 = Forgot Password input filling, Beat 2 = Login + redirect to /home
    await rec("02_auth", 0, null, async (page, ctxStart, clicks) => {
      await page.goto(`${BASE_URL}/signup`, { waitUntil: "networkidle" });
      await page.waitForTimeout(600);
      const trim = (Date.now() - ctxStart) / 1000;
      const nameInput = page.locator('input[type="text"]').nth(0);
      const userInput = page.locator('input[type="text"]').nth(1);
      const emailInput = page.locator('input[type="email"]').first();
      const passInput = page.locator('input[type="password"]').nth(0);

      await animatedClickSelector(page, 'input[type="text"]', clicks, ctxStart);
      await nameInput.type("Alex Rivera", { delay: 38 }).catch(() => {});
      if ((await userInput.count()) > 0) {
        await userInput.click();
        await userInput.type("alex_mastery", { delay: 35 }).catch(() => {});
      }
      if ((await emailInput.count()) > 0) {
        await emailInput.click();
        await emailInput.type("alex@masteryzone.com", { delay: 35 }).catch(() => {});
      }
      if ((await passInput.count()) > 0) {
        await passInput.click();
        await passInput.type("MasteryDemo@2026", { delay: 35 }).catch(() => {});
      }
      return trim;
    });

    await rec("02_auth", 1, null, async (page, ctxStart, clicks) => {
      await page.goto(`${BASE_URL}/forgot-password`, { waitUntil: "networkidle" });
      await page.waitForTimeout(600);
      const trim = (Date.now() - ctxStart) / 1000;
      const fpSel = 'input.mz-forgot-input, input[type="email"]';
      await animatedClickSelector(page, fpSel, clicks, ctxStart);
      await page.locator(fpSel).first().type("alex@masteryzone.com", { delay: 45 }).catch(() => {});
      await smoothMove(page, 960, 560, 500);
      return trim;
    });

    const loginRes = await rec("02_auth", 2, null, async (page, ctxStart, clicks) => {
      await page.goto(`${BASE_URL}/login`, { waitUntil: "networkidle" });
      await page.waitForTimeout(600);
      const trim = (Date.now() - ctxStart) / 1000;
      await animatedClickSelector(page, "form input", clicks, ctxStart);
      await page.locator("form input").first().type("alex@masteryzone.com", { delay: 35 });
      const passSel = 'input[aria-label="Password"], input[type="password"]';
      await animatedClickSelector(page, passSel, clicks, ctxStart);
      await page.locator(passSel).first().type("MasteryDemo@2026", { delay: 35 });
      await animatedClickSelector(page, "button.mz-btn-login", clicks, ctxStart);
      await page.waitForURL((u) => !u.pathname.includes("/login"), { timeout: 15000 });
      await page.waitForLoadState("networkidle").catch(() => {});
      await page.waitForTimeout(800);
      return trim;
    });
    storageState = loginRes.storageState;

    // 03_dashboard
    await rec("03_dashboard", 0, storageState, async (page, ctxStart) => {
      await page.goto(`${BASE_URL}/home`, { waitUntil: "networkidle" });
      await page.waitForTimeout(700);
      await assertAuthed(page, "03_dashboard_b0");
      const trim = (Date.now() - ctxStart) / 1000;
      await smoothMove(page, 520, 320, 600);
      await smoothScroll(page, 560, 1500);
      await smoothMove(page, 960, 440, 600);
      return trim;
    });
    await rec("03_dashboard", 1, storageState, async (page, ctxStart, clicks) => {
      await page.goto(`${BASE_URL}/home`, { waitUntil: "networkidle" });
      await page.waitForTimeout(600);
      await assertAuthed(page, "03_dashboard_b1");
      const trim = (Date.now() - ctxStart) / 1000;
      await smoothScroll(page, 1080, 1200);
      await smoothScroll(page, 0, 1000);
      await animatedClickSelector(page, 'a[href*="/coding"], button:has-text("Coding")', clicks, ctxStart);
      await page.waitForTimeout(800);
      return trim;
    });

    // 04_courses
    await rec("04_courses", 0, storageState, async (page, ctxStart, clicks) => {
      await page.goto(`${BASE_URL}/coding?tab=learning_path`, { waitUntil: "networkidle" });
      await page.waitForTimeout(700);
      await assertAuthed(page, "04_courses_b0");
      const trim = (Date.now() - ctxStart) / 1000;
      await smoothMove(page, 580, 420, 600);
      await smoothScroll(page, 620, 1500);
      await animatedClickAt(page, 640, 480, clicks, ctxStart);
      return trim;
    });
    await rec("04_courses", 1, storageState, async (page, ctxStart) => {
      await page.goto(`${BASE_URL}/concept-learning/python/0`, { waitUntil: "networkidle" });
      await page.waitForTimeout(800);
      await assertAuthed(page, "04_courses_b1");
      const trim = (Date.now() - ctxStart) / 1000;
      await smoothMove(page, 1040, 440, 600);
      await smoothScroll(page, 560, 1800);
      return trim;
    });

    // 05_practice
    await rec("05_practice", 0, storageState, async (page, ctxStart, clicks) => {
      await page.goto(`${BASE_URL}/coding?tab=challenges`, { waitUntil: "networkidle" });
      await page.waitForTimeout(700);
      await assertAuthed(page, "05_practice_b0");
      const trim = (Date.now() - ctxStart) / 1000;
      await smoothMove(page, 620, 460, 600);
      await smoothScroll(page, 500, 1400);
      await animatedClickSelector(
        page,
        'button:has-text("Solve"), button:has-text("Practice"), button:has-text("Open")',
        clicks,
        ctxStart,
        [680, 480]
      );
      return trim;
    });
    await rec("05_practice", 1, storageState, async (page, ctxStart, clicks) => {
      await page.goto(`${BASE_URL}/coding?tab=challenges`, { waitUntil: "networkidle" });
      await page.waitForTimeout(500);
      await page.locator('button:has-text("Solve"), button:has-text("Practice"), button:has-text("Open")').first().click().catch(() => {});
      await page.waitForTimeout(1400);
      const trim = (Date.now() - ctxStart) / 1000;
      await smoothMove(page, 1180, 480, 700);
      await animatedClickSelector(page, 'button:has-text("Run"), button:has-text("Run Tests")', clicks, ctxStart, [1220, 260]);
      await page.waitForTimeout(1200);
      return trim;
    });

    // 06_live_groups
    await rec("06_live_groups", 0, storageState, async (page, ctxStart, clicks) => {
      await page.goto(`${BASE_URL}/coding?tab=study_groups`, { waitUntil: "networkidle" });
      await page.waitForTimeout(700);
      await assertAuthed(page, "06_live_groups_b0");
      const trim = (Date.now() - ctxStart) / 1000;
      await smoothMove(page, 720, 420, 600);
      await smoothScroll(page, 460, 1300);
      await animatedClickSelector(page, '.mz-c-live-room-btn, button:has-text("Live Meet")', clicks, ctxStart);
      return trim;
    });
    await rec("06_live_groups", 1, storageState, async (page, ctxStart, clicks) => {
      await page.goto(`${BASE_URL}/live`, { waitUntil: "networkidle" });
      await page.waitForTimeout(800);
      await assertAuthed(page, "06_live_groups_b1");
      const trim = (Date.now() - ctxStart) / 1000;
      await smoothMove(page, 960, 480, 600);
      await smoothScroll(page, 440, 1300);
      await animatedClickAt(page, 960, 520, clicks, ctxStart);
      return trim;
    });

    // 07_projects
    await rec("07_projects", 0, storageState, async (page, ctxStart, clicks) => {
      await page.goto(`${BASE_URL}/coding?tab=projects`, { waitUntil: "networkidle" });
      await page.waitForTimeout(700);
      await assertAuthed(page, "07_projects_b0");
      const trim = (Date.now() - ctxStart) / 1000;
      await smoothMove(page, 560, 450, 600);
      await smoothScroll(page, 540, 1400);
      await animatedClickSelector(
        page,
        'button:has-text("Open Workspace"), button:has-text("Start Project"), button:has-text("Continue")',
        clicks,
        ctxStart,
        [620, 520]
      );
      return trim;
    });
    await rec("07_projects", 1, storageState, async (page, ctxStart, clicks) => {
      await page.goto(`${BASE_URL}/coding?tab=projects`, { waitUntil: "networkidle" });
      await page.waitForTimeout(500);
      await page.locator('button:has-text("Open Workspace"), button:has-text("Start Project"), button:has-text("Continue")').first().click().catch(() => {});
      await page.waitForTimeout(1400);
      const trim = (Date.now() - ctxStart) / 1000;
      await smoothMove(page, 1120, 460, 650);
      await animatedClickSelector(page, 'button:has-text("Run"), button:has-text("Test")', clicks, ctxStart, [1160, 300]);
      await page.waitForTimeout(1000);
      return trim;
    });

    // 08_certifications: Beat 0 = Certification Hub, Beat 1 = REAL Live Proctoring Gate, Beat 2 = Official Certificate Template
    await rec("08_certifications", 0, storageState, async (page, ctxStart, clicks) => {
      await page.goto(`${BASE_URL}/coding?tab=certification`, { waitUntil: "networkidle" });
      await page.waitForTimeout(700);
      await assertAuthed(page, "08_certifications_b0");
      const trim = (Date.now() - ctxStart) / 1000;
      await smoothMove(page, 680, 440, 600);
      await smoothScroll(page, 520, 1400);
      await animatedClickSelector(
        page,
        'button:has-text("Start Certification Exam"), button:has-text("Retake Examination")',
        clicks,
        ctxStart,
        [720, 480]
      );
      return trim;
    });
    await rec("08_certifications", 1, storageState, async (page, ctxStart, clicks) => {
      await page.goto(`${BASE_URL}/certification-exam/python_cert`, { waitUntil: "networkidle" });
      await page.waitForTimeout(1200);
      await assertAuthed(page, "08_certifications_b1_proctoring");
      const trim = (Date.now() - ctxStart) / 1000;
      // Show live proctoring checks (camera, microphone, screen share, fullscreen, 5-interruption rules)
      await smoothMove(page, 760, 420, 600);
      await smoothScroll(page, 380, 1400);
      await animatedClickSelector(
        page,
        'button:has-text("Verify"), button:has-text("Enable"), button:has-text("Check"), input[type="checkbox"]',
        clicks,
        ctxStart,
        [960, 560]
      );
      await smoothScroll(page, 0, 1000);
      return trim;
    });
    await rec("08_certifications", 2, storageState, async (page, ctxStart) => {
      await page.goto(`${BASE_URL}/verify/${SAMPLE_CERT_ID}`, { waitUntil: "networkidle" });
      await page.waitForTimeout(900);
      const trim = (Date.now() - ctxStart) / 1000;
      await smoothMove(page, 960, 460, 650);
      await smoothScroll(page, 360, 1500);
      await smoothScroll(page, 0, 1100);
      return trim;
    });

    // 09_reports_progress
    await rec("09_reports_progress", 0, storageState, async (page, ctxStart) => {
      await page.goto(`${BASE_URL}/progress`, { waitUntil: "networkidle" });
      await page.waitForTimeout(700);
      await assertAuthed(page, "09_reports_b0");
      const trim = (Date.now() - ctxStart) / 1000;
      await smoothMove(page, 680, 420, 600);
      await smoothScroll(page, 560, 1500);
      return trim;
    });
    await rec("09_reports_progress", 1, storageState, async (page, ctxStart, clicks) => {
      await page.goto(`${BASE_URL}/reports`, { waitUntil: "networkidle" });
      await page.waitForTimeout(800);
      await assertAuthed(page, "09_reports_b1");
      const trim = (Date.now() - ctxStart) / 1000;
      await smoothMove(page, 920, 440, 550);
      await animatedClickAt(page, 840, 320, clicks, ctxStart);
      await page.goto(`${BASE_URL}/profile`, { waitUntil: "networkidle" });
      await page.waitForTimeout(800);
      await smoothScroll(page, 380, 1000);
      return trim;
    });

    // 10_support
    await rec("10_support", 0, storageState, async (page, ctxStart, clicks) => {
      await page.goto(`${BASE_URL}/help`, { waitUntil: "networkidle" });
      await page.waitForTimeout(700);
      await assertAuthed(page, "10_support_b0");
      const trim = (Date.now() - ctxStart) / 1000;
      await smoothMove(page, 720, 420, 600);
      await smoothScroll(page, 500, 1400);
      await animatedClickAt(page, 780, 500, clicks, ctxStart);
      await smoothScroll(page, 0, 1100);
      return trim;
    });

    // 11_overview
    await rec("11_overview", 0, null, async (page, ctxStart, clicks) => {
      await page.goto(`${BASE_URL}/`, { waitUntil: "networkidle" });
      await page.waitForTimeout(700);
      const trim = (Date.now() - ctxStart) / 1000;
      await smoothMove(page, 960, 460, 650);
      await smoothScroll(page, 380, 1400);
      await smoothScroll(page, 0, 1100);
      const startLoc = page.locator(".mz-btn-start-learning").first();
      const box = await startLoc.boundingBox().catch(() => null);
      if (box) {
        await smoothMove(page, Math.round(box.x + box.width / 2), Math.round(box.y + box.height / 2), 600);
        await startLoc.evaluate((el) => el.classList.add("mz-live-btn-pulse")).catch(() => {});
        clicks.push(Date.now() - ctxStart);
        await page.waitForTimeout(900);
      }
      return trim;
    });

    fs.writeFileSync(
      path.join(RAW_VIDEOS_DIR, "live_manifest.json"),
      JSON.stringify({ recordedAt: new Date().toISOString(), captureResolution: "1920x1080", beats: beatManifest }, null, 2)
    );
    console.log(`✅ Recorded ${beatManifest.length} beat-synced interactive video clips!`);
  } finally {
    await browser.close();
  }
}

run().catch((err) => {
  console.error("❌ Live walkthrough recording failed:", err);
  process.exit(1);
});
