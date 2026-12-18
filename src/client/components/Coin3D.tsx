import { useEffect, useRef } from "react";
import {
  AmbientLight,
  DirectionalLight,
  ExtrudeGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  OctahedronGeometry,
  PerspectiveCamera,
  PointLight,
  Scene,
  Shape,
  TorusGeometry,
  WebGLRenderer,
} from "three";

interface CoinSubscriber {
  canvas: HTMLCanvasElement;
  reduceMotion: boolean;
}

const RENDER_SIZE = 96;

class SharedCoinEngine {
  private renderer: WebGLRenderer | null = null;
  private scene = new Scene();
  private camera = new PerspectiveCamera(32, 1, 0.1, 20);
  private coinGroup = new Group();
  private subscribers = new Set<CoinSubscriber>();
  private raf = 0;
  private lastTime = 0;
  private lastDraw = 0;
  private initialized = false;
  private coarsePointer = false;
  private visibilityBound = false;

  private init(): boolean {
    if (this.initialized) return Boolean(this.renderer);
    this.initialized = true;
    this.coarsePointer = typeof window !== "undefined" && Boolean(window.matchMedia?.("(pointer: coarse)").matches);
    try {
      this.renderer = new WebGLRenderer({ alpha: true, antialias: !this.coarsePointer, powerPreference: "low-power" });
      this.renderer.setPixelRatio(1);
      this.renderer.setSize(RENDER_SIZE, RENDER_SIZE, false);
    } catch {
      this.renderer = null;
      return false;
    }
    if (!this.visibilityBound && typeof document !== "undefined") {
      this.visibilityBound = true;
      document.addEventListener("visibilitychange", () => this.syncLoop());
    }

    this.camera.position.set(0, 0.14, 4.15);
    const ambient = new AmbientLight(0xfff1cc, 1.45);
    const keyLight = new DirectionalLight(0xffe7a8, 3.4);
    keyLight.position.set(3, 4, 5);
    const rimLight = new PointLight(0xa8d4f0, 2.3, 12);
    rimLight.position.set(-3.2, -1.8, 3.5);
    const warmFill = new PointLight(0xe8a354, 1.9, 10);
    warmFill.position.set(2.5, -2.5, 2.5);
    this.scene.add(ambient, keyLight, rimLight, warmFill, this.coinGroup);

    const shape = new Shape();
    for (let i = 0; i < 8; i += 1) {
      const angle = (i * Math.PI) / 4 + Math.PI / 8;
      const x = Math.cos(angle) * 0.96;
      const y = Math.sin(angle) * 0.96;
      if (i === 0) shape.moveTo(x, y);
      else shape.lineTo(x, y);
    }
    shape.closePath();

    const bodyGeo = new ExtrudeGeometry(shape, {
      depth: 0.24,
      bevelEnabled: true,
      bevelThickness: 0.055,
      bevelSize: 0.045,
      bevelSegments: 3,
    });
    bodyGeo.center();

    const goldMat = new MeshStandardMaterial({ color: 0xe6be68, metalness: 0.88, roughness: 0.22 });
    const highlightMat = new MeshStandardMaterial({ color: 0xfff0be, metalness: 0.92, roughness: 0.15 });

    this.coinGroup.add(new Mesh(bodyGeo, goldMat));

    const ringGeo = new TorusGeometry(0.62, 0.058, 10, 8);
    const gemGeo = new OctahedronGeometry(0.27, 0);
    gemGeo.scale(1, 1, 0.35);

    for (const side of [1, -1]) {
      const ring = new Mesh(ringGeo, highlightMat);
      ring.position.z = side * 0.16;
      ring.rotation.z = Math.PI / 8;
      this.coinGroup.add(ring);

      const gem = new Mesh(gemGeo, highlightMat);
      gem.position.z = side * 0.18;
      this.coinGroup.add(gem);
    }

    this.coinGroup.rotation.set(0.18, 0.35, 0);
    return true;
  }

  subscribe(sub: CoinSubscriber): () => void {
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

  private shouldAnimate(): boolean {
    if (this.coarsePointer) return false;
    if (typeof document !== "undefined" && document.hidden) return false;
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

  private paintOnce(now: number): void {
    if (!this.renderer) return;
    if (!this.shouldAnimate()) {
      this.coinGroup.rotation.set(0.18, 0.38, 0);
    } else {
      const dt = Math.min(0.1, Math.max(0.001, (now - this.lastTime) / 1000));
      this.coinGroup.rotation.y += dt * 1.65;
      this.coinGroup.rotation.x = 0.16 + Math.sin(now * 0.0018) * 0.12;
    }
    this.lastTime = now;
    this.lastDraw = now;
    this.renderer.render(this.scene, this.camera);
    const source = this.renderer.domElement;
    for (const sub of this.subscribers) {
      const ctx = sub.canvas.getContext("2d");
      if (!ctx) continue;
      ctx.clearRect(0, 0, sub.canvas.width, sub.canvas.height);
      ctx.drawImage(source, 0, 0, sub.canvas.width, sub.canvas.height);
    }
  }

  private loop(now: number): void {
    if (this.subscribers.size === 0 || !this.shouldAnimate()) {
      this.raf = 0;
      return;
    }
    const minInterval = this.coarsePointer ? 1000 / 24 : 0;
    if (!minInterval || now - this.lastDraw >= minInterval) {
      this.paintOnce(now);
    }
    this.raf = requestAnimationFrame((t) => this.loop(t));
  }
}

const sharedCoin = new SharedCoinEngine();

export function Coin3D({ size = 22, reduceMotion = false }: { size?: number; reduceMotion?: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const coarse = Boolean(window.matchMedia?.("(pointer: coarse)").matches);
    const dpr = Math.min(window.devicePixelRatio || 1, coarse ? 1.5 : 2);
    canvas.width = Math.round(size * dpr);
    canvas.height = Math.round(size * dpr);
    return sharedCoin.subscribe({ canvas, reduceMotion });
  }, [size, reduceMotion]);

  return (
    <span className="coin-3d-host" style={{ width: size, height: size }} aria-hidden="true">
      <canvas ref={canvasRef} style={{ width: size, height: size, display: "block" }} />
    </span>
  );
}
