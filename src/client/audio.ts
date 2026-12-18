export type CueKind =
  | "tap"
  | "coin"
  | "coinPay"
  | "steal"
  | "stealCast"
  | "coup"
  | "assassinate"
  | "attack"
  | "block"
  | "challenge"
  | "turnPrompt"
  | "alertPrompt"
  | "reveal"
  | "win"
  | "shuffle"
  | "deal"
  | "bell";

let sharedCtx: AudioContext | null = null;
let noiseBuf: AudioBuffer | null = null;

function getAudioContext(): AudioContext | null {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!sharedCtx || sharedCtx.state === "closed") {
      sharedCtx = new AudioCtx();
      noiseBuf = null;
    }
    return sharedCtx;
  } catch {
    return null;
  }
}

export function unlockAudio(): void {
  const ctx = getAudioContext();
  if (ctx && ctx.state === "suspended") {
    void ctx.resume().catch(() => {});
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

    if (kind === "bell") {
      const master = context.createGain();
      master.connect(context.destination);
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

    // Coin pickup (Income / Foreign Aid / Tax): staggered bright metallic gold clinks
    if (kind === "coin") {
      const n = Math.max(1, Math.min(count, 4));
      const pitches = [2280, 2560, 2860, 3140];
      for (let i = 0; i < n; i += 1) {
        const t = now + i * 0.072;
        scheduleCoinClink(context, context.destination, t, pitches[i % pitches.length], 0.075, 0.3);
      }
      return;
    }

    // Coin payment (Assassinate 3 / Coup 7): heavier metallic drop into treasury
    if (kind === "coinPay") {
      const n = Math.max(1, Math.min(count, 3));
      for (let i = 0; i < n; i += 1) {
        const t = now + i * 0.065;
        scheduleCoinClink(context, context.destination, t, 1780 - i * 110, 0.055, 0.2);
      }
      const thud = context.createOscillator();
      const thudEnv = context.createGain();
      thud.type = "triangle";
      thud.frequency.setValueAtTime(165, now);
      thud.frequency.exponentialRampToValueAtTime(78, now + 0.11);
      thudEnv.gain.setValueAtTime(0.06, now);
      thudEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);
      thud.connect(thudEnv).connect(context.destination);
      thud.start(now);
      thud.stop(now + 0.14);
      return;
    }

    // Steal cast (Captain declares Steal): punchy azure whip-snatch whoosh + hook clink
    if (kind === "stealCast") {
      scheduleSwoosh(context, context.destination, now, 520, 3400, 0.22, 0.16);
      const osc = context.createOscillator();
      const env = context.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(520, now + 0.02);
      osc.frequency.exponentialRampToValueAtTime(1560, now + 0.17);
      env.gain.setValueAtTime(0.0001, now + 0.02);
      env.gain.linearRampToValueAtTime(0.09, now + 0.055);
      env.gain.exponentialRampToValueAtTime(0.0001, now + 0.23);
      osc.connect(env).connect(context.destination);
      osc.start(now + 0.02);
      osc.stop(now + 0.25);
      scheduleCoinClink(context, context.destination, now + 0.16, 2950, 0.075, 0.2);
      return;
    }

    // Coin steal transfer: rapid snatch swoosh + sharp double coin jingle + sly rising chime
    if (kind === "steal") {
      const n = Math.max(1, Math.min(count, 3));
      scheduleSwoosh(context, context.destination, now, 2800, 680, 0.17, 0.14);
      for (let i = 0; i < n; i += 1) {
        const t = now + 0.055 + i * 0.068;
        scheduleCoinClink(context, context.destination, t, 2680 + i * 320, 0.11, 0.36);
      }
      const chime = context.createOscillator();
      const chimeEnv = context.createGain();
      chime.type = "sine";
      chime.frequency.setValueAtTime(784, now + 0.05);
      chime.frequency.setValueAtTime(1174.66, now + 0.12);
      chimeEnv.gain.setValueAtTime(0.0001, now + 0.05);
      chimeEnv.gain.linearRampToValueAtTime(0.065, now + 0.07);
      chimeEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.3);
      chime.connect(chimeEnv).connect(context.destination);
      chime.start(now + 0.05);
      chime.stop(now + 0.32);
      return;
    }

    // Coup (รัฐประหาร): rising royal lance charge -> heavy sub-bass boom + metallic shatter
    if (kind === "coup") {
      scheduleSwoosh(context, context.destination, now, 280, 1800, 0.28, 0.14);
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
      boom.connect(boomEnv).connect(context.destination);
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
        osc.connect(lp).connect(env).connect(context.destination);
        osc.start(impact);
        osc.stop(impact + 0.4);
      }
      // Crisp crash burst
      scheduleSwoosh(context, context.destination, impact, 3600, 520, 0.26, 0.16);
      return;
    }

    // Assassinate (ลอบสังหาร): razor-sharp twin steel crescent slashes + cold ring
    if (kind === "assassinate") {
      for (const [delay, f0, f1, ringFreq] of [
        [0.0, 1600, 5400, 3150],
        [0.12, 2200, 6200, 3820],
      ] as const) {
        const t = now + delay;
        scheduleSwoosh(context, context.destination, t, f0, f1, 0.14, 0.17);
        // Cold metallic blade ring
        const blade = context.createOscillator();
        const bEnv = context.createGain();
        blade.type = "sine";
        blade.frequency.setValueAtTime(ringFreq, t + 0.02);
        blade.frequency.exponentialRampToValueAtTime(ringFreq * 0.88, t + 0.24);
        bEnv.gain.setValueAtTime(0.0001, t + 0.02);
        bEnv.gain.linearRampToValueAtTime(0.07, t + 0.032);
        bEnv.gain.exponentialRampToValueAtTime(0.0001, t + 0.26);
        blade.connect(bEnv).connect(context.destination);
        blade.start(t + 0.02);
        blade.stop(t + 0.28);
      }
      // Low lethal thump on second slash
      const thump = context.createOscillator();
      const thumpEnv = context.createGain();
      thump.type = "triangle";
      thump.frequency.setValueAtTime(135, now + 0.12);
      thump.frequency.exponentialRampToValueAtTime(48, now + 0.28);
      thumpEnv.gain.setValueAtTime(0.12, now + 0.12);
      thumpEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.3);
      thump.connect(thumpEnv).connect(context.destination);
      thump.start(now + 0.12);
      thump.stop(now + 0.32);
      return;
    }

    // Challenge (ท้าทาย): electric snap + tense judgment chord
    if (kind === "challenge") {
      scheduleSwoosh(context, context.destination, now, 4400, 1100, 0.18, 0.13);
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
        osc.connect(lp).connect(env).connect(context.destination);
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
        osc.connect(env).connect(context.destination);
        osc.start(now);
        osc.stop(now + dur + 0.02);
      }
      return;
    }

    // Victory fanfare: regal 4-note brass/bell arpeggio + warm chord swell + celebratory gold coin cascade
    if (kind === "win") {
      const master = context.createGain();
      master.gain.setValueAtTime(1.0, now);
      master.connect(context.destination);

      // Rising royal arpeggio: C5 -> E5 -> G5 -> C6
      const fanfare: [number, number, number][] = [
        [523.25, 0.0, 0.4],
        [659.25, 0.11, 0.42],
        [783.99, 0.22, 0.46],
        [1046.5, 0.34, 1.45],
      ];
      for (const [freq, offset, dur] of fanfare) {
        const t = now + offset;
        for (const [mult, type, vol] of [[1, "triangle", 0.15], [2, "sine", 0.065]] as const) {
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

      // Warm royal C-major chord shimmer underneath the final C6
      for (const chordFreq of [261.63, 392.0, 523.25, 659.25]) {
        const osc = context.createOscillator();
        const env = context.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(chordFreq, now + 0.34);
        env.gain.setValueAtTime(0.0001, now + 0.34);
        env.gain.linearRampToValueAtTime(0.065, now + 0.44);
        env.gain.exponentialRampToValueAtTime(0.0001, now + 1.95);
        osc.connect(env).connect(master);
        osc.start(now + 0.34);
        osc.stop(now + 2.0);
      }

      // Celebratory gold coin cascade
      for (let i = 0; i < 4; i += 1) {
        scheduleCoinClink(context, master, now + 0.42 + i * 0.085, 2400 + i * 260, 0.1, 0.36);
      }
      return;
    }

    // Turn prompt (ถึงตาคุณเลือกท่า / สลับไพ่): warm 2-note royal chime
    if (kind === "turnPrompt") {
      for (const [freq, offset, dur] of [[783.99, 0, 0.24], [987.77, 0.09, 0.34]] as const) {
        const t = now + offset;
        const osc = context.createOscillator();
        const over = context.createOscillator();
        const env = context.createGain();
        const overEnv = context.createGain();
        osc.type = "triangle";
        over.type = "sine";
        osc.frequency.setValueAtTime(freq, t);
        over.frequency.setValueAtTime(freq * 2, t);
        env.gain.setValueAtTime(0.0001, t);
        env.gain.linearRampToValueAtTime(0.11, t + 0.012);
        env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        overEnv.gain.setValueAtTime(0.0001, t);
        overEnv.gain.linearRampToValueAtTime(0.04, t + 0.012);
        overEnv.gain.exponentialRampToValueAtTime(0.0001, t + dur * 0.75);
        osc.connect(env).connect(context.destination);
        over.connect(overEnv).connect(context.destination);
        osc.start(t);
        over.start(t);
        osc.stop(t + dur + 0.03);
        over.stop(t + dur + 0.03);
      }
      return;
    }

    // Alert prompt (ถึงคิวคุณตอบกลับ: ท้าทาย / บล็อก / พิสูจน์ / เสียไพ่): crisp urgent double-chime
    if (kind === "alertPrompt") {
      for (const [freq, offset, dur] of [[659.25, 0, 0.16], [880.0, 0.1, 0.32]] as const) {
        const t = now + offset;
        const osc = context.createOscillator();
        const env = context.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(freq, t);
        env.gain.setValueAtTime(0.0001, t);
        env.gain.linearRampToValueAtTime(0.125, t + 0.01);
        env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        osc.connect(env).connect(context.destination);
        osc.start(t);
        osc.stop(t + dur + 0.03);
      }
      return;
    }

    // Shuffle / Ambassador draw: crisp double paper-card flick
    if (kind === "shuffle" || kind === "deal") {
      scheduleSwoosh(context, context.destination, now, 1200, 3200, 0.08, 0.1);
      scheduleSwoosh(context, context.destination, now + 0.085, 1400, 3600, 0.09, 0.11);
      return;
    }

    const oscillator = context.createOscillator();
    const gain = context.createGain();
    const notes: Record<Exclude<CueKind, "bell" | "coin" | "coinPay" | "steal" | "stealCast" | "coup" | "assassinate" | "challenge" | "block" | "win" | "shuffle" | "deal" | "turnPrompt" | "alertPrompt">, number> = {
      tap: 420,
      attack: 165,
      reveal: 560,
    };
    oscillator.type = kind === "attack" ? "sawtooth" : "triangle";
    oscillator.frequency.setValueAtTime(notes[kind], now);
    if (kind === "attack") oscillator.frequency.exponentialRampToValueAtTime(68, now + 0.2);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(kind === "attack" ? 0.05 : 0.035, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + (kind === "attack" ? 0.24 : 0.16));
    oscillator.connect(gain).connect(context.destination);
    oscillator.start(now);
    oscillator.stop(now + 0.38);
  } catch {
    /* Audio is optional. */
  }
}
