import { cpSync, rmSync, statSync } from "fs";
import { relative, resolve } from "path";
import { compileMessages } from "./paraglide";

const startMs = performance.now();
const rootDir = resolve(import.meta.dir, "..");
const outDir = resolve(rootDir, "dist");
const serverOutDir = resolve(rootDir, "dist-server");
const serverBinPath = resolve(serverOutDir, "server");
const publicDir = resolve(rootDir, "public");

rmSync(outDir, { recursive: true, force: true });
rmSync(serverOutDir, { recursive: true, force: true });
cpSync(publicDir, outDir, { recursive: true });
await compileMessages();

const clientResult = await Bun.build({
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

if (!clientResult.success) {
  for (const log of clientResult.logs) console.error(log);
  process.exit(1);
}

const compileArgs = [
  "bun",
  "build",
  "--compile",
  "--trim",
  "--trim-locales=en,th",
  "--minify",
  resolve(rootDir, "src/server/server.ts"),
  "--outfile",
  serverBinPath,
];
if (process.env.BUN_TARGET) {
  compileArgs.push(`--target=${process.env.BUN_TARGET}`);
}

const compileProc = Bun.spawnSync(compileArgs, {
  cwd: rootDir,
  stdout: "inherit",
  stderr: "inherit",
});
if (compileProc.exitCode !== 0) {
  process.exit(compileProc.exitCode);
}

const elapsedMs = Math.round(performance.now() - startMs);
for (const output of clientResult.outputs) {
  const rel = relative(rootDir, output.path);
  const kb = (output.size / 1024).toFixed(2);
  console.log(`  ${rel.padEnd(50)} ${kb.padStart(10)} kB`);
}
const binMb = (statSync(serverBinPath).size / (1024 * 1024)).toFixed(2);
console.log(`  ${relative(rootDir, serverBinPath).padEnd(50)} ${binMb.padStart(10)} MB`);
console.log(`✓ Bun build + compile/trim completed (${clientResult.outputs.length + 1} outputs) in ${elapsedMs}ms`);
