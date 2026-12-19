import { cpSync, rmSync } from "fs";
import { relative, resolve } from "path";

const startMs = performance.now();
const rootDir = resolve(import.meta.dir, "..");
const outDir = resolve(rootDir, "dist");
const publicDir = resolve(rootDir, "public");

rmSync(outDir, { recursive: true, force: true });
cpSync(publicDir, outDir, { recursive: true });

const result = await Bun.build({
  entrypoints: [resolve(rootDir, "index.html")],
  outdir: outDir,
  minify: true,
  splitting: true,
  define: {
    "process.env.NODE_ENV": JSON.stringify("production"),
  },
  naming: {
    chunk: "assets/[name]-[hash].[ext]",
    asset: "assets/[name]-[hash].[ext]",
  },
  external: [
    "./manifest.webmanifest",
    "./favicon.ico*",
    "./assets/icon.svg*",
    "./assets/favicon-*",
  ],
});

if (!result.success) {
  for (const log of result.logs) {
    console.error(log);
  }
  process.exit(1);
}

const elapsedMs = Math.round(performance.now() - startMs);
for (const output of result.outputs) {
  const rel = relative(outDir, output.path);
  const kb = (output.size / 1024).toFixed(2);
  console.log(`  ${rel.padEnd(44)} ${kb.padStart(10)} kB`);
}
console.log(`✓ Bun build completed (${result.outputs.length} outputs) in ${elapsedMs}ms`);
