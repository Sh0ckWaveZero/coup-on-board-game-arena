import type { ShuffleStyle } from "../../shared/shuffle";
import bankAsset from "../assets/court-foley.mp3";
import courtAsset from "../assets/royal-court.mp3";
import ambientAsset from "../assets/chapel-of-ashes.mp3";

const ambientUrl = new URL(ambientAsset, import.meta.url).href;
const bankUrl = new URL(bankAsset, import.meta.url).href;
const courtUrl = new URL(courtAsset, import.meta.url).href;

export type BgmTheme = "court" | "space";

/**
 * hero: a defining moment. Ducks the music and softens minor cues that land with it.
 * major: an action or a ruling. minor: UI and bookkeeping.
 */
type CueWeight = "hero" | "major" | "minor";

interface Cue {
  weight: CueWeight;
  offset: number;
  duration: number;
  variants?: number;
}

interface Mixer {
  ctx: AudioContext;
  sfx: GainNode;
  reverbSend: GainNode;
  /** Music fader: volume, ducking and fades act here, after the reverb return. */
  bgm: GainNode;
  /** Pre-fader input that music voices connect to; it also feeds the music hall. */
  bgmIn: GainNode;
}

let sharedCtx: AudioContext | null = null;
let mixer: Mixer | null = null;
let sfxVolume = 0.85;
let audioSessionType: "" | "playback" | "play-and-record" = "";

let bgmTheme: BgmTheme = "court";
let bgmEnabled = false;
let bgmVolume = 0.45;
let bgmDuckScale = 1;
const moodGain = { calm: 1, danger: 0.84, duel: 0.78, challenge: 0.16 };
let scoreMood: keyof typeof moodGain = "calm";

export function setScoreMood(mood: keyof typeof moodGain): void {
  if (scoreMood === mood) return;
  scoreMood = mood;
  applyBgmLevels();
}

let bgmPausedByVisibility = false;
let visibilityListenerBound = false;

const COURT_BGM_GAIN = 0.7;
const DRONE_BGM_GAIN = 0.26;
const AMBIENT_GAIN_SCALE = 0.52;

const rand = (lo: number, hi: number) => lo + Math.random() * (hi - lo);

// ---------------------------------------------------------------------------
// Context and mix graph

function getAudioContext(): AudioContext | null {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!sharedCtx || sharedCtx.state === "closed") {
      sharedCtx = new AudioCtx();
      mixer = null;

    }
    return sharedCtx;
  } catch {
    return null;
  }
}

function buildHallImpulse(ctx: AudioContext): AudioBuffer {
  const seconds = 1.65;
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch += 1) {
    const data = buf.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < len; i += 1) {
      const p = i / len;
      // Stone hall: dense early field, darker as it decays.
      const smoothing = 0.39 + p * 0.55;
      lp += (Math.random() * 2 - 1 - lp) * (1 - smoothing);
      data[i] = lp * Math.pow(1 - p, 3.2) * (i < ctx.sampleRate * 0.012 ? i / (ctx.sampleRate * 0.012) : 1);
    }
  }
  return buf;
}

/** Linear up to 0.78, then eases toward a 0.94 ceiling. */
function softClipCurve(): Float32Array<ArrayBuffer> {
  const n = 4096;
  const curve = new Float32Array(n);
  const knee = 0.78;
  const room = 0.16;
  for (let i = 0; i < n; i += 1) {
    const x = (i / (n - 1)) * 2 - 1;
    const a = Math.abs(x);
    curve[i] = Math.sign(x) * (a <= knee ? a : knee + room * Math.tanh((a - knee) / room));
  }
  return curve;
}

function getMixer(ctx: AudioContext): Mixer {
  if (mixer && mixer.ctx === ctx) return mixer;

  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -8;
  limiter.knee.value = 4;
  limiter.ratio.value = 14;
  limiter.attack.value = 0.003;
  limiter.release.value = 0.16;
  // The compressor is not a brickwall: stacked transients can overshoot its
  // attack. A soft clipper after it keeps the output under full scale.
  const ceiling = ctx.createWaveShaper();
  ceiling.curve = softClipCurve();
  // Oversampling's downsampling FIR filter rings past 1.0 on sharp transients; keep 1x so the ceiling holds strictly.
  ceiling.oversample = "none";
  limiter.connect(ceiling).connect(ctx.destination);

  const master = ctx.createGain();
  master.gain.value = 1;
  master.connect(limiter);

  const impulse = buildHallImpulse(ctx);

  const sfx = ctx.createGain();
  sfx.gain.value = sfxVolume;
  // Take the edge off stacked card snaps and metallic transients.
  const warmth = ctx.createBiquadFilter();
  warmth.type = "highshelf";
  warmth.frequency.value = 2400;
  warmth.gain.value = -4;
  sfx.connect(warmth).connect(master);

  // Each bus owns its hall and returns it through the bus fader, so muting
  // SFX also silences a tail that is still ringing, without touching music.
  const sfxHall = ctx.createConvolver();
  sfxHall.buffer = impulse;
  const sfxHallReturn = ctx.createGain();
  sfxHallReturn.gain.value = 0.32;
  sfxHall.connect(sfxHallReturn).connect(sfx);
  const reverbSend = ctx.createGain();
  reverbSend.connect(sfxHall);

  const bgm = ctx.createGain();
  bgm.gain.value = SILENCE;
  bgm.connect(master);
  const bgmIn = ctx.createGain();
  bgmIn.connect(bgm);
  const bgmHall = ctx.createConvolver();
  bgmHall.buffer = impulse;
  const bgmHallReturn = ctx.createGain();
  bgmHallReturn.gain.value = 0.32 * 0.35;
  bgmIn.connect(bgmHall).connect(bgmHallReturn).connect(bgm);

  mixer = { ctx, sfx, reverbSend, bgm, bgmIn };
  return mixer;
}

export function setSfxVolume(vol: number): void {
  sfxVolume = Math.max(0, Math.min(1, vol));
  if (mixer) {
    const now = mixer.ctx.currentTime;
    mixer.sfx.gain.setTargetAtTime(sfxVolume, now, 0.03);
  }
}

export function setAudioSession(type: "playback" | "play-and-record"): void {
  if (type === audioSessionType) return;
  audioSessionType = type;
  try {
    const nav = navigator as Navigator & { audioSession?: { type: string } };
    if (nav.audioSession) nav.audioSession.type = type;
  } catch {}
}

function withRunningContext(fn: (ctx: AudioContext) => void): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  if (ctx.state === "suspended") {
    void ctx.resume().then(() => fn(ctx)).catch(() => {});
  } else {
    fn(ctx);
  }
}

// ---------------------------------------------------------------------------
// Look-ahead clock: schedules on the audio clock so timer jitter never reaches the beat.

class Clock {
  private timer = 0;
  private next = 0;
  private step = 0;

  constructor(
    private readonly ctx: AudioContext,
    private readonly stepSec: number,
    private readonly onStep: (step: number, when: number) => void,
  ) {}

  start(): void {
    this.stop();
    this.next = this.ctx.currentTime + 0.06;
    this.step = 0;
    this.tick();
    this.timer = window.setInterval(() => this.tick(), 50);
  }

  stop(): void {
    window.clearInterval(this.timer);
    this.timer = 0;
  }

  private tick(): void {
    if (this.ctx.state !== "running") return;
    const now = this.ctx.currentTime;
    // After a stall (background tab, long task) resync instead of firing a burst of late notes.
    if (this.next < now - 0.1) this.next = now + 0.03;
    while (this.next < now + 0.2) {
      this.onStep(this.step, this.next);
      this.step += 1;
      this.next += this.stepSec;
    }
  }
}

// ---------------------------------------------------------------------------
const SILENCE = 0.0001;
const buffers = new Map<string, Promise<AudioBuffer>>();

function decode(ctx: AudioContext, url: string): Promise<AudioBuffer> {
  const cached = buffers.get(url);
  if (cached) return cached;
  const pending = fetch(url).then(async response => {
    if (!response.ok) throw new Error("Audio unavailable");
    return ctx.decodeAudioData(await response.arrayBuffer());
  }).catch(error => {
    buffers.delete(url);
    throw error;
  });
  buffers.set(url, pending);
  return pending;
}

export type CueKind =
  | "tap"
  | "tapPrimary"
  | "coin"
  | "coinPay"
  | "steal"
  | "taxClaim"
  | "exchangeClaim"
  | "embezzleClaim"
  | "stealCast"
  | "coup"
  | "assassinate"
  | "assassinateHit"
  | "examine"
  | "convert"
  | "block"
  | "blockHeld"
  | "challenge"
  | "proven"
  | "caught"
  | "turnPrompt"
  | "turnPass"
  | "alertPrompt"
  | "reveal"
  | "eliminated"
  | "win"
  | "defeat"
  | "shuffle"
  | `shuffle:${ShuffleStyle}`
  | "shuffleSettle"
  | "deal"
  | "bell"
  | "chatSend"
  | "chatReceive"
  | "fireTransition";

// Seconds in court-foley.mp3. Adjacent card variants have a 10 ms gap.
const CUES: Record<CueKind | "pulse" | "rush", Cue> = {
  "tap": { weight: "minor", offset: 0.00000, duration: 0.25296 },
  "tapPrimary": { weight: "minor", offset: 0.35296, duration: 0.51000 },
  "coin": { weight: "minor", offset: 0.96296, duration: 1.02000 },
  "coinPay": { weight: "minor", offset: 2.08296, duration: 1.27500 },
  "taxClaim": { weight: "major", offset: 3.45796, duration: 1.16000 },
  "exchangeClaim": { weight: "major", offset: 4.71796, duration: 0.81000 },
  "embezzleClaim": { weight: "major", offset: 5.62796, duration: 2.05000 },
  "stealCast": { weight: "major", offset: 7.77796, duration: 0.80000 },
  "steal": { weight: "major", offset: 8.67796, duration: 0.89317 },
  "coup": { weight: "hero", offset: 9.67112, duration: 3.17460 },
  "assassinate": { weight: "major", offset: 12.94573, duration: 1.83602 },
  "assassinateHit": { weight: "hero", offset: 14.88175, duration: 2.02000 },
  "examine": { weight: "major", offset: 17.00175, duration: 0.90000 },
  "convert": { weight: "minor", offset: 18.00175, duration: 0.97333 },
  "challenge": { weight: "hero", offset: 19.07508, duration: 2.31000 },
  "proven": { weight: "hero", offset: 21.48508, duration: 1.01333 },
  "caught": { weight: "hero", offset: 22.59842, duration: 1.83000 },
  "block": { weight: "major", offset: 24.52842, duration: 2.42096 },
  "blockHeld": { weight: "major", offset: 27.04938, duration: 0.71688 },
  "reveal": { weight: "minor", offset: 27.86625, duration: 0.65000 },
  "eliminated": { weight: "hero", offset: 28.61625, duration: 2.94873 },
  "win": { weight: "hero", offset: 31.66498, duration: 3.30000 },
  "defeat": { weight: "hero", offset: 35.06498, duration: 3.38235 },
  "deal": { weight: "minor", offset: 38.55, duration: 0.14, variants: 4 },
  "shuffle": { weight: "minor", offset: 39.3, duration: 1.26 },
  "shuffle:orbit": { weight: "minor", offset: 40.86, duration: 0.25, variants: 2 },
  "shuffle:vortex": { weight: "minor", offset: 41.44, duration: 0.17, variants: 2 },
  "shuffle:casino": { weight: "minor", offset: 41.86, duration: 0.069, variants: 4 },
  "shuffle:fan": { weight: "minor", offset: 42.21, duration: 0.069, variants: 4 },
  "shuffle:galaxy": { weight: "minor", offset: 42.7, duration: 0.24 },
  "shuffle:infinity": { weight: "minor", offset: 43.12, duration: 0.23, variants: 2 },
  "shuffle:clash": { weight: "minor", offset: 43.71, duration: 0.52 },
  "shuffle:ritual": { weight: "minor", offset: 44.29, duration: 0.19, variants: 2 },
  "shuffleSettle": { weight: "minor", offset: 44.84, duration: 0.19 },
  "bell": { weight: "major", offset: 45.36669, duration: 1.71944 },
  "turnPrompt": { weight: "major", offset: 47.18612, duration: 0.70000 },
  "turnPass": { weight: "minor", offset: 47.98613, duration: 0.33119 },
  "alertPrompt": { weight: "major", offset: 48.41731, duration: 0.41842 },
  "chatSend": { weight: "minor", offset: 48.93573, duration: 0.23158 },
  "chatReceive": { weight: "minor", offset: 49.26731, duration: 0.31515 },
  "fireTransition": { weight: "hero", offset: 49.68246, duration: 2.59000 },
  "pulse": { weight: "minor", offset: 52.37246, duration: 0.72321 },
  "rush": { weight: "minor", offset: 53.19567, duration: 0.60956 },
};

function playCut(ctx: AudioContext, buffer: AudioBuffer, cue: Cue, at: number, dry: AudioNode, wet: AudioNode, rate = 1): void {
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.playbackRate.value = rate;
  source.connect(dry);
  source.connect(wet);
  source.start(at, cue.offset, cue.duration);
}

// Keep repeated input below the table sounds and reserve headroom for verdicts.
const cueLevels: Partial<Record<CueKind, number>> = {
  tap: 0.045, tapPrimary: 0.13, turnPass: 0.045, alertPrompt: 0.23, turnPrompt: 0.15,
  proven: 0.42, caught: 0.48, eliminated: 0.43, win: 0.51, defeat: 0.54,
  reveal: 0.16, coin: 0.24, coinPay: 0.24, blockHeld: 0.24,
  bell: 0.28, fireTransition: 0.34, shuffle: 0.2, deal: 0.24,
};

const WEIGHT_ORDER: Record<CueWeight, number> = { hero: 0, major: 1, minor: 2 };
let heroUntilMs = 0;
const lastPlayedMs = new Map<CueKind, number>();
let batch: { kind: CueKind; count: number }[] = [];

export function playCue(kind: CueKind = "tap", muted = false, count = 1): void {
  if (muted) return;
  if (typeof document !== "undefined" && document.hidden) return;
  bindAudioVisibility();
  batch.push({ kind, count });
  if (batch.length > 1) return;
  queueMicrotask(() => {
    const cues = batch.sort((x, y) => WEIGHT_ORDER[CUES[x.kind].weight] - WEIGHT_ORDER[CUES[y.kind].weight]);
    batch = [];
    withRunningContext((ctx) => {
      const hasVerdict = cues.some(({ kind }) => kind === "challenge" || kind === "proven" || kind === "caught" || kind === "coup");
      for (const c of cues) {
        if (hasVerdict && c.kind === "alertPrompt") continue;
        renderCue(ctx, c.kind, c.count);
      }
    });
  });
}

/** Long enough for the slowest tail in the registry to ring out. */
const CUE_LIFETIME_MS = 8000;
const SHUFFLE_FADE_SECONDS = 0.03;
let nextCardTime = 0;
const heroGains = new Set<GainNode>();
const activeGains = new Set<GainNode>();
const shuffleVoices = new Set<GainNode>();

/** Fades out whatever the opening shuffle is still ringing, for when it is skipped or closed. */
export function stopShuffleSounds(): void {
  for (const gain of shuffleVoices) gain.gain.setTargetAtTime(0, gain.context.currentTime, SHUFFLE_FADE_SECONDS);
  shuffleVoices.clear();
  nextCardTime = 0;
}

function renderCue(ctx: AudioContext, kind: CueKind, count: number): void {
  try {
    const now = ctx.currentTime;
    const wallMs = performance.now();
    const last = lastPlayedMs.get(kind);
    const cardBeat = kind === "deal" || kind.startsWith("shuffle:") || kind === "shuffleSettle";
    if (!cardBeat && last !== undefined && wallMs - last < 45) return;
    if (kind === "tap" && last !== undefined && wallMs - last < 320) return;
    lastPlayedMs.set(kind, wallMs);

    const cue = CUES[kind];
    const m = getMixer(ctx);
    // Test seam: end-to-end runs install this array to observe which cues rendered.
    (globalThis as { __COURT_AUDIO_LOG__?: CueKind[] }).__COURT_AUDIO_LOG__?.push(kind);
    const base = cueLevels[kind] ?? { minor: 0.24, major: 0.38, hero: 0.62 }[cue.weight];
    const ending = kind === "win" || kind === "defeat";
    if (ending) {
      for (const gain of activeGains) gain.gain.setTargetAtTime(0, now, 0.016);
    }
    const rapidCoin = kind === "coin" && last !== undefined && wallMs - last < 500;
    const level = base * (rapidCoin ? 0.48 : 1) * (cue.weight !== "hero" && wallMs < heroUntilMs ? 0.42 : 1);
    const voiceGain = ctx.createGain();
    voiceGain.gain.value = level;
    voiceGain.connect(m.sfx);
    const wetGain = ctx.createGain();
    wetGain.gain.value = level * 0.32;
    wetGain.connect(m.reverbSend);

    activeGains.add(voiceGain);
    activeGains.add(wetGain);
    if (cardBeat) {
      for (const gain of [voiceGain, wetGain]) shuffleVoices.add(gain);
    }

    if (cue.weight === "hero") {
      // Let the newest verdict lead while the previous tail recedes.
      for (const gain of heroGains) gain.gain.setTargetAtTime(0, now, 0.09);
      heroGains.clear();
      heroGains.add(voiceGain);
      heroGains.add(wetGain);
      heroUntilMs = wallMs + Math.min(1500, cue.duration * 800);
      duckBgmFor(m, now, ending ? 4 : Math.max(1, cue.duration * 0.75), ending ? 0 : 0.35);
    }

    void decode(ctx, bankUrl).then(buffer => {
      if (document.hidden || ctx.currentTime - now > 1) return;
      if (cardBeat && !shuffleVoices.has(voiceGain)) return;
      // Preserve separate attacks when one animation frame delivers several cards.
      const start = Math.max(ctx.currentTime + 0.005, cardBeat ? nextCardTime : 0);
      if (cardBeat) nextCardTime = start + 0.04;
      const cut = cue.variants
        ? { ...cue, offset: cue.offset + (count % cue.variants) * (cue.duration + 0.01) }
        : cue;
      const repeats = kind === "coin" || kind === "coinPay" ? Math.min(4, Math.max(1, count)) : 1;
      for (let i = 0; i < repeats; i++) {
        const rate = kind.startsWith("shuffle:") ? rand(0.93, 1.04) : cue.weight === "hero" ? 1 : rand(0.98, 1.02);
        playCut(ctx, buffer, cut, start + i * 0.14, voiceGain, wetGain, rate);
      }
    }).catch(() => {});
    window.setTimeout(() => {
      try { voiceGain.disconnect(); wetGain.disconnect(); } catch {}
      heroGains.delete(voiceGain);
      heroGains.delete(wetGain);
      activeGains.delete(voiceGain);
      activeGains.delete(wetGain);
      shuffleVoices.delete(voiceGain);
      shuffleVoices.delete(wetGain);
    }, CUE_LIFETIME_MS);
  } catch {
    /* Audio is optional. */
  }
}

let ambientDuckTimer = 0;

function duckBgmFor(m: Mixer, now: number, seconds: number, scale: number): void {
  if (!bgmEnabled) return;
  const level = bgmLevel();
  m.bgm.gain.cancelScheduledValues(now);
  m.bgm.gain.setTargetAtTime(level * scale, now, 0.04);
  m.bgm.gain.setTargetAtTime(level, now + seconds, 0.4);
  if (bgmTheme !== "space" || !bgmTrack || bgmTrackFailed || bgmTrack.paused) return;
  const ambientLevel = ambientLevelForMood();
  fadeAmbientTrack(ambientLevel * scale, 60);
  window.clearTimeout(ambientDuckTimer);
  ambientDuckTimer = window.setTimeout(() => {
    if (bgmEnabled && bgmTheme === "space") fadeAmbientTrack(ambientLevelForMood(), 900);
  }, seconds * 1000);
}

// ---------------------------------------------------------------------------
// Heartbeat loop for assassination / coup danger

let heartbeat: Clock | null = null;
let heartbeatGeneration = 0;

export function stopHeartbeat(): void {
  heartbeatGeneration += 1;
  heartbeat?.stop();
  heartbeat = null;
}

export function startHeartbeat(intense = false, muted = false): void {
  stopHeartbeat();
  if (muted) return;
  const generation = heartbeatGeneration;
  withRunningContext((ctx) => {
    if (generation !== heartbeatGeneration) return;
    const m = getMixer(ctx);
    const clock = new Clock(ctx, intense ? 0.69 : 1.05, (_, when) => {
      if (typeof document !== "undefined" && document.hidden) return;
      void decode(ctx, bankUrl).then(buffer => {
        if (generation !== heartbeatGeneration || document.hidden) return;
        const gain = ctx.createGain();
        gain.gain.value = intense ? 0.52 : 0.34;
        gain.connect(m.sfx);
        playCut(ctx, buffer, intense ? CUES.rush : CUES.pulse, Math.max(when, ctx.currentTime), gain, m.reverbSend);
      }).catch(() => {});
    });
    heartbeat = clock;
    clock.start();
  });
}

// ---------------------------------------------------------------------------
// Background music

function ambientLevelForMood(): number {
  return bgmVolume * bgmDuckScale * moodGain[scoreMood] * AMBIENT_GAIN_SCALE;
}

function bgmLevel(): number {
  const scale = bgmTheme === "court" ? COURT_BGM_GAIN : DRONE_BGM_GAIN;
  return Math.max(SILENCE, bgmVolume * bgmDuckScale * moodGain[scoreMood] * scale);
}

let courtSource: AudioBufferSourceNode | null = null;
let courtGeneration = 0;

function startCourtBgm(ctx: AudioContext): void {
  if (courtSource) return;
  const generation = ++courtGeneration;
  void decode(ctx, courtUrl).then(buffer => {
    if (generation !== courtGeneration || !bgmEnabled || bgmPausedByVisibility) return;
    const m = getMixer(ctx);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.connect(m.bgmIn);
    m.bgm.gain.cancelScheduledValues(ctx.currentTime);
    m.bgm.gain.setTargetAtTime(bgmLevel(), ctx.currentTime, 0.18);
    source.start();
    courtSource = source;
  }).catch(() => {});
}

function stopCourtBgm(): void {
  courtGeneration++;
  courtSource?.stop();
  courtSource = null;
}

let bgmTrack: HTMLAudioElement | null = null;
let bgmTrackFailed = false;
let bgmFadeRaf = 0;

function fadeAmbientTrack(targetVolume: number, durationMs: number, onDone?: () => void): void {
  cancelAnimationFrame(bgmFadeRaf);
  const track = bgmTrack;
  if (!track) return;
  const clamped = Math.max(0, Math.min(1, targetVolume));
  const start = track.volume;
  if (durationMs <= 0 || Math.abs(clamped - start) < 0.004) {
    track.volume = clamped;
    onDone?.();
    return;
  }
  const t0 = performance.now();
  const step = (now: number) => {
    const p = Math.min(1, (now - t0) / durationMs);
    track.volume = Math.max(0, Math.min(1, start + (clamped - start) * p));
    if (p < 1) {
      bgmFadeRaf = requestAnimationFrame(step);
    } else {
      bgmFadeRaf = 0;
      onDone?.();
    }
  };
  bgmFadeRaf = requestAnimationFrame(step);
}

function startAmbientTrack(): void {
  if (bgmTrackFailed) {
    withRunningContext((ctx) => { if (bgmEnabled && bgmTheme === "space") startCourtBgm(ctx); });
    return;
  }
  if (!bgmTrack) {
    const audio = new Audio(ambientUrl);
    audio.loop = true;
    audio.preload = "none";
    audio.volume = 0;
    audio.addEventListener("error", () => {
      if (bgmTrack !== audio) return;
      bgmTrackFailed = true;
      cancelAnimationFrame(bgmFadeRaf);
      bgmFadeRaf = 0;
      if (bgmEnabled && bgmTheme === "space") startAmbientTrack();
    });
    bgmTrack = audio;
  }
  const track = bgmTrack;
  cancelAnimationFrame(bgmFadeRaf);
  void track.play().then(() => {
    if (bgmEnabled && bgmTheme === "space" && bgmTrack === track && !bgmTrackFailed) {
      fadeAmbientTrack(ambientLevelForMood(), 800);
    }
  }).catch(() => {});
}

function stopAmbientTrack(fadeMs = 0): void {
  const track = bgmTrack;
  if (!track || track.paused) return;
  if (fadeMs <= 0) {
    cancelAnimationFrame(bgmFadeRaf);
    track.pause();
    return;
  }
  fadeAmbientTrack(0, fadeMs, () => {
    if (!bgmEnabled || bgmTheme !== "space") track.pause();
  });
}

function fadeOutBgmBus(): void {
  if (!mixer) return;
  const now = mixer.ctx.currentTime;
  mixer.bgm.gain.cancelScheduledValues(now);
  mixer.bgm.gain.setTargetAtTime(SILENCE, now, 0.15);
}

function stopAllBgm(fadeMs = 0): void {
  stopCourtBgm();
  fadeOutBgmBus();
  stopAmbientTrack(fadeMs);
}

function startActiveBgm(): void {
  if (bgmTheme === "court") {
    stopAmbientTrack();
    withRunningContext((ctx) => { if (bgmEnabled && bgmTheme === "court") startCourtBgm(ctx); });
    return;
  }
  stopCourtBgm();
  startAmbientTrack();
}

function bindAudioVisibility(): void {
  if (visibilityListenerBound || typeof document === "undefined") return;
  visibilityListenerBound = true;
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      if (bgmEnabled) {
        bgmPausedByVisibility = true;
        stopAllBgm();
      }
      if (sharedCtx && sharedCtx.state === "running" && audioSessionType !== "play-and-record") {
        void sharedCtx.suspend().catch(() => {});
      }
      return;
    }
    if (bgmPausedByVisibility) {
      bgmPausedByVisibility = false;
      if (bgmEnabled) startActiveBgm();
    }
  });
}

function applyBgmLevels(): void {
  if (!bgmEnabled) return;
  if (bgmTheme === "space" && bgmTrack && !bgmTrackFailed) {
    fadeAmbientTrack(ambientLevelForMood(), 140);
  }
  if (mixer) {
    const now = mixer.ctx.currentTime;
    mixer.bgm.gain.cancelScheduledValues(now);
    mixer.bgm.gain.setTargetAtTime(bgmLevel(), now, 0.1);
  }
}

export function setBgmTheme(theme: BgmTheme): void {
  if (theme === bgmTheme) return;
  bgmTheme = theme;
  if (!bgmEnabled) return;
  stopAllBgm();
  startActiveBgm();
}

export function setBgmDuck(ducked: boolean): void {
  bgmDuckScale = ducked ? 0.22 : 1;
  applyBgmLevels();
}

export function setBgmVolume(vol: number): void {
  bgmVolume = Math.max(0, Math.min(1, vol));
  applyBgmLevels();
}

export function setBgmEnabled(enabled: boolean): void {
  bindAudioVisibility();
  bgmEnabled = enabled;
  bgmPausedByVisibility = false;
  if (!enabled) {
    stopAllBgm(320);
    return;
  }
  if (typeof document !== "undefined" && document.hidden) {
    bgmPausedByVisibility = true;
    return;
  }
  startActiveBgm();
}

export function unlockAudio(): void {
  if (!audioSessionType) setAudioSession("playback");
  const ctx = getAudioContext();
  if (!ctx) return;
  void decode(ctx, bankUrl).catch(() => {});
  const resumeBgm = () => {
    if (!bgmEnabled || bgmPausedByVisibility) return;
    if (bgmTheme === "court" && !courtSource) startCourtBgm(ctx);
    else if (bgmTheme === "space" && (bgmTrackFailed ? !courtSource : bgmTrack?.paused !== false)) startAmbientTrack();
  };
  if (ctx.state === "suspended") void ctx.resume().then(resumeBgm).catch(() => {});
  else resumeBgm();
}
