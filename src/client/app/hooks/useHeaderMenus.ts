import { useEffect, useRef } from "react";

/** Closes a header menu; focus that was inside it goes to its button instead of being lost. */
export function closeMenu(menu: HTMLDetailsElement | null) {
  if (!menu?.open) return;
  if (menu.contains(document.activeElement)) menu.querySelector("summary")?.focus();
  menu.open = false;
}

/** Closes the header menus on Escape or a click outside, and then the chat drawer on Escape. */
export function useHeaderMenus(chatOpen: boolean, setChatOpen: (open: boolean) => void) {
  const audioMenuRef = useRef<HTMLDetailsElement | null>(null);
  const gameMenuRef = useRef<HTMLDetailsElement | null>(null);

  // Modals handle their own Escape (see ModalDialog), which also picks the top one of a stack.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      const openMenu = [audioMenuRef.current, gameMenuRef.current].find((menu) => menu?.open);
      if (openMenu) {
        closeMenu(openMenu);
        return;
      }
      if (chatOpen) setChatOpen(false);
    };
    const onPointerDown = (event: PointerEvent) => {
      for (const menu of [audioMenuRef.current, gameMenuRef.current]) {
        if (menu?.open && event.target instanceof Node && !menu.contains(event.target)) menu.open = false;
      }
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("pointerdown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("pointerdown", onPointerDown);
    };
  }, [chatOpen, setChatOpen]);

  return { audioMenuRef, gameMenuRef };
}
