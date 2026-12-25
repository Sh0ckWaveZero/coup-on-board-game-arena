/** Runs `handler` at most once a frame while the window is being resized. Returns the function that stops listening. */
export function onResizePerFrame(handler: () => void): () => void {
  let frame = 0;
  const onResize = () => {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      handler();
    });
  };
  window.addEventListener("resize", onResize);
  return () => {
    window.removeEventListener("resize", onResize);
    cancelAnimationFrame(frame);
  };
}
