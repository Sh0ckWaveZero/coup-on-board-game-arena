import { useEffect, useRef } from "react";

// Restore session on reload (Online Room OR Solo Game). Runs once per mount: connectRoom changes identity
// whenever roomId changes, and re-running this after a declined resume would reconnect in a tight loop.
// A remount (React StrictMode in development) runs it again, which is needed because the unmount cleanup
// above disposes the socket the first run opened.
export function useSessionRestore(resumeRoom: () => boolean, restoreSolo: () => void) {
  const resumeRoomRef = useRef(resumeRoom);
  const restoreSoloRef = useRef(restoreSolo);
  useEffect(() => {
    if (!resumeRoomRef.current()) restoreSoloRef.current();
  }, []);
}
