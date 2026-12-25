/**
 * Regenerates the slash sprite sheets in public/assets and their metadata in src/client/three/slashSheets.json.
 * The output is committed, so this only runs when an effect changes. Needs `cwebp` and the slashfx binary
 * (https://github.com/KanghyuckMoon/slashfx, MIT), built at commit 9fc671fbd8fe0f811fb429141528b9ef64b86d11.
 *
 *   bun scripts/slashfx/generate.ts /path/to/slashfx
 */
import { $ } from "bun";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const slashfx = process.argv[2];
if (!slashfx) throw new Error("Usage: bun scripts/slashfx/generate.ts /path/to/slashfx");

const root = resolve(import.meta.dir, "../..");
const sheets = {
  assassinate: { element: join(import.meta.dir, "blood.toml"), path: "rising" },
  coup: { element: "fire", path: "overhead" },
};
const variants = [
  { suffix: "", cell: 256 },
  { suffix: "-small", cell: 160 },
];

const work = mkdtempSync(join(tmpdir(), "slashfx-"));
try {
  const metadata: Record<string, unknown> = {};
  for (const [name, { element, path }] of Object.entries(sheets)) {
    for (const { suffix, cell } of variants) {
      const out = join(work, name + suffix);
      await $`${slashfx} flipbook --element ${element} --path ${path} --cell ${cell} --grid 8x4 --alpha straight --out ${out}`.quiet();
      await $`cwebp -quiet -q 80 -alpha_q 80 ${join(out, "flipbook.png")} -o ${join(root, `public/assets/slash-${name}${suffix}.webp`)}`;
      if (suffix) continue;
      const info = await Bun.file(join(out, "flipbook.json")).json();
      metadata[name] = {
        columns: info.columns,
        rows: info.rows,
        frames: info.frames,
        fps: info.fps,
        hit: info.hit,
        hitSeconds: info.hit_seconds,
      };
    }
  }
  await Bun.write(join(root, "src/client/three/slashSheets.json"), `${JSON.stringify(metadata, null, 2)}\n`);
} finally {
  rmSync(work, { recursive: true, force: true });
}
