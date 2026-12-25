import { courtArt, tableArt, cardBackArt } from "./lib/cardArt";
import { Component, StrictMode, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import "./styles/styles.css";
import "./styles/menu-motion.css";
import { unlockAudio } from "./audio/audio";
import { App } from "./App";
import { m } from "../paraglide/messages";

const RELOAD_KEY = "court-chunk-reload-ts";

function isChunkLoadError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  return /dynamically imported module|Loading chunk|Importing a module script|Failed to fetch/i.test(msg);
}

class AppErrorBoundary extends Component<{ children: ReactNode }, { hasError: boolean }> {
  state = { hasError: false };

  static getDerivedStateFromError(error: unknown) {
    if (isChunkLoadError(error)) {
      try {
        const last = Number(sessionStorage.getItem(RELOAD_KEY) || "0");
        if (Date.now() - last > 15_000) {
          sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
          location.reload();
        }
      } catch {
        location.reload();
      }
    }
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return (
        <main className="page-shell" style={{ paddingTop: "14vh", maxWidth: 460, textAlign: "center" }}>
          <div className="setup-panel">
            <p className="eyebrow">COUP · COURT OF ASHES</p>
            <h2 style={{ margin: "10px 0 8px" }}>{m["common.update_available_title"]()}</h2>
            <p className="field-hint" style={{ marginBottom: 18 }}>
              {m["common.update_available_hint"]()}
            </p>
            <button type="button" className="button button--primary" onClick={() => location.reload()}>
              {m["common.reload_page"]()}
            </button>
          </div>
        </main>
      );
    }
    return this.props.children;
  }
}

window.addEventListener("pointerdown", unlockAudio, { passive: true });
window.addEventListener("keydown", unlockAudio, { passive: true });

const courtBg = new URL(courtArt, document.baseURI).href;
const tableBg = new URL(tableArt, document.baseURI).href;
const cardBackBg = new URL(cardBackArt, document.baseURI).href;
document.documentElement.style.setProperty("--bg-court", `url("${courtBg}")`);
document.documentElement.style.setProperty("--bg-table", `url("${tableBg}")`);
document.documentElement.style.setProperty("--bg-card-back", `url("${cardBackBg}")`);

createRoot(document.getElementById("app")!).render(
  <StrictMode>
    <AppErrorBoundary>
      <App />
    </AppErrorBoundary>
  </StrictMode>,
);
