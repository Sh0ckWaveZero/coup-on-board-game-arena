import {
  AmbientLight,
  CanvasTexture,
  CircleGeometry,
  CylinderGeometry,
  DirectionalLight,
  Group,
  InstancedMesh,
  LatheGeometry,
  LinearFilter,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  PerspectiveCamera,
  PointLight,
  RepeatWrapping,
  SRGBColorSpace,
  Scene,
  TorusGeometry,
  Vector2,
  WebGLRenderer,
} from "three";

export interface ReserveSubscriber {
  canvas: HTMLCanvasElement;
  coins: number | null;
  reduceMotion: boolean;
}

const RENDER_SIZE = 160;
/** Stately turntable cap matching Coin3D so the stack stays smooth and light. */
const FRAME_INTERVAL_MS = 1000 / 30;
const DEFAULT_SHOWCASE_COINS = 9;
const MAX_VISIBLE_COINS = 12;

const COIN_RADIUS = 0.395;
const COIN_HEIGHT = 0.165;
const TRAY_TOP_Y = 0.02;

interface CoinPlacement {
  x: number;
  y: number;
  z: number;
  rotY: number;
  tiltX: number;
  tiltZ: number;
}

/**
 * Three physically grounded, non-overlapping coin stacks inside the dish:
 *   A = (-0.34, -0.20) tall hero stack (up to 5 coins)
 *   B = ( 0.48, -0.02) medium right stack (up to 4 coins)
 *   C = (-0.08,  0.56) foreground low stack (up to 3 coins)
 * Minimum center-to-center distance between stacks is >= 0.80 (> 2 * COIN_RADIUS).
 */
const COIN_SLOTS: CoinPlacement[] = [
  { x: -0.34, y: 0, z: -0.2, rotY: 0.35, tiltX: 0, tiltZ: 0 },
  { x: 0.48, y: 0, z: -0.02, rotY: 0.35, tiltX: 0, tiltZ: 0 },
  { x: -0.32, y: 1, z: -0.21, rotY: 0.35, tiltX: 0, tiltZ: 0 },
  { x: -0.08, y: 0, z: 0.56, rotY: 0.35, tiltX: 0, tiltZ: 0 },
  { x: 0.46, y: 1, z: -0.01, rotY: 0.35, tiltX: 0, tiltZ: 0 },
  { x: -0.35, y: 2, z: -0.19, rotY: 0.35, tiltX: 0, tiltZ: 0 },
  { x: -0.09, y: 1, z: 0.54, rotY: 0.35, tiltX: 0, tiltZ: 0 },
  { x: -0.33, y: 3, z: -0.2, rotY: 0.35, tiltX: 0, tiltZ: 0 },
  { x: 0.49, y: 2, z: -0.03, rotY: 0.35, tiltX: 0, tiltZ: 0 },
  { x: -0.07, y: 2, z: 0.57, rotY: 0.35, tiltX: 0, tiltZ: 0 },
  { x: -0.34, y: 4, z: -0.21, rotY: 0.35, tiltX: 0, tiltZ: 0 },
  { x: 0.47, y: 3, z: -0.01, rotY: 0.35, tiltX: 0, tiltZ: 0 },
];

function makeCoinFaceTextures(): { map: CanvasTexture; bumpMap: CanvasTexture } {
  const size = 256;
  const cx = size / 2;
  const cy = size / 2;

  const colorCanvas = document.createElement("canvas");
  colorCanvas.width = size;
  colorCanvas.height = size;
  const c = colorCanvas.getContext("2d")!;

  const bumpCanvas = document.createElement("canvas");
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const b = bumpCanvas.getContext("2d")!;

  // Base brushed radial gold
  const grad = c.createRadialGradient(cx - 28, cy - 32, 12, cx, cy, cx);
  grad.addColorStop(0, "#fff8d6");
  grad.addColorStop(0.38, "#f8d478");
  grad.addColorStop(0.78, "#daa33a");
  grad.addColorStop(1, "#aa761b");
  c.fillStyle = grad;
  c.fillRect(0, 0, size, size);

  b.fillStyle = "#555555";
  b.fillRect(0, 0, size, size);

  // Outer recessed ring groove
  c.beginPath();
  c.arc(cx, cy, 106, 0, Math.PI * 2);
  c.strokeStyle = "rgba(92,55,10,0.65)";
  c.lineWidth = 5;
  c.stroke();

  b.beginPath();
  b.arc(cx, cy, 106, 0, Math.PI * 2);
  b.strokeStyle = "#181818";
  b.lineWidth = 6;
  b.stroke();

  // Raised beaded border
  const beads = 28;
  for (let i = 0; i < beads; i += 1) {
    const a = (i / beads) * Math.PI * 2;
    const x = cx + Math.cos(a) * 94;
    const y = cy + Math.sin(a) * 94;
    c.beginPath();
    c.arc(x, y, 3.8, 0, Math.PI * 2);
    c.fillStyle = "#ffecae";
    c.fill();

    b.beginPath();
    b.arc(x, y, 4, 0, Math.PI * 2);
    b.fillStyle = "#dcdcdc";
    b.fill();
  }

  // Inner engraved ring
  c.beginPath();
  c.arc(cx, cy, 80, 0, Math.PI * 2);
  c.strokeStyle = "rgba(255,240,185,0.68)";
  c.lineWidth = 3;
  c.stroke();

  b.beginPath();
  b.arc(cx, cy, 80, 0, Math.PI * 2);
  b.strokeStyle = "#c8c8c8";
  b.lineWidth = 4;
  b.stroke();

  // Crisp embossed "$" emblem with deep bevel shadow + bright top face
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.font = "900 128px Georgia, 'Times New Roman', serif";
  c.fillStyle = "rgba(62,34,4,0.72)";
  c.fillText("$", cx + 3, cy + 8);
  c.fillStyle = "#fffbe4";
  c.fillText("$", cx, cy + 4);
  c.strokeStyle = "rgba(116,72,12,0.55)";
  c.lineWidth = 3;
  c.strokeText("$", cx, cy + 4);

  b.textAlign = "center";
  b.textBaseline = "middle";
  b.font = "900 128px Georgia, 'Times New Roman', serif";
  b.fillStyle = "#ffffff";
  b.fillText("$", cx, cy + 4);

  const map = new CanvasTexture(colorCanvas);
  map.colorSpace = SRGBColorSpace;
  map.minFilter = LinearFilter;

  const bumpMap = new CanvasTexture(bumpCanvas);
  bumpMap.minFilter = LinearFilter;

  return { map, bumpMap };
}

function makeMilledEdgeBump(): CanvasTexture {
  const w = 256;
  const h = 16;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = "#2b2b2b";
  ctx.fillRect(0, 0, w, h);

  const ridges = 48;
  const step = w / ridges;
  for (let i = 0; i < ridges; i += 1) {
    const x = i * step;
    const g = ctx.createLinearGradient(x, 0, x + step, 0);
    g.addColorStop(0, "#242424");
    g.addColorStop(0.5, "#f0f0f0");
    g.addColorStop(1, "#242424");
    ctx.fillStyle = g;
    ctx.fillRect(x, 0, step, h);
  }

  const tex = new CanvasTexture(canvas);
  tex.wrapS = RepeatWrapping;
  tex.wrapT = RepeatWrapping;
  return tex;
}

function makeVelvetTrayTexture(): CanvasTexture {
  const size = 192;
  const cx = size / 2;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;

  const g = ctx.createRadialGradient(cx, cx, 8, cx, cx, cx);
  g.addColorStop(0, "#352613");
  g.addColorStop(0.7, "#1e160c");
  g.addColorStop(1, "#120d07");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  // Subtle etched treasury emblem ring visible when empty
  ctx.beginPath();
  ctx.arc(cx, cx, 64, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(224,180,92,0.24)";
  ctx.lineWidth = 2.5;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cx, 40, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(224,180,92,0.16)";
  ctx.lineWidth = 1.8;
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "700 52px Georgia, 'Times New Roman', serif";
  ctx.fillStyle = "rgba(224,180,92,0.2)";
  ctx.fillText("$", cx, cx + 2);

  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  return tex;
}

class SharedReserveEngine {
  private renderer: WebGLRenderer | null = null;
  private scene = new Scene();
  private camera = new PerspectiveCamera(29, 1, 0.1, 30);
  private rootGroup = new Group();
  private edgeInst: InstancedMesh | null = null;
  private topLipInst: InstancedMesh | null = null;
  private botLipInst: InstancedMesh | null = null;
  private topFaceInst: InstancedMesh | null = null;
  private botFaceInst: InstancedMesh | null = null;
  private dummy = new Object3D();
  private trayRimMat: MeshStandardMaterial | null = null;
  private depositLight: PointLight | null = null;
  private subscribers = new Set<ReserveSubscriber>();
  private raf = 0;
  private lastTime = 0;
  private lastDraw = 0;
  private rotationY = -0.35;
  private pulseAmount = 0;
  private lastAppliedCount = -1;
  private lastAppliedBounce = -1;
  private initialized = false;
  private coarsePointer = false;
  private visibilityBound = false;

  private init(): boolean {
    if (this.initialized) return Boolean(this.renderer);
    this.initialized = true;
    this.coarsePointer = typeof window !== "undefined" && Boolean(window.matchMedia?.("(pointer: coarse)").matches);

    try {
      this.renderer = new WebGLRenderer({
        alpha: true,
        antialias: !this.coarsePointer,
        powerPreference: "low-power",
      });
      this.renderer.setPixelRatio(1);
      this.renderer.setSize(RENDER_SIZE, RENDER_SIZE, false);
      this.renderer.outputColorSpace = SRGBColorSpace;
    } catch {
      this.renderer = null;
      return false;
    }

    if (!this.visibilityBound && typeof document !== "undefined") {
      this.visibilityBound = true;
      document.addEventListener("visibilitychange", () => this.syncLoop());
    }

    this.camera.position.set(0, 2.38, 3.68);
    this.camera.lookAt(0, 0.28, 0);

    // Lightweight calibrated 4-light studio rig (avoids heavy PMREM cubemap compilation)
    const ambient = new AmbientLight(0xfff1cc, 1.45);
    const keyLight = new DirectionalLight(0xffebb0, 3.5);
    keyLight.position.set(2.6, 5.4, 4.4);
    const rimLight = new PointLight(0xa2d4f4, 2.8, 12);
    rimLight.position.set(-3.4, 2.2, -2.6);
    const warmFill = new PointLight(0xeaa248, 2.6, 12);
    warmFill.position.set(2.8, 0.4, 3.6);
    const topGlint = new PointLight(0xfff5d4, 2.0, 10);
    topGlint.position.set(-1.6, 3.6, 2.2);
    this.depositLight = new PointLight(0xffd778, 0, 8);
    this.depositLight.position.set(0, 1.8, 1.4);

    this.scene.add(ambient, keyLight, rimLight, warmFill, topGlint, this.depositLight, this.rootGroup);

    const { map: faceMap, bumpMap: faceBump } = makeCoinFaceTextures();
    const edgeBump = makeMilledEdgeBump();
    const velvetMap = makeVelvetTrayTexture();

    // Burnished bronze / dark-gold treasury plinth dish (32 segments)
    const trayProfile = [
      new Vector2(0, -0.14),
      new Vector2(1.04, -0.14),
      new Vector2(1.18, -0.07),
      new Vector2(1.2, 0.02),
      new Vector2(1.14, 0.095),
      new Vector2(1.06, 0.095),
      new Vector2(1.02, 0.015),
      new Vector2(0, 0.015),
    ];
    const trayGeo = new LatheGeometry(trayProfile, 32);
    const trayMat = new MeshStandardMaterial({
      color: 0x453017,
      metalness: 0.72,
      roughness: 0.36,
    });
    this.rootGroup.add(new Mesh(trayGeo, trayMat));

    const trayRimGeo = new TorusGeometry(1.1, 0.04, 8, 32);
    this.trayRimMat = new MeshStandardMaterial({
      color: 0xeec368,
      metalness: 0.86,
      roughness: 0.22,
    });
    const trayRim = new Mesh(trayRimGeo, this.trayRimMat);
    trayRim.rotation.x = Math.PI / 2;
    trayRim.position.y = 0.09;
    this.rootGroup.add(trayRim);

    const velvetGeo = new CircleGeometry(1.04, 32);
    const velvetMat = new MeshStandardMaterial({
      map: velvetMap,
      roughness: 0.92,
      metalness: 0.06,
    });
    const velvet = new Mesh(velvetGeo, velvetMat);
    velvet.rotation.x = -Math.PI / 2;
    velvet.position.y = TRAY_TOP_Y;
    this.rootGroup.add(velvet);

    // Instanced sculpted coin parts (5 draw calls total instead of 60)
    const count = COIN_SLOTS.length;
    const coinEdgeGeo = new CylinderGeometry(COIN_RADIUS, COIN_RADIUS, COIN_HEIGHT * 0.88, 24, 1, true);
    const coinLipGeo = new TorusGeometry(COIN_RADIUS - 0.032, 0.034, 8, 24);
    const coinFaceGeo = new CircleGeometry(COIN_RADIUS - 0.02, 24);

    // Bake local part orientations into geometry so each instance takes one matrix
    coinLipGeo.rotateX(Math.PI / 2);
    const botFaceGeo = coinFaceGeo.clone();
    coinFaceGeo.rotateX(-Math.PI / 2);
    botFaceGeo.rotateX(Math.PI / 2);

    const edgeMat = new MeshStandardMaterial({
      color: 0xe9bc58,
      metalness: 0.84,
      roughness: 0.26,
      bumpMap: edgeBump,
      bumpScale: 0.022,
    });
    const lipMat = new MeshStandardMaterial({
      color: 0xffe291,
      metalness: 0.88,
      roughness: 0.18,
    });
    const faceMat = new MeshStandardMaterial({
      map: faceMap,
      bumpMap: faceBump,
      bumpScale: 0.045,
      metalness: 0.56,
      roughness: 0.28,
      emissive: 0x3b2606,
      emissiveIntensity: 0.26,
    });

    this.edgeInst = new InstancedMesh(coinEdgeGeo, edgeMat, count);
    this.topLipInst = new InstancedMesh(coinLipGeo, lipMat, count);
    this.botLipInst = new InstancedMesh(coinLipGeo, lipMat, count);
    this.topFaceInst = new InstancedMesh(coinFaceGeo, faceMat, count);
    this.botFaceInst = new InstancedMesh(botFaceGeo, faceMat, count);

    this.rootGroup.add(this.edgeInst, this.topLipInst, this.botLipInst, this.topFaceInst, this.botFaceInst);
    this.rootGroup.rotation.y = this.rotationY;
    return true;
  }

  subscribe(sub: ReserveSubscriber): () => void {
    if (!this.init()) return () => {};
    this.subscribers.add(sub);
    this.paintOnce(performance.now());
    this.syncLoop();
    return () => {
      this.subscribers.delete(sub);
      if (this.subscribers.size === 0 && this.raf) {
        cancelAnimationFrame(this.raf);
        this.raf = 0;
      }
    };
  }

  pulse(): void {
    this.pulseAmount = 1;
    if (this.subscribers.size > 0) {
      this.paintOnce(performance.now());
      this.syncLoop();
    }
  }

  repaint(): void {
    if (this.subscribers.size > 0) {
      this.paintOnce(performance.now());
    }
  }

  private shouldAnimate(): boolean {
    if (this.coarsePointer) return false;
    if (typeof document !== "undefined" && document.hidden) return false;
    if (this.pulseAmount > 0.01) return true;
    for (const sub of this.subscribers) {
      if (!sub.reduceMotion) return true;
    }
    return false;
  }

  private syncLoop(): void {
    if (this.subscribers.size > 0 && this.shouldAnimate()) {
      if (!this.raf) {
        const now = performance.now();
        this.lastTime = now;
        this.lastDraw = now;
        this.raf = requestAnimationFrame((t) => this.loop(t));
      }
      return;
    }
    if (this.raf) {
      cancelAnimationFrame(this.raf);
      this.raf = 0;
    }
  }

  private applyCoinCount(count: number, bounce: number): void {
    const visible = Math.max(0, Math.min(MAX_VISIBLE_COINS, count));
    if (visible === this.lastAppliedCount && bounce === this.lastAppliedBounce) return;
    this.lastAppliedCount = visible;
    this.lastAppliedBounce = bounce;

    const { edgeInst, topLipInst, botLipInst, topFaceInst, botFaceInst, dummy } = this;
    if (!edgeInst || !topLipInst || !botLipInst || !topFaceInst || !botFaceInst) return;

    const hasCoins = visible > 0;
    const drawCount = Math.max(1, visible);
    edgeInst.visible = hasCoins;
    topLipInst.visible = hasCoins;
    botLipInst.visible = hasCoins;
    topFaceInst.visible = hasCoins;
    botFaceInst.visible = hasCoins;
    edgeInst.count = drawCount;
    topLipInst.count = drawCount;
    botLipInst.count = drawCount;
    topFaceInst.count = drawCount;
    botFaceInst.count = drawCount;

    const sinBounce = bounce > 0 ? Math.sin(bounce * Math.PI) : 0;
    for (let i = 0; i < visible; i += 1) {
      const slot = COIN_SLOTS[i];
      const centered = visible === 1 && i === 0;
      const x = centered ? 0 : slot.x;
      const z = centered ? 0 : slot.z;
      const hop = sinBounce * (0.08 + slot.y * 0.03);
      const baseY = TRAY_TOP_Y + COIN_HEIGHT * 0.5 + slot.y * COIN_HEIGHT + hop;

      dummy.rotation.set(slot.tiltX, slot.rotY, slot.tiltZ);
      dummy.position.set(x, baseY, z);
      dummy.updateMatrix();
      edgeInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(x, baseY + COIN_HEIGHT * 0.44, z);
      dummy.updateMatrix();
      topLipInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(x, baseY - COIN_HEIGHT * 0.44, z);
      dummy.updateMatrix();
      botLipInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(x, baseY + COIN_HEIGHT * 0.445, z);
      dummy.updateMatrix();
      topFaceInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(x, baseY - COIN_HEIGHT * 0.445, z);
      dummy.updateMatrix();
      botFaceInst.setMatrixAt(i, dummy.matrix);
    }

    edgeInst.instanceMatrix.needsUpdate = true;
    topLipInst.instanceMatrix.needsUpdate = true;
    botLipInst.instanceMatrix.needsUpdate = true;
    topFaceInst.instanceMatrix.needsUpdate = true;
    botFaceInst.instanceMatrix.needsUpdate = true;

    if (this.trayRimMat) {
      this.trayRimMat.emissive.setHex(visible === 0 ? 0x000000 : 0x3b2404);
      this.trayRimMat.emissiveIntensity = visible === 0 ? 0 : 0.22 + bounce * 0.65;
    }
  }

  private paintOnce(now: number): void {
    if (!this.renderer) return;
    const animating = this.shouldAnimate();
    if (!animating) {
      this.rotationY = -0.35;
      this.rootGroup.rotation.set(0, this.rotationY, 0);
      this.rootGroup.position.y = 0;
      this.pulseAmount = 0;
    } else {
      const dt = Math.min(0.1, Math.max(0.001, (now - this.lastTime) / 1000));
      let hasMotionSub = false;
      for (const sub of this.subscribers) {
        if (!sub.reduceMotion) {
          hasMotionSub = true;
          break;
        }
      }
      if (hasMotionSub) {
        this.rotationY += dt * 0.62;
        this.rootGroup.rotation.y = this.rotationY;
        this.rootGroup.rotation.x = Math.sin(now * 0.0013) * 0.04;
        this.rootGroup.position.y = Math.sin(now * 0.0018) * 0.03;
      }
      this.pulseAmount = Math.max(0, this.pulseAmount - dt * 2.4);
    }

    if (this.depositLight) {
      this.depositLight.intensity = this.pulseAmount > 0 ? Math.sin(this.pulseAmount * Math.PI) * 3.8 : 0;
    }

    this.lastTime = now;
    this.lastDraw = now;

    // Group subscribers by resolved coin count to avoid redundant WebGL passes
    const byCount = new Map<number, ReserveSubscriber[]>();
    for (const sub of this.subscribers) {
      const resolved = sub.coins === null ? DEFAULT_SHOWCASE_COINS : sub.coins;
      const list = byCount.get(resolved);
      if (list) list.push(sub);
      else byCount.set(resolved, [sub]);
    }

    const source = this.renderer.domElement;
    for (const [count, subs] of byCount) {
      this.applyCoinCount(count, this.pulseAmount);
      this.renderer.render(this.scene, this.camera);
      for (const sub of subs) {
        const ctx = sub.canvas.getContext("2d");
        if (!ctx) continue;
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";
        ctx.clearRect(0, 0, sub.canvas.width, sub.canvas.height);
        ctx.drawImage(source, 0, 0, sub.canvas.width, sub.canvas.height);
      }
    }
  }

  private loop(now: number): void {
    if (this.subscribers.size === 0 || !this.shouldAnimate()) {
      this.raf = 0;
      return;
    }
    const minInterval = this.coarsePointer ? 1000 / 24 : FRAME_INTERVAL_MS;
    if (!minInterval || now - this.lastDraw >= minInterval) {
      this.paintOnce(now);
    }
    this.raf = requestAnimationFrame((t) => this.loop(t));
  }
}

const sharedReserve = new SharedReserveEngine();

export function subscribeReserve(sub: ReserveSubscriber): () => void {
  return sharedReserve.subscribe(sub);
}

export function pulseReserve(): void {
  sharedReserve.pulse();
}

export function repaintReserve(): void {
  sharedReserve.repaint();
}
