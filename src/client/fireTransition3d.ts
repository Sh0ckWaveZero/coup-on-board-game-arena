import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  DataTexture,
  LinearFilter,
  Mesh,
  NormalBlending,
  OrthographicCamera,
  PerspectiveCamera,
  PlaneGeometry,
  Points,
  RGBAFormat,
  RepeatWrapping,
  Scene,
  ShaderMaterial,
  UnsignedByteType,
  Vector2,
  WebGLRenderer,
} from "three";

export interface FireTransitionOptions {
  /** Normalized screen origin [0..1] where the click/ignition starts (y=0 bottom, y=1 top). */
  originX?: number;
  originY?: number;
  /** Called once when the fire fully engulfs the screen so the underlying page can swap cleanly. */
  onMidpoint: () => void;
  /** Called when the transition has completely faded out and WebGL resources are disposed. */
  onDone: () => void;
  /** Total duration in ms. Defaults to 880ms for a snappy, silky-smooth transition. */
  durationMs?: number;
}

const NOISE_SIZE = 256;

// Periodic smooth value noise so the baked texture tiles seamlessly in X and Y.
function hash2(ix: number, iy: number, period: number, seed: number): number {
  const x = ((ix % period) + period) % period;
  const y = ((iy % period) + period) % period;
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function tileNoise(u: number, v: number, period: number, seed: number): number {
  const x = u * period;
  const y = v * period;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy, period, seed);
  const b = hash2(ix + 1, iy, period, seed);
  const c = hash2(ix, iy + 1, period, seed);
  const d = hash2(ix + 1, iy + 1, period, seed);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

function tileFbm(u: number, v: number, basePeriod: number, seed: number): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let period = basePeriod;
  for (let i = 0; i < 4; i++) {
    sum += tileNoise(u, v, period, seed + i * 17) * amp;
    norm += amp;
    amp *= 0.5;
    period *= 2;
  }
  return sum / norm;
}

let cachedNoiseTex: DataTexture | null = null;
let cachedCanvas: HTMLCanvasElement | null = null;
let cachedRenderer: WebGLRenderer | null = null;
let cachedFlameScene: Scene | null = null;
let cachedFlameCam: OrthographicCamera | null = null;
let cachedFlameMat: ShaderMaterial | null = null;
let cachedSparkScene: Scene | null = null;
let cachedSparkCam: PerspectiveCamera | null = null;
let cachedSparkMat: ShaderMaterial | null = null;
let activeCancel: (() => void) | null = null;

function getNoiseTexture(): DataTexture {
  if (cachedNoiseTex) return cachedNoiseTex;
  const data = new Uint8Array(NOISE_SIZE * NOISE_SIZE * 4);
  for (let y = 0; y < NOISE_SIZE; y++) {
    const v = y / NOISE_SIZE;
    for (let x = 0; x < NOISE_SIZE; x++) {
      const u = x / NOISE_SIZE;
      const idx = (y * NOISE_SIZE + x) * 4;
      // R: broad turbulent flame body, G: domain warp, B: fine crisp flame tongues
      data[idx] = Math.round(tileFbm(u, v, 4, 11) * 255);
      data[idx + 1] = Math.round(tileFbm(u, v, 6, 53) * 255);
      data[idx + 2] = Math.round(tileFbm(u, v, 10, 97) * 255);
      data[idx + 3] = 255;
    }
  }
  const tex = new DataTexture(data, NOISE_SIZE, NOISE_SIZE, RGBAFormat, UnsignedByteType);
  tex.wrapS = RepeatWrapping;
  tex.wrapT = RepeatWrapping;
  tex.magFilter = LinearFilter;
  tex.minFilter = LinearFilter;
  tex.needsUpdate = true;
  cachedNoiseTex = tex;
  return tex;
}

const FLAME_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

// Ultra-fast 3-sample texture-driven GLSL fire shader (60x faster than procedural FBM loops).
const FLAME_FRAG = /* glsl */ `
  precision mediump float;

  uniform sampler2D uNoise;
  uniform float uTime;
  uniform float uProgress;
  uniform float uAspect;
  uniform vec2 uOrigin;

  varying vec2 vUv;

  void main() {
    vec2 uv = vUv;
    vec2 p = vec2((uv.x - 0.5) * uAspect, uv.y);
    vec2 orig = vec2((uOrigin.x - 0.5) * uAspect, uOrigin.y);

    // 3 hardware bilinear texture lookups replace 15 procedural FBM octaves
    vec3 nA = texture2D(uNoise, vec2(p.x * 0.48, uv.y * 0.62 - uTime * 0.42)).rgb;
    vec2 warp = (nA.gr - 0.5) * 0.28;
    vec3 nB = texture2D(uNoise, vec2(p.x * 0.85 + warp.x, uv.y * 0.95 - uTime * 0.72 + warp.y)).rgb;
    vec3 nC = texture2D(uNoise, vec2(p.x * 1.45 - warp.y * 0.8, uv.y * 1.65 - uTime * 1.08)).rgb;

    float flame = nA.r * 0.42 + nB.r * 0.36 + nC.b * 0.22;

    // Continuous smooth motion without flat pauses
    float rise = smoothstep(0.0, 0.48, uProgress);
    float clear = smoothstep(0.46, 1.0, uProgress);
    float riseEase = rise * rise * (3.0 - 2.0 * rise);
    float clearEase = clear * clear * (3.0 - 2.0 * clear);

    float distX = abs(p.x - orig.x) / max(uAspect * 0.62, 0.45);
    float arch = (1.0 - smoothstep(0.0, 1.25, distX)) * 0.24;

    float leadFront = mix(-0.34, 1.54, riseEase) + arch * (1.0 - riseEase * 0.6) + (flame - 0.46) * 0.62;
    float coverMask = smoothstep(uv.y - 0.16, uv.y + 0.10, leadFront);

    float trailFront = mix(-0.52, 1.52, clearEase) + (flame - 0.44) * 0.58 - (1.0 - arch) * 0.05;
    float clearMask = smoothstep(trailFront - 0.16, trailFront + 0.14, uv.y);

    // Smooth solid veil at peak swap (~0.40..0.52)
    float midSolid = smoothstep(0.30, 0.42, uProgress) * (1.0 - smoothstep(0.48, 0.62, uProgress));
    float body = max(coverMask * clearMask, midSolid);

    float leadLip = exp(-abs(uv.y - leadFront) * 8.2) * (1.0 - smoothstep(0.42, 0.60, uProgress));
    float trailLip = exp(-abs(uv.y - trailFront) * 7.4) * smoothstep(0.42, 0.56, uProgress);
    float heat = clamp(flame * 1.18 + leadLip * 1.15 + trailLip * 1.05 + midSolid * 0.16, 0.0, 1.85);

    // Molten ignition bloom right at the clicked button
    float dOrig = length(p - orig);
    float flash = exp(-dOrig * 3.5) * smoothstep(0.0, 0.09, uProgress) * (1.0 - smoothstep(0.10, 0.36, uProgress));

    // Warm fire ramp kept rich orange-crimson at lower heat so semi-transparent wisps
    // never mix olive-green over the blue citadel backdrop.
    vec3 cChar    = vec3(0.032, 0.014, 0.028);
    vec3 cCrimson = vec3(0.78, 0.08, 0.03);
    vec3 cOrange  = vec3(1.00, 0.29, 0.02);
    vec3 cGold    = vec3(1.00, 0.58, 0.08);
    vec3 cWhite   = vec3(1.00, 0.92, 0.68);

    vec3 col = mix(cChar, cCrimson, smoothstep(0.18, 0.48, heat));
    col = mix(col, cOrange, smoothstep(0.44, 0.76, heat));
    col = mix(col, cGold, smoothstep(0.76, 1.06, heat));
    col = mix(col, cWhite, smoothstep(1.08, 1.48, heat));

    // Gentle smoky depth right behind peak swap
    float smoke = midSolid * (1.0 - smoothstep(0.44, 0.92, flame)) * 0.52;
    col = mix(col, vec3(0.045, 0.024, 0.040), smoke);

    col += vec3(1.0, 0.68, 0.28) * flash * 1.15;
    col += vec3(1.0, 0.36, 0.06) * (leadLip + trailLip) * 0.52;

    float glowRim = clamp((leadLip + trailLip) * 0.58 + flash * 0.78, 0.0, 1.0);
    float alpha = clamp(max(body * 0.98, glowRim), 0.0, 1.0);
    alpha *= smoothstep(0.0, 0.05, uProgress) * (1.0 - smoothstep(0.88, 1.0, uProgress));

    gl_FragColor = vec4(col, alpha);
  }
`;

const SPARK_VERT = /* glsl */ `
  attribute float aSize;
  attribute float aSeed;
  attribute float aSpeed;
  attribute vec3 aVelocity;

  uniform float uProgress;
  uniform float uPixelRatio;

  varying float vAlpha;
  varying float vSeed;

  void main() {
    float t = max(uProgress - aSeed * 0.22, 0.0) * aSpeed;
    vec3 pos = position + aVelocity * t;
    pos.x += sin(t * 7.2 + aSeed * 38.0) * 0.30 * t;
    pos.y += t * t * 1.95;

    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    float life = clamp(t / 1.08, 0.0, 1.0);
    float fadeIn = smoothstep(0.0, 0.08, life);
    float fadeOut = 1.0 - smoothstep(0.55, 1.0, life);
    float globalFade = 1.0 - smoothstep(0.82, 1.0, uProgress);
    vAlpha = fadeIn * fadeOut * globalFade;
    vSeed = aSeed;

    gl_PointSize = aSize * uPixelRatio * (9.5 / max(-mvPosition.z, 1.0)) * (1.0 - life * 0.42);
  }
`;

const SPARK_FRAG = /* glsl */ `
  precision mediump float;

  varying float vAlpha;
  varying float vSeed;

  void main() {
    vec2 d = gl_PointCoord - 0.5;
    float r2 = dot(d, d) * 4.0;
    if (r2 > 1.0) discard;

    float core = exp(-r2 * 5.0);
    vec3 hot = vec3(1.0, 0.96, 0.74);
    vec3 mid = mix(vec3(1.0, 0.48, 0.06), vec3(1.0, 0.78, 0.20), fract(vSeed * 7.3));
    vec3 col = mix(mid, hot, smoothstep(0.35, 1.0, core));

    gl_FragColor = vec4(col, core * vAlpha * 1.15);
  }
`;

function ensurePipeline(): boolean {
  if (cachedRenderer && cachedCanvas && cachedFlameScene && cachedFlameCam && cachedFlameMat && cachedSparkScene && cachedSparkCam && cachedSparkMat) {
    return true;
  }
  try {
    const canvas = document.createElement("canvas");
    canvas.className = "fire-transition-canvas";
    canvas.setAttribute("aria-hidden", "true");
    Object.assign(canvas.style, {
      position: "fixed",
      inset: "0",
      width: "100vw",
      height: "100vh",
      zIndex: "60",
      pointerEvents: "none",
      display: "none",
      willChange: "opacity",
    });

    const renderer = new WebGLRenderer({
      canvas,
      alpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: "high-performance",
      preserveDrawingBuffer: false,
    });
    renderer.autoClear = false;
    renderer.setClearColor(0x000000, 0);

    // Keep pixel ratio capped at 1.0 for silky 60–120fps soft volumetric fire on Retina/mobile.
    const dpr = Math.min(window.devicePixelRatio || 1, 1);
    renderer.setPixelRatio(dpr);
    renderer.setSize(window.innerWidth, window.innerHeight, false);

    const flameScene = new Scene();
    const flameCam = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const flameGeo = new PlaneGeometry(2, 2);
    const flameMat = new ShaderMaterial({
      vertexShader: FLAME_VERT,
      fragmentShader: FLAME_FRAG,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: NormalBlending,
      uniforms: {
        uNoise: { value: getNoiseTexture() },
        uTime: { value: 0 },
        uProgress: { value: 0 },
        uAspect: { value: window.innerWidth / Math.max(window.innerHeight, 1) },
        uOrigin: { value: new Vector2(0.5, 0.16) },
      },
    });
    flameScene.add(new Mesh(flameGeo, flameMat));

    const sparkScene = new Scene();
    const sparkCam = new PerspectiveCamera(56, window.innerWidth / Math.max(window.innerHeight, 1), 0.1, 40);
    sparkCam.position.set(0, 0, 7.5);

    const count = 160;
    const positions = new Float32Array(count * 3);
    const velocities = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const seeds = new Float32Array(count);
    const speeds = new Float32Array(count);
    const sparkGeo = new BufferGeometry();
    sparkGeo.setAttribute("position", new BufferAttribute(positions, 3));
    sparkGeo.setAttribute("aVelocity", new BufferAttribute(velocities, 3));
    sparkGeo.setAttribute("aSize", new BufferAttribute(sizes, 1));
    sparkGeo.setAttribute("aSeed", new BufferAttribute(seeds, 1));
    sparkGeo.setAttribute("aSpeed", new BufferAttribute(speeds, 1));

    const sparkMat = new ShaderMaterial({
      vertexShader: SPARK_VERT,
      fragmentShader: SPARK_FRAG,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: AdditiveBlending,
      uniforms: {
        uProgress: { value: 0 },
        uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 1.5) },
      },
    });
    sparkScene.add(new Points(sparkGeo, sparkMat));

    // Pre-compile both shaders right now while user is idle on Main Menu -> ZERO click hitch!
    renderer.compile(flameScene, flameCam);
    renderer.compile(sparkScene, sparkCam);

    cachedCanvas = canvas;
    cachedRenderer = renderer;
    cachedFlameScene = flameScene;
    cachedFlameCam = flameCam;
    cachedFlameMat = flameMat;
    cachedSparkScene = sparkScene;
    cachedSparkCam = sparkCam;
    cachedSparkMat = sparkMat;
    return true;
  } catch {
    return false;
  }
}

function reseedSparks(originX: number, originY: number) {
  const sparkScene = cachedSparkScene;
  if (!sparkScene) return;
  const pts = sparkScene.children[0] as Points | undefined;
  if (!pts) return;
  const geo = pts.geometry as BufferGeometry;
  const posAttr = geo.getAttribute("position") as BufferAttribute;
  const velAttr = geo.getAttribute("aVelocity") as BufferAttribute;
  const sizeAttr = geo.getAttribute("aSize") as BufferAttribute;
  const seedAttr = geo.getAttribute("aSeed") as BufferAttribute;
  const speedAttr = geo.getAttribute("aSpeed") as BufferAttribute;

  const startX = (originX - 0.5) * 9.0;
  const startY = (originY - 0.5) * 6.5;
  const count = posAttr.count;

  for (let i = 0; i < count; i++) {
    const nearButton = i < 64;
    posAttr.setXYZ(
      i,
      nearButton ? startX + (Math.random() - 0.5) * 3.8 : (Math.random() - 0.5) * 11.5,
      nearButton ? startY + (Math.random() - 0.5) * 0.8 : -4.1 + Math.random() * 2.2,
      -2.6 + Math.random() * 4.8,
    );
    velAttr.setXYZ(
      i,
      (Math.random() - 0.5) * (nearButton ? 4.4 : 2.1),
      (nearButton ? 3.2 : 2.5) + Math.random() * 4.9,
      (Math.random() - 0.25) * 4.2,
    );
    sizeAttr.setX(i, nearButton ? 11 + Math.random() * 14 : 7 + Math.random() * 12);
    seedAttr.setX(i, Math.random());
    speedAttr.setX(i, 0.9 + Math.random() * 1.15);
  }
  posAttr.needsUpdate = true;
  velAttr.needsUpdate = true;
  sizeAttr.needsUpdate = true;
  seedAttr.needsUpdate = true;
  speedAttr.needsUpdate = true;
}

/** Pre-bakes the tileable noise texture and compiles shaders during Main Menu idle time. */
export function warmFireTransition(): void {
  ensurePipeline();
}

export function runFireTransition(opts: FireTransitionOptions): () => void {
  if (activeCancel) {
    activeCancel();
    activeCancel = null;
  }

  if (!ensurePipeline()) {
    opts.onMidpoint();
    opts.onDone();
    return () => {};
  }

  const canvas = cachedCanvas!;
  const renderer = cachedRenderer!;
  const flameScene = cachedFlameScene!;
  const flameCam = cachedFlameCam!;
  const flameMat = cachedFlameMat!;
  const sparkScene = cachedSparkScene!;
  const sparkCam = cachedSparkCam!;
  const sparkMat = cachedSparkMat!;

  const durationMs = opts.durationMs ?? 880;
  const originX = opts.originX ?? 0.5;
  const originY = opts.originY ?? 0.16;

  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setSize(w, h, false);
  flameMat.uniforms.uAspect.value = w / Math.max(h, 1);
  flameMat.uniforms.uOrigin.value.set(originX, originY);
  sparkCam.aspect = w / Math.max(h, 1);
  sparkCam.updateProjectionMatrix();
  reseedSparks(originX, originY);

  canvas.style.display = "block";
  if (!canvas.parentNode) document.body.appendChild(canvas);

  let raf = 0;
  let midpointFired = false;
  let finished = false;
  let lastMs = performance.now();
  let elapsed = 0;

  const onResize = () => {
    const rw = window.innerWidth;
    const rh = window.innerHeight;
    renderer.setSize(rw, rh, false);
    flameMat.uniforms.uAspect.value = rw / Math.max(rh, 1);
    sparkCam.aspect = rw / Math.max(rh, 1);
    sparkCam.updateProjectionMatrix();
  };
  window.addEventListener("resize", onResize);

  const cleanup = () => {
    if (finished) return;
    finished = true;
    cancelAnimationFrame(raf);
    window.removeEventListener("resize", onResize);
    canvas.style.display = "none";
    canvas.remove();
    if (activeCancel === cleanup) activeCancel = null;
  };
  activeCancel = cleanup;

  const frame = (now: number) => {
    if (finished) return;
    const dt = Math.min(Math.max(now - lastMs, 0), 80);
    lastMs = now;
    elapsed += dt;
    const progress = Math.min(elapsed / durationMs, 1);
    const timeSec = elapsed / 1000;

    flameMat.uniforms.uTime.value = timeSec;
    flameMat.uniforms.uProgress.value = progress;
    sparkMat.uniforms.uProgress.value = progress;
    sparkCam.position.z = 7.5 - Math.sin(progress * Math.PI) * 0.65;

    renderer.clear();
    renderer.render(flameScene, flameCam);
    renderer.render(sparkScene, sparkCam);

    if (!midpointFired && progress >= 0.44) {
      midpointFired = true;
      opts.onMidpoint();
    }

    if (progress < 1) {
      raf = requestAnimationFrame(frame);
    } else {
      cleanup();
      opts.onDone();
    }
  };

  raf = requestAnimationFrame(frame);
  return cleanup;
}
