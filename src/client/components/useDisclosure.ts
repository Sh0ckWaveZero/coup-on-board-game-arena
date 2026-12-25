import { useState } from "react";

export function useDisclosure() {
  const [open, setOpen] = useState(false);
  return { open, toggle: () => setOpen((current) => !current), close: () => setOpen(false) };
}
