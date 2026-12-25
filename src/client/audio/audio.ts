// Court-intrigue sound design, synthesized with Web Audio.
//
// Signal flow:
//   cue voices -> sfxBus (SFX volume) ----------------------> master -> limiter -> soft clip -> destination
//              \-> reverbSend -> sfxHall -> return -> sfxBus
//   court BGM / fallback drone -> bgmIn -> bgmBus (music volume) ----------> master
//                                       \-> bgmHall -> return -> bgmBus
// The space theme streams an <audio> element and is levelled by element volume.

// Universfield, "Coin drop metallic clink sound effect" (Pixabay item 229314).
// Used under the Pixabay Content License: https://pixabay.com/sound-effects/film-special-effects-coin-drop-229314/
import { FAN_CLOSE_BEATS, FAN_OPEN_BEATS, type ShuffleStyle } from "../../shared/shuffle";
import coinDropAsset from "../assets/coin-drop-229314.mp3";

// audiopapkin, "Ambient Soundscapes 003 - Space Atmosphere" (Pixabay item 303242).
// Used under the Pixabay Content License: https://pixabay.com/sound-effects/film-special-effects-ambient-soundscapes-003-space-atmosphere-303242/
import ambientAsset from "../assets/ambient-space-atmosphere-303242.mp3";

const coinDropUrl = new URL(coinDropAsset, import.meta.url).href;
const ambientUrl = new URL(ambientAsset, import.meta.url).href;

export type BgmTheme = "court" | "space";

/**
 * hero: a defining moment. Ducks the music and softens minor cues that land with it.
 * major: an action or a ruling. minor: UI and bookkeeping.
 */
type CueWeight = "hero" | "major" | "minor";

interface Voice {
  ctx: AudioContext;
  t: number;
  dry: AudioNode;
  wet: AudioNode;
  count: number;
}

interface Cue {
  weight: CueWeight;
  /** Loudness trim so cues sit in a consistent hierarchy: hero > major > minor. */
  trim?: number;
  sigil?: Sigil;
  render: (v: Voice) => void;
}

interface Mixer {
  ctx: AudioContext;
  sfx: GainNode;
  reverbSend: GainNode;
  /** Music fader: volume, ducking and fades act here, after the reverb return. */
  bgm: GainNode;
  /** Pre-fader input that music voices connect to; it also feeds the music hall. */
  bgmIn: GainNode;
  noise: AudioBuffer;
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

const COURT_BGM_GAIN = 0.4;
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
      coinBuffer = null;
      coinBufferPromise = null;
    }
    return sharedCtx;
  } catch {
    return null;
  }
}

function buildHallImpulse(ctx: AudioContext): AudioBuffer {
  const seconds = 2.4;
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch += 1) {
    const data = buf.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < len; i += 1) {
      const p = i / len;
      // Stone hall: dense early field, darker as it decays.
      const smoothing = 0.18 + p * 0.7;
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
  sfx.connect(master);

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

  const noiseLen = Math.floor(ctx.sampleRate * 1.2);
  const noise = ctx.createBuffer(1, noiseLen, ctx.sampleRate);
  const nd = noise.getChannelData(0);
  for (let i = 0; i < noiseLen; i += 1) nd[i] = Math.random() * 2 - 1;

  mixer = { ctx, sfx, reverbSend, bgm, bgmIn, noise };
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
// Instruments. Each schedules at an absolute time and cleans itself up.

/**
 * Exponential ramps cannot reach zero, so this stands in for it. Envelopes are also set to it up front: a new
 * GainNode passes full volume until its first event, and a source starting a sample early would click.
 */
const SILENCE = 0.0001;

interface ToneOpts {
  type?: OscillatorType;
  freq: number;
  freqEnd?: number;
  glide?: number;
  at: number;
  attack?: number;
  decay: number;
  peak: number;
  detune?: number;
  lowpass?: number;
  lowpassEnd?: number;
  q?: number;
  wet?: number;
}

function tone(v: Voice, o: ToneOpts): void {
  const { ctx } = v;
  const osc = ctx.createOscillator();
  const env = ctx.createGain();
  osc.type = o.type ?? "sine";
  osc.frequency.setValueAtTime(o.freq, o.at);
  if (o.freqEnd) osc.frequency.exponentialRampToValueAtTime(o.freqEnd, o.at + (o.glide ?? o.decay));
  if (o.detune) osc.detune.setValueAtTime(o.detune, o.at);
  const attack = o.attack ?? 0.004;
  env.gain.value = SILENCE;
  env.gain.setValueAtTime(SILENCE, o.at);
  env.gain.linearRampToValueAtTime(o.peak, o.at + attack);
  env.gain.exponentialRampToValueAtTime(SILENCE, o.at + attack + o.decay);

  let head: AudioNode = osc;
  if (o.lowpass) {
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.Q.value = o.q ?? 0.7;
    lp.frequency.setValueAtTime(o.lowpass, o.at);
    if (o.lowpassEnd) lp.frequency.exponentialRampToValueAtTime(o.lowpassEnd, o.at + attack + o.decay);
    head.connect(lp);
    head = lp;
  }
  head.connect(env);
  env.connect(v.dry);
  if (o.wet) {
    const send = ctx.createGain();
    send.gain.value = o.wet;
    env.connect(send).connect(v.wet);
  }
  osc.start(o.at);
  osc.stop(o.at + attack + o.decay + 0.05);
}

interface NoiseOpts {
  at: number;
  dur: number;
  peak: number;
  filter: BiquadFilterType;
  freq: number;
  freqEnd?: number;
  q?: number;
  attack?: number;
  wet?: number;
}

function noise(v: Voice, o: NoiseOpts): void {
  const { ctx } = v;
  const src = ctx.createBufferSource();
  src.buffer = getMixer(ctx).noise;
  // The buffer is short and starts at a random offset, so a long sound would run off its end.
  src.loop = true;
  const f = ctx.createBiquadFilter();
  f.type = o.filter;
  f.Q.value = o.q ?? 1;
  f.frequency.setValueAtTime(o.freq, o.at);
  if (o.freqEnd) f.frequency.exponentialRampToValueAtTime(o.freqEnd, o.at + o.dur);
  const env = ctx.createGain();
  const attack = o.attack ?? 0.002;
  env.gain.value = SILENCE;
  env.gain.setValueAtTime(SILENCE, o.at);
  env.gain.linearRampToValueAtTime(o.peak, o.at + attack);
  env.gain.exponentialRampToValueAtTime(SILENCE, o.at + o.dur);
  src.connect(f).connect(env).connect(v.dry);
  if (o.wet) {
    const send = ctx.createGain();
    send.gain.value = o.wet;
    env.connect(send).connect(v.wet);
  }
  const offset = Math.random() * 0.6;
  src.start(o.at, offset);
  src.stop(o.at + o.dur + 0.05);
}

/** Harpsichord-like pluck: bright bite that darkens fast. */
function harpsichord(v: Voice, freq: number, at: number, peak: number, decay = 0.9, wet = 0.35): void {
  tone(v, { type: "sawtooth", freq, at, attack: 0.002, decay, peak, lowpass: Math.min(7000, freq * 9), lowpassEnd: Math.max(500, freq * 1.8), q: 1.2, wet });
  tone(v, { type: "square", freq: freq * 2, at, attack: 0.002, decay: decay * 0.45, peak: peak * 0.18, detune: 4, lowpass: freq * 7, lowpassEnd: freq * 2.5, wet });
}

/** Low pizzicato string. */
function pizz(v: Voice, freq: number, at: number, peak: number, wet = 0.3): void {
  tone(v, { type: "triangle", freq, at, attack: 0.003, decay: 0.42, peak, lowpass: freq * 5, lowpassEnd: freq * 1.4, wet });
  noise(v, { at, dur: 0.02, peak: peak * 0.35, filter: "bandpass", freq: freq * 6, q: 3 });
}

/** Bronze bell with inharmonic partials. */
function bell(v: Voice, freq: number, at: number, peak: number, decay = 2.4, wet = 0.6): void {
  const partials: [number, number, number][] = [[0.5, 0.35, 1.1], [1, 1, 1], [1.19, 0.4, 0.7], [1.5, 0.3, 0.6], [2, 0.45, 0.55], [2.74, 0.22, 0.35], [4.07, 0.1, 0.22]];
  for (const [ratio, amp, d] of partials) {
    tone(v, { freq: freq * ratio, at, attack: 0.003, decay: decay * d, peak: peak * amp, detune: rand(-3, 3), wet });
  }
}

/** Timpani: pitched membrane with a felt-mallet thump. */
function timpani(v: Voice, freq: number, at: number, peak: number, wet = 0.5): void {
  tone(v, { freq: freq * 1.25, freqEnd: freq, glide: 0.08, at, attack: 0.004, decay: 1.1, peak, wet });
  tone(v, { freq: freq * 1.5, at, attack: 0.004, decay: 0.5, peak: peak * 0.35, wet });
  noise(v, { at, dur: 0.12, peak: peak * 0.6, filter: "lowpass", freq: 900, freqEnd: 120, wet });
}

/** Brass swell: sawtooth stack whose filter opens like a breath. */
function brass(v: Voice, freqs: readonly number[], at: number, dur: number, peak: number, wet = 0.45): void {
  for (const freq of freqs) {
    for (const det of [-6, 6]) {
      const { ctx } = v;
      const osc = ctx.createOscillator();
      const lp = ctx.createBiquadFilter();
      const env = ctx.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(freq, at);
      osc.detune.setValueAtTime(det, at);
      lp.type = "lowpass";
      lp.Q.value = 0.9;
      lp.frequency.setValueAtTime(freq * 1.2, at);
      lp.frequency.linearRampToValueAtTime(freq * 5, at + 0.07);
      lp.frequency.exponentialRampToValueAtTime(freq * 2, at + dur);
      env.gain.setValueAtTime(SILENCE, at);
      env.gain.linearRampToValueAtTime(peak, at + 0.05);
      env.gain.setValueAtTime(peak * 0.8, at + Math.max(0.06, dur - 0.15));
      env.gain.exponentialRampToValueAtTime(SILENCE, at + dur + 0.25);
      osc.connect(lp).connect(env).connect(v.dry);
      const send = ctx.createGain();
      send.gain.value = wet;
      env.connect(send).connect(v.wet);
      osc.start(at);
      osc.stop(at + dur + 0.3);
    }
  }
}

/** Bowed low strings: slow-attack pad. */
function strings(v: Voice, freqs: readonly number[], at: number, dur: number, peak: number, wet = 0.6): void {
  for (const freq of freqs) {
    for (const det of [-9, 0, 9]) {
      tone(v, { type: "sawtooth", freq, at, attack: Math.min(0.35, dur * 0.3), decay: dur, peak: peak / 3, detune: det, lowpass: Math.min(1800, freq * 4), q: 0.5, wet });
    }
  }
}

/** Wooden knock: gavel, table tap, door. */
function wood(v: Voice, at: number, peak: number, pitch = 1, wet = 0.2): void {
  noise(v, { at, dur: 0.05, peak, filter: "bandpass", freq: 1100 * pitch, q: 5, wet });
  tone(v, { freq: 230 * pitch, freqEnd: 170 * pitch, at, attack: 0.002, decay: 0.09, peak: peak * 0.9, wet });
  tone(v, { freq: 610 * pitch, at, attack: 0.001, decay: 0.035, peak: peak * 0.4 });
}

/** Paper/card snap. */
function paper(v: Voice, at: number, peak: number, dur = 0.05): void {
  noise(v, { at, dur, peak, filter: "highpass", freq: rand(2200, 3000), q: 0.7 });
  noise(v, { at, dur: dur * 0.6, peak: peak * 0.6, filter: "bandpass", freq: rand(900, 1300), q: 2 });
}

/** The same voice, heard from one side of the table. */
function panned(v: Voice, pan: number): Voice {
  if (typeof v.ctx.createStereoPanner !== "function") return v;
  const panner = v.ctx.createStereoPanner();
  panner.pan.value = pan;
  panner.connect(v.dry);
  return { ...v, dry: panner };
}

/** Cloth/air movement. */
function swish(v: Voice, at: number, f0: number, f1: number, dur: number, peak: number, wet = 0.15): void {
  noise(v, { at, dur, peak, filter: "bandpass", freq: f0, freqEnd: f1, q: 1.6, attack: dur * 0.35, wet });
}

/** Sparse crackle of cooling embers. */
function embers(v: Voice, at: number, span: number, count: number, peak: number): void {
  for (let i = 0; i < count; i += 1) {
    const when = at + (span * (i + rand(0.1, 0.9))) / count;
    noise(v, { at: when, dur: rand(0.012, 0.03), peak: peak * rand(0.6, 1), filter: "bandpass", freq: rand(1800, 4600), q: rand(2, 4), wet: 0.2 });
  }
}

/** The magic circle under an action: `after` and `duration` are the ones its visual uses in fx3d.ts. */
interface Sigil {
  after: number;
  duration: number;
  /** Bronze note struck when the circle flares; tells the actions apart. */
  root: number;
}

/** Flame under a magic circle. The shares of the duration follow `spawnSigil`: draw, flare, let go. */
function sigilFire(v: Voice, { after, duration, root }: Sigil, level: number): void {
  const at = v.t + after;
  noise(v, { at, dur: duration * 0.75, peak: 0.05 * level, filter: "lowpass", freq: 160, freqEnd: 480, attack: duration * 0.45, wet: 0.2 });
  noise(v, { at: at + duration * 0.4, dur: duration * 0.5, peak: 0.075 * level, filter: "bandpass", freq: 700, freqEnd: 260, q: 0.8, attack: duration * 0.14, wet: 0.35 });
  bell(v, root, at + duration * 0.52, 0.016 * level, 0.9, 0.6);
  embers(v, at + duration * 0.62, duration * 0.38, 4, 0.04 * level);
}

// ---------------------------------------------------------------------------
// Coin sample

let coinBuffer: AudioBuffer | null = null;
let coinBufferPromise: Promise<AudioBuffer | null> | null = null;

function loadCoinBuffer(ctx: AudioContext): Promise<AudioBuffer | null> {
  if (coinBuffer) return Promise.resolve(coinBuffer);
  if (coinBufferPromise) return coinBufferPromise;
  // Fetched ahead of the first coin sound, so it must not compete with what the page needs now.
  coinBufferPromise = fetch(coinDropUrl, { priority: "low" })
    .then((response) => {
      if (!response.ok) throw new Error(`Coin drop audio request failed: ${response.status}`);
      return response.arrayBuffer();
    })
    .then((data) => ctx.decodeAudioData(data))
    .then((buffer) => {
      if (sharedCtx === ctx) coinBuffer = buffer;
      return buffer;
    })
    .catch(() => null);
  return coinBufferPromise;
}

function coins(v: Voice, at: number, count: number, peak: number, spacing = 0.1): void {
  const n = Math.max(1, Math.min(count, 4));
  void loadCoinBuffer(v.ctx).then((buffer) => {
    if (v.ctx.state === "closed") return;
    for (let i = 0; i < n; i += 1) {
      const when = Math.max(at + i * spacing * rand(0.85, 1.15), v.ctx.currentTime + 0.008);
      const p = peak * (i === 0 ? 1 : rand(0.7, 0.9));
      if (!buffer) {
        // Synth fallback: struck coin partials.
        for (const [ratio, amp] of [[1, 1], [1.51, 0.55], [2.16, 0.34]] as const) {
          tone(v, { freq: 2600 * ratio * rand(0.97, 1.03), at: when, attack: 0.002, decay: 0.25, peak: p * 0.35 * amp, wet: 0.2 });
        }
        continue;
      }
      const src = v.ctx.createBufferSource();
      const g = v.ctx.createGain();
      src.buffer = buffer;
      src.playbackRate.value = rand(0.92, 1.08);
      g.gain.value = p;
      src.connect(g).connect(v.dry);
      const send = v.ctx.createGain();
      send.gain.value = 0.18;
      g.connect(send).connect(v.wet);
      src.start(when);
    }
  });
}

// ---------------------------------------------------------------------------
// Notes (Hz)

const N = {
  D2: 73.42, F2: 87.31, G2: 98.0, A2: 110.0, Bb2: 116.54, C3: 130.81,
  D3: 146.83, Eb3: 155.56, E3: 164.81, F3: 174.61, G3: 196.0, Gs3: 207.65, A3: 220.0, Bb3: 233.08, C4: 261.63, Cs4: 277.18,
  D4: 293.66, Eb4: 311.13, E4: 329.63, F4: 349.23, Fs4: 369.99, G4: 392.0, A4: 440.0, Bb4: 466.16, C5: 523.25, Cs5: 554.37,
  D5: 587.33, E5: 659.25, F5: 698.46, G5: 783.99, A5: 880.0, D6: 1174.66,
} as const;

// ---------------------------------------------------------------------------
// Cue registry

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

const CUES: Record<CueKind, Cue> = {
  tap: {
    trim: 2.5,
    weight: "minor",
    render: (v) => wood(v, v.t, 0.05 * rand(0.85, 1.1), rand(1.6, 1.8), 0.05),
  },

  tapPrimary: {
    trim: 2,
    weight: "minor",
    render: (v) => {
      wood(v, v.t, 0.06, 1.35, 0.08);
      harpsichord(v, N.D5 * rand(0.997, 1.003), v.t + 0.012, 0.035, 0.35, 0.2);
    },
  },

  coin: {
    weight: "minor",
    render: (v) => coins(v, v.t, v.count, 0.2),
  },

  coinPay: {
    weight: "minor",
    render: (v) => {
      coins(v, v.t, v.count, 0.15, 0.08);
      // Purse set down on the table.
      noise(v, { at: v.t + 0.02, dur: 0.11, peak: 0.07, filter: "lowpass", freq: 600, freqEnd: 150 });
      tone(v, { freq: 140, freqEnd: 80, at: v.t + 0.02, decay: 0.12, peak: 0.07 });
    },
  },

  taxClaim: {
    weight: "major",
    sigil: { after: 0, duration: 1.21, root: N.D4 },
    render: (v) => {
      wood(v, v.t, 0.1, 0.85, 0.2);
      bell(v, N.D4, v.t + 0.03, 0.044, 0.8, 0.35);
      bell(v, N.A4, v.t + 0.12, 0.032, 0.65, 0.25);
    },
  },
  exchangeClaim: {
    weight: "major",
    sigil: { after: 0, duration: 1.21, root: N.A3 },
    render: (v) => {
      swish(v, v.t, 1250, 4200, 0.13, 0.065);
      swish(v, v.t + 0.11, 3800, 950, 0.15, 0.055);
      pizz(v, N.A3, v.t + 0.21, 0.06);
    },
  },
  embezzleClaim: {
    weight: "major",
    sigil: { after: 0.64, duration: 1.14, root: N.C4 },
    render: (v) => {
      // A hand in the court's purse: a muffled scoop, coins slipping away, two low notes that should not be heard.
      noise(v, { at: v.t, dur: 0.16, peak: 0.08, filter: "lowpass", freq: 700, freqEnd: 180, wet: 0.2 });
      coins(v, v.t + 0.05, 3, 0.09, 0.13);
      swish(v, v.t + 0.12, 700, 2000, 0.42, 0.05);
      pizz(v, N.Eb3, v.t + 0.3, 0.07);
      pizz(v, N.D3, v.t + 0.46, 0.08);
    },
  },

  stealCast: {
    weight: "major",
    sigil: { after: 0.16, duration: 1.21, root: N.F3 },
    render: (v) => {
      // Sly descending pizzicato with a cloak swish.
      swish(v, v.t, 600, 2600, 0.22, 0.09);
      [N.A3, N.F3, N.E3, N.D3].forEach((f, i) => pizz(v, f, v.t + 0.05 + i * 0.085, 0.09 - i * 0.01));
    },
  },

  steal: {
    weight: "major",
    render: (v) => {
      swish(v, v.t, 2800, 700, 0.17, 0.12);
      coins(v, v.t + 0.06, v.count, 0.18, 0.09);
      harpsichord(v, N.A4, v.t + 0.12, 0.03, 0.4);
      harpsichord(v, N.D5, v.t + 0.2, 0.03, 0.5);
    },
  },

  coup: {
    trim: 0.75,
    weight: "hero",
    render: (v) => {
      const hit = v.t + 0.32;
      // A burning blade swings in and lands on timpani and a low brass stab.
      noise(v, { at: v.t, dur: 0.52, peak: 0.2, filter: "bandpass", freq: 240, freqEnd: 2400, q: 1.1, attack: 0.3, wet: 0.25 });
      noise(v, { at: hit, dur: 0.8, peak: 0.14, filter: "lowpass", freq: 1500, freqEnd: 180, attack: 0.03, wet: 0.35 });
      embers(v, hit + 0.18, 0.7, 6, 0.06);
      tone(v, { freq: 145, freqEnd: 48, at: hit, decay: 0.27, peak: 0.12, wet: 0.08 });
      timpani(v, N.D2, hit, 0.32, 0.7);
      timpani(v, N.A2, hit + 0.004, 0.12, 0.5);
      brass(v, [N.D3, N.A3, N.D4], hit, 0.55, 0.05, 0.6);
      noise(v, { at: hit, dur: 0.9, peak: 0.07, filter: "highpass", freq: 3500, wet: 0.6 });
    },
  },

  assassinate: {
    trim: 2,
    weight: "major",
    render: (v) => {
      // Dagger drawn from its sheath over a low string tremor.
      noise(v, { at: v.t, dur: 0.38, peak: 0.07, filter: "bandpass", freq: 2400, freqEnd: 6200, q: 8, attack: 0.25, wet: 0.3 });
      tone(v, { freq: 3150, at: v.t + 0.36, attack: 0.002, decay: 0.5, peak: 0.022, wet: 0.5 });
      tone(v, { freq: 4720, at: v.t + 0.36, attack: 0.002, decay: 0.35, peak: 0.012, wet: 0.5 });
      strings(v, [N.D3, N.Eb3], v.t, 1.1, 0.06);
    },
  },

  assassinateHit: {
    weight: "hero",
    render: (v) => {
      const hit = v.t + 0.1;
      // Steel through the air, then the cut and its burst of embers.
      noise(v, { at: v.t, dur: 0.17, peak: 0.12, filter: "bandpass", freq: 2200, freqEnd: 6400, q: 2.5, attack: 0.09, wet: 0.3 });
      tone(v, { freq: 3150, at: hit, attack: 0.002, decay: 0.4, peak: 0.016, wet: 0.5 });
      embers(v, hit + 0.12, 0.6, 5, 0.05);
      noise(v, { at: hit, dur: 0.16, peak: 0.2, filter: "bandpass", freq: 3200, freqEnd: 500, q: 1.4, wet: 0.3 });
      tone(v, { freq: 110, freqEnd: 32, at: hit, decay: 0.48, peak: 0.32, wet: 0.3 });
      bell(v, N.D3, hit + 0.06, 0.05, 2.6, 0.8);
      strings(v, [N.D3, N.Eb3, N.A3], hit + 0.05, 1.4, 0.05);
    },
  },

  examine: {
    trim: 1.5,
    weight: "major",
    sigil: { after: 0.36, duration: 1.21, root: N.Bb3 },
    render: (v) => {
      // Quiet inquisitorial glance: glass chime over a hushed minor second.
      swish(v, v.t, 1200, 3400, 0.16, 0.06);
      harpsichord(v, N.A4, v.t + 0.03, 0.035, 0.45, 0.45);
      harpsichord(v, N.Bb4, v.t + 0.14, 0.032, 0.55, 0.5);
      bell(v, N.D5, v.t + 0.2, 0.022, 0.9, 0.6);
    },
  },

  convert: {
    trim: 1.6,
    weight: "minor",
    sigil: { after: 0, duration: 1.3, root: N.G3 },
    render: (v) => {
      // Banner turned: cloth sweep and a resonant fifth.
      swish(v, v.t, 900, 2200, 0.18, 0.06);
      strings(v, [N.D3, N.A3], v.t + 0.04, 0.55, 0.045);
      bell(v, N.A4, v.t + 0.06, 0.022, 0.85, 0.5);
    },
  },

  challenge: {
    weight: "hero",
    sigil: { after: 0.04, duration: 1.26, root: N.Eb3 },
    render: (v) => {
      timpani(v, N.D2, v.t, 0.16, 0.32);
      wood(v, v.t, 0.22, 0.75, 0.45);
      wood(v, v.t + 0.16, 0.26, 0.72, 0.45);
      strings(v, [N.D3, N.Eb3 * 2, N.A3], v.t + 0.16, 0.28, 0.055);
    },
  },

  proven: {
    weight: "hero",
    sigil: { after: 0, duration: 1.39, root: N.Fs4 },
    render: (v) => {
      bell(v, N.D4, v.t + 0.22, 0.035, 1.1, 0.35);
      harpsichord(v, N.A3, v.t, 0.06, 0.6);
      harpsichord(v, N.D4, v.t, 0.05, 1.1);
      harpsichord(v, N.Fs4, v.t + 0.11, 0.05, 1.1);
      harpsichord(v, N.A4, v.t + 0.22, 0.06, 1.3);
      brass(v, [N.D4, N.A4], v.t + 0.22, 0.4, 0.025);
    },
  },

  caught: {
    weight: "hero",
    render: (v) => {
      wood(v, v.t, 0.16, 1.2, 0.15);
      for (const offset of [0.015, 0.052, 0.09]) {
        noise(v, { at: v.t + offset, dur: 0.045, peak: 0.065, filter: "bandpass", freq: rand(1600, 3800), q: 2, wet: 0.18 });
      }
      harpsichord(v, N.A4, v.t, 0.05, 0.5);
      harpsichord(v, N.Eb4, v.t + 0.12, 0.05, 0.6);
      tone(v, { type: "triangle", freq: N.D3, freqEnd: N.D3 * 0.94, at: v.t + 0.24, attack: 0.01, decay: 0.7, peak: 0.08, lowpass: 700, wet: 0.5 });
      tone(v, { type: "triangle", freq: N.Gs3, freqEnd: N.Gs3 * 0.94, at: v.t + 0.24, attack: 0.01, decay: 0.7, peak: 0.06, lowpass: 900, wet: 0.5 });
    },
  },

  block: {
    trim: 1.8,
    weight: "major",
    sigil: { after: 0, duration: 1.3, root: N.D3 },
    render: (v) => {
      // Royal seal stamped down: heavy thud and a bronze ring.
      noise(v, { at: v.t, dur: 0.07, peak: 0.16, filter: "lowpass", freq: 1200, freqEnd: 200, wet: 0.3 });
      tone(v, { freq: 160, freqEnd: 70, at: v.t, decay: 0.2, peak: 0.2, wet: 0.3 });
      bell(v, N.A4, v.t + 0.015, 0.035, 1.2, 0.5);
    },
  },

  blockHeld: {
    weight: "major",
    render: (v) => {
      // The block stands: a heavy door shuts and the court settles on a plagal chord.
      noise(v, { at: v.t, dur: 0.12, peak: 0.12, filter: "lowpass", freq: 700, freqEnd: 120, wet: 0.5 });
      tone(v, { freq: 95, freqEnd: 52, at: v.t, decay: 0.3, peak: 0.22, wet: 0.5 });
      strings(v, [N.G3, N.Bb3, N.D4], v.t + 0.12, 0.45, 0.05);
      strings(v, [N.F3, N.A3, N.D4], v.t + 0.5, 0.9, 0.05);
    },
  },

  reveal: {
    trim: 3,
    weight: "minor",
    render: (v) => {
      paper(v, v.t, 0.09, 0.06);
      pizz(v, N.D3 * rand(0.99, 1.01), v.t + 0.015, 0.09, 0.4);
    },
  },

  eliminated: {
    weight: "hero",
    render: (v) => {
      // A single distant toll.
      bell(v, N.D3, v.t, 0.09, 3.4, 0.9);
      timpani(v, N.D2, v.t, 0.12, 0.8);
    },
  },

  win: {
    trim: 0.8,
    weight: "hero",
    sigil: { after: 0, duration: 1.6, root: N.D4 },
    render: (v) => {
      timpani(v, N.D2, v.t, 0.25, 0.6);
      timpani(v, N.A2, v.t + 0.18, 0.2, 0.6);
      const fanfare: [readonly number[], number, number][] = [
        [[N.A3, N.D4], 0.0, 0.18],
        [[N.A3, N.D4], 0.2, 0.12],
        [[N.D4, N.Fs4], 0.34, 0.12],
        [[N.Fs4, N.A4], 0.48, 0.22],
        [[N.D4, N.A4, N.D5], 0.74, 1.4],
      ];
      for (const [chord, off, dur] of fanfare) brass(v, chord, v.t + off, dur, 0.045, 0.55);
      timpani(v, N.D2, v.t + 0.74, 0.3, 0.7);
      bell(v, N.D5, v.t + 0.74, 0.05, 2.6, 0.7);
      coins(v, v.t + 0.9, 4, 0.16, 0.14);
    },
  },

  defeat: {
    weight: "hero",
    render: (v) => {
      strings(v, [N.D3, N.F3, N.A3], v.t, 2.2, 0.08);
      [N.A4, N.G4, N.F4, N.E4].forEach((f, i) => harpsichord(v, f, v.t + 0.1 + i * 0.32, 0.04, 0.9, 0.6));
      bell(v, N.D3, v.t + 1.35, 0.06, 3.2, 0.9);
    },
  },

  deal: {
    trim: 4.5,
    weight: "minor",
    render: (v) => {
      paper(v, v.t, 0.07, 0.04);
      swish(v, v.t + 0.01, 1800, 900, 0.12, 0.05);
    },
  },

  shuffle: {
    trim: 1.7,
    weight: "minor",
    render: (v) => {
      // Riffle: a run of tiny card snaps, accelerating, then a squared-up tap.
      let at = v.t;
      for (let i = 0; i < 14; i += 1) {
        paper(v, at, 0.035 * rand(0.7, 1.2), 0.018);
        at += 0.024 * (1 - i * 0.03) * rand(0.8, 1.2);
      }
      wood(v, at + 0.05, 0.05, 1.5, 0.05);
    },
  },

  // One beat of the opening shuffle each, fired as the cards reach it. `count` is the beat's step.
  "shuffle:orbit": {
    trim: 5,
    weight: "minor",
    render: (v) => {
      const from = v.count % 2 ? 0.6 : -0.6;
      swish(panned(v, from), v.t, 700, 2300, 0.26, 0.06);
      swish(panned(v, -from), v.t + 0.2, 2200, 800, 0.26, 0.05);
      for (let i = 0; i < 4; i += 1) paper(v, v.t + 0.05 + i * 0.09, 0.016, 0.02);
    },
  },

  "shuffle:vortex": {
    trim: 2.6,
    weight: "minor",
    render: (v) => {
      const top = 3000 * 0.72 ** v.count;
      swish(panned(v, 0.7 * Math.cos(v.count * 2.2) * (1 - v.count * 0.18)), v.t, top, top * 0.45, 0.46, 0.055 + v.count * 0.008, 0.3);
      noise(v, { at: v.t, dur: 0.5, peak: 0.03, filter: "lowpass", freq: top * 0.3, freqEnd: top * 0.12, attack: 0.15 });
    },
  },

  "shuffle:casino": {
    trim: 1.5,
    weight: "minor",
    render: (v) => {
      const side = panned(v, v.count % 2 ? 0.75 : -0.75);
      paper(side, v.t, 0.055, 0.02);
      paper(side, v.t + 0.045, 0.035, 0.016);
      wood(side, v.t, 0.012, v.count % 2 ? 2.3 : 2.1, 0.02);
    },
  },

  "shuffle:fan": {
    trim: 5,
    weight: "minor",
    render: (v) => {
      // Opens left to right with rising pitch, closes the other way.
      const place = v.count < FAN_OPEN_BEATS
        ? v.count / (FAN_OPEN_BEATS - 1)
        : 1 - (v.count - FAN_OPEN_BEATS) / (FAN_CLOSE_BEATS - 1);
      noise(panned(v, place * 1.4 - 0.7), { at: v.t, dur: 0.06, peak: 0.055, filter: "bandpass", freq: 1500 + place * 2600, freqEnd: 2100 + place * 3000, q: 2.2, attack: 0.012, wet: 0.08 });
    },
  },

  "shuffle:galaxy": {
    trim: 2.6,
    weight: "minor",
    render: (v) => {
      const notes = [N.D5, N.A5, N.E5, N.D6, N.F5, N.A5, N.D5, N.D6];
      bell(panned(v, v.count % 2 ? 0.55 : -0.55), notes[v.count % notes.length], v.t, 0.02, 0.9, 0.7);
    },
  },

  "shuffle:infinity": {
    trim: 5,
    weight: "minor",
    render: (v) => {
      const from = v.count % 2 ? 0.8 : -0.8;
      swish(panned(v, from), v.t, 2600, 1300, 0.13, 0.06);
      swish(panned(v, -from), v.t + 0.1, 1300, 2600, 0.13, 0.05);
    },
  },

  "shuffle:clash": {
    trim: 2.4,
    weight: "minor",
    render: (v) => {
      swish(panned(v, -0.8), v.t, 900, 3200, 0.24, 0.08);
      swish(panned(v, 0.8), v.t, 1100, 3600, 0.24, 0.08);
      wood(v, v.t + 0.2, 0.06, 1.1, 0.2);
      for (let i = 0; i < 6; i += 1) paper(v, v.t + 0.17 + i * 0.022, 0.03, 0.018);
    },
  },

  "shuffle:ritual": {
    trim: 2.2,
    weight: "minor",
    render: (v) => {
      if (v.count === 0) {
        strings(v, [N.D2, N.A2, N.D3], v.t, 1.9, 0.05, 0.7);
        return;
      }
      const notes = [N.D5, N.F5, N.A5, N.D6];
      const freq = notes[(v.count - 1) % notes.length];
      tone(panned(v, Math.sin(v.count * 2.4) * 0.6), { freq: freq * 2, at: v.t, attack: 0.006, decay: 0.4, peak: 0.014, wet: 0.9 });
      tone(v, { freq, at: v.t, attack: 0.01, decay: 0.5, peak: 0.012, wet: 0.8 });
    },
  },

  /** The deck squared up on the table. */
  shuffleSettle: {
    trim: 2,
    weight: "minor",
    render: (v) => {
      wood(v, v.t, 0.07, 1.4, 0.08);
      paper(v, v.t, 0.04, 0.03);
      wood(v, v.t + 0.11, 0.05, 1.6, 0.06);
    },
  },

  bell: {
    weight: "major",
    render: (v) => bell(v, N.D4, v.t + 0.03, 0.08, 3.2, 0.8),
  },

  turnPrompt: {
    trim: 2,
    weight: "major",
    render: (v) => {
      [N.D5, N.F5, N.A5].forEach((f, i) => harpsichord(v, f, v.t + i * 0.07, 0.05, i === 2 ? 0.9 : 0.4, 0.45));
      bell(v, N.D6, v.t + 0.14, 0.015, 1.2, 0.6);
    },
  },

  turnPass: {
    trim: 1.5,
    weight: "minor",
    render: (v) => {
      // Someone else takes the floor: a soft page turn and one low note.
      paper(v, v.t, 0.03, 0.05);
      pizz(v, N.A2 * rand(0.995, 1.005), v.t + 0.02, 0.05, 0.3);
    },
  },

  alertPrompt: {
    weight: "major",
    render: (v) => {
      for (const at of [v.t, v.t + 0.16]) {
        wood(v, at, 0.14, 1.15, 0.08);
        tone(v, { type: "triangle", freq: N.A4, freqEnd: N.E4, at, decay: 0.12, peak: 0.065, wet: 0.06 });
      }
    },
  },

  chatSend: {
    trim: 4,
    weight: "minor",
    render: (v) => {
      // Quill stroke.
      noise(v, { at: v.t, dur: 0.09, peak: 0.03, filter: "bandpass", freq: 4200, freqEnd: 6500, q: 3, attack: 0.03 });
      harpsichord(v, N.A5, v.t + 0.05, 0.02, 0.25, 0.2);
    },
  },

  chatReceive: {
    trim: 1.4,
    weight: "minor",
    render: (v) => {
      bell(v, N.A5, v.t, 0.018, 0.9, 0.4);
      bell(v, N.D6, v.t + 0.08, 0.016, 1.0, 0.4);
    },
  },

  fireTransition: {
    trim: 1.15,
    weight: "hero",
    render: (v) => {
      const { ctx, t } = v;
      const noiseBuf = getMixer(ctx).noise;

      // 1. Sub ignition punch (torch/bonfire flare on click)
      tone(v, { freq: 118, freqEnd: 34, glide: 0.22, at: t, attack: 0.012, decay: 0.42, peak: 0.34, lowpass: 190, wet: 0.32 });

      // 2. Looping roaring fire body (warm low rumble swelling behind the flame wall)
      const rumbleSrc = ctx.createBufferSource();
      rumbleSrc.buffer = noiseBuf;
      rumbleSrc.loop = true;
      const rumbleFilter = ctx.createBiquadFilter();
      rumbleFilter.type = "lowpass";
      rumbleFilter.Q.value = 0.8;
      rumbleFilter.frequency.setValueAtTime(160, t);
      rumbleFilter.frequency.exponentialRampToValueAtTime(520, t + 0.34);
      rumbleFilter.frequency.exponentialRampToValueAtTime(135, t + 0.96);
      const rumbleEnv = ctx.createGain();
      rumbleEnv.gain.setValueAtTime(SILENCE, t);
      rumbleEnv.gain.linearRampToValueAtTime(0.42, t + 0.14);
      rumbleEnv.gain.setValueAtTime(0.36, t + 0.46);
      rumbleEnv.gain.exponentialRampToValueAtTime(SILENCE, t + 1.02);
      rumbleSrc.connect(rumbleFilter).connect(rumbleEnv).connect(v.dry);
      const rumbleWet = ctx.createGain();
      rumbleWet.gain.value = 0.28;
      rumbleEnv.connect(rumbleWet).connect(v.wet);
      rumbleSrc.start(t, Math.random() * 0.5);
      rumbleSrc.stop(t + 1.08);

      // 3. Sweeping flame whoosh synced to the rising GLSL fire curtain (~0 -> 880ms)
      const whooshSrc = ctx.createBufferSource();
      whooshSrc.buffer = noiseBuf;
      whooshSrc.loop = true;
      const whooshFilter = ctx.createBiquadFilter();
      whooshFilter.type = "bandpass";
      whooshFilter.Q.value = 1.25;
      whooshFilter.frequency.setValueAtTime(220, t);
      whooshFilter.frequency.exponentialRampToValueAtTime(1750, t + 0.32);
      whooshFilter.frequency.exponentialRampToValueAtTime(320, t + 0.88);
      const whooshEnv = ctx.createGain();
      whooshEnv.gain.setValueAtTime(SILENCE, t);
      whooshEnv.gain.linearRampToValueAtTime(0.30, t + 0.20);
      whooshEnv.gain.exponentialRampToValueAtTime(SILENCE, t + 0.92);
      whooshSrc.connect(whooshFilter).connect(whooshEnv).connect(v.dry);
      const whooshWet = ctx.createGain();
      whooshWet.gain.value = 0.38;
      whooshEnv.connect(whooshWet).connect(v.wet);
      whooshSrc.start(t, Math.random() * 0.5);
      whooshSrc.stop(t + 0.98);

      // 4. Crisp staggered ember crackles as sparks fly toward the camera
      const crackleTimes = [0.05, 0.13, 0.21, 0.31, 0.39, 0.48, 0.57, 0.68, 0.78];
      for (const offset of crackleTimes) {
        noise(v, {
          at: t + offset + rand(-0.02, 0.02),
          dur: rand(0.012, 0.028),
          peak: rand(0.06, 0.13),
          filter: "bandpass",
          freq: rand(2600, 6200),
          q: rand(2.2, 4.5),
          wet: 0.15,
        });
      }
    },
  },
};

// ---------------------------------------------------------------------------
// Arbitration: one state diff can fire several cues in the same task. They are
// batched, played hero-first, same-kind repeats are merged, and minor cues that
// land with a hero cue are pushed back in the mix.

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
const shuffleVoices = new Set<GainNode>();

/** Fades out whatever the opening shuffle is still ringing, for when it is skipped or closed. */
export function stopShuffleSounds(): void {
  for (const gain of shuffleVoices) gain.gain.setTargetAtTime(0, gain.context.currentTime, SHUFFLE_FADE_SECONDS);
  shuffleVoices.clear();
}

function renderCue(ctx: AudioContext, kind: CueKind, count: number): void {
  try {
    const now = ctx.currentTime;
    const wallMs = performance.now();
    const last = lastPlayedMs.get(kind);
    if (last !== undefined && wallMs - last < 45) return;
    lastPlayedMs.set(kind, wallMs);

    const cue = CUES[kind];
    const m = getMixer(ctx);
    // Test seam: end-to-end runs install this array to observe which cues rendered.
    (globalThis as { __COURT_AUDIO_LOG__?: CueKind[] }).__COURT_AUDIO_LOG__?.push(kind);
    const level = (cue.trim ?? 1) * (cue.weight === "minor" && wallMs < heroUntilMs ? 0.5 : 1);
    const voiceGain = ctx.createGain();
    voiceGain.gain.value = level;
    voiceGain.connect(m.sfx);
    const wetGain = ctx.createGain();
    wetGain.gain.value = level;
    wetGain.connect(m.reverbSend);

    if (kind.startsWith("shuffle:")) {
      for (const gain of [voiceGain, wetGain]) shuffleVoices.add(gain);
    }

    if (cue.weight === "hero") {
      heroUntilMs = wallMs + 600;
      duckBgmFor(m, now, kind === "win" || kind === "defeat" ? 3.6 : 1.4);
    }

    const voice: Voice = { ctx, t: now + 0.005, dry: voiceGain, wet: wetGain, count };
    cue.render(voice);
    // The flame is equally loud under every cue, so it undoes the cue's own trim.
    if (cue.sigil) sigilFire(voice, cue.sigil, 1 / (cue.trim ?? 1));
    window.setTimeout(() => {
      try { voiceGain.disconnect(); wetGain.disconnect(); } catch {}
      shuffleVoices.delete(voiceGain);
      shuffleVoices.delete(wetGain);
    }, CUE_LIFETIME_MS);
  } catch {
    /* Audio is optional. */
  }
}

let ambientDuckTimer = 0;

function duckBgmFor(m: Mixer, now: number, seconds: number): void {
  if (!bgmEnabled) return;
  const level = bgmLevel();
  m.bgm.gain.cancelScheduledValues(now);
  m.bgm.gain.setTargetAtTime(level * 0.35, now, 0.04);
  m.bgm.gain.setTargetAtTime(level, now + seconds, 0.4);
  if (bgmTheme !== "space" || !bgmTrack || bgmTrackFailed || bgmTrack.paused) return;
  const ambientLevel = ambientLevelForMood();
  fadeAmbientTrack(ambientLevel * 0.35, 60);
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
    const clock = new Clock(ctx, intense ? 0.78 : 0.94, (_, when) => {
      if (typeof document !== "undefined" && document.hidden) return;
      const v: Voice = { ctx, t: when, dry: m.sfx, wet: m.reverbSend, count: 1 };
      const peak = intense ? 0.5 : 0.38;
      tone(v, { freq: 70, freqEnd: 32, at: when, attack: 0.015, decay: 0.16, peak, lowpass: 140 });
      tone(v, { type: "triangle", freq: 105, freqEnd: 45, at: when, attack: 0.012, decay: 0.12, peak: peak * 0.25, lowpass: 200 });
      const dub = when + (intense ? 0.19 : 0.22);
      tone(v, { freq: 84, freqEnd: 36, at: dub, attack: 0.015, decay: 0.14, peak: peak * 0.75, lowpass: 140 });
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

// Court theme: a slow D-minor galliard. Harpsichord arpeggios, pizzicato bass,
// a bowed pad per bar, and a recorder line. 8 bars of 8 eighth notes.
const COURT_STEP = 0.4;
const COURT_BARS: readonly { bass: number; arp: readonly [number, number, number, number] }[] = [
  { bass: N.D2, arp: [N.D3, N.F3, N.A3, N.D4] },
  { bass: N.G2, arp: [N.G3, N.Bb3, N.D4, N.G4] },
  { bass: N.A2, arp: [N.A3, N.Cs4, N.E4, N.G4] },
  { bass: N.D2, arp: [N.D3, N.F3, N.A3, N.D4] },
  { bass: N.F2, arp: [N.F3, N.A3, N.C4, N.F4] },
  { bass: N.C3, arp: [N.G3, N.C4, N.E4, N.G4] },
  { bass: N.Bb2, arp: [N.Bb3, N.D4, N.F4, N.Bb4] },
  { bass: N.A2, arp: [N.A3, N.Cs4, N.E4, N.A4] },
];
const COURT_ARP_ORDER = [0, 2, 1, 3, 2, 1, 2, 3] as const;
const COURT_MELODY: Readonly<Record<number, readonly [number, number]>> = {
  0: [N.A4, 3], 4: [N.D5, 2], 6: [N.C5, 1],
  8: [N.Bb4, 3], 12: [N.A4, 2], 14: [N.G4, 2],
  16: [N.A4, 2], 18: [N.Cs5, 2], 20: [N.E5, 3],
  24: [N.D5, 6],
  32: [N.C5, 2], 34: [N.A4, 2], 36: [N.F4, 3],
  40: [N.G4, 2], 42: [N.C5, 2], 44: [N.E5, 3],
  48: [N.D5, 2], 50: [N.F5, 2], 52: [N.D5, 2], 54: [N.Bb4, 2],
  56: [N.Cs5, 3], 60: [N.A4, 4],
};

function recorder(v: Voice, freq: number, at: number, dur: number): void {
  const { ctx } = v;
  const osc = ctx.createOscillator();
  const lfo = ctx.createOscillator();
  const lfoGain = ctx.createGain();
  const env = ctx.createGain();
  osc.type = "sine";
  osc.frequency.setValueAtTime(freq * 0.99, at);
  osc.frequency.linearRampToValueAtTime(freq, at + 0.05);
  lfo.frequency.value = 5.2;
  lfoGain.gain.setValueAtTime(0, at);
  lfoGain.gain.linearRampToValueAtTime(freq * 0.004, at + dur * 0.5);
  lfo.connect(lfoGain).connect(osc.frequency);
  env.gain.setValueAtTime(SILENCE, at);
  env.gain.linearRampToValueAtTime(0.09, at + 0.07);
  env.gain.setValueAtTime(0.08, at + dur * 0.7);
  env.gain.exponentialRampToValueAtTime(SILENCE, at + dur);
  osc.connect(env).connect(v.dry);
  noise(v, { at, dur: 0.06, peak: 0.008, filter: "bandpass", freq: freq * 3, q: 4 });
  for (const n of [osc, lfo]) { n.start(at); n.stop(at + dur + 0.05); }
}

let courtClock: Clock | null = null;
let courtCtx: AudioContext | null = null;

function startCourtBgm(ctx: AudioContext): void {
  const m = getMixer(ctx);
  m.bgm.gain.cancelScheduledValues(ctx.currentTime);
  m.bgm.gain.setTargetAtTime(bgmLevel(), ctx.currentTime, 0.3);
  if (courtClock && courtCtx === ctx) return;
  courtClock?.stop();
  courtCtx = ctx;
  courtClock = new Clock(ctx, COURT_STEP, (n, when) => {
    if (!bgmEnabled || bgmTheme !== "court") return;
    const step = n % 64;
    const bar = COURT_BARS[Math.floor(step / 8)];
    const beat = step % 8;
    const v: Voice = { ctx, t: when, dry: m.bgmIn, wet: m.bgmIn, count: 1 };
    if (scoreMood === "challenge") return;
    if (scoreMood !== "calm" && beat % 4 === 0) {
      timpani(v, bar.bass / 2, when, 0.105, 0);
      if (scoreMood === "duel") pizz(v, bar.bass, when + COURT_STEP * 0.75, 0.085, 0);
    }
    const accent = beat === 0 ? 1 : beat === 4 ? 0.85 : 0.65;
    harpsichord(v, bar.arp[COURT_ARP_ORDER[beat]], when, 0.07 * accent * rand(0.9, 1.05), 1.0, 0);
    if (beat === 0 || beat === 4) pizz(v, bar.bass, when, 0.16, 0);
    if (beat === 0) strings(v, bar.arp.slice(0, 3), when, COURT_STEP * 8, 0.035, 0);
    // The melody rests every other pass so the loop breathes.
    const mel = COURT_MELODY[step];
    if (scoreMood === "calm" && mel && Math.floor(n / 64) % 2 === 0) recorder(v, mel[0], when, mel[1] * COURT_STEP);
  });
  courtClock.start();
}

function stopCourtBgm(): void {
  courtClock?.stop();
  courtClock = null;
  courtCtx = null;
}

// Fallback for the space theme when its track cannot load: a low drone with sparse harp.
let droneNodes: { stop: () => void } | null = null;

function startDrone(ctx: AudioContext): void {
  const m = getMixer(ctx);
  m.bgm.gain.cancelScheduledValues(ctx.currentTime);
  m.bgm.gain.setTargetAtTime(bgmLevel(), ctx.currentTime, 0.4);
  if (droneNodes) return;
  const filter = ctx.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = 280;
  filter.Q.value = 1.4;
  filter.connect(m.bgmIn);
  const lfo = ctx.createOscillator();
  const lfoGain = ctx.createGain();
  lfo.frequency.value = 0.09;
  lfoGain.gain.value = 110;
  lfo.connect(lfoGain).connect(filter.frequency);
  lfo.start();
  const oscs = ([[N.D2, "sine", 0.45], [N.A2, "triangle", 0.24], [N.D3, "sine", 0.16], [N.F3, "sine", 0.09]] as const).map(([freq, type, vol]) => {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    g.gain.value = vol;
    osc.connect(g).connect(filter);
    osc.start();
    return osc;
  });
  const scale = [N.D4, N.F4, N.A4, N.C5, N.D5, N.E5];
  const harp = new Clock(ctx, 3.1, (n, when) => {
    if (!bgmEnabled) return;
    tone({ ctx, t: when, dry: m.bgmIn, wet: m.bgmIn, count: 1 }, { type: "triangle", freq: scale[(n * 2 + (n % 3)) % scale.length], at: when, attack: 0.03, decay: 2.4, peak: 0.16 });
  });
  harp.start();
  droneNodes = {
    stop: () => {
      harp.stop();
      window.setTimeout(() => {
        for (const o of [...oscs, lfo]) { try { o.stop(); } catch {} }
        try { filter.disconnect(); } catch {}
      }, 500);
    },
  };
}

function stopDrone(): void {
  droneNodes?.stop();
  droneNodes = null;
}

// Space theme: streamed ambient track, levelled by element volume.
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
    withRunningContext((ctx) => { if (bgmEnabled && bgmTheme === "space") startDrone(ctx); });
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
  stopDrone();
  fadeOutBgmBus();
  stopAmbientTrack(fadeMs);
}

function startActiveBgm(): void {
  if (bgmTheme === "court") {
    stopAmbientTrack();
    stopDrone();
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
  void loadCoinBuffer(ctx);
  const resumeBgm = () => {
    if (!bgmEnabled || bgmPausedByVisibility) return;
    if (bgmTheme === "court" && !courtClock) startCourtBgm(ctx);
    else if (bgmTheme === "space" && (bgmTrackFailed ? !droneNodes : bgmTrack?.paused !== false)) startAmbientTrack();
  };
  if (ctx.state === "suspended") void ctx.resume().then(resumeBgm).catch(() => {});
  else resumeBgm();
}
