/**
 * End-to-end audio check against the real app in Chrome.
 *
 * Plays solo games with a scripted player, records every cue the audio engine
 * renders (via the `__COURT_AUDIO_LOG__` seam in src/client/audio/audio.ts) and taps
 * the AudioContext destination with an analyser to prove sound actually comes out.
 *
 *   bun run e2e
 *
 * Env: E2E_PORT (3299), E2E_GAMES (3), E2E_PLAYERS (4), CHROME_PATH.
 */
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, type Browser, type Page } from "playwright-core";

const PORT = Number(process.env.E2E_PORT ?? 3299);
const GAMES = Number(process.env.E2E_GAMES ?? 3);
const PLAYERS = process.env.E2E_PLAYERS ?? "4";
const GAME_TIMEOUT_MS = 150_000;
// Bots act every few hundred ms, so a page that has not changed this long is stuck.
const STALL_MS = 25_000;
const ME = "Tester";
const BASE = `http://localhost:${PORT}/`;

// Cues every game reaches regardless of how the cards fall.
const CORE_CUES = ["bell", "deal", "reveal", "tap", "coin", "challenge"];
// Cues that depend on the draw; reported, not required.
const SITUATIONAL_CUES = [
  "coinPay", "steal", "stealCast", "coup", "assassinate", "assassinateHit", "block", "blockHeld",
  "proven", "caught", "turnPrompt", "turnPass", "alertPrompt", "eliminated", "win", "defeat",
];

const failures: string[] = [];
const check = (ok: boolean, message: string) => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${message}`);
  if (!ok) failures.push(message);
};

// ---------------------------------------------------------------------------
// Harness

async function startServer(): Promise<() => void> {
  const dataDir = mkdtempSync(join(tmpdir(), "court-e2e-"));
  const server = Bun.spawn(["bun", "src/server/server.ts"], {
    env: { ...process.env, PORT: String(PORT), ROOMS_DB_PATH: join(dataDir, "rooms.db") },
    stdout: "ignore",
    stderr: "inherit",
  });
  for (let i = 0; i < 100; i += 1) {
    try {
      if ((await fetch(BASE)).ok) return () => { server.kill(); rmSync(dataDir, { recursive: true, force: true }); };
    } catch {}
    await Bun.sleep(100);
  }
  server.kill();
  throw new Error(`Server did not start on ${BASE}`);
}

function chromePath(): string | undefined {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const candidates = [
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
  ];
  return candidates.find((path) => existsSync(path));
}

/** Runs in the page before app code: unmutes, logs cues, and meters the destination. */
function installProbe(): void {
  const w = window as unknown as Record<string, any>;
  if (!sessionStorage.getItem("e2e-init")) {
    localStorage.setItem("court-muted", "false");
    sessionStorage.setItem("e2e-init", "1");
  }
  const log: string[] = [];
  w.__COURT_AUDIO_LOG__ = log;
  w.__cueTimes = [];
  const push = log.push.bind(log);
  log.push = (kind: string) => {
    w.__cueTimes.push({ kind, t: performance.now() });
    return push(kind);
  };

  w.__media = [];
  const play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function () {
    w.__media.push(this);
    return play.call(this);
  };

  w.__peaks = [];
  const metered = new WeakSet<BaseAudioContext>();
  const connect = AudioNode.prototype.connect as (...args: unknown[]) => unknown;
  (AudioNode.prototype as unknown as { connect: unknown }).connect = function (this: AudioNode, dest: unknown, ...rest: unknown[]) {
    const result = connect.call(this, dest, ...rest);
    if (dest instanceof AudioDestinationNode && !metered.has(this.context)) {
      metered.add(this.context);
      const analyser = this.context.createAnalyser();
      analyser.fftSize = 2048;
      connect.call(this, analyser);
      const buf = new Float32Array(analyser.fftSize);
      setInterval(() => {
        analyser.getFloatTimeDomainData(buf);
        let peak = 0;
        for (const v of buf) peak = Math.max(peak, Math.abs(v));
        w.__peaks.push({ t: performance.now(), peak, state: this.context.state });
      }, 40);
    }
    return result;
  };
}

const cueLog = (page: Page) => page.evaluate(() => (window as any).__COURT_AUDIO_LOG__.slice() as string[]);

// ---------------------------------------------------------------------------
// Scripted player

const ACTION_PRIORITY = [/^Coup/i, /Assassinate/i, /Steal/i, /Tax/i, /Foreign Aid/i, /Exchange/i, /Income/i];
type Step = "action" | "target" | null;

async function takeStep(page: Page, last: Step): Promise<Step> {
  for (const name of [/^(draw card|reveal card|flip card|keep in hand|continue)$/i, /enter table/i, /^Tap to flip$/]) {
    const button = page.getByRole("button", { name });
    if ((await button.count()) && (await button.first().isVisible())) {
      await button.first().click().catch(() => {});
      return last;
    }
  }
  const flipAll = page.getByRole("button", { name: /Flip all cards/ });
  if ((await flipAll.count()) && (await flipAll.isEnabled())) {
    await flipAll.click();
    return last;
  }

  const modal = page.locator(".turn-modal").first();
  if (!(await modal.count()) || !(await modal.isVisible())) {
    const reopen = page.locator("button.button--primary").filter({ hasText: /respond|your turn|open|act/i });
    if (await reopen.count()) await reopen.first().click().catch(() => {});
    return last;
  }

  const buttons = modal.locator("button:enabled");
  const options: { index: number; name: string }[] = [];
  for (let index = 0; index < (await buttons.count()); index += 1) {
    const button = buttons.nth(index);
    if (!(await button.isVisible())) continue;
    const name = ((await button.getAttribute("aria-label")) ?? (await button.innerText())).trim().replace(/\s+/g, " ");
    // "View table" hides the modal; bare role names, "Inspect card: X", "What X does" / "Details" open info overlays.
    if (!name || /hide|close|minimi|role reference|view table|×|^details$|^what .+ does$|^inspect card:/i.test(name)) continue;
    if (/^(Duke|Assassin|Captain|Ambassador|Contessa|Inquisitor)$/.test(name)) continue;
    options.push({ index, name });
  }
  if (!options.length) return last;

  const pickRandom = <T>(xs: T[]) => xs[Math.floor(Math.random() * xs.length)];
  const targets = options.filter((o) => /\d+ cards?\b/i.test(o.name));
  const confirm = options.find((o) => /^(declare|confirm|submit|keep|done|lock|coup |assassinate |examine |convert |steal \d+ coins? from )/i.test(o.name));
  const actions = options.filter((o) => /Claim|Take \d|Pay \d|OPEN ACTION/i.test(o.name));
  const nonBack = options.filter((o) => !/^(back|cancel)$/i.test(o.name));

  let pick: { index: number; name: string } | undefined;
  let next: Step = null;
  if (last === "action" && targets.length) {
    pick = pickRandom(targets);
    next = "target";
  } else if ((last === "action" || last === "target") && confirm) {
    pick = confirm;
  } else if (actions.length) {
    if (Math.random() < 0.8) for (const re of ACTION_PRIORITY) if ((pick = actions.find((o) => re.test(o.name)))) break;
    pick ??= pickRandom(actions);
    next = "action";
  } else if (targets.length) {
    pick = pickRandom(targets);
    next = "target";
  } else {
    pick = pickRandom(nonBack.length ? nonBack : options);
  }
  await buttons.nth(pick.index).click({ timeout: 2000 }).catch(() => {});
  return next;
}

/** Leaves a screenshot and the visible controls behind when a game does not finish. */
async function reportStuck(page: Page): Promise<void> {
  const shot = join(tmpdir(), `court-e2e-stuck-${Date.now()}.png`);
  await page.screenshot({ path: shot }).catch(() => {});
  const visible = await page.evaluate(() =>
    [...document.querySelectorAll("button, [role=button], summary")]
      .filter((el) => (el as HTMLElement).offsetParent !== null)
      .map((el) => `${(el as HTMLButtonElement).disabled ? "(disabled) " : ""}${(el.getAttribute("aria-label") ?? el.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 60)}`)
      .filter(Boolean),
  );
  console.log(`      stuck: screenshot ${shot}`);
  console.log(`      stuck: visible controls ${JSON.stringify(visible.slice(0, 40))}`);
}

interface GameRecord {
  winner: string | null;
  endCues: string[];
}

async function playGame(page: Page, first: boolean): Promise<GameRecord> {
  if (first) {
    await page.getByRole("button", { name: "Start game", exact: true }).click();
    await page.getByRole("textbox", { name: "Your name" }).fill(ME);
    await page.getByRole("button", { name: PLAYERS, exact: true }).click();
    await page.getByRole("button", { name: "Fast", exact: true }).click();
    await page.getByRole("button", { name: "Enter the court" }).click();
  } else {
    await page.getByRole("button", { name: /gather another court/i }).first().click();
    const enter = page.getByRole("button", { name: "Enter the court" });
    await enter.waitFor({ timeout: 5000 }).catch(() => {});
    if (await enter.count()) await enter.click();
  }

  const startLen = (await cueLog(page)).length;
  const deadline = Date.now() + GAME_TIMEOUT_MS;
  let step: Step = null;
  let winner: string | null = null;
  let signature = "";
  let changedAt = Date.now();
  while (Date.now() < deadline && Date.now() - changedAt < STALL_MS) {
    step = await takeStep(page, step).catch(() => null);
    await page.waitForTimeout(350);
    const text = await page.locator("body").innerText().catch(() => "");
    const match = /GAME OVER[\s\S]*?(\S+) wins the court/.exec(text);
    if (match) {
      winner = match[1];
      break;
    }
    const next = `${(await cueLog(page)).length}:${text}`;
    if (next !== signature) {
      signature = next;
      changedAt = Date.now();
    }
  }
  if (!winner) await reportStuck(page);
  await page.waitForTimeout(800);
  const endCues = (await cueLog(page)).slice(startLen).filter((k) => k === "win" || k === "defeat");
  return { winner, endCues };
}

// ---------------------------------------------------------------------------
// Suites

async function gameplaySuite(browser: Browser): Promise<void> {
  console.log(`\n# Gameplay (${GAMES} x ${PLAYERS}-player solo games)`);
  const context = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  await context.addInitScript(installProbe);
  const page = await context.newPage();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text() + " " + m.location().url); });
  await page.goto(BASE);

  const games: GameRecord[] = [];
  for (let g = 0; g < GAMES; g += 1) {
    const game = await playGame(page, g === 0);
    games.push(game);
    console.log(`      game ${g + 1}: winner=${game.winner ?? "timeout"} end cues=${game.endCues.join(",") || "none"}`);
    if (!game.winner) break;
  }

  const log = await cueLog(page);
  const meter = await page.evaluate(() => {
    const peaks = (window as any).__peaks as { peak: number; state: string }[];
    return {
      frames: peaks.length,
      maxPeak: Math.max(0, ...peaks.map((p) => p.peak)),
      clipped: peaks.filter((p) => p.peak >= 0.999).length,
      states: [...new Set(peaks.map((p) => p.state))],
    };
  });
  await context.close();

  const finished = games.filter((g) => g.winner);
  check(finished.length === GAMES, `all ${GAMES} games finished (${finished.length}/${GAMES})`);
  for (const [i, g] of finished.entries()) {
    const expected = g.winner === ME ? "win" : "defeat";
    check(g.endCues.length === 1 && g.endCues[0] === expected, `game ${i + 1}: ${g.winner} won, played ${expected} once (got ${g.endCues.join(",") || "none"})`);
  }
  const missingCore = CORE_CUES.filter((k) => !log.includes(k));
  check(log.some((k) => k.startsWith("shuffle:")), "the opening shuffle played its own sound");
  const dealt = log.filter(k => k === "deal").length;
  check(dealt === games.length * Number(PLAYERS) * 2, `one sound per dealt card (${dealt})`);
  check(missingCore.length === 0, `core cues rendered${missingCore.length ? `; missing ${missingCore.join(", ")}` : ""}`);
  check(meter.frames > 0 && meter.maxPeak > 0.01, `audio reached the destination (peak ${(20 * Math.log10(meter.maxPeak || 1e-9)).toFixed(1)} dBFS)`);
  check(meter.clipped === 0, `no clipped frames (${meter.clipped}/${meter.frames})`);
  check(meter.states.every((s) => s === "running"), `AudioContext stayed running (${meter.states.join(",")})`);
  check(errors.length === 0, `no page or console errors${errors.length ? `: ${errors.slice(0, 3).join(" | ")}` : ""}`);

  const counts = Object.fromEntries([...new Set(log)].map((k) => [k, log.filter((x) => x === k).length]));
  const seenSituational = SITUATIONAL_CUES.filter((k) => log.includes(k));
  console.log(`INFO  situational cues seen ${seenSituational.length}/${SITUATIONAL_CUES.length}: ${seenSituational.join(", ")}`);
  console.log(`INFO  not seen this run: ${SITUATIONAL_CUES.filter((k) => !log.includes(k)).join(", ") || "-"}`);
  console.log(`INFO  cue counts ${JSON.stringify(counts)}`);
}

async function musicSuite(browser: Browser): Promise<void> {
  console.log("\n# Background music");
  const context = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  await context.addInitScript(installProbe);
  const page = await context.newPage();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(BASE);

  await page.locator("summary[aria-label='Settings']").click();
  const panel = page.locator(".audio-settings");
  const musicToggle = panel.locator("button[aria-pressed]").nth(1);

  const listen = async (ms: number) => {
    const t0: number = await page.evaluate(() => performance.now());
    await page.waitForTimeout(ms);
    return page.evaluate((t0) => {
      const w = window as any;
      const peaks = (w.__peaks as { t: number; peak: number }[]).filter((p) => p.t >= t0).map((p) => p.peak);
      const max = Math.max(0, ...peaks);
      return {
        maxDb: 20 * Math.log10(max || 1e-9),
        activeFraction: peaks.filter((v) => v > 0.003).length / Math.max(1, peaks.length),
        cues: (w.__cueTimes as { t: number }[]).filter((c) => c.t >= t0).length,
      };
    }, t0);
  };
  const media = () => page.evaluate(() => ((window as any).__media as HTMLMediaElement[]).map((a) => ({ paused: a.paused, volume: a.volume })));

  await page.getByRole("button", { name: /Royal Court/ }).click();
  await musicToggle.click();
  const court = await listen(6000);
  check(court.activeFraction > 0.5 && court.cues === 0, `court theme plays on its own (${Math.round(court.activeFraction * 100)}% of frames, peak ${court.maxDb.toFixed(1)} dBFS)`);

  await page.getByRole("button", { name: "Chapel of Ashes", exact: true }).click();
  await page.waitForTimeout(2500);
  const space = (await media())[0];
  // 0.45 default volume x 0.52 ambient scale.
  check(Boolean(space) && !space.paused && Math.abs(space.volume - 0.234) < 0.02, `chapel theme streams its track (volume ${space?.volume.toFixed(3) ?? "n/a"})`);

  await page.getByRole("button", { name: /Royal Court/ }).click();
  await page.waitForTimeout(800);
  const back = await listen(4000);
  check(back.activeFraction > 0.5 && (await media()).every((m) => m.paused), `switching back to court pauses the track and resumes court music`);

  await musicToggle.click();
  await page.waitForTimeout(1500);
  const off = await listen(2500);
  check(off.maxDb < -60, `music off is silent (peak ${off.maxDb.toFixed(1)} dBFS)`);
  check((await page.evaluate(() => localStorage.getItem("court-bgm-theme"))) === "court", "theme choice persisted as court");
  check(errors.length === 0, `no page errors${errors.length ? `: ${errors[0]}` : ""}`);
  await context.close();
}

// ---------------------------------------------------------------------------

const stopServer = await startServer();
const browser = await chromium.launch({
  executablePath: chromePath(),
  headless: true,
  args: ["--autoplay-policy=no-user-gesture-required"],
});
try {
  await musicSuite(browser);
  await gameplaySuite(browser);
} finally {
  await browser.close();
  stopServer();
}

console.log(failures.length ? `\n${failures.length} check(s) failed` : "\nAll checks passed");
process.exit(failures.length ? 1 : 0);
