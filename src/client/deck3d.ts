import { PerspectiveCamera, Scene } from "three";
import { CSS3DObject, CSS3DRenderer } from "three/addons/renderers/CSS3DRenderer.js";

export interface DealPlayerSlot {
  id: string;
  name: string;
}

export function startThreeDeckShuffle(
  node: HTMLElement,
  players: DealPlayerSlot[],
  myIndex: number,
  onPhaseChange: (phase: number) => void,
  onSound: (kind: "shuffle" | "deal") => void,
  onComplete: () => void,
): () => void {
  const scene = new Scene();
  const camera = new PerspectiveCamera(40, 1, 1, 4000);
  const renderer = new CSS3DRenderer();
  renderer.domElement.style.position = "absolute";
  renderer.domElement.style.inset = "0";
  node.append(renderer.domElement);

  const cards: { obj: CSS3DObject; seatIdx: number; cardIdx: number; isMine: boolean; nameEl: HTMLElement | null }[] = [];
  players.forEach((player, seatIdx) => {
    for (let cardIdx = 0; cardIdx < 2; cardIdx += 1) {
      const el = document.createElement("div");
      el.className = "deck3d-card";
      const topMark = document.createElement("span");
      topMark.className = "deck3d-card__mark";
      topMark.textContent = "✦";
      const title = document.createElement("b");
      title.textContent = "COUP";
      const bottomMark = document.createElement("span");
      bottomMark.className = "deck3d-card__mark";
      bottomMark.textContent = "✦";
      el.append(topMark, title, bottomMark);
      let nameEl: HTMLElement | null = null;
      if (cardIdx === 1) {
        nameEl = document.createElement("em");
        nameEl.className = "deck3d-card__name";
        nameEl.textContent = player.name;
        el.append(nameEl);
      }
      const obj = new CSS3DObject(el);
      scene.add(obj);
      cards.push({ obj, seatIdx, cardIdx, isMine: seatIdx === myIndex, nameEl });
    }
  });

  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let frame = 0;
  let w = 0;
  let h = 0;

  function resize() {
    w = node.clientWidth || window.innerWidth || 720;
    h = node.clientHeight || Math.round(window.innerHeight * 0.6) || 420;
    camera.aspect = w / h;
    camera.position.z = h / (2 * Math.tan(Math.PI / 9));
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  }

  const observer = new ResizeObserver(resize);
  observer.observe(node);
  resize();

  const ease = (n: number) => {
    const a = Math.min(1, Math.max(0, n));
    return a * a * (3 - 2 * a);
  };

  const start = performance.now();
  const total = cards.length;
  const cols = players.length <= 4 ? players.length : 3;
  const rows = Math.ceil(players.length / cols);
  let lastPhase = -1;
  let lastRiffle = -1;
  let lastDeal = -1;

  function draw() {
    const t = (performance.now() - start) / 1000;
    const scale = Math.min(w / 840, h / 500, 1.15);

    const phase = t < 1.45 ? 0 : t < 3.85 ? 1 : t < 5.45 ? 2 : 3;
    if (phase !== lastPhase) {
      lastPhase = phase;
      onPhaseChange(phase);
    }
    if (phase === 1) {
      const step = Math.floor((t - 1.45) / 0.14);
      if (step > lastRiffle && step < 16) {
        lastRiffle = step;
        onSound("shuffle");
      }
    } else if (phase === 2) {
      const step = Math.floor((t - 3.85) / 0.13);
      if (step > lastDeal && step < players.length) {
        lastDeal = step;
        onSound("deal");
      }
    }

    cards.forEach((card, i) => {
      const entry = reduce ? 1 : ease((t - i * 0.07) / 0.72);
      const wave = reduce ? 0 : ease((t - 1.45) * 3.2) * ease((3.85 - t) * 3.2);
      const fly = reduce ? 1 : ease((t - 3.85 - i * 0.06) / 0.95);
      const pick = reduce ? 0 : ease((t - 5.45) / 1.15);

      const angle = (t - 1.45) * 5.2 + (i * Math.PI * 2) / total;
      const col = card.seatIdx % cols;
      const row = Math.floor(card.seatIdx / cols);
      const seatX = (col - (cols - 1) / 2) * (cols >= 4 ? 178 : 215);
      const seatY = rows === 1 ? 0 : (row === 0 ? 105 : -105);
      const cardOffsetX = card.cardIdx === 0 ? -18 : 18;
      const cardOffsetRot = card.cardIdx === 0 ? 0.1 : -0.1;

      const lift = card.isMine ? pick : 0;
      const finalMineX = (card.cardIdx === 0 ? -96 : 96) * scale;

      const x =
        ((1 - entry) * (i % 2 ? 480 : -480) +
          (Math.sin(angle) * 210 * wave + (i - total / 2) * 2.5) * (1 - fly) +
          (seatX + cardOffsetX) * fly) *
          scale *
          (1 - lift) +
        finalMineX * lift;
      const y =
        ((1 - entry) * -240 + Math.cos(angle) * 44 * wave + seatY * fly) *
        scale *
        (1 - lift);
      const z =
        (i * 2 + Math.cos(angle) * 120 * wave) * (1 - fly) * scale +
        lift * h * 0.24;

      card.obj.position.set(x, y, z);
      card.obj.rotation.set(
        0.24 * wave,
        Math.cos(angle) * 0.72 * wave,
        (1 - entry) * 1.65 +
          (1 - fly) * (i - total / 2) * 0.045 +
          wave * 0.32 * Math.sin(angle) +
          fly * cardOffsetRot * (1 - lift),
      );
      card.obj.scale.setScalar(scale * (0.9 + lift * 0.28));
      card.obj.element.style.opacity = String(
        card.isMine ? Math.min(1, entry * 1.4) : Math.max(0, Math.min(1, entry * 1.4) * (1 - pick)),
      );
      if (card.nameEl) card.nameEl.style.opacity = String(fly * (1 - pick));
    });

    renderer.render(scene, camera);
    if (t < 6.7) frame = requestAnimationFrame(draw);
    else onComplete();
  }

  frame = requestAnimationFrame(draw);
  return () => {
    cancelAnimationFrame(frame);
    observer.disconnect();
    renderer.domElement.remove();
  };
}
