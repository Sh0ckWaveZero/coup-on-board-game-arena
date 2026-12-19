export type CueKind =
  | "tap"
  | "tapPrimary"
  | "coin"
  | "coinPay"
  | "steal"
  | "stealCast"
  | "coup"
  | "assassinate"
  | "assassinateHit"
  | "attack"
  | "block"
  | "challenge"
  | "turnPrompt"
  | "alertPrompt"
  | "reveal"
  | "win"
  | "shuffle"
  | "deal"
  | "bell"
  | "chatSend"
  | "chatReceive";

let sharedCtx: AudioContext | null = null;
let noiseBuf: AudioBuffer | null = null;
let sfxMaster: GainNode | null = null;
let sfxVolume = 0.85;
let coinDropBufferContext: AudioContext | null = null;
let coinDropBuffer: AudioBuffer | null = null;
let coinDropBufferPromise: Promise<AudioBuffer | null> | null = null;

// Universfield, "Coin drop metallic clink sound effect" (Pixabay item 229314).
// Used under the Pixabay Content License: https://pixabay.com/sound-effects/film-special-effects-coin-drop-229314/
import coinDropAsset from "./assets/coin-drop-229314.mp3";

// audiopapkin, "Ambient Soundscapes 003 - Space Atmosphere" (Pixabay item 303242).
// Used under the Pixabay Content License: https://pixabay.com/sound-effects/film-special-effects-ambient-soundscapes-003-space-atmosphere-303242/
import ambientAsset from "./assets/ambient-space-atmosphere-303242.mp3";

const coinDropUrl = new URL(coinDropAsset, import.meta.url).href;
const ambientUrl = new URL(ambientAsset, import.meta.url).href;

export type BgmTheme = "town" | "space";

const AMBIENT_GAIN_SCALE = 0.52;
let bgmTheme: BgmTheme = "town";
let bgmTrack: HTMLAudioElement | null = null;
let bgmTrackFailed = false;
let bgmFadeRaf = 0;
let bgmMaster: GainNode | null = null;
let bgmOscs: OscillatorNode[] = [];
let bgmLfo: OscillatorNode | null = null;
let bgmPluckTimer = 0;
let townMaster: GainNode | null = null;
let townTimer = 0;
let bgmEnabled = false;
let bgmVolume = 0.45;
let bgmDuckScale = 1;
let bgmPausedByVisibility = false;

function effectiveBgmVol(): number {
  return bgmVolume * bgmDuckScale;
}
let visibilityListenerBound = false;
let audioSessionType: "" | "playback" | "play-and-record" = "";

function bindAudioVisibility(): void {
  if (visibilityListenerBound || typeof document === "undefined") return;
  visibilityListenerBound = true;
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      if (bgmEnabled) {
        bgmPausedByVisibility = true;
        cancelAnimationFrame(bgmFadeRaf);
        bgmFadeRaf = 0;
        if (bgmTrack && !bgmTrack.paused) bgmTrack.pause();
        stopProceduralBgm();
        stopTownBgm();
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

export function setAudioSession(type: "playback" | "play-and-record"): void {
  if (type === audioSessionType) return;
  audioSessionType = type;
  try {
    const nav = navigator as Navigator & { audioSession?: { type: string } };
    if (nav.audioSession) nav.audioSession.type = type;
  } catch {}
}

function getAudioContext(): AudioContext | null {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!sharedCtx || sharedCtx.state === "closed") {
      sharedCtx = new AudioCtx();
      noiseBuf = null;
      sfxMaster = null;
      bgmMaster = null;
      coinDropBufferContext = sharedCtx;
      coinDropBuffer = null;
      coinDropBufferPromise = null;
    }
    return sharedCtx;
  } catch {
    return null;
  }
}

function getSfxDest(ctx: AudioContext): AudioNode {
  if (!sfxMaster || sfxMaster.context !== ctx) {
    sfxMaster = ctx.createGain();
    sfxMaster.gain.value = sfxVolume;
    sfxMaster.connect(ctx.destination);
  }
  return sfxMaster;
}

export function setSfxVolume(vol: number): void {
  sfxVolume = Math.max(0, Math.min(1, vol));
  if (sfxMaster && sharedCtx) {
    sfxMaster.gain.setTargetAtTime(sfxVolume, sharedCtx.currentTime, 0.03);
  }
}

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

function stopProceduralBgm(): void {
  window.clearInterval(bgmPluckTimer);
  if (bgmMaster && sharedCtx) {
    const m = bgmMaster;
    const oscs = bgmOscs;
    const lfo = bgmLfo;
    bgmMaster = null;
    bgmOscs = [];
    bgmLfo = null;
    m.gain.setTargetAtTime(0.0001, sharedCtx.currentTime, 0.14);
    window.setTimeout(() => {
      for (const o of oscs) { try { o.stop(); } catch {} }
      try { lfo?.stop(); } catch {}
      try { m.disconnect(); } catch {}
    }, 450);
  }
}

function startProceduralFallback(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  if (ctx.state === "suspended") {
    void ctx.resume().then(() => { if (bgmEnabled && bgmTrackFailed) startBgmNodes(ctx); }).catch(() => {});
  } else {
    startBgmNodes(ctx);
  }
}

function startAmbientTrack(): void {
  if (bgmTrackFailed) {
    startProceduralFallback();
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
      if (bgmEnabled) startProceduralFallback();
    });
    bgmTrack = audio;
  }
  const track = bgmTrack;
  cancelAnimationFrame(bgmFadeRaf);
  void track.play().then(() => {
    if (bgmEnabled && bgmTrack === track && !bgmTrackFailed) {
      fadeAmbientTrack(effectiveBgmVol() * AMBIENT_GAIN_SCALE, 800);
    }
  }).catch(() => {});
}

// Sunlit acoustic nylon-guitar & wooden flute town ballad (inspired by classic RPG town vibes)
const TOWN_CHORDS: readonly (readonly [number, number, number, number])[] = [
  [196.0, 246.94, 293.66, 392.0], // G
  [185.0, 220.0, 293.66, 369.99], // D/F#
  [164.81, 246.94, 293.66, 392.0], // Em7
  [246.94, 293.66, 369.99, 493.88], // Bm7
  [130.81, 196.0, 293.66, 329.63], // Cadd9
  [246.94, 293.66, 392.0, 493.88], // G/B
  [220.0, 261.63, 329.63, 392.0], // Am7
  [146.83, 220.0, 293.66, 369.99], // D
];

// Gentle lyrical wooden flute melody over 64 eighth-note steps
const TOWN_MELODY: Readonly<Record<number, readonly [number, number]>> = {
  0: [587.33, 0.72], 2: [659.25, 0.5], 4: [783.99, 1.05], 7: [659.25, 0.42],
  8: [739.99, 0.78], 10: [587.33, 0.65], 12: [493.88, 1.0],
  16: [523.25, 0.65], 18: [587.33, 0.5], 20: [659.25, 1.0], 23: [587.33, 0.4],
  24: [587.33, 0.72], 26: [493.88, 0.6], 28: [440.0, 1.1],
  32: [523.25, 0.7], 34: [659.25, 0.52], 36: [783.99, 0.9], 38: [659.25, 0.48],
  40: [587.33, 0.72], 42: [493.88, 0.55], 44: [392.0, 1.0],
  48: [440.0, 0.68], 50: [523.25, 0.52], 52: [587.33, 0.9], 54: [659.25, 0.52],
  56: [587.33, 1.25], 60: [493.88, 0.85],
};

function playNylonPluck(ctx: AudioContext, dest: AudioNode, freq: number, gainPeak: number, dur: number): void {
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const body = ctx.createOscillator();
  const filter = ctx.createBiquadFilter();
  const env = ctx.createGain();
  osc.type = "triangle";
  osc.frequency.setValueAtTime(freq, now);
  body.type = "sine";
  body.frequency.setValueAtTime(freq * 2, now);
  const bodyMix = ctx.createGain();
  bodyMix.gain.value = 0.2;

  filter.type = "lowpass";
  filter.frequency.setValueAtTime(Math.min(3400, freq * 6.5), now);
  filter.frequency.exponentialRampToValueAtTime(Math.max(320, freq * 1.6), now + Math.min(0.45, dur * 0.45));

  env.gain.setValueAtTime(0.0001, now);
  env.gain.linearRampToValueAtTime(gainPeak, now + 0.012);
  env.gain.exponentialRampToValueAtTime(0.0001, now + dur);

  osc.connect(filter);
  body.connect(bodyMix).connect(filter);
  filter.connect(env).connect(dest);
  osc.start(now);
  body.start(now);
  osc.stop(now + dur + 0.04);
  body.stop(now + dur + 0.04);
}

function playFluteNote(ctx: AudioContext, dest: AudioNode, freq: number, dur: number): void {
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const over = ctx.createOscillator();
  const overGain = ctx.createGain();
  const filter = ctx.createBiquadFilter();
  const env = ctx.createGain();

  osc.type = "sine";
  osc.frequency.setValueAtTime(freq * 0.992, now);
  osc.frequency.linearRampToValueAtTime(freq, now + 0.06);
  over.type = "triangle";
  over.frequency.setValueAtTime(freq * 2, now);
  overGain.gain.value = 0.08;

  filter.type = "lowpass";
  filter.frequency.setValueAtTime(2100, now);

  env.gain.setValueAtTime(0.0001, now);
  env.gain.linearRampToValueAtTime(0.11, now + 0.085);
  env.gain.setValueAtTime(0.095, now + Math.max(0.1, dur * 0.68));
  env.gain.exponentialRampToValueAtTime(0.0001, now + dur);

  osc.connect(filter);
  over.connect(overGain).connect(filter);
  filter.connect(env).connect(dest);
  osc.start(now);
  over.start(now);
  osc.stop(now + dur + 0.05);
  over.stop(now + dur + 0.05);
}

function stopTownBgm(): void {
  window.clearInterval(townTimer);
  townTimer = 0;
  if (townMaster && sharedCtx) {
    const m = townMaster;
    townMaster = null;
    m.gain.setTargetAtTime(0.0001, sharedCtx.currentTime, 0.12);
    window.setTimeout(() => { try { m.disconnect(); } catch {} }, 400);
  }
}

function startTownNodes(ctx: AudioContext): void {
  if (townMaster && townMaster.context === ctx) {
    townMaster.gain.setTargetAtTime(effectiveBgmVol() * 0.34, ctx.currentTime, 0.18);
    return;
  }
  const master = ctx.createGain();
  master.gain.setValueAtTime(0.0001, ctx.currentTime);
  master.gain.linearRampToValueAtTime(effectiveBgmVol() * 0.34, ctx.currentTime + 0.65);
  master.connect(ctx.destination);
  townMaster = master;

  const arpOrder = [0, 1, 2, 3, 2, 1, 2, 3];
  let step = 0;
  const runStep = () => {
    if (!bgmEnabled || bgmTheme !== "town" || !sharedCtx || sharedCtx.state !== "running" || !townMaster) return;
    if (typeof document !== "undefined" && document.hidden) return;
    const bar = Math.floor(step / 8) % TOWN_CHORDS.length;
    const beat = step % 8;
    const chord = TOWN_CHORDS[bar];
    const guitarFreq = chord[arpOrder[beat]];
    const isDownbeat = beat === 0 || beat === 4;
    playNylonPluck(sharedCtx, townMaster, guitarFreq, isDownbeat ? 0.19 : 0.12, isDownbeat ? 1.5 : 0.95);
    const mel = TOWN_MELODY[step % 64];
    if (mel) playFluteNote(sharedCtx, townMaster, mel[0], mel[1]);
    step = (step + 1) % 64;
  };

  window.clearInterval(townTimer);
  runStep();
  townTimer = window.setInterval(runStep, 390);
}

function startTownBgm(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  if (ctx.state === "suspended") {
    void ctx.resume().then(() => {
      if (bgmEnabled && bgmTheme === "town") startTownNodes(ctx);
    }).catch(() => {});
  } else {
    startTownNodes(ctx);
  }
}

function startActiveBgm(): void {
  if (bgmTheme === "town") {
    startTownBgm();
    return;
  }
  startAmbientTrack();
}

export function setBgmTheme(theme: BgmTheme): void {
  bgmTheme = theme;
  if (!bgmEnabled) return;
  if (theme === "town") {
    if (bgmTrack && !bgmTrack.paused) bgmTrack.pause();
    stopProceduralBgm();
    startTownBgm();
  } else {
    stopTownBgm();
    startAmbientTrack();
  }
}

function applyBgmLevels(): void {
  if (bgmTrack && bgmEnabled && bgmTheme === "space" && !bgmTrackFailed) {
    fadeAmbientTrack(effectiveBgmVol() * AMBIENT_GAIN_SCALE, 140);
  }
  if (bgmMaster && sharedCtx && bgmEnabled) {
    bgmMaster.gain.setTargetAtTime(effectiveBgmVol() * 0.22, sharedCtx.currentTime, 0.1);
  }
  if (townMaster && sharedCtx && bgmEnabled) {
    townMaster.gain.setTargetAtTime(effectiveBgmVol() * 0.34, sharedCtx.currentTime, 0.1);
  }
}

export function setBgmDuck(ducked: boolean): void {
  bgmDuckScale = ducked ? 0.22 : 1;
  applyBgmLevels();
}

export function setBgmVolume(vol: number): void {
  bgmVolume = Math.max(0, Math.min(1, vol));
  applyBgmLevels();
}

function startBgmNodes(ctx: AudioContext): void {
  if (bgmMaster && bgmMaster.context === ctx) {
    bgmMaster.gain.setTargetAtTime(effectiveBgmVol() * 0.22, ctx.currentTime, 0.25);
    return;
  }
  const master = ctx.createGain();
  master.gain.setValueAtTime(0.0001, ctx.currentTime);
  master.gain.linearRampToValueAtTime(effectiveBgmVol() * 0.22, ctx.currentTime + 0.9);

  const filter = ctx.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.setValueAtTime(280, ctx.currentTime);
  filter.Q.setValueAtTime(1.4, ctx.currentTime);
  filter.connect(master).connect(ctx.destination);

  // Slow breathing LFO on filter cutoff
  const lfo = ctx.createOscillator();
  const lfoGain = ctx.createGain();
  lfo.type = "sine";
  lfo.frequency.value = 0.09;
  lfoGain.gain.value = 110;
  lfo.connect(lfoGain).connect(filter.frequency);
  lfo.start();
  bgmLfo = lfo;

  // Warm D-minor royal court drone
  const droneSpecs: [number, OscillatorType, number][] = [
    [73.42, "sine", 0.45],
    [110.0, "triangle", 0.24],
    [146.83, "sine", 0.16],
    [174.61, "sine", 0.09],
  ];
  bgmOscs = droneSpecs.map(([freq, type, vol]) => {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    g.gain.value = vol;
    osc.connect(g).connect(filter);
    osc.start();
    return osc;
  });

  bgmMaster = master;

  // Sparse candlelit harp plucks
  const scale = [293.66, 349.23, 440.0, 523.25, 587.33, 659.25];
  let step = 0;
  window.clearInterval(bgmPluckTimer);
  bgmPluckTimer = window.setInterval(() => {
    if (!bgmEnabled || !sharedCtx || sharedCtx.state !== "running" || !bgmMaster) return;
    const now = sharedCtx.currentTime;
    const freq = scale[(step * 2 + (step % 3)) % scale.length];
    step += 1;
    const osc = sharedCtx.createOscillator();
    const env = sharedCtx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(freq, now);
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(0.16, now + 0.03);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 2.4);
    osc.connect(env).connect(bgmMaster);
    osc.start(now);
    osc.stop(now + 2.5);
  }, 3100);
}

export function setBgmEnabled(enabled: boolean): void {
  bindAudioVisibility();
  bgmEnabled = enabled;
  bgmPausedByVisibility = false;
  if (enabled) {
    if (typeof document !== "undefined" && document.hidden) {
      bgmPausedByVisibility = true;
      return;
    }
    startActiveBgm();
    return;
  }
  if (bgmTrack && !bgmTrack.paused) {
    const track = bgmTrack;
    fadeAmbientTrack(0, 320, () => {
      if (!bgmEnabled) track.pause();
    });
  }
  stopProceduralBgm();
  stopTownBgm();
}

export function unlockAudio(): void {
  if (!audioSessionType) setAudioSession("playback");
  const ctx = getAudioContext();
  if (ctx) void loadCoinDropBuffer(ctx);
  if (ctx && ctx.state === "suspended") {
    void ctx.resume().then(() => {
      if (!bgmEnabled) return;
      if (bgmTheme === "town") startTownNodes(ctx);
      else if (bgmTrackFailed) startBgmNodes(ctx);
    }).catch(() => {});
  } else if (ctx && bgmEnabled) {
    if (bgmTheme === "town" && !townMaster) startTownNodes(ctx);
    else if (bgmTheme === "space" && bgmTrackFailed && !bgmMaster) startBgmNodes(ctx);
  }
  if (bgmEnabled && bgmTheme === "space" && !bgmTrackFailed && bgmTrack?.paused) {
    startAmbientTrack();
  }
}

function getNoiseBuffer(ctx: AudioContext): AudioBuffer {
  if (noiseBuf && noiseBuf.sampleRate === ctx.sampleRate) return noiseBuf;
  const len = Math.floor(ctx.sampleRate * 0.35);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
  noiseBuf = buf;
  return buf;
}

function loadCoinDropBuffer(ctx: AudioContext): Promise<AudioBuffer | null> {
  if (coinDropBufferContext !== ctx) {
    coinDropBufferContext = ctx;
    coinDropBuffer = null;
    coinDropBufferPromise = null;
  }
  if (coinDropBuffer) return Promise.resolve(coinDropBuffer);
  if (coinDropBufferPromise) return coinDropBufferPromise;

  coinDropBufferPromise = fetch(coinDropUrl)
    .then((response) => {
      if (!response.ok) throw new Error(`Coin drop audio request failed: ${response.status}`);
      return response.arrayBuffer();
    })
    .then((audioData) => ctx.decodeAudioData(audioData))
    .then((buffer) => {
      if (coinDropBufferContext === ctx) coinDropBuffer = buffer;
      return buffer;
    })
    .catch(() => null);
  return coinDropBufferPromise;
}

function scheduleCoinDrop(ctx: AudioContext, dest: AudioNode, startTime: number, volume = 0.2): void {
  void loadCoinDropBuffer(ctx).then((buffer) => {
    if (ctx.state === "closed") return;
    const when = Math.max(startTime, ctx.currentTime + 0.008);
    if (!buffer) {
      scheduleCoinClink(ctx, dest, when, 2680, volume * 0.45, 0.3);
      return;
    }

    const source = ctx.createBufferSource();
    const gain = ctx.createGain();
    source.buffer = buffer;
    gain.gain.setValueAtTime(volume, when);
    gain.gain.setTargetAtTime(0.0001, when + buffer.duration * 0.78, 0.06);
    source.connect(gain).connect(dest);
    source.start(when);
    source.stop(when + buffer.duration);
  });
}

function scheduleCoinDrops(ctx: AudioContext, dest: AudioNode, startTime: number, count: number, volume = 0.2, spacing = 0.11): void {
  const n = Math.max(1, Math.min(count, 3));
  for (let i = 0; i < n; i += 1) {
    scheduleCoinDrop(ctx, dest, startTime + i * spacing, volume);
  }
}

/** Synthesize a single metallic gold coin clink at startTime */
function scheduleCoinClink(ctx: AudioContext, dest: AudioNode, startTime: number, baseFreq: number, volume = 0.085, decay = 0.28): void {
  // Crisp metallic strike transient (short filtered noise click)
  const clickSrc = ctx.createBufferSource();
  clickSrc.buffer = getNoiseBuffer(ctx);
  const clickFilter = ctx.createBiquadFilter();
  clickFilter.type = "highpass";
  clickFilter.frequency.setValueAtTime(3400, startTime);
  const clickGain = ctx.createGain();
  clickGain.gain.setValueAtTime(volume * 0.45, startTime);
  clickGain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.014);
  clickSrc.connect(clickFilter).connect(clickGain).connect(dest);
  clickSrc.start(startTime);
  clickSrc.stop(startTime + 0.018);

  // Inharmonic metallic partials typical of a thick gold/brass coin
  const partials: [number, number, number][] = [
    [1.0, 1.0, decay],
    [1.51, 0.58, decay * 0.82],
    [2.16, 0.36, decay * 0.64],
    [2.89, 0.22, decay * 0.48],
  ];
  for (const [ratio, amp, dur] of partials) {
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(baseFreq * ratio, startTime);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * ratio * 1.012, startTime + 0.03);
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(volume * amp, startTime + 0.003);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + dur);
    osc.connect(env).connect(dest);
    osc.start(startTime);
    osc.stop(startTime + dur + 0.02);
  }
}

/** Synthesize a quick whip/snatch swoosh */
function scheduleSwoosh(ctx: AudioContext, dest: AudioNode, startTime: number, fStart: number, fEnd: number, duration: number, volume = 0.09): void {
  const src = ctx.createBufferSource();
  src.buffer = getNoiseBuffer(ctx);
  const filter = ctx.createBiquadFilter();
  filter.type = "bandpass";
  filter.Q.setValueAtTime(3.2, startTime);
  filter.frequency.setValueAtTime(fStart, startTime);
  filter.frequency.exponentialRampToValueAtTime(fEnd, startTime + duration);

  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, startTime);
  env.gain.linearRampToValueAtTime(volume, startTime + duration * 0.28);
  env.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

  src.connect(filter).connect(env).connect(dest);
  src.start(startTime);
  src.stop(startTime + duration + 0.02);
}

export function playCue(kind: CueKind = "tap", muted = false, count = 1): void {
  if (muted) return;
  if (typeof document !== "undefined" && document.hidden) return;
  bindAudioVisibility();
  const context = getAudioContext();
  if (!context) return;
  if (context.state === "suspended") {
    void context.resume().then(() => renderCue(context, kind, count)).catch(() => {});
    return;
  }
  renderCue(context, kind, count);
}

function renderCue(context: AudioContext, kind: CueKind, count: number): void {
  try {
    const now = context.currentTime;
    const out = getSfxDest(context);

    if (kind === "bell") {
      const master = context.createGain();
      master.connect(out);
      for (const ratio of [1, 2, 2.72, 4.13]) {
        const osc = context.createOscillator();
        const env = context.createGain();
        osc.frequency.value = 146.83 * ratio;
        env.gain.setValueAtTime(0, now + 0.04);
        env.gain.linearRampToValueAtTime(0.055 / ratio, now + 0.08);
        env.gain.exponentialRampToValueAtTime(0.0001, now + 3.0);
        osc.connect(env).connect(master);
        osc.start(now + 0.04);
        osc.stop(now + 3.1);
      }
      return;
    }

    // Coin pickup (Income / Foreign Aid / Tax): the supplied metallic coin drop
    if (kind === "coin") {
      scheduleCoinDrops(context, out, now, count, 0.2);
      return;
    }

    // Coin payment (Assassinate 3 / Coup 7): coin drops with a low treasury thud
    if (kind === "coinPay") {
      scheduleCoinDrops(context, out, now, count, 0.16, 0.09);
      const thud = context.createOscillator();
      const thudEnv = context.createGain();
      thud.type = "triangle";
      thud.frequency.setValueAtTime(165, now);
      thud.frequency.exponentialRampToValueAtTime(78, now + 0.11);
      thudEnv.gain.setValueAtTime(0.06, now);
      thudEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);
      thud.connect(thudEnv).connect(out);
      thud.start(now);
      thud.stop(now + 0.14);
      return;
    }

    // Steal cast (Captain declares Steal): punchy azure whip-snatch whoosh + coin drop
    if (kind === "stealCast") {
      scheduleSwoosh(context, out, now, 520, 3400, 0.22, 0.16);
      const osc = context.createOscillator();
      const env = context.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(520, now + 0.02);
      osc.frequency.exponentialRampToValueAtTime(1560, now + 0.17);
      env.gain.setValueAtTime(0.0001, now + 0.02);
      env.gain.linearRampToValueAtTime(0.09, now + 0.055);
      env.gain.exponentialRampToValueAtTime(0.0001, now + 0.23);
      osc.connect(env).connect(out);
      osc.start(now + 0.02);
      osc.stop(now + 0.25);
      scheduleCoinDrop(context, out, now + 0.16, 0.18);
      return;
    }

    // Coin steal transfer: rapid snatch swoosh + coin drops + sly rising chime
    if (kind === "steal") {
      scheduleSwoosh(context, out, now, 2800, 680, 0.17, 0.14);
      scheduleCoinDrops(context, out, now + 0.055, count, 0.2, 0.1);
      const chime = context.createOscillator();
      const chimeEnv = context.createGain();
      chime.type = "sine";
      chime.frequency.setValueAtTime(784, now + 0.05);
      chime.frequency.setValueAtTime(1174.66, now + 0.12);
      chimeEnv.gain.setValueAtTime(0.0001, now + 0.05);
      chimeEnv.gain.linearRampToValueAtTime(0.065, now + 0.07);
      chimeEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.3);
      chime.connect(chimeEnv).connect(out);
      chime.start(now + 0.05);
      chime.stop(now + 0.32);
      return;
    }

    // Coup (รัฐประหาร): rising royal lance charge -> heavy sub-bass boom + metallic shatter
    if (kind === "coup") {
      scheduleSwoosh(context, out, now, 280, 1800, 0.28, 0.14);
      const impact = now + 0.26;
      // Deep sub-bass boom
      const boom = context.createOscillator();
      const boomEnv = context.createGain();
      boom.type = "sine";
      boom.frequency.setValueAtTime(150, impact);
      boom.frequency.exponentialRampToValueAtTime(34, impact + 0.38);
      boomEnv.gain.setValueAtTime(0.0001, impact);
      boomEnv.gain.linearRampToValueAtTime(0.22, impact + 0.012);
      boomEnv.gain.exponentialRampToValueAtTime(0.0001, impact + 0.44);
      boom.connect(boomEnv).connect(out);
      boom.start(impact);
      boom.stop(impact + 0.46);

      // Dark royal brass punch
      for (const freq of [110, 164.81, 220]) {
        const osc = context.createOscillator();
        const env = context.createGain();
        osc.type = "sawtooth";
        const lp = context.createBiquadFilter();
        lp.type = "lowpass";
        lp.frequency.setValueAtTime(920, impact);
        lp.frequency.exponentialRampToValueAtTime(180, impact + 0.36);
        osc.frequency.setValueAtTime(freq, impact);
        env.gain.setValueAtTime(0.0001, impact);
        env.gain.linearRampToValueAtTime(0.045, impact + 0.014);
        env.gain.exponentialRampToValueAtTime(0.0001, impact + 0.38);
        osc.connect(lp).connect(env).connect(out);
        osc.start(impact);
        osc.stop(impact + 0.4);
      }
      // Crisp crash burst
      scheduleSwoosh(context, out, impact, 3600, 520, 0.26, 0.16);
      return;
    }

    // Assassination threat: a low, breath-like descent and a distant double heartbeat.
    if (kind === "assassinate") {
      scheduleSwoosh(context, out, now, 760, 145, 0.72, 0.075);
      for (const delay of [0.08, 0.39]) {
        const beat = context.createOscillator();
        const beatEnv = context.createGain();
        beat.type = "sine";
        beat.frequency.setValueAtTime(66, now + delay);
        beat.frequency.exponentialRampToValueAtTime(38, now + delay + 0.22);
        beatEnv.gain.setValueAtTime(0.0001, now + delay);
        beatEnv.gain.linearRampToValueAtTime(0.13, now + delay + 0.018);
        beatEnv.gain.exponentialRampToValueAtTime(0.0001, now + delay + 0.27);
        beat.connect(beatEnv).connect(out);
        beat.start(now + delay);
        beat.stop(now + delay + 0.29);
      }
      scheduleSwoosh(context, out, now + 0.42, 2200, 330, 0.34, 0.065);
      return;
    }

    // Confirmed assassination: close blade impact, heavy body thud, and a fading scrape.
    if (kind === "assassinateHit") {
      const impact = now + 0.025;
      scheduleSwoosh(context, out, impact, 2500, 260, 0.24, 0.19);
      scheduleSwoosh(context, out, impact + 0.045, 1180, 230, 0.34, 0.085);

      const thud = context.createOscillator();
      const thudEnv = context.createGain();
      thud.type = "sine";
      thud.frequency.setValueAtTime(112, impact);
      thud.frequency.exponentialRampToValueAtTime(31, impact + 0.42);
      thudEnv.gain.setValueAtTime(0.0001, impact);
      thudEnv.gain.linearRampToValueAtTime(0.3, impact + 0.012);
      thudEnv.gain.exponentialRampToValueAtTime(0.0001, impact + 0.48);
      thud.connect(thudEnv).connect(out);
      thud.start(impact);
      thud.stop(impact + 0.5);

      const pulse = context.createOscillator();
      const pulseEnv = context.createGain();
      pulse.type = "triangle";
      pulse.frequency.setValueAtTime(74, impact + 0.12);
      pulse.frequency.exponentialRampToValueAtTime(39, impact + 0.39);
      pulseEnv.gain.setValueAtTime(0.0001, impact + 0.12);
      pulseEnv.gain.linearRampToValueAtTime(0.1, impact + 0.14);
      pulseEnv.gain.exponentialRampToValueAtTime(0.0001, impact + 0.43);
      pulse.connect(pulseEnv).connect(out);
      pulse.start(impact + 0.12);
      pulse.stop(impact + 0.45);
      return;
    }

    // Challenge (ท้าทาย): electric snap + tense judgment chord
    if (kind === "challenge") {
      scheduleSwoosh(context, out, now, 4400, 1100, 0.18, 0.13);
      for (const freq of [293.66, 415.3]) {
        const osc = context.createOscillator();
        const env = context.createGain();
        osc.type = "sawtooth";
        const lp = context.createBiquadFilter();
        lp.type = "lowpass";
        lp.frequency.setValueAtTime(1600, now);
        lp.frequency.exponentialRampToValueAtTime(420, now + 0.28);
        osc.frequency.setValueAtTime(freq, now);
        env.gain.setValueAtTime(0.0001, now);
        env.gain.linearRampToValueAtTime(0.055, now + 0.012);
        env.gain.exponentialRampToValueAtTime(0.0001, now + 0.3);
        osc.connect(lp).connect(env).connect(out);
        osc.start(now);
        osc.stop(now + 0.32);
      }
      return;
    }

    // Block (บล็อก): resonant emerald shield clang
    if (kind === "block") {
      for (const [freq, vol, dur] of [[523.25, 0.075, 0.28], [783.99, 0.055, 0.24], [1318.5, 0.035, 0.18]] as const) {
        const osc = context.createOscillator();
        const env = context.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, now);
        env.gain.setValueAtTime(0.0001, now);
        env.gain.linearRampToValueAtTime(vol, now + 0.008);
        env.gain.exponentialRampToValueAtTime(0.0001, now + dur);
        osc.connect(env).connect(out);
        osc.start(now);
        osc.stop(now + dur + 0.02);
      }
      return;
    }

    // Victory fanfare: low royal impact, bright ascending chord, and the licensed coin-drop cascade
    if (kind === "win") {
      const master = context.createGain();
      master.gain.setValueAtTime(1.12, now);
      const compressor = context.createDynamicsCompressor();
      compressor.threshold.setValueAtTime(-12, now);
      compressor.knee.setValueAtTime(10, now);
      compressor.ratio.setValueAtTime(5, now);
      compressor.attack.setValueAtTime(0.006, now);
      compressor.release.setValueAtTime(0.24, now);
      master.connect(compressor).connect(out);

      // Broad, ascending royal fanfare: G4 -> C5 -> E5 -> G5 -> C6 -> E6
      const fanfare: [number, number, number][] = [
        [392.0, 0.0, 0.48],
        [523.25, 0.14, 0.5],
        [659.25, 0.29, 0.54],
        [783.99, 0.45, 0.58],
        [1046.5, 0.62, 1.72],
        [1318.5, 0.82, 1.18],
      ];
      for (const [freq, offset, dur] of fanfare) {
        const t = now + offset;
        for (const [mult, type, vol] of [[1, "triangle", 0.19], [2, "sine", 0.075]] as const) {
          const osc = context.createOscillator();
          const env = context.createGain();
          osc.type = type;
          osc.frequency.setValueAtTime(freq * mult, t);
          env.gain.setValueAtTime(0.0001, t);
          env.gain.linearRampToValueAtTime(vol, t + 0.02);
          env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
          osc.connect(env).connect(master);
          osc.start(t);
          osc.stop(t + dur + 0.04);
        }
      }

      // A low cinematic lift and warm C-major chord under the final notes
      scheduleSwoosh(context, master, now, 180, 2100, 0.68, 0.1);
      const impact = context.createOscillator();
      const impactFilter = context.createBiquadFilter();
      const impactEnv = context.createGain();
      impact.type = "sine";
      impact.frequency.setValueAtTime(104, now);
      impact.frequency.exponentialRampToValueAtTime(48, now + 0.52);
      impactFilter.type = "lowpass";
      impactFilter.frequency.setValueAtTime(220, now);
      impactEnv.gain.setValueAtTime(0.0001, now);
      impactEnv.gain.linearRampToValueAtTime(0.2, now + 0.018);
      impactEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.56);
      impact.connect(impactFilter).connect(impactEnv).connect(master);
      impact.start(now);
      impact.stop(now + 0.58);

      for (const chordFreq of [196.0, 261.63, 392.0, 523.25, 659.25, 783.99]) {
        const osc = context.createOscillator();
        const env = context.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(chordFreq, now + 0.62);
        env.gain.setValueAtTime(0.0001, now + 0.62);
        env.gain.linearRampToValueAtTime(0.075, now + 0.74);
        env.gain.exponentialRampToValueAtTime(0.0001, now + 2.65);
        osc.connect(env).connect(master);
        osc.start(now + 0.62);
        osc.stop(now + 2.7);
      }

      // A clear cascade of the supplied Coin Drop sound under the sustained chord
      for (let i = 0; i < 6; i += 1) {
        scheduleCoinDrop(context, master, now + 0.78 + i * 0.14, 0.22);
      }
      return;
    }

    // Turn prompt (ถึงตาคุณ): nostalgic crystal RPG quest chime (C5 -> E5 -> G5 -> C6)
    if (kind === "turnPrompt") {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((freq, i) => {
        const t = now + i * 0.055;
        const dur = i === notes.length - 1 ? 0.36 : 0.19;
        const osc = context.createOscillator();
        const over = context.createOscillator();
        const env = context.createGain();
        const overEnv = context.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, t);
        over.type = "triangle";
        over.frequency.setValueAtTime(freq * 2, t);
        env.gain.setValueAtTime(0.0001, t);
        env.gain.linearRampToValueAtTime(0.095, t + 0.01);
        env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        overEnv.gain.setValueAtTime(0.0001, t);
        overEnv.gain.linearRampToValueAtTime(0.025, t + 0.008);
        overEnv.gain.exponentialRampToValueAtTime(0.0001, t + dur * 0.65);
        osc.connect(env).connect(out);
        over.connect(overEnv).connect(out);
        osc.start(t);
        over.start(t);
        osc.stop(t + dur + 0.03);
        over.stop(t + dur + 0.03);
      });
      return;
    }

    // Alert prompt: crisp MMORPG double crystal alert bell
    if (kind === "alertPrompt") {
      for (const [freq, offset, dur] of [[659.25, 0, 0.15], [987.77, 0.085, 0.3]] as const) {
        const t = now + offset;
        const osc = context.createOscillator();
        const shimmer = context.createOscillator();
        const env = context.createGain();
        const shimEnv = context.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, t);
        shimmer.type = "sine";
        shimmer.frequency.setValueAtTime(freq * 2, t);
        env.gain.setValueAtTime(0.0001, t);
        env.gain.linearRampToValueAtTime(0.115, t + 0.008);
        env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        shimEnv.gain.setValueAtTime(0.0001, t);
        shimEnv.gain.linearRampToValueAtTime(0.028, t + 0.005);
        shimEnv.gain.exponentialRampToValueAtTime(0.0001, t + dur * 0.6);
        osc.connect(env).connect(out);
        shimmer.connect(shimEnv).connect(out);
        osc.start(t);
        shimmer.start(t);
        osc.stop(t + dur + 0.03);
        shimmer.stop(t + dur + 0.03);
      }
      return;
    }

    // Shuffle / Ambassador draw: crisp double paper-card flick
    if (kind === "shuffle" || kind === "deal") {
      scheduleSwoosh(context, out, now, 1200, 3200, 0.08, 0.1);
      scheduleSwoosh(context, out, now + 0.085, 1400, 3600, 0.09, 0.11);
      return;
    }

    // Tactile UI button click: bright classic RPG crystalline menu tap (RO-inspired crisp click & chime)
    if (kind === "tap" || kind === "tapPrimary") {
      const primary = kind === "tapPrimary";
      const clickSrc = context.createBufferSource();
      clickSrc.buffer = getNoiseBuffer(context);
      const hp = context.createBiquadFilter();
      hp.type = "bandpass";
      hp.frequency.setValueAtTime(primary ? 2600 : 3100, now);
      hp.Q.setValueAtTime(1.8, now);
      const clickEnv = context.createGain();
      clickEnv.gain.setValueAtTime(primary ? 0.045 : 0.034, now);
      clickEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.015);
      clickSrc.connect(hp).connect(clickEnv).connect(out);
      clickSrc.start(now);
      clickSrc.stop(now + 0.022);

      // Crisp woody/crystal menu blip
      const blip = context.createOscillator();
      const blipEnv = context.createGain();
      blip.type = "sine";
      blip.frequency.setValueAtTime(primary ? 880 : 1244.51, now);
      blip.frequency.exponentialRampToValueAtTime(primary ? 1318.51 : 987.77, now + (primary ? 0.042 : 0.024));
      blipEnv.gain.setValueAtTime(0.0001, now);
      blipEnv.gain.linearRampToValueAtTime(primary ? 0.068 : 0.048, now + 0.002);
      blipEnv.gain.exponentialRampToValueAtTime(0.0001, now + (primary ? 0.085 : 0.038));
      blip.connect(blipEnv).connect(out);
      blip.start(now);
      blip.stop(now + 0.095);

      if (primary) {
        // Second crisp crystalline ping (E6 bell overtone)
        const ping = context.createOscillator();
        const pingEnv = context.createGain();
        ping.type = "sine";
        ping.frequency.setValueAtTime(1318.51, now + 0.028);
        pingEnv.gain.setValueAtTime(0.0001, now + 0.028);
        pingEnv.gain.linearRampToValueAtTime(0.058, now + 0.033);
        pingEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.145);
        ping.connect(pingEnv).connect(out);
        ping.start(now + 0.028);
        ping.stop(now + 0.155);
      }
      return;
    }

    // Chat cues: classic MMORPG whisper send flick & crisp double bell ping on receive
    if (kind === "chatSend" || kind === "chatReceive") {
      const playTone = (startAt: number, duration: number, f0: number, f1: number, type: OscillatorType, peak: number) => {
        const osc = context.createOscillator();
        const env = context.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(f0, startAt);
        if (f1 !== f0) osc.frequency.exponentialRampToValueAtTime(f1, startAt + duration * 0.65);
        env.gain.setValueAtTime(0.0001, startAt);
        env.gain.linearRampToValueAtTime(peak, startAt + 0.005);
        env.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);
        osc.connect(env).connect(out);
        osc.start(startAt);
        osc.stop(startAt + duration + 0.015);
      };
      if (kind === "chatSend") {
        playTone(now, 0.095, 783.99, 1046.5, "sine", 0.052);
        playTone(now + 0.015, 0.08, 1567.98, 1567.98, "sine", 0.016);
      } else {
        playTone(now, 0.11, 783.99, 783.99, "sine", 0.058);
        playTone(now + 0.05, 0.15, 1174.66, 1174.66, "sine", 0.072);
        playTone(now + 0.05, 0.12, 2349.32, 2349.32, "sine", 0.016);
      }
      return;
    }

    const oscillator = context.createOscillator();
    const gain = context.createGain();
    const notes: Record<Exclude<CueKind, "tap" | "tapPrimary" | "bell" | "coin" | "coinPay" | "steal" | "stealCast" | "coup" | "assassinate" | "assassinateHit" | "challenge" | "block" | "win" | "shuffle" | "deal" | "turnPrompt" | "alertPrompt" | "chatSend" | "chatReceive">, number> = {
      attack: 165,
      reveal: 560,
    };
    oscillator.type = kind === "attack" ? "sawtooth" : "triangle";
    oscillator.frequency.setValueAtTime(notes[kind], now);
    if (kind === "attack") oscillator.frequency.exponentialRampToValueAtTime(68, now + 0.2);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(kind === "attack" ? 0.05 : 0.035, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + (kind === "attack" ? 0.24 : 0.16));
    oscillator.connect(gain).connect(out);
    oscillator.start(now);
    oscillator.stop(now + 0.38);
  } catch {
    /* Audio is optional. */
  }
}

// Tense heartbeat loop for assassination / coup danger moments
let heartbeatTimer = 0;

function playHeartbeatPulse(ctx: AudioContext, intense: boolean): void {
  const out = getSfxDest(ctx);
  const now = ctx.currentTime;
  const master = ctx.createGain();
  master.gain.value = intense ? 0.95 : 0.72;

  const filter = ctx.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.setValueAtTime(125, now);
  filter.Q.setValueAtTime(1.2, now);
  filter.connect(master).connect(out);

  const scheduleThump = (offset: number, startHz: number, endHz: number, peak: number, dur: number) => {
    const t = now + offset;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(startHz, t);
    osc.frequency.exponentialRampToValueAtTime(endHz, t + dur);
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(peak, t + 0.018);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(env).connect(filter);
    osc.start(t);
    osc.stop(t + dur + 0.03);

    // Warm sub-harmonic body so laptop speakers still feel the thump
    const body = ctx.createOscillator();
    const bodyEnv = ctx.createGain();
    body.type = "triangle";
    body.frequency.setValueAtTime(startHz * 1.5, t);
    body.frequency.exponentialRampToValueAtTime(endHz * 1.35, t + dur * 0.85);
    bodyEnv.gain.setValueAtTime(0.0001, t);
    bodyEnv.gain.linearRampToValueAtTime(peak * 0.28, t + 0.014);
    bodyEnv.gain.exponentialRampToValueAtTime(0.0001, t + dur * 0.85);
    body.connect(bodyEnv).connect(filter);
    body.start(t);
    body.stop(t + dur + 0.02);
  };

  // Lub - Dub
  scheduleThump(0, 72, 30, 0.58, 0.16);
  scheduleThump(intense ? 0.19 : 0.22, 86, 36, 0.44, 0.14);
}

export function stopHeartbeat(): void {
  window.clearInterval(heartbeatTimer);
  heartbeatTimer = 0;
}

export function startHeartbeat(intense = false, muted = false): void {
  stopHeartbeat();
  if (muted) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  const beat = () => {
    if (typeof document !== "undefined" && document.hidden) return;
    if (!sharedCtx || sharedCtx.state !== "running") return;
    playHeartbeatPulse(sharedCtx, intense);
  };

  if (ctx.state === "suspended") {
    void ctx.resume().then(beat).catch(() => {});
  } else {
    beat();
  }
  heartbeatTimer = window.setInterval(beat, intense ? 780 : 940);
}
