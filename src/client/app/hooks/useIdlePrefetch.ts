import { useEffect } from "react";
import { preloadGameScreen, preloadProfileModal, preloadRulesModal } from "../lazyScreens";

/** Fetches the split-off screens once the page is quiet, so opening one does not wait for the network. */
export function useIdlePrefetch() {
  useEffect(() => {
    // A failure is left to the render, where the error boundary handles a missing chunk.
    const run = () => {
      preloadGameScreen().catch(() => {});
      preloadProfileModal().catch(() => {});
      preloadRulesModal().catch(() => {});
    };
    // Safari has no requestIdleCallback.
    if (typeof window.requestIdleCallback !== "function") {
      const timer = window.setTimeout(run, 1500);
      return () => window.clearTimeout(timer);
    }
    const handle = window.requestIdleCallback(run, { timeout: 3000 });
    return () => window.cancelIdleCallback(handle);
  }, []);
}
