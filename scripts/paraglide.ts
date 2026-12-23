import { compile } from "@inlang/paraglide-js";
import { resolve } from "path";

const rootDir = resolve(import.meta.dir, "..");

export async function compileMessages() {
  await compile({
    project: resolve(rootDir, "project.inlang"),
    outdir: resolve(rootDir, "src/paraglide"),
    // Keep the key the app already used so saved preferences survive.
    strategy: ["localStorage", "baseLocale"],
    localStorageKey: "court-lang",
    emitTsDeclarations: true,
  });
}

if (import.meta.main) await compileMessages();
