import { onResizePerFrame } from "./onResizePerFrame";

/** Paints the prologue sky and city, and returns the function that stops it. */
export function drawCitadel(canvas: HTMLCanvasElement, started: number, duration: number, still: boolean) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return () => {};
  let w = 0, h = 0, frame = 0, last = 0;
  let seed = 1402;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const stars = Array.from({ length: 180 }, () => [rnd(), rnd(), rnd()]);
  const layers = Array.from({ length: 4 }, () => document.createElement("canvas"));

  function resize() {
    // A tab opened in the background can report no size at all, and drawing a 0px canvas throws.
    w = canvas.clientWidth || window.innerWidth || 1;
    h = canvas.clientHeight || window.innerHeight || 1;
    const d = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = w * d;
    canvas.height = h * d;
    ctx!.setTransform(d, 0, 0, d, 0, 0);
    seed = 417;
    const tones = ["#2f2c3a", "#1e1e29", "#13141c", "#08090d"];
    layers.forEach((layer, i) => {
      layer.width = w * d;
      layer.height = h * d;
      const p = layer.getContext("2d");
      if (!p) return;
      p.scale(d, d);
      p.fillStyle = tones[i];
      for (let x = -24; x < w + 64; x += 18 + i * 10 + rnd() * 22) {
        const edge = Math.pow(Math.abs(x / w - 0.5) * 2, 1.8);
        const baseY = h * (0.58 + i * 0.1 - edge * 0.22);
        const towerW = 14 + rnd() * (24 + i * 8);
        const towerH = h * (0.08 + i * 0.03 + rnd() * (0.14 + edge * 0.18));
        p.fillRect(x - towerW / 2, baseY - towerH, towerW, h);
        p.beginPath();
        p.moveTo(x - towerW * 0.58, baseY - towerH);
        p.lineTo(x, baseY - towerH - towerW * (0.9 + rnd() * 1.1));
        p.lineTo(x + towerW * 0.58, baseY - towerH);
        p.closePath();
        p.fill();
      }
    });
  }

  function paint(now: number) {
    if (!still && now - started < duration) frame = requestAnimationFrame(paint);
    if (now - last < 24 && last) return;
    last = now;
    const t = still ? 0.72 : Math.min(1, Math.max(0, (now - started) / duration));
    const cx = w * 0.5;
    const cy = h * (0.31 + 0.2 * (1 - t) ** 3);
    const r = Math.min(w * 0.21, h * 0.145);

    const sky = ctx!.createRadialGradient(cx, cy, 0, cx, cy, h * 0.85);
    sky.addColorStop(0, "#d9884a");
    sky.addColorStop(0.26, "#6b383d");
    sky.addColorStop(0.58, "#1b1d2b");
    sky.addColorStop(1, "#07080c");
    ctx!.fillStyle = sky;
    ctx!.fillRect(0, 0, w, h);

    for (const [a, b, s] of stars) {
      ctx!.fillStyle = `rgba(255,235,196,${0.38 + 0.34 * Math.sin(t * 10 + s * 22)})`;
      ctx!.fillRect(a * w, b * h * 0.62, s * 1.5, s * 1.5);
    }

    const disk = ctx!.createLinearGradient(cx, cy - r, cx, cy + r);
    disk.addColorStop(0, "#fff1c6");
    disk.addColorStop(0.48, "#e39c58");
    disk.addColorStop(1, "#b83b32");
    ctx!.beginPath();
    ctx!.arc(cx, cy, r, 0, Math.PI * 2);
    ctx!.fillStyle = disk;
    ctx!.fill();

    layers.forEach((layer, i) => {
      const z = 1 + t * (i + 1) * 0.036;
      ctx!.drawImage(layer, (w * (1 - z)) / 2, (h * (1 - z)) / 2, w * z, h * z);
      if (i === 3) return;
      const top = h * (0.55 + i * 0.085);
      const fog = ctx!.createLinearGradient(0, top - h * 0.1, 0, top + h * 0.1);
      fog.addColorStop(0, "rgba(218,176,120,0)");
      fog.addColorStop(0.55, "rgba(182,138,94,0.16)");
      fog.addColorStop(1, "rgba(15,16,20,0)");
      ctx!.fillStyle = fog;
      ctx!.fillRect(0, top - h * 0.1, w, h * 0.2);
    });

    const shade = ctx!.createLinearGradient(0, h * 0.38, 0, h);
    shade.addColorStop(0, "rgba(7,8,12,0)");
    shade.addColorStop(0.5, "rgba(7,8,12,0.68)");
    shade.addColorStop(1, "#07080c");
    ctx!.fillStyle = shade;
    ctx!.fillRect(0, 0, w, h);

    for (const [a, b, s] of stars.slice(0, 58)) {
      ctx!.fillStyle = `rgba(255,198,108,${0.28 + s * 0.65})`;
      ctx!.beginPath();
      ctx!.arc(a * w + 16 * Math.sin(t * 7 + b * 20), h * (1.1 - b * 0.36 - t * 0.38 * (0.5 + s)), 0.7 + s * 1.6, 0, Math.PI * 2);
      ctx!.fill();
    }
  }

  const init = () => {
    cancelAnimationFrame(frame);
    resize();
    last = 0;
    paint(performance.now());
  };
  init();
  const stopResize = onResizePerFrame(init);
  return () => {
    cancelAnimationFrame(frame);
    stopResize();
  };
}
