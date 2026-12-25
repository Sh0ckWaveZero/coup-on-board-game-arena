import type { BunPlugin } from "bun";
import { createHash } from "node:crypto";
import { cpSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from "fs";
import { relative, resolve } from "path";
import { COVER_SIZES, COVER_WIDTHS } from "../src/client/lib/cardArt";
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
// Downscaled card art, hashed below together with the originals it sits beside.
cpSync(resolve(rootDir, "src/client/assets/cards"), resolve(outDir, "assets/cards"), { recursive: true });

const artPaths: Record<string, string> = {};
for (const dir of ["assets", "assets/cards"]) {
  for (const name of readdirSync(resolve(outDir, dir))) {
    if (!name.endsWith(".webp")) continue;
    const path = `${dir}/${name}`;
    const hash = createHash("sha256").update(readFileSync(resolve(outDir, path))).digest("hex").slice(0, 16);
    const hashedPath = path.replace(/\.webp$/, `-${hash}.webp`);
    renameSync(resolve(outDir, path), resolve(outDir, hashedPath));
    artPaths[path] = hashedPath;
  }
}

// Bun inlines a stylesheet's url() files as data: URLs, which would put every font in the render-blocking CSS and
// download subsets no text uses. So the fonts are copied here and left external in the CSS.
const fontSources = resolve(rootDir, "src/client/assets/fonts");
mkdirSync(resolve(outDir, "assets/fonts"), { recursive: true });
const fontNames: Record<string, string> = {};
for (const name of readdirSync(fontSources)) {
  const source = resolve(fontSources, name);
  // The licences ship with the fonts under their own names.
  const hashedName = name.endsWith(".woff2")
    ? name.replace(/\.woff2$/, `-${createHash("sha256").update(readFileSync(source)).digest("hex").slice(0, 16)}.woff2`)
    : name;
  cpSync(source, resolve(outDir, "assets/fonts", hashedName));
  fontNames[name] = hashedName;
}
const fontUrls: BunPlugin = {
  name: "font-urls",
  setup(build) {
    build.onLoad({ filter: /styles[\\/]fonts\.css$/ }, ({ path }) => ({
      // Relative to the built stylesheet, which lands in assets/.
      contents: readFileSync(path, "utf8").replace(/url\("\.\.\/assets\/fonts\/([^"]+)"\)/g, (_, name: string) => `url("./fonts/${fontNames[name]}")`),
      loader: "css",
    }));
  },
};

const clientResult = await Bun.build({
  entrypoints: [resolve(rootDir, "index.html")],
  outdir: outDir,
  minify: true,
  splitting: true,
  plugins: [fontUrls],
  define: {
    __ART_PATHS__: JSON.stringify(artPaths),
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
    "./fonts/*",
  ],
});

if (!clientResult.success) {
  for (const log of clientResult.logs) console.error(log);
  process.exit(1);
}

// Added to the built page only: the file names are known after bundling, and the nonce is filled in per request.
const htmlPath = resolve(outDir, "index.html");
/** The two faces the menu draws first. */
const preloadFonts = ["dm-sans-latin", "noto-sans-thai-thai"].map((name) => {
  const file = fontNames[`${name}.woff2`];
  if (!file) throw new Error(`Font to preload is missing from the build: ${name}`);
  return `<link rel="preload" as="font" type="font/woff2" href="./assets/fonts/${file}" crossorigin>`;
});
const coverSet = Object.entries(COVER_WIDTHS).map(([path, width]) => `./${artPaths[path]} ${width}w`).join(", ");
const coverPreload = `<link rel="preload" as="image" type="image/webp" href="./${artPaths["assets/court-cover.webp"]}" imagesrcset="${coverSet}" imagesizes="${COVER_SIZES}" fetchpriority="high" data-cover-preload>`;
const html = readFileSync(htmlPath, "utf8")
  .replace(/<script\b/g, '<script nonce="__CSP_NONCE__"')
  .replace("</head>", () => `  ${[coverPreload, ...preloadFonts].join("\n    ")}\n  </head>`);
writeFileSync(htmlPath, html);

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
