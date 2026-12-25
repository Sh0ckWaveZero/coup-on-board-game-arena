import { useState } from "react";

/** The dialog always opens on the latest release, whichever one was read last. */
export function useReleaseDialog(latest: string) {
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useState(latest);
  const openDialog = () => {
    setShown(latest);
    setOpen(true);
  };
  return { open, shown, setShown, openDialog, close: () => setOpen(false) };
}
