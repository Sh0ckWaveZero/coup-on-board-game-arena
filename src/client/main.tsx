import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";
import { unlockAudio } from "./audio";
import { App } from "./App";

window.addEventListener("pointerdown", unlockAudio, { passive: true });
window.addEventListener("keydown", unlockAudio, { passive: true });

const courtBg = new URL("assets/court.webp", document.baseURI).href;
const tableBg = new URL("assets/table.webp", document.baseURI).href;
const cardBackBg = new URL("assets/cards/card-back-coup-reformation-v2.webp", document.baseURI).href;
document.documentElement.style.setProperty("--bg-court", `url("${courtBg}")`);
document.documentElement.style.setProperty("--bg-table", `url("${tableBg}")`);
document.documentElement.style.setProperty("--bg-card-back", `url("${cardBackBg}")`);

createRoot(document.getElementById("app")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
