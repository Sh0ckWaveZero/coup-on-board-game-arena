import { loadSunCoinTexture } from "./sunCoinTexture";
import {
  AmbientLight,
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  DirectionalLight,
  DynamicDrawUsage,
  Group,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  OctahedronGeometry,
  OrthographicCamera,
  PlaneGeometry,
  PointLight,
  Points,
  PointsMaterial,
  Scene,
  Sphere,
  TorusGeometry,
  Vector3,
  WebGLRenderer,
} from "three";

export interface ScreenPoint {
  x: number;
  y: number;
}

function smoothStep(value: number): number {
  const p = Math.max(0, Math.min(1, value));
  return p * p * (3 - 2 * p);
}

function makeRibbonGeometry(segments: number): BufferGeometry {
  const positions = new Float32Array((segments + 1) * 2 * 3);
  const indices: number[] = [];
  for (let i = 0; i < segments; i += 1) {
    const a = i * 2;
    indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  const geometry = new BufferGeometry();
  const position = new BufferAttribute(positions, 3);
  position.setUsage(DynamicDrawUsage);
  geometry.setAttribute("position", position);
  geometry.setIndex(indices);
  geometry.boundingSphere = new Sphere(new Vector3(), 2400);
  return geometry;
}

function updateBezierRibbon(
  geometry: BufferGeometry,
  segments: number,
  start: ScreenPoint,
  control: ScreenPoint,
  end: ScreenPoint,
  progress: number,
  maxWidth: number,
): void {
  const reveal = Math.max(0, Math.min(1, progress));
  const envelope = smoothStep(reveal / 0.18);
  const cx = control.x - start.x;
  const cy = control.y - start.y;
  const ex = end.x - start.x;
  const ey = end.y - start.y;
  const attr = geometry.getAttribute("position") as BufferAttribute;

  for (let i = 0; i <= segments; i += 1) {
    const along = i / segments;
    const t = reveal * along;
    const inv = 1 - t;
    const x = 2 * inv * t * cx + t * t * ex;
    const y = 2 * inv * t * cy + t * t * ey;
    const tx = 2 * inv * cx + 2 * t * (ex - cx);
    const ty = 2 * inv * cy + 2 * t * (ey - cy);
    const length = Math.hypot(tx, ty) || 1;
    const taper = Math.sin(along * Math.PI) ** 0.72;
    const halfWidth = maxWidth * taper * envelope * 0.5;
    const nx = -ty / length;
    const ny = tx / length;
    attr.setXYZ(i * 2, x + nx * halfWidth, y + ny * halfWidth, 0);
    attr.setXYZ(i * 2 + 1, x - nx * halfWidth, y - ny * halfWidth, 0);
  }
  attr.needsUpdate = true;
}

interface ActiveAnim {
  update: (dt: number, elapsed: number) => boolean;
  dispose: () => void;
}

function makeGlowTexture(): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.22, "rgba(255,255,255,0.88)");
  g.addColorStop(0.5, "rgba(255,255,255,0.28)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function makeStreakTexture(): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext("2d")!;
  ctx.clearRect(0, 0, 256, 64);

  // Soft outer halo
  const halo = ctx.createLinearGradient(0, 32, 256, 32);
  halo.addColorStop(0, "rgba(255,255,255,0)");
  halo.addColorStop(0.32, "rgba(255,255,255,0.45)");
  halo.addColorStop(0.75, "rgba(255,255,255,0.95)");
  halo.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.moveTo(0, 32);
  ctx.quadraticCurveTo(168, 4, 256, 32);
  ctx.quadraticCurveTo(168, 60, 0, 32);
  ctx.closePath();
  ctx.filter = "blur(5px)";
  ctx.fill();

  // Razor-sharp inner spine
  ctx.filter = "none";
  const core = ctx.createLinearGradient(16, 32, 252, 32);
  core.addColorStop(0, "rgba(255,255,255,0)");
  core.addColorStop(0.45, "rgba(255,255,255,0.9)");
  core.addColorStop(0.84, "rgba(255,255,255,1)");
  core.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.moveTo(18, 32);
  ctx.quadraticCurveTo(175, 22, 252, 32);
  ctx.quadraticCurveTo(175, 42, 18, 32);
  ctx.closePath();
  ctx.fill();

  const tex = new CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function makeCrescentTexture(): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d")!;
  ctx.clearRect(0, 0, 256, 256);

  const drawArc = (blur: number, alpha: number, innerOffset: number) => {
    ctx.save();
    ctx.filter = blur ? `blur(${blur}px)` : "none";
    const grad = ctx.createLinearGradient(24, 188, 236, 48);
    grad.addColorStop(0, "rgba(255,255,255,0)");
    grad.addColorStop(0.28, `rgba(255,255,255,${alpha * 0.7})`);
    grad.addColorStop(0.65, `rgba(255,255,255,${alpha})`);
    grad.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(22, 198);
    ctx.quadraticCurveTo(126, 28, 238, 62);
    ctx.quadraticCurveTo(136, 62 + innerOffset, 22, 198);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };

  drawArc(10, 0.78, 36);
  drawArc(3, 0.95, 20);
  drawArc(0, 1.0, 9);

  const tex = new CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function makeSigilTexture(): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d")!;
  ctx.clearRect(0, 0, 256, 256);
  ctx.translate(128, 128);

  // Outer glowing ring
  ctx.save();
  ctx.strokeStyle = "rgba(255,255,255,0.85)";
  ctx.lineWidth = 4;
  ctx.shadowColor = "rgba(255,255,255,0.9)";
  ctx.shadowBlur = 12;
  ctx.beginPath();
  ctx.arc(0, 0, 96, 0, Math.PI * 2);
  ctx.stroke();

  // Inner geometric diamond / octagram
  ctx.lineWidth = 2.5;
  for (let r = 0; r < 2; r += 1) {
    ctx.save();
    ctx.rotate((r * Math.PI) / 4);
    ctx.beginPath();
    ctx.rect(-58, -58, 116, 116);
    ctx.stroke();
    ctx.restore();
  }

  // 8-point starburst rays
  for (let i = 0; i < 8; i += 1) {
    const a = (i * Math.PI) / 4;
    const len = i % 2 === 0 ? 116 : 82;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 24, Math.sin(a) * 24);
    ctx.lineTo(Math.cos(a) * len, Math.sin(a) * len);
    ctx.stroke();
  }
  ctx.restore();

  const tex = new CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function makeBeamTexture(): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext("2d")!;
  const g = ctx.createLinearGradient(0, 0, 0, 64);
  g.addColorStop(0, "rgba(255,255,255,0)");
  g.addColorStop(0.28, "rgba(255,255,255,0.35)");
  g.addColorStop(0.5, "rgba(255,255,255,1)");
  g.addColorStop(0.72, "rgba(255,255,255,0.35)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

/** Frame interval of the ambient embers when nothing else animates: they drift slowly, so 30 fps looks the same at half the GPU work. */
const AMBIENT_FRAME_MS = 1000 / 30;
/** Longest the effects wait for their shaders to compile in the background before drawing anyway. */
const COMPILE_WAIT_MS = 3000;

export class ThreeFxEngine {
  private renderer: WebGLRenderer | null = null;
  private scene = new Scene();
  private camera = new OrthographicCamera(-1, 1, 1, -1, -500, 500);
  private animations: ActiveAnim[] = [];
  private raf = 0;
  private lastTime = 0;
  private lastAmbientFrame = 0;
  private w = 1;
  private h = 1;
  private ambientEmbers: Points | null = null;
  private emberVel: Float32Array = new Float32Array(0);
  private reducedMotion = false;
  private paused = false;
  private coarsePointer = false;
  private onResizeBound: () => void;
  private onVisibilityBound: () => void;
  /** One never-drawn stand-in per effect, kept alive so the shaders compiled for them stay cached. */
  private warmupObjects: Object3D[] = [];
  /** True while the stand-ins' shaders compile in the background: nothing is drawn until they are ready. */
  private compiling = false;

  private coinFace = loadSunCoinTexture();
  private coinGeo = new CylinderGeometry(13, 13, 3.8, 32);
  private coinInnerGeo = new CylinderGeometry(12.6, 12.6, 4.15, 32);
  private ringGeo = new TorusGeometry(36, 2.2, 12, 40);
  private hexRingGeo = new TorusGeometry(42, 2.5, 8, 6);
  private planeGeo = new PlaneGeometry(1, 1);
  private shardGeo = new OctahedronGeometry(6.5, 0);

  private glowTex: CanvasTexture;
  private streakTex: CanvasTexture;
  private crescentTex: CanvasTexture;
  private sigilTex: CanvasTexture;
  private beamTex: CanvasTexture;

  constructor(private container: HTMLElement, reducedMotion = false, paused = false) {
    this.reducedMotion = reducedMotion;
    this.paused = paused;
    this.coarsePointer = typeof window !== "undefined" && Boolean(window.matchMedia?.("(pointer: coarse)").matches);
    this.onResizeBound = () => this.resize();
    this.onVisibilityBound = () => this.handleVisibilityChange();
    this.glowTex = makeGlowTexture();
    this.streakTex = makeStreakTexture();
    this.crescentTex = makeCrescentTexture();
    this.sigilTex = makeSigilTexture();
    this.beamTex = makeBeamTexture();

    try {
      this.renderer = new WebGLRenderer({
        alpha: true,
        antialias: !this.coarsePointer,
        powerPreference: this.coarsePointer ? "low-power" : "high-performance",
      });
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.coarsePointer ? 1 : 2));
      this.renderer.domElement.style.position = "fixed";
      this.renderer.domElement.style.inset = "0";
      this.renderer.domElement.style.width = "100%";
      this.renderer.domElement.style.height = "100%";
      this.renderer.domElement.style.pointerEvents = "none";
      this.renderer.domElement.classList.add("court-fx-canvas");
      this.renderer.domElement.style.display = "none";
      this.container.append(this.renderer.domElement);

      const ambient = new AmbientLight(0xfff1d0, 1.4);
      const key = new DirectionalLight(0xffe7b2, 2.6);
      key.position.set(140, 260, 320);
      const rim = new PointLight(0xd96b52, 1.6, 900);
      rim.position.set(-220, -140, 200);
      this.scene.add(ambient, key, rim);

      this.resize();
      if (!this.coarsePointer) this.initAmbientEmbers();
      this.warmUpEffects();
      window.addEventListener("resize", this.onResizeBound);
      document.addEventListener("visibilitychange", this.onVisibilityBound);
      this.syncLoopState();
    } catch {
      this.renderer = null;
    }
  }

  private shouldRunEmbers(): boolean {
    return Boolean(this.ambientEmbers) && !this.reducedMotion && !this.coarsePointer;
  }

  private shouldRunLoop(): boolean {
    if (!this.renderer || this.paused) return false;
    if (typeof document !== "undefined" && document.hidden) return false;
    return this.animations.length > 0 || this.shouldRunEmbers();
  }

  private enqueueAnimation(anim: ActiveAnim): void {
    this.animations.push(anim);
    this.syncLoopState();
  }

  private syncLoopState(): void {
    if (!this.renderer || this.compiling) return;
    if (this.shouldRunLoop()) {
      this.renderer.domElement.style.display = "block";
      if (!this.raf) {
        this.lastTime = performance.now();
        this.raf = requestAnimationFrame((t) => this.loop(t));
      }
      return;
    }
    if (this.raf) {
      cancelAnimationFrame(this.raf);
      this.raf = 0;
    }
    if (typeof document === "undefined" || !document.hidden) {
      if (this.ambientEmbers) this.ambientEmbers.visible = this.shouldRunEmbers();
      this.renderer.render(this.scene, this.camera);
    }
    if (this.animations.length === 0 && !this.shouldRunEmbers()) {
      this.renderer.domElement.style.display = "none";
    }
  }

  private handleVisibilityChange(): void {
    if (!this.renderer) return;
    if (document.hidden) {
      if (this.raf) {
        cancelAnimationFrame(this.raf);
        this.raf = 0;
      }
      return;
    }
    this.lastTime = performance.now();
    this.syncLoopState();
  }

  setReducedMotion(value: boolean): void {
    this.reducedMotion = value;
    if (this.ambientEmbers) this.ambientEmbers.visible = this.shouldRunEmbers();
    this.syncLoopState();
  }

  /** Pause the WebGL loop and hide its canvas while full-screen overlays (e.g. DealOverlay) animate. */
  setPaused(value: boolean): void {
    if (this.paused === value) return;
    this.paused = value;
    if (this.paused && this.renderer) {
      if (this.raf) {
        cancelAnimationFrame(this.raf);
        this.raf = 0;
      }
      this.renderer.domElement.style.display = "none";
      return;
    }
    this.lastTime = performance.now();
    this.syncLoopState();
  }

  /**
   * The GPU prepares a shader the first time a material is drawn, and the thread waits for it: measured
   * at 100 to 450 ms on a desktop, once per kind of effect, in the middle of the action that shows it.
   * So one minimal stand-in per unique shader/material variant is built here, out of sight. Keeping the
   * stand-in count small (~15 meshes) avoids stalling the deal animation while still warming every program.
   */
  private warmUpEffects(): void {
    const renderer = this.renderer;
    if (!renderer || this.reducedMotion) return;
    this.compiling = true;
    const fixed = new Set(this.scene.children);
    const far: ScreenPoint = { x: -9000, y: -9000 };
    try {
      // Covers every material/geometry shader variant used across all effects:
      // MeshStandardMaterial (coins + shards), MeshBasicMaterial (untextured ribbon/ring + glow/streak/crescent/sigil/beam),
      // InstancedMesh (assassinate afterimages), and PointsMaterial (bursts).
      this.spawnCoins(far, far, 1, "gain");
      this.spawnCoup(far, far);
      this.spawnAssassinate(far, far);
      this.spawnAssassinateSlash(far);
      this.spawnShockwave(far, 0xffffff, 2.2, false);
      this.spawnShockwave(far, 0xffffff, 2.2, true);
      this.spawnFlash(far, 0xffffff);
      this.spawnSigil(far, 0xffffff);
      this.spawnShards(far, 0xffffff, 1);
      this.spawnBurst(far, 0xffffff, 4);
      this.spawnAssassinateThreat(far);
      this.spawnGazeScanline(far);
    } catch {
      // A stand-in that cannot be built only means that effect compiles its shader on first use, as before.
    }
    // The stand-ins leave the scene after the hidden frame below. They stay alive for the life of the
    // engine, because three.js keeps a compiled program only while some material still uses it.
    this.warmupObjects = this.scene.children.filter((child) => !fixed.has(child));
    this.animations.splice(0);
    const compiling = renderer.compileAsync(this.scene, this.camera);
    // Nothing is drawn before every shader has compiled: drawing a program that is not ready makes
    // the thread wait for it. The first frame is drawn with the canvas still hidden and the stand-ins
    // still in place, because the GPU also builds a program's render pipeline on first use.
    // A lost context never reports readiness, hence the timer.
    let finished = false;
    const ready = () => {
      if (finished) return;
      finished = true;
      if (this.renderer && this.warmupObjects.length) {
        try {
          this.renderer.render(this.scene, this.camera);
        } catch {
          // A stand-in that cannot be drawn is simply removed.
        }
        for (const object of this.warmupObjects) this.scene.remove(object);
      }
      this.compiling = false;
      this.syncLoopState();
    };
    compiling.then(ready, ready);
    window.setTimeout(ready, COMPILE_WAIT_MS);
  }

  private resize(): void {
    this.w = window.innerWidth || 1;
    this.h = window.innerHeight || 1;
    this.camera.left = -this.w / 2;
    this.camera.right = this.w / 2;
    this.camera.top = this.h / 2;
    this.camera.bottom = -this.h / 2;
    this.camera.updateProjectionMatrix();
    this.renderer?.setSize(this.w, this.h, false);
  }

  private toWorld(pt: ScreenPoint): { x: number; y: number } {
    return { x: pt.x - this.w / 2, y: this.h / 2 - pt.y };
  }

  private toScreen(wx: number, wy: number): ScreenPoint {
    return { x: wx + this.w / 2, y: this.h / 2 - wy };
  }

  private initAmbientEmbers(): void {
    const count = 36;
    const positions = new Float32Array(count * 3);
    this.emberVel = new Float32Array(count * 2);
    for (let i = 0; i < count; i += 1) {
      positions[i * 3] = (Math.random() - 0.5) * this.w;
      positions[i * 3 + 1] = (Math.random() - 0.5) * this.h;
      positions[i * 3 + 2] = -60 + Math.random() * 40;
      this.emberVel[i * 2] = (Math.random() - 0.5) * 14;
      this.emberVel[i * 2 + 1] = 14 + Math.random() * 24;
    }
    const geo = new BufferGeometry();
    geo.setAttribute("position", new BufferAttribute(positions, 3));
    const mat = new PointsMaterial({
      color: 0xf4c977,
      map: this.glowTex,
      size: 6.5,
      transparent: true,
      opacity: 0.36,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    this.ambientEmbers = new Points(geo, mat);
    this.ambientEmbers.visible = !this.reducedMotion;
    this.scene.add(this.ambientEmbers);
  }

  /** Soft radial flash at a point */
  private spawnFlash(point: ScreenPoint, color: number, maxSize = 150, duration = 0.34, z = 96): void {
    if (!this.renderer || this.reducedMotion) return;
    const pos = this.toWorld(point);
    const mat = new MeshBasicMaterial({
      color,
      map: this.glowTex,
      transparent: true,
      opacity: 0.95,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new Mesh(this.planeGeo, mat);
    mesh.position.set(pos.x, pos.y, z);
    mesh.scale.set(16, 16, 1);
    this.scene.add(mesh);

    let time = 0;
    this.enqueueAnimation({
      update: (dt) => {
        time += dt;
        const p = Math.min(1, time / duration);
        const eased = 1 - (1 - p) ** 3;
        const s = 18 + eased * maxSize;
        mesh.scale.set(s, s, 1);
        mat.opacity = p < 0.16 ? p / 0.16 : Math.max(0, (1 - (p - 0.16) / 0.84) ** 1.6);
        return p < 1;
      },
      dispose: () => {
        this.scene.remove(mesh);
        mat.dispose();
      },
    });
  }

  /** Spinning ornate geometric sigil expanding at impact */
  private spawnSigil(point: ScreenPoint, color: number, maxSize = 165, duration = 0.58, spin = 2.4, delay = 0): void {
    if (!this.renderer || this.reducedMotion) return;
    const pos = this.toWorld(point);
    const mat = new MeshBasicMaterial({
      color,
      map: this.sigilTex,
      transparent: true,
      opacity: 0,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new Mesh(this.planeGeo, mat);
    mesh.position.set(pos.x, pos.y, 82);
    mesh.rotation.z = Math.random() * Math.PI;
    this.scene.add(mesh);

    let time = -delay;
    this.enqueueAnimation({
      update: (dt) => {
        time += dt;
        if (time < 0) {
          mesh.visible = false;
          return true;
        }
        mesh.visible = true;
        const p = Math.min(1, time / duration);
        const eased = 1 - (1 - p) ** 3;
        const s = 26 + eased * maxSize;
        mesh.scale.set(s, s, 1);
        mesh.rotation.z += dt * spin;
        mat.opacity = p < 0.15 ? (p / 0.15) * 0.92 : Math.max(0, (1 - (p - 0.15) / 0.85) * 0.92);
        return p < 1;
      },
      dispose: () => {
        this.scene.remove(mesh);
        mat.dispose();
      },
    });
  }

  /** 3D tumbling crystal/metallic shards bursting from an impact */
  private spawnShards(point: ScreenPoint, color: number, count = 10, speed = 220): void {
    if (!this.renderer || this.reducedMotion) return;
    const origin = this.toWorld(point);
    for (let i = 0; i < count; i += 1) {
      const mat = new MeshStandardMaterial({
        color,
        metalness: 0.82,
        roughness: 0.18,
        emissive: new Color(color).multiplyScalar(0.45),
        transparent: true,
        opacity: 1,
      });
      const mesh = new Mesh(this.shardGeo, mat);
      const scale = 0.55 + Math.random() * 0.85;
      mesh.scale.set(scale, scale * 1.4, scale * 0.65);
      mesh.position.set(origin.x, origin.y, 90);
      this.scene.add(mesh);

      const angle = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.45;
      const mag = speed * (0.45 + Math.random() * 0.75);
      let vx = Math.cos(angle) * mag;
      let vy = Math.sin(angle) * mag + 45;
      const rx = (Math.random() - 0.5) * 14;
      const ry = (Math.random() - 0.5) * 14;
      let time = 0;
      const duration = 0.58 + Math.random() * 0.22;

      this.enqueueAnimation({
        update: (dt) => {
          time += dt;
          const p = Math.min(1, time / duration);
          vx *= 0.95;
          vy = vy * 0.95 - 320 * dt;
          mesh.position.x += vx * dt;
          mesh.position.y += vy * dt;
          mesh.rotation.x += rx * dt;
          mesh.rotation.y += ry * dt;
          mesh.scale.setScalar(Math.max(0.05, scale * (1 - p * 0.72)));
          mat.opacity = p > 0.55 ? Math.max(0, 1 - (p - 0.55) / 0.45) : 1;
          return p < 1;
        },
        dispose: () => {
          this.scene.remove(mesh);
          mat.dispose();
        },
      });
    }
  }

  /** Glowing curved or straight ribbon segment helper */
  private placeBeamQuad(mesh: Mesh, ax: number, ay: number, bx: number, by: number, thickness: number, z: number): void {
    const dx = bx - ax;
    const dy = by - ay;
    const len = Math.hypot(dx, dy) || 0.001;
    mesh.position.set((ax + bx) / 2, (ay + by) / 2, z);
    mesh.rotation.z = Math.atan2(dy, dx);
    mesh.scale.set(len + thickness * 0.35, thickness, 1);
  }

  /** 3D spinning golden coins arcing with luminous trails */
  spawnCoins(from: ScreenPoint, to: ScreenPoint, count = 1, tone: "gain" | "steal" | "loss" = "gain"): void {
    if (!this.renderer || this.reducedMotion) return;
    const start = this.toWorld(from);
    const end = this.toWorld(to);
    const total = Math.max(1, Math.min(count, 5));
    const rimPalette = tone === "steal" ? 0x62d4ff : tone === "loss" ? 0xdf6b5e : 0xf4cf76;
    const sparkColor = tone === "steal" ? 0x5ccfff : tone === "loss" ? 0xff7b6b : 0xffdf8c;

    for (let i = 0; i < total; i += 1) {
      const outerMat = new MeshStandardMaterial({
        color: rimPalette,
        metalness: 0.86,
        roughness: 0.2,
        emissive: new Color(rimPalette).multiplyScalar(0.24),
        transparent: true,
        opacity: 1,
      });
      const innerMat = new MeshBasicMaterial({
        map: this.coinFace,
        transparent: true,
        opacity: 1,
      });
      const group = new Group();
      const outer = new Mesh(this.coinGeo, outerMat);
      const inner = new Mesh(this.coinInnerGeo, innerMat);
      group.add(outer, inner);
      group.rotation.x = Math.PI / 2;
      group.position.set(start.x, start.y, 44);
      this.scene.add(group);

      const delay = i * 0.07;
      const duration = 0.56;
      const jitterX = (i - (total - 1) / 2) * 18;
      const ctrlX = (start.x + end.x) / 2 + jitterX;
      const ctrlY = Math.max(start.y, end.y) + 64 + (i % 2) * 18;
      let time = -delay;
      let trailAccum = 0;

      this.enqueueAnimation({
        update: (dt) => {
          time += dt;
          if (time < 0) {
            group.visible = false;
            return true;
          }
          group.visible = true;
          const p = Math.min(1, time / duration);
          const inv = 1 - p;
          const x = inv * inv * start.x + 2 * inv * p * ctrlX + p * p * end.x;
          const y = inv * inv * start.y + 2 * inv * p * ctrlY + p * p * end.y;
          group.position.set(x, y, 44 + Math.sin(p * Math.PI) * 75);
          group.rotation.y += dt * 13;
          group.rotation.z += dt * 6;
          const scale = p < 0.18 ? 0.55 + p * 3.4 : p > 0.85 ? 1.16 - (p - 0.85) * 4.5 : 1.14;
          group.scale.setScalar(Math.max(0.2, scale));
          const op = p > 0.88 ? Math.max(0, 1 - (p - 0.88) / 0.12) : 1;
          outerMat.opacity = op;
          innerMat.opacity = op;

          trailAccum += dt;
          if (trailAccum > 0.055 && p < 0.88) {
            trailAccum = 0;
            this.spawnBurst(this.toScreen(x, y), sparkColor, 3, 45, 7, 0.28);
          }

          if (p >= 1) {
            this.spawnFlash(to, sparkColor, 78, 0.24, 92);
            this.spawnBurst(to, sparkColor, 12, 105, 9, 0.44);
            return false;
          }
          return true;
        },
        dispose: () => {
          this.scene.remove(group);
          outerMat.dispose();
          innerMat.dispose();
        },
      });
    }
  }

  /** A brief royal-gold charge releases a curved ribbon into a restrained impact. */
  spawnCoup(from: ScreenPoint, to: ScreenPoint): void {
    if (!this.renderer || this.reducedMotion) return;
    const start = this.toWorld(from);
    const end = this.toWorld(to);
    const control = { x: (start.x + end.x) / 2, y: Math.max(start.y, end.y) + 76 };
    const segments = 22;
    const outerGeo = makeRibbonGeometry(segments);
    const coreGeo = makeRibbonGeometry(segments);
    const outerMat = new MeshBasicMaterial({
      color: 0xd98b2c,
      transparent: true,
      opacity: 0.88,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    const coreMat = new MeshBasicMaterial({
      color: 0xffedb1,
      transparent: true,
      opacity: 0.96,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    const outer = new Mesh(outerGeo, outerMat);
    const core = new Mesh(coreGeo, coreMat);
    outer.position.set(start.x, start.y, 95);
    core.position.set(start.x, start.y, 96);
    this.scene.add(outer, core);

    const chargeMat = new MeshBasicMaterial({
      color: 0xffd77a,
      map: this.glowTex,
      transparent: true,
      opacity: 0,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    const charge = new Mesh(this.planeGeo, chargeMat);
    charge.position.set(start.x, start.y, 98);
    this.scene.add(charge);

    const headHaloMat = new MeshBasicMaterial({
      color: 0xffc657,
      map: this.glowTex,
      transparent: true,
      opacity: 0.78,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    const headCoreMat = new MeshBasicMaterial({
      color: 0xfff3cf,
      map: this.glowTex,
      transparent: true,
      opacity: 0.9,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    const headHalo = new Mesh(this.planeGeo, headHaloMat);
    const headCore = new Mesh(this.planeGeo, headCoreMat);
    headHalo.position.set(start.x, start.y, 99);
    headCore.position.set(start.x, start.y, 100);
    headHalo.scale.set(28, 28, 1);
    headCore.scale.set(11, 11, 1);
    this.scene.add(headHalo, headCore);

    let time = 0;
    const chargeDuration = 0.092;
    const duration = 0.32;
    const flightDuration = duration - chargeDuration;
    let trailTimer = 0;

    this.enqueueAnimation({
      update: (dt) => {
        time += dt;
        const chargeP = Math.min(1, time / chargeDuration);
        const chargeGlow = Math.sin(chargeP * Math.PI);
        charge.scale.setScalar(8 + chargeGlow * 25);
        chargeMat.opacity = chargeGlow * 0.76;

        const flightP = Math.max(0, Math.min(1, (time - chargeDuration) / flightDuration));
        const eased = smoothStep(flightP);
        updateBezierRibbon(outerGeo, segments, start, control, end, eased, 42);
        updateBezierRibbon(coreGeo, segments, start, control, end, eased, 11);

        const inv = 1 - eased;
        const x = inv * inv * start.x + 2 * inv * eased * control.x + eased * eased * end.x;
        const y = inv * inv * start.y + 2 * inv * eased * control.y + eased * eased * end.y;
        const fade = 1 - smoothStep((flightP - 0.84) / 0.16);
        outerMat.opacity = 0.82 * fade;
        coreMat.opacity = 0.94 * fade;
        headHalo.position.set(x, y, 99);
        headCore.position.set(x, y, 100);
        headHaloMat.opacity = 0.76 * fade;
        headCoreMat.opacity = 0.9 * fade;

        if (time >= chargeDuration) {
          trailTimer += dt;
          if (trailTimer >= 0.062 && flightP < 0.94) {
            trailTimer = 0;
            this.spawnBurst(this.toScreen(x, y), 0xffd174, 2, 42, 5, 0.22);
          }
        }

        if (time >= duration) {
          this.spawnFlash(to, 0xffedc3, 126, 0.28, 108);
          this.spawnShockwave(to, 0xffcb68, 2.8, false, 0.36);
          this.spawnShards(to, 0xe8b853, 8, 168);
          this.spawnBurst(to, 0xffd77a, 18, 142, 8, 0.42);
          return false;
        }
        return true;
      },
      dispose: () => {
        this.scene.remove(outer, core, charge, headHalo, headCore);
        outerGeo.dispose();
        coreGeo.dispose();
        outerMat.dispose();
        coreMat.dispose();
        chargeMat.dispose();
        headHaloMat.dispose();
        headCoreMat.dispose();
      },
    });
  }

  /** A silver edge cuts through a low crimson afterimage before the target warning. */
  spawnAssassinate(from: ScreenPoint, to: ScreenPoint): void {
    if (!this.renderer || this.reducedMotion) return;
    const start = this.toWorld(from);
    const end = this.toWorld(to);
    const ctrlX = (start.x + end.x) / 2;
    const ctrlY = (start.y + end.y) / 2 - 48;

    const dashMat = new MeshBasicMaterial({
      color: 0x79131e,
      map: this.streakTex,
      transparent: true,
      opacity: 0.74,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    const dashCoreMat = new MeshBasicMaterial({
      color: 0xc7d1dc,
      map: this.streakTex,
      transparent: true,
      opacity: 0.92,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    const edgeMat = new MeshBasicMaterial({
      color: 0xfff4e4,
      map: this.streakTex,
      transparent: true,
      opacity: 0.82,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    const afterimageMat = new MeshBasicMaterial({
      color: 0x9d2632,
      map: this.streakTex,
      transparent: true,
      opacity: 0.24,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    const group = new Group();
    const outer = new Mesh(this.planeGeo, dashMat);
    outer.scale.set(170, 27, 1);
    const core = new Mesh(this.planeGeo, dashCoreMat);
    core.scale.set(153, 9, 1);
    core.position.z = 0.8;
    const edge = new Mesh(this.planeGeo, edgeMat);
    edge.scale.set(140, 3.2, 1);
    edge.position.z = 1.2;
    const afterimages = new InstancedMesh(this.planeGeo, afterimageMat, 3);
    const afterimageTransform = new Object3D();
    [-52, -91, -124].forEach((offset, index) => {
      afterimageTransform.position.set(offset, 0, 0.35 + index * 0.1);
      afterimageTransform.scale.set(115 - index * 18, 15 - index * 2.4, 1);
      afterimageTransform.updateMatrix();
      afterimages.setMatrixAt(index, afterimageTransform.matrix);
    });
    afterimages.instanceMatrix.needsUpdate = true;
    group.add(outer, core, edge, afterimages);
    group.position.set(start.x, start.y, 96);
    this.scene.add(group);

    let time = 0;
    const duration = 0.44;
    this.enqueueAnimation({
      update: (dt) => {
        time += dt;
        const p = Math.min(1, time / duration);
        const motionP = smoothStep(p);
        const inv = 1 - motionP;
        const x = inv * inv * start.x + 2 * inv * motionP * ctrlX + motionP * motionP * end.x;
        const y = inv * inv * start.y + 2 * inv * motionP * ctrlY + motionP * motionP * end.y;
        const tx = 2 * inv * (ctrlX - start.x) + 2 * motionP * (end.x - ctrlX);
        const ty = 2 * inv * (ctrlY - start.y) + 2 * motionP * (end.y - ctrlY);
        group.position.set(x, y, 96);
        group.rotation.z = Math.atan2(ty, tx);

        const fade = 1 - smoothStep((p - 0.79) / 0.21);
        dashMat.opacity = 0.72 * fade;
        dashCoreMat.opacity = 0.92 * fade;
        edgeMat.opacity = 0.82 * fade;
        afterimageMat.opacity = 0.24 * fade;

        if (p >= 1) {
          this.spawnAssassinateThreat(to);
          return false;
        }
        return true;
      },
      dispose: () => {
        this.scene.remove(group);
        afterimages.dispose();
        dashMat.dispose();
        dashCoreMat.dispose();
        edgeMat.dispose();
        afterimageMat.dispose();
      },
    });
  }

  /** A spreading shadow mark warns the target while the table can still block or challenge. */
  private spawnAssassinateThreat(targetPoint: ScreenPoint): void {
    if (!this.renderer || this.reducedMotion) return;
    const pos = this.toWorld(targetPoint);
    const shadowMat = new MeshBasicMaterial({
      color: 0x25070b,
      map: this.glowTex,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const rimMat = new MeshBasicMaterial({
      color: 0x8d1721,
      map: this.glowTex,
      transparent: true,
      opacity: 0,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    const shadow = new Mesh(this.planeGeo, shadowMat);
    const rim = new Mesh(this.planeGeo, rimMat);
    shadow.position.set(pos.x, pos.y, 108);
    rim.position.set(pos.x, pos.y, 109);
    shadow.scale.set(18, 18, 1);
    rim.scale.set(12, 12, 1);
    this.scene.add(shadow, rim);

    let time = 0;
    const duration = 0.88;
    this.enqueueAnimation({
      update: (dt) => {
        time += dt;
        const p = Math.min(1, time / duration);
        const eased = smoothStep(p);
        const size = 28 + eased * 168;
        shadow.scale.set(size, size, 1);
        rim.scale.set(size * 0.76, size * 0.76, 1);
        const fadeIn = smoothStep(p / 0.26);
        const fadeOut = 1 - smoothStep((p - 0.38) / 0.62);
        shadowMat.opacity = 0.62 * fadeIn * fadeOut;
        rimMat.opacity = 0.3 * fadeIn * fadeOut;
        return p < 1;
      },
      dispose: () => {
        this.scene.remove(shadow, rim);
        shadowMat.dispose();
        rimMat.dispose();
      },
    });
  }

  /** Confirmed hit: bright silver cuts, a compact flash, and red impact sparks. */
  spawnAssassinateSlash(targetPoint: ScreenPoint | null): void {
    if (!this.renderer || this.reducedMotion) return;
    const centerPt = targetPoint ?? { x: this.w / 2, y: this.h / 2 };
    const pos = this.toWorld(centerPt);
    this.spawnFlash(centerPt, 0xe9edf2, 98, 0.24, 116);
    this.spawnBurst(centerPt, 0xe3484d, 14, 126, 7, 0.38);

    const slashes = [
      { delay: 0, startRot: 0.45, sweep: -1.1, color: 0x83131e, coreColor: 0xd8e2ec, size: 220, flipX: 1 },
      { delay: 0.12, startRot: -0.35, sweep: 1.15, color: 0x681018, coreColor: 0xffe2dc, size: 205, flipX: -1 },
    ];

    slashes.forEach((cfg) => {
      const outerMat = new MeshBasicMaterial({
        color: cfg.color,
        map: this.crescentTex,
        transparent: true,
        opacity: 0,
        blending: AdditiveBlending,
        depthWrite: false,
      });
      const innerMat = new MeshBasicMaterial({
        color: cfg.coreColor,
        map: this.crescentTex,
        transparent: true,
        opacity: 0,
        blending: AdditiveBlending,
        depthWrite: false,
      });
      const grp = new Group();
      const outer = new Mesh(this.planeGeo, outerMat);
      outer.scale.set(cfg.size * cfg.flipX, cfg.size, 1);
      const inner = new Mesh(this.planeGeo, innerMat);
      inner.scale.set(cfg.size * 0.86 * cfg.flipX, cfg.size * 0.86, 1);
      grp.add(outer, inner);
      grp.position.set(pos.x, pos.y, 112);
      grp.rotation.z = cfg.startRot;
      this.scene.add(grp);

      // Sharp crossing razor streak
      const glintMat = new MeshBasicMaterial({
        color: 0xfff7ed,
        map: this.streakTex,
        transparent: true,
        opacity: 0,
        blending: AdditiveBlending,
        depthWrite: false,
      });
      const glint = new Mesh(this.planeGeo, glintMat);
      glint.position.set(pos.x, pos.y, 114);
      glint.rotation.z = cfg.flipX > 0 ? 0.68 : -0.68;
      this.scene.add(glint);

      let time = -cfg.delay;
      const duration = 0.44;

      this.enqueueAnimation({
        update: (dt) => {
          time += dt;
          if (time < 0) {
            grp.visible = false;
            glint.visible = false;
            return true;
          }
          grp.visible = true;
          glint.visible = true;

          const p = Math.min(1, time / duration);
          const eased = smoothStep(p);
          grp.rotation.z = cfg.startRot + cfg.sweep * eased;
          const sc = 0.82 + eased * 0.3;
          grp.scale.setScalar(sc);

          const alpha = smoothStep(p / 0.22) * (1 - smoothStep((p - 0.28) / 0.72));
          outerMat.opacity = alpha * 0.78;
          innerMat.opacity = alpha * 0.5;

          glint.scale.set(84 + eased * 286, Math.max(2, (1 - eased) * 10 + 2), 1);
          glintMat.opacity = alpha * 0.76;

          return p < 1;
        },
        dispose: () => {
          this.scene.remove(grp);
          this.scene.remove(glint);
          outerMat.dispose();
          innerMat.dispose();
          glintMat.dispose();
        },
      });
    });

  }

  /**
   * STEAL (ขโมย / Captain) — Twin intertwined Azure Whip Ribbons -> Hex Siphon Lock -> Magnetic Spark Pullback
   */
  spawnSteal(from: ScreenPoint, to: ScreenPoint): void {
    if (!this.renderer || this.reducedMotion) return;
    const start = this.toWorld(from);
    const end = this.toWorld(to);
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const dist = Math.hypot(dx, dy) || 1;
    const nx = -dy / dist;
    const ny = dx / dist;

    // Two intertwined curved energy whips
    const segments = 16;
    const ribbons = [
      { sign: 1, amp: Math.min(82, dist * 0.24), color: 0x3ec6ff, thickness: 14 },
      { sign: -1, amp: Math.min(64, dist * 0.19), color: 0x9ceeff, thickness: 8 },
    ];

    ribbons.forEach((rib) => {
      const quads: Mesh[] = [];
      const mat = new MeshBasicMaterial({
        color: rib.color,
        map: this.beamTex,
        transparent: true,
        opacity: 0.92,
        blending: AdditiveBlending,
        depthWrite: false,
      });
      for (let i = 0; i < segments; i += 1) {
        const q = new Mesh(this.planeGeo, mat);
        q.visible = false;
        this.scene.add(q);
        quads.push(q);
      }

      let time = 0;
      const duration = 0.68;
      this.enqueueAnimation({
        update: (dt) => {
          time += dt;
          const p = Math.min(1, time / duration);
          // Whip extends 0..0.38, holds & siphons 0.38..0.75, retracts back to thief 0.75..1
          const headT = p < 0.36 ? p / 0.36 : 1;
          const tailT = p > 0.56 ? (p - 0.56) / 0.44 : 0;

          for (let i = 0; i < segments; i += 1) {
            const u0 = tailT + (headT - tailT) * (i / segments);
            const u1 = tailT + (headT - tailT) * ((i + 1) / segments);
            if (u1 <= u0 + 0.001) {
              quads[i].visible = false;
              continue;
            }
            quads[i].visible = true;
            const wave0 = Math.sin(u0 * Math.PI) * Math.sin(u0 * Math.PI * 2 + time * 14) * rib.amp * rib.sign * (1 - p * 0.45);
            const wave1 = Math.sin(u1 * Math.PI) * Math.sin(u1 * Math.PI * 2 + time * 14) * rib.amp * rib.sign * (1 - p * 0.45);
            const ax = start.x + dx * u0 + nx * wave0;
            const ay = start.y + dy * u0 + ny * wave0;
            const bx = start.x + dx * u1 + nx * wave1;
            const by = start.y + dy * u1 + ny * wave1;
            const taper = Math.sin(((i + 0.5) / segments) * Math.PI);
            this.placeBeamQuad(quads[i], ax, ay, bx, by, rib.thickness * (0.45 + taper * 0.85), 88);
          }

          mat.opacity = p < 0.12 ? p / 0.12 : p > 0.72 ? Math.max(0, 1 - (p - 0.72) / 0.28) : 0.92;
          return p < 1;
        },
        dispose: () => {
          for (const q of quads) this.scene.remove(q);
          mat.dispose();
        },
      });
    });

    // Siphon hex lock at victim + magnetic pull sparks returning to thief
    this.spawnShockwave(to, 0x4cc9ff, 2.0, true, 0.54, 0.16);
    this.spawnSigil(to, 0x70dcff, 145, 0.58, -3.2, 0.16);
    this.spawnBurst(to, 0x4cc9ff, 20, 145, 10, 0.5);

    // 10 glowing siphon orbs streaming back from victim -> thief
    for (let i = 0; i < 10; i += 1) {
      const orbMat = new MeshBasicMaterial({
        color: i % 3 === 0 ? 0xffdf82 : 0x6ce0ff,
        map: this.glowTex,
        transparent: true,
        opacity: 0,
        blending: AdditiveBlending,
        depthWrite: false,
      });
      const orb = new Mesh(this.planeGeo, orbMat);
      const orbSize = i % 3 === 0 ? 22 : 16;
      orb.scale.set(orbSize, orbSize, 1);
      orb.visible = false;
      this.scene.add(orb);

      const delay = 0.2 + i * 0.032;
      const duration = 0.42;
      const arcSign = i % 2 === 0 ? 1 : -1;
      const arcAmp = (28 + (i % 4) * 14) * arcSign;
      let time = -delay;

      this.enqueueAnimation({
        update: (dt) => {
          time += dt;
          if (time < 0) return true;
          orb.visible = true;
          const p = Math.min(1, time / duration);
          const eased = p * p; // accelerates into thief's hand
          const bx = end.x + (start.x - end.x) * eased + nx * Math.sin(p * Math.PI) * arcAmp;
          const by = end.y + (start.y - end.y) * eased + ny * Math.sin(p * Math.PI) * arcAmp;
          orb.position.set(bx, by, 94);
          orbMat.opacity = Math.sin(p * Math.PI);
          if (p >= 1 && i === 9) {
            this.spawnFlash(from, 0x62d4ff, 115, 0.3, 94);
            this.spawnBurst(from, 0x62d4ff, 18, 120, 9, 0.44);
            return false;
          }
          return p < 1;
        },
        dispose: () => {
          this.scene.remove(orb);
          orbMat.dispose();
        },
      });
    }
  }

  /**
   * CHALLENGE (ท้าทาย) — Crackling Amber-Gold Judgment Lightning + Crossed Clash Seal
   */
  spawnChallenge(from: ScreenPoint, to: ScreenPoint): void {
    if (!this.renderer || this.reducedMotion) return;
    const start = this.toWorld(from);
    const end = this.toWorld(to);
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const dist = Math.hypot(dx, dy) || 1;
    const nx = -dy / dist;
    const ny = dx / dist;

    // Origin spark
    this.spawnFlash(from, 0xffb347, 105, 0.28, 90);

    // Multi-segment crackling lightning bolt (outer amber glow + bright white-gold core)
    const segs = 10;
    const outerMat = new MeshBasicMaterial({
      color: 0xff8528,
      map: this.beamTex,
      transparent: true,
      opacity: 0.95,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    const innerMat = new MeshBasicMaterial({
      color: 0xfff6d8,
      map: this.beamTex,
      transparent: true,
      opacity: 1,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    const outerQuads: Mesh[] = [];
    const innerQuads: Mesh[] = [];
    for (let i = 0; i < segs; i += 1) {
      const oq = new Mesh(this.planeGeo, outerMat);
      const iq = new Mesh(this.planeGeo, innerMat);
      this.scene.add(oq, iq);
      outerQuads.push(oq);
      innerQuads.push(iq);
    }

    const rebuildBolt = (jitterAmp: number) => {
      const pts: { x: number; y: number }[] = [{ x: start.x, y: start.y }];
      for (let i = 1; i < segs; i += 1) {
        const u = i / segs;
        const env = Math.sin(u * Math.PI);
        const offset = (Math.random() - 0.5) * 2 * jitterAmp * env;
        pts.push({
          x: start.x + dx * u + nx * offset,
          y: start.y + dy * u + ny * offset,
        });
      }
      pts.push({ x: end.x, y: end.y });
      for (let i = 0; i < segs; i += 1) {
        this.placeBeamQuad(outerQuads[i], pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y, 24, 96);
        this.placeBeamQuad(innerQuads[i], pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y, 8, 98);
      }
    };

    rebuildBolt(Math.min(48, dist * 0.14));

    let time = 0;
    let flickerAccum = 0;
    const duration = 0.52;
    this.enqueueAnimation({
      update: (dt) => {
        time += dt;
        flickerAccum += dt;
        const p = Math.min(1, time / duration);
        if (flickerAccum > 0.055) {
          flickerAccum = 0;
          rebuildBolt(Math.min(48, dist * 0.14) * (1 - p * 0.35));
        }
        const flicker = 0.72 + Math.random() * 0.28;
        const fade = p < 0.12 ? p / 0.12 : Math.max(0, 1 - (p - 0.12) / 0.88);
        outerMat.opacity = fade * flicker * 0.92;
        innerMat.opacity = fade * flicker;
        return p < 1;
      },
      dispose: () => {
        for (const q of outerQuads) this.scene.remove(q);
        for (const q of innerQuads) this.scene.remove(q);
        outerMat.dispose();
        innerMat.dispose();
      },
    });

    // Crossed judgment clash blades at target
    const targetWorld = this.toWorld(to);
    [0.78, -0.78].forEach((rot, idx) => {
      const bMat = new MeshBasicMaterial({
        color: idx === 0 ? 0xffbf52 : 0xfff2c2,
        map: this.streakTex,
        transparent: true,
        opacity: 0,
        blending: AdditiveBlending,
        depthWrite: false,
      });
      const blade = new Mesh(this.planeGeo, bMat);
      blade.position.set(targetWorld.x, targetWorld.y, 105);
      blade.rotation.z = rot;
      this.scene.add(blade);

      let bt = -idx * 0.04;
      const bDur = 0.42;
      this.enqueueAnimation({
        update: (dt) => {
          bt += dt;
          if (bt < 0) {
            blade.visible = false;
            return true;
          }
          blade.visible = true;
          const bp = Math.min(1, bt / bDur);
          const eased = 1 - (1 - bp) ** 3;
          blade.scale.set(60 + eased * 185, Math.max(4, (1 - bp * 0.65) * 26), 1);
          bMat.opacity = bp < 0.18 ? bp / 0.18 : Math.max(0, 1 - (bp - 0.18) / 0.82);
          return bp < 1;
        },
        dispose: () => {
          this.scene.remove(blade);
          bMat.dispose();
        },
      });
    });

    this.spawnFlash(to, 0xffd275, 195, 0.38, 102);
    this.spawnSigil(to, 0xffb648, 185, 0.6, 2.8, 0.04);
    this.spawnShockwave(to, 0xff9d3b, 2.5, true, 0.52, 0.04);
    this.spawnShards(to, 0xffb84d, 8, 200);
    this.spawnBurst(to, 0xffa83e, 34, 210, 11, 0.6);
    this.spawnBurst(to, 0xfff0b8, 18, 155, 8, 0.48);
  }

  /** Unified dispatcher kept for backwards compatibility */
  spawnStrike(from: ScreenPoint, to: ScreenPoint, kind: "coup" | "assassinate" | "steal" | "challenge"): void {
    if (kind === "coup") return this.spawnCoup(from, to);
    if (kind === "assassinate") return this.spawnAssassinate(from, to);
    if (kind === "steal") return this.spawnSteal(from, to);
    return this.spawnChallenge(from, to);
  }

  spawnShockwave(point: ScreenPoint, color: number, maxScale = 2.2, hex = false, duration = 0.54, delay = 0): void {
    if (!this.renderer || this.reducedMotion) return;
    const pos = this.toWorld(point);
    const mat = new MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new Mesh(hex ? this.hexRingGeo : this.ringGeo, mat);
    mesh.position.set(pos.x, pos.y, 75);
    this.scene.add(mesh);

    let time = -delay;
    this.enqueueAnimation({
      update: (dt) => {
        time += dt;
        if (time < 0) {
          mesh.visible = false;
          return true;
        }
        mesh.visible = true;
        const p = Math.min(1, time / duration);
        const eased = 1 - (1 - p) ** 3;
        mesh.scale.setScalar(0.32 + eased * maxScale);
        if (hex) mesh.rotation.z += dt * 2.6;
        mat.opacity = (1 - p) ** 1.3 * 0.92;
        return p < 1;
      },
      dispose: () => {
        this.scene.remove(mesh);
        mat.dispose();
      },
    });
  }

  spawnBlockShield(point: ScreenPoint): void {
    this.spawnFlash(point, 0x8be89c, 150, 0.34, 88);
    this.spawnSigil(point, 0x94e89f, 165, 0.62, -1.9);
    this.spawnShockwave(point, 0x8ae095, 2.3, true, 0.56);
    this.spawnBurst(point, 0xa8f2b2, 26, 135, 10, 0.58);
  }

  /** Rebounding emerald ward when a block holds and stops the action */
  spawnBlockHeld(point: ScreenPoint): void {
    if (!this.renderer || this.reducedMotion) return;
    this.spawnFlash(point, 0xa8f5b8, 128, 0.3, 90);
    this.spawnShockwave(point, 0x7be090, 2.6, true, 0.52);
    this.spawnShockwave(point, 0xd4ffe0, 1.85, false, 0.42, 0.07);
    this.spawnBurst(point, 0x9cf0a8, 18, 118, 8, 0.46);
  }

  /** Subtle role-claim aura for Duke (Tax) & Ambassador (Exchange claim) */
  spawnRoleAura(point: ScreenPoint, color: number): void {
    if (!this.renderer || this.reducedMotion) return;
    this.spawnFlash(point, color, 135, 0.32, 86);
    this.spawnSigil(point, color, 150, 0.58, 2.1);
    this.spawnShockwave(point, color, 2.0, false, 0.48);
    this.spawnBurst(point, color, 18, 125, 9, 0.48);
  }

  /** Restrained pale-gold ripple when Foreign Aid is requested (signals Duke block window) */
  spawnForeignAidPulse(point: ScreenPoint): void {
    if (!this.renderer || this.reducedMotion) return;
    this.spawnFlash(point, 0xf2d998, 92, 0.28, 84);
    this.spawnShockwave(point, 0xe8c776, 1.85, false, 0.46);
    this.spawnBurst(point, 0xffe4a3, 10, 95, 7, 0.4);
  }

  /** EXAMINE (Inquisitor) — Focused amber investigative beam sweeping from actor to target */
  spawnExamine(from: ScreenPoint, to: ScreenPoint): void {
    if (!this.renderer || this.reducedMotion) return;
    const start = this.toWorld(from);
    const end = this.toWorld(to);
    const control = { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 + 44 };
    const segments = 18;
    const outerGeo = makeRibbonGeometry(segments);
    const coreGeo = makeRibbonGeometry(segments);
    const outerMat = new MeshBasicMaterial({
      color: 0xe69c4c,
      transparent: true,
      opacity: 0.82,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    const coreMat = new MeshBasicMaterial({
      color: 0xfff0c8,
      transparent: true,
      opacity: 0.94,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    const outer = new Mesh(outerGeo, outerMat);
    const core = new Mesh(coreGeo, coreMat);
    outer.position.set(start.x, start.y, 92);
    core.position.set(start.x, start.y, 93);
    this.scene.add(outer, core);

    this.spawnFlash(from, 0xf2b56b, 74, 0.24, 90);

    let time = 0;
    const duration = 0.36;
    this.enqueueAnimation({
      update: (dt) => {
        time += dt;
        const p = Math.min(1, time / duration);
        const eased = smoothStep(p);
        updateBezierRibbon(outerGeo, segments, start, control, end, eased, 22);
        updateBezierRibbon(coreGeo, segments, start, control, end, eased, 6);
        const fade = 1 - smoothStep((p - 0.72) / 0.28);
        outerMat.opacity = 0.8 * fade;
        coreMat.opacity = 0.92 * fade;

        if (p >= 1) {
          this.spawnFlash(to, 0xffd28a, 130, 0.3, 96);
          this.spawnSigil(to, 0xe69c4c, 155, 0.58, 2.4);
          this.spawnShockwave(to, 0xf0aa58, 2.1, true, 0.48);
          this.spawnBurst(to, 0xffcf82, 18, 128, 8, 0.46);
          this.spawnGazeScanline(to);
          return false;
        }
        return true;
      },
      dispose: () => {
        this.scene.remove(outer, core);
        outerGeo.dispose();
        coreGeo.dispose();
        outerMat.dispose();
        coreMat.dispose();
      },
    });
  }

  /** Vertical amber scanline sweeping across the examined target */
  private spawnGazeScanline(targetPoint: ScreenPoint): void {
    if (!this.renderer || this.reducedMotion) return;
    const pos = this.toWorld(targetPoint);
    const haloMat = new MeshBasicMaterial({
      color: 0xe69c4c,
      map: this.beamTex,
      transparent: true,
      opacity: 0,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    const lineMat = new MeshBasicMaterial({
      color: 0xfff0c8,
      map: this.beamTex,
      transparent: true,
      opacity: 0,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    const halo = new Mesh(this.planeGeo, haloMat);
    const line = new Mesh(this.planeGeo, lineMat);
    halo.scale.set(116, 36, 1);
    line.scale.set(124, 5, 1);
    halo.position.set(pos.x, pos.y + 52, 99);
    line.position.set(pos.x, pos.y + 52, 100);
    this.scene.add(halo, line);

    let time = 0;
    const duration = 0.68;
    this.enqueueAnimation({
      update: (dt) => {
        time += dt;
        const p = Math.min(1, time / duration);
        const eased = smoothStep(p);
        const y = pos.y + 52 - eased * 104;
        const alpha = Math.sin(p * Math.PI);
        halo.position.y = y;
        line.position.y = y;
        haloMat.opacity = alpha * 0.46;
        lineMat.opacity = alpha * 0.92;
        return p < 1;
      },
      dispose: () => {
        this.scene.remove(halo, line);
        haloMat.dispose();
        lineMat.dispose();
      },
    });
  }

  /** EXCHANGE (Ambassador / Inquisitor) — Twin emerald currents trading between deck and player */
  spawnExchangeSwirl(deckPoint: ScreenPoint, playerPoint: ScreenPoint): void {
    if (!this.renderer || this.reducedMotion) return;
    const a = this.toWorld(deckPoint);
    const b = this.toWorld(playerPoint);
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const dist = Math.hypot(dx, dy) || 1;
    const nx = -dy / dist;
    const ny = dx / dist;
    const bend = Math.min(72, Math.max(36, dist * 0.24));

    const arcs = [
      { from: a, to: b, sign: 1, color: 0x76b874, delay: 0 },
      { from: b, to: a, sign: -1, color: 0xa8e8a6, delay: 0.07 },
    ];

    arcs.forEach((arc) => {
      const orbMat = new MeshBasicMaterial({
        color: arc.color,
        map: this.glowTex,
        transparent: true,
        opacity: 0,
        blending: AdditiveBlending,
        depthWrite: false,
      });
      const orb = new Mesh(this.planeGeo, orbMat);
      orb.scale.set(24, 24, 1);
      orb.visible = false;
      this.scene.add(orb);

      const ctrlX = (arc.from.x + arc.to.x) / 2 + nx * bend * arc.sign;
      const ctrlY = (arc.from.y + arc.to.y) / 2 + ny * bend * arc.sign;
      let time = -arc.delay;
      const duration = 0.46;
      let trailAccum = 0;

      this.enqueueAnimation({
        update: (dt) => {
          time += dt;
          if (time < 0) return true;
          orb.visible = true;
          const p = Math.min(1, time / duration);
          const eased = smoothStep(p);
          const inv = 1 - eased;
          const x = inv * inv * arc.from.x + 2 * inv * eased * ctrlX + eased * eased * arc.to.x;
          const y = inv * inv * arc.from.y + 2 * inv * eased * ctrlY + eased * eased * arc.to.y;
          orb.position.set(x, y, 94);
          orbMat.opacity = Math.sin(p * Math.PI) * 0.95;

          trailAccum += dt;
          if (trailAccum > 0.045 && p < 0.9) {
            trailAccum = 0;
            this.spawnBurst(this.toScreen(x, y), arc.color, 3, 44, 6, 0.26);
          }
          if (p >= 1) {
            const dest = arc.sign > 0 ? playerPoint : deckPoint;
            this.spawnFlash(dest, arc.color, 86, 0.24, 90);
            this.spawnBurst(dest, arc.color, 10, 92, 7, 0.36);
            return false;
          }
          return true;
        },
        dispose: () => {
          this.scene.remove(orb);
          orbMat.dispose();
        },
      });
    });

    this.spawnShockwave(playerPoint, 0x76b874, 1.9, false, 0.46, 0.14);
  }

  /** EMBEZZLE (Reformation) — Warm amber-gold siphon streaming from Treasury Reserve to claimant */
  spawnEmbezzle(reservePoint: ScreenPoint, actorPoint: ScreenPoint): void {
    if (!this.renderer || this.reducedMotion) return;
    const start = this.toWorld(reservePoint);
    const end = this.toWorld(actorPoint);
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const dist = Math.hypot(dx, dy) || 1;
    const nx = -dy / dist;
    const ny = dx / dist;

    this.spawnShockwave(reservePoint, 0xe69c4c, 1.9, true, 0.46);
    this.spawnBurst(reservePoint, 0xffcb78, 16, 120, 8, 0.44);

    for (let i = 0; i < 7; i += 1) {
      const orbMat = new MeshBasicMaterial({
        color: i % 2 === 0 ? 0xffd27a : 0xe69c4c,
        map: this.glowTex,
        transparent: true,
        opacity: 0,
        blending: AdditiveBlending,
        depthWrite: false,
      });
      const orb = new Mesh(this.planeGeo, orbMat);
      const size = i % 2 === 0 ? 20 : 15;
      orb.scale.set(size, size, 1);
      orb.visible = false;
      this.scene.add(orb);

      const delay = i * 0.036;
      const duration = 0.42;
      const arcAmp = (22 + (i % 3) * 14) * (i % 2 === 0 ? 1 : -1);
      let time = -delay;

      this.enqueueAnimation({
        update: (dt) => {
          time += dt;
          if (time < 0) return true;
          orb.visible = true;
          const p = Math.min(1, time / duration);
          const eased = p * p;
          const x = start.x + dx * eased + nx * Math.sin(p * Math.PI) * arcAmp;
          const y = start.y + dy * eased + ny * Math.sin(p * Math.PI) * arcAmp;
          orb.position.set(x, y, 94);
          orbMat.opacity = Math.sin(p * Math.PI);
          if (p >= 1 && i === 6) {
            this.spawnFlash(actorPoint, 0xf2b55c, 125, 0.3, 94);
            this.spawnSigil(actorPoint, 0xe69c4c, 145, 0.54, 2.2);
            this.spawnBurst(actorPoint, 0xffd27a, 18, 125, 8, 0.44);
            return false;
          }
          return p < 1;
        },
        dispose: () => {
          this.scene.remove(orb);
          orbMat.dispose();
        },
      });
    }
  }

  /** CONVERT (Reformation) — Faction-colored counter-rotating rings & crest flare on allegiance flip */
  spawnFactionShift(point: ScreenPoint, faction: "loyalist" | "reformist"): void {
    if (!this.renderer || this.reducedMotion) return;
    const primary = faction === "loyalist" ? 0xd64a42 : 0x43bde3;
    const highlight = faction === "loyalist" ? 0xff9d94 : 0x9cecff;
    this.spawnFlash(point, highlight, 138, 0.34, 92);
    this.spawnSigil(point, primary, 155, 0.62, faction === "loyalist" ? 2.4 : -2.4);
    this.spawnShockwave(point, primary, 2.25, true, 0.54);
    this.spawnShockwave(point, highlight, 1.65, false, 0.42, 0.08);
    this.spawnBurst(point, highlight, 22, 138, 9, 0.52);
  }

  /** CHALLENGE PROVEN — Bright royal-gold seal stamp on the truthful claimant */
  spawnProofSeal(point: ScreenPoint): void {
    if (!this.renderer || this.reducedMotion) return;
    this.spawnFlash(point, 0xfff2cc, 150, 0.36, 98);
    this.spawnSigil(point, 0xffd77a, 175, 0.66, 2.0);
    this.spawnShockwave(point, 0xffe49e, 2.4, false, 0.52);
    this.spawnBurst(point, 0xffe08a, 24, 148, 9, 0.54);
  }

  /** CHALLENGE CAUGHT — Crimson shatter shards on the exposed bluffer */
  spawnBluffShatter(point: ScreenPoint): void {
    if (!this.renderer || this.reducedMotion) return;
    this.spawnFlash(point, 0xff6b5e, 140, 0.32, 98);
    this.spawnShockwave(point, 0xd94842, 2.2, true, 0.48);
    this.spawnShards(point, 0xe8584f, 10, 195);
    this.spawnBurst(point, 0xff7b6b, 22, 160, 9, 0.5);
  }

  /** REVEAL / ELIMINATED — Rising ember burn wave dissolving into drifting ash and sparks */
  spawnAshDissolve(point: ScreenPoint, intense = false): void {
    if (!this.renderer || this.reducedMotion) return;
    const pos = this.toWorld(point);
    const width = intense ? 136 : 108;
    const travel = intense ? 118 : 96;
    const duration = intense ? 0.95 : 0.78;

    this.spawnShockwave(point, intense ? 0xd94238 : 0xe95f55, intense ? 2.8 : 2.2, false, intense ? 0.62 : 0.5);
    this.spawnFlash(point, intense ? 0xff7c38 : 0xff9a4a, intense ? 148 : 112, 0.34, 92);

    const glowMat = new MeshBasicMaterial({
      color: 0xff6a28,
      map: this.beamTex,
      transparent: true,
      opacity: 0,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    const coreMat = new MeshBasicMaterial({
      color: 0xffe29c,
      map: this.beamTex,
      transparent: true,
      opacity: 0,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    const glow = new Mesh(this.planeGeo, glowMat);
    const core = new Mesh(this.planeGeo, coreMat);
    glow.scale.set(width, intense ? 34 : 26, 1);
    core.scale.set(width * 0.92, intense ? 9 : 7, 1);
    glow.position.set(pos.x, pos.y - travel / 2, 95);
    core.position.set(pos.x, pos.y - travel / 2, 96);
    this.scene.add(glow, core);

    let time = 0;
    let emitAccum = 0;
    this.enqueueAnimation({
      update: (dt) => {
        time += dt;
        const p = Math.min(1, time / duration);
        const eased = smoothStep(p);
        const y = pos.y - travel / 2 + eased * travel;
        const alpha = smoothStep(p / 0.16) * (1 - smoothStep((p - 0.66) / 0.34));
        glow.position.y = y;
        core.position.y = y;
        glowMat.opacity = alpha * 0.78;
        coreMat.opacity = alpha * 0.95;

        emitAccum += dt;
        const emitInterval = intense ? 0.04 : 0.055;
        if (emitAccum >= emitInterval && p < 0.88) {
          emitAccum = 0;
          const screenPt = this.toScreen(pos.x + (Math.random() - 0.5) * (width * 0.72), y);
          this.spawnBurst(screenPt, Math.random() > 0.32 ? 0xff9e4a : 0xb5aa9e, intense ? 5 : 3, 72, intense ? 7.5 : 6, 0.52);
        }
        return p < 1;
      },
      dispose: () => {
        this.scene.remove(glow, core);
        glowMat.dispose();
        coreMat.dispose();
      },
    });
  }

  /**
   * VICTORY — Royal Golden Sigil + 3D Gold Coin Fountain + Confetti Shards + Staggered Fireworks
   */
  spawnVictory(winnerPoint?: ScreenPoint | null): void {
    if (!this.renderer || this.reducedMotion) return;
    const focal: ScreenPoint = winnerPoint ?? { x: this.w / 2, y: this.h * 0.42 };
    const stageCenter: ScreenPoint = { x: this.w / 2, y: this.h * 0.39 };

    // 1. Large stage-wide flare, then a royal golden seal at the winner
    this.spawnFlash(stageCenter, 0xffe7ae, 310, 0.72, 110);
    this.spawnShockwave(stageCenter, 0xffd678, 5.4, false, 1.02, 0.06);
    this.spawnBurst(stageCenter, 0xffedbf, 48, 240, 13, 0.92);
    this.spawnFlash(focal, 0xfff5d4, 340, 0.62, 108);
    this.spawnFlash(focal, 0xffc857, 420, 0.84, 104);
    this.spawnSigil(focal, 0xffe08a, 330, 1.2, 1.4, 0);
    this.spawnSigil(focal, 0xffb84d, 260, 1.0, -1.8, 0.12);
    this.spawnShockwave(focal, 0xffe08a, 5.0, false, 0.92, 0);
    this.spawnShockwave(focal, 0xffb648, 3.9, true, 0.86, 0.1);
    this.spawnShockwave(focal, 0xfff3c8, 3.1, false, 0.8, 0.2);

    // 2. Brighter 3D gold coin fountain erupting across the stage
    const coinCount = 22;
    for (let i = 0; i < coinCount; i += 1) {
      const outerMat = new MeshStandardMaterial({
        color: i % 3 === 0 ? 0xffe694 : 0xf4c960,
        metalness: 0.9,
        roughness: 0.16,
        emissive: new Color(0xf4c960).multiplyScalar(0.32),
        transparent: true,
        opacity: 1,
      });
      const innerMat = new MeshBasicMaterial({
        map: this.coinFace,
        transparent: true,
        opacity: 1,
      });
      const group = new Group();
      group.add(new Mesh(this.coinGeo, outerMat), new Mesh(this.coinInnerGeo, innerMat));
      group.rotation.x = Math.PI / 2;

      const startX = (Math.random() - 0.5) * Math.min(this.w * 0.48, 440);
      const startY = -this.h * 0.44;
      group.position.set(startX, startY, 65 + Math.random() * 40);
      group.visible = false;
      this.scene.add(group);

      const delay = i * 0.048;
      const duration = 1.65 + Math.random() * 0.45;
      let vx = (Math.random() - 0.5) * Math.min(this.w * 0.65, 520);
      let vy = 560 + Math.random() * 290;
      const spinY = (Math.random() > 0.5 ? 1 : -1) * (10 + Math.random() * 8);
      const spinZ = (Math.random() - 0.5) * 9;
      const baseScale = 0.95 + Math.random() * 0.5;
      let time = -delay;

      this.enqueueAnimation({
        update: (dt) => {
          time += dt;
          if (time < 0) return true;
          group.visible = true;
          const p = Math.min(1, time / duration);
          vx *= 0.992;
          vy -= 680 * dt;
          group.position.x += vx * dt;
          group.position.y += vy * dt;
          group.rotation.y += spinY * dt;
          group.rotation.z += spinZ * dt;
          group.scale.setScalar(baseScale * (p < 0.1 ? p / 0.1 : 1));
          const alpha = p > 0.74 ? Math.max(0, 1 - (p - 0.74) / 0.26) : 1;
          outerMat.opacity = alpha;
          innerMat.opacity = alpha;
          return p < 1;
        },
        dispose: () => {
          this.scene.remove(group);
          outerMat.dispose();
          innerMat.dispose();
        },
      });
    }

    // 3. Tumbling royal gold and champagne confetti
    const shardPalette = [0xffdf7a, 0xfff4d0, 0xf2b54b, 0xff9e68, 0xd8a84a];
    for (let i = 0; i < 42; i += 1) {
      const col = shardPalette[i % shardPalette.length];
      const mat = new MeshStandardMaterial({
        color: col,
        metalness: 0.85,
        roughness: 0.2,
        emissive: new Color(col).multiplyScalar(0.38),
        transparent: true,
        opacity: 1,
      });
      const mesh = new Mesh(this.shardGeo, mat);
      const sx = 0.6 + Math.random() * 0.85;
      mesh.scale.set(sx, sx * 1.6, sx * 0.45);
      const originX = (Math.random() - 0.5) * Math.min(this.w * 0.85, 900);
      const originY = this.h * 0.54 + Math.random() * 60;
      mesh.position.set(originX, originY, 85);
      mesh.visible = false;
      this.scene.add(mesh);

      const delay = Math.random() * 0.65;
      const duration = 2.0 + Math.random() * 0.9;
      let vx = (Math.random() - 0.5) * 140;
      let vy = -(90 + Math.random() * 140);
      const swayPhase = Math.random() * Math.PI * 2;
      const rx = (Math.random() - 0.5) * 10;
      const ry = (Math.random() - 0.5) * 10;
      let time = -delay;

      this.enqueueAnimation({
        update: (dt) => {
          time += dt;
          if (time < 0) return true;
          mesh.visible = true;
          const p = Math.min(1, time / duration);
          vy = Math.max(-280, vy - 120 * dt);
          mesh.position.x += (vx + Math.sin(time * 4.2 + swayPhase) * 45) * dt;
          mesh.position.y += vy * dt;
          mesh.rotation.x += rx * dt;
          mesh.rotation.y += ry * dt;
          mat.opacity = p > 0.72 ? Math.max(0, 1 - (p - 0.72) / 0.28) : 1;
          return p < 1;
        },
        dispose: () => {
          this.scene.remove(mesh);
          mat.dispose();
        },
      });
    }

    // 4. Staggered Royal Firework Spark Bursts
    const fireworks: { delay: number; pt: ScreenPoint; col: number }[] = [
      { delay: 0.04, pt: focal, col: 0xffdf7a },
      { delay: 0.28, pt: { x: this.w * 0.26, y: this.h * 0.28 }, col: 0xffe8a3 },
      { delay: 0.54, pt: { x: this.w * 0.74, y: this.h * 0.26 }, col: 0xffb36b },
      { delay: 0.84, pt: { x: this.w * 0.5, y: this.h * 0.22 }, col: 0xfff4cc },
      { delay: 1.08, pt: { x: this.w * 0.14, y: this.h * 0.44 }, col: 0xffd77a },
      { delay: 1.26, pt: { x: this.w * 0.86, y: this.h * 0.44 }, col: 0xffd77a },
    ];
    for (const fw of fireworks) {
      let elapsed = 0;
      let fired = false;
      this.enqueueAnimation({
        update: (dt) => {
          elapsed += dt;
          if (!fired && elapsed >= fw.delay) {
            fired = true;
            this.spawnFlash(fw.pt, fw.col, 190, 0.36, 102);
            this.spawnShockwave(fw.pt, fw.col, 2.3, false, 0.56);
            this.spawnBurst(fw.pt, fw.col, 38, 230, 12, 0.82);
            this.spawnBurst(fw.pt, 0xffffff, 14, 150, 8, 0.62);
            return false;
          }
          return !fired;
        },
        dispose: () => {},
      });
    }
  }

  spawnBurst(point: ScreenPoint, color: number, count = 24, speed = 150, size = 10, duration = 0.62): void {
    if (!this.renderer || this.reducedMotion) return;
    const origin = this.toWorld(point);
    const positions = new Float32Array(count * 3);
    const vel = new Float32Array(count * 2);
    for (let i = 0; i < count; i += 1) {
      positions[i * 3] = origin.x;
      positions[i * 3 + 1] = origin.y;
      positions[i * 3 + 2] = 90;
      const angle = Math.random() * Math.PI * 2;
      const mag = speed * (0.3 + Math.random() * 0.9);
      vel[i * 2] = Math.cos(angle) * mag;
      vel[i * 2 + 1] = Math.sin(angle) * mag;
    }
    const geo = new BufferGeometry();
    geo.setAttribute("position", new BufferAttribute(positions, 3));
    const mat = new PointsMaterial({
      color,
      map: this.glowTex,
      size,
      transparent: true,
      opacity: 0.95,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    const points = new Points(geo, mat);
    this.scene.add(points);

    let time = 0;
    this.enqueueAnimation({
      update: (dt) => {
        time += dt;
        const p = Math.min(1, time / duration);
        const attr = geo.getAttribute("position") as BufferAttribute;
        for (let i = 0; i < count; i += 1) {
          vel[i * 2] *= 0.94;
          vel[i * 2 + 1] = vel[i * 2 + 1] * 0.94 - 165 * dt;
          attr.setXYZ(i, attr.getX(i) + vel[i * 2] * dt, attr.getY(i) + vel[i * 2 + 1] * dt, 90);
        }
        attr.needsUpdate = true;
        mat.opacity = Math.max(0, 1 - p * p);
        return p < 1;
      },
      dispose: () => {
        this.scene.remove(points);
        geo.dispose();
        mat.dispose();
      },
    });
  }

  private loop(now: number): void {
    if (!this.shouldRunLoop()) {
      this.raf = 0;
      return;
    }
    // Only the embers are moving: draw at most every AMBIENT_FRAME_MS. The skipped frames are not
    // booked, so the next step moves the embers by the full elapsed time.
    if (this.animations.length === 0 && now - this.lastAmbientFrame < AMBIENT_FRAME_MS) {
      this.raf = requestAnimationFrame((t) => this.loop(t));
      return;
    }
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;
    this.lastAmbientFrame = now;

    if (this.ambientEmbers && this.shouldRunEmbers()) {
      const attr = this.ambientEmbers.geometry.getAttribute("position") as BufferAttribute;
      for (let i = 0; i < attr.count; i += 1) {
        let x = attr.getX(i) + this.emberVel[i * 2] * dt;
        let y = attr.getY(i) + this.emberVel[i * 2 + 1] * dt;
        if (y > this.h / 2 + 20) {
          y = -this.h / 2 - 20;
          x = (Math.random() - 0.5) * this.w;
        }
        attr.setXY(i, x, y);
      }
      attr.needsUpdate = true;
    }

    for (let i = this.animations.length - 1; i >= 0; i -= 1) {
      const keep = this.animations[i].update(dt, now);
      if (!keep) {
        this.animations[i].dispose();
        this.animations.splice(i, 1);
      }
    }

    this.renderer?.render(this.scene, this.camera);
    if (this.shouldRunLoop()) {
      this.raf = requestAnimationFrame((t) => this.loop(t));
    } else {
      this.raf = 0;
      if (this.renderer && this.animations.length === 0 && !this.shouldRunEmbers()) {
        this.renderer.domElement.style.display = "none";
      }
    }
  }

  dispose(): void {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    window.removeEventListener("resize", this.onResizeBound);
    document.removeEventListener("visibilitychange", this.onVisibilityBound);
    for (const anim of this.animations) anim.dispose();
    this.animations = [];
    // The stand-ins share the six geometries disposed just below; everything else they hold was made for them.
    const shared = new Set<BufferGeometry>([this.coinGeo, this.coinInnerGeo, this.ringGeo, this.hexRingGeo, this.planeGeo, this.shardGeo]);
    for (const object of this.warmupObjects) {
      object.traverse((child) => {
        const drawable = child as Mesh;
        const material = drawable.material as { dispose: () => void } | { dispose: () => void }[] | undefined;
        if (Array.isArray(material)) for (const item of material) item.dispose();
        else material?.dispose();
        if (drawable.geometry && !shared.has(drawable.geometry)) drawable.geometry.dispose();
      });
    }
    this.warmupObjects = [];
    this.coinFace.dispose();
    this.coinGeo.dispose();
    this.coinInnerGeo.dispose();
    this.ringGeo.dispose();
    this.hexRingGeo.dispose();
    this.planeGeo.dispose();
    this.shardGeo.dispose();
    this.glowTex.dispose();
    this.streakTex.dispose();
    this.crescentTex.dispose();
    this.sigilTex.dispose();
    this.beamTex.dispose();
    if (this.ambientEmbers) {
      this.ambientEmbers.geometry.dispose();
      (this.ambientEmbers.material as PointsMaterial).dispose();
    }
    this.renderer?.dispose();
    this.renderer?.domElement.remove();
    this.renderer = null;
  }
}
