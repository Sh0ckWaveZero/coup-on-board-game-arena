import { cpSync, rmSync } from "fs";
import { relative, resolve } from "path";

const startMs = performance.now();
const rootDir = resolve(import.meta.dir, "..");
const outDir = resolve(rootDir, "dist");
const serverOutDir = resolve(rootDir, "dist-server");
const publicDir = resolve(rootDir, "public");

rmSync(outDir, { recursive: true, force: true });
rmSync(serverOutDir, { recursive: true, force: true });
cpSync(publicDir, outDir, { recursive: true });

const [clientResult, serverResult] = await Promise.all([
  Bun.build({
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
  }),
  Bun.build({
    entrypoints: [resolve(rootDir, "src/server/server.ts")],
    outdir: serverOutDir,
    target: "bun",
    minify: true,
  }),
]);

for (const res of [clientResult, serverResult]) {
  if (!res.success) {
    for (const log of res.logs) console.error(log);
    process.exit(1);
  }
}

const elapsedMs = Math.round(performance.now() - startMs);
for (const output of [...clientResult.outputs, ...serverResult.outputs]) {
  const rel = relative(rootDir, output.path);
  const kb = (output.size / 1024).toFixed(2);
  console.log(`  ${rel.padEnd(50)} ${kb.padStart(10)} kB`);
}
const totalOutputs = clientResult.outputs.length + serverResult.outputs.length;
console.log(`✓ Bun build completed (${totalOutputs} outputs) in ${elapsedMs}ms`);
