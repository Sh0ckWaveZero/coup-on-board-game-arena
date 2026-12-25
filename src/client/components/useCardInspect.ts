import { useEffect, useRef, useState, type RefObject } from "react";
import type { RoleId } from "../../shared/engine";
import {
  applyHoloAtPoint, clearHoloTilt, isGyroGranted, isGyroSecure, isGyroSupported, needsGyroPermission, requestGyroPermission, subscribeGyroTilt,
} from "../lib/gyro";

/** Left and Right step through the roles. */
function useRoleKeyboardNavigation(
  roles: readonly RoleId[] | undefined,
  roleIdx: number,
  onSelectRole: ((role: RoleId) => void) | undefined,
) {
  useEffect(() => {
    if (!roles || !onSelectRole || roleIdx < 0) return;
    const onKey = (event: KeyboardEvent) => {
      const direction = event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 : 0;
      if (!direction) return;
      event.preventDefault();
      onSelectRole(roles[(roleIdx + direction + roles.length) % roles.length]);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [roles, roleIdx, onSelectRole]);
}

/** Tilting the phone moves the light on the card, except while it is being dragged. */
function useCardGyroTilt(
  portraitRef: RefObject<HTMLDivElement | null>,
  draggingRef: RefObject<boolean>,
  role: RoleId,
  reduceMotion: boolean,
  gyroEnabled: boolean,
  gyroGranted: boolean,
) {
  useEffect(() => {
    if (reduceMotion || !gyroEnabled || !gyroGranted) return;
    const card = portraitRef.current?.querySelector<HTMLElement>(".holo-card");
    const stop = subscribeGyroTilt((x, y) => {
      if (card && !draggingRef.current) applyHoloAtPoint(card, x, y, true);
    });
    return () => {
      stop();
      if (card) clearHoloTilt(card);
    };
  }, [portraitRef, draggingRef, role, reduceMotion, gyroEnabled, gyroGranted]);
}

export function useCardInspect({ role, roles, reduceMotion, gyroEnabled, parentGyroGranted, onGyroReady, onSelectRole }: {
  role: RoleId;
  roles: readonly RoleId[] | undefined;
  reduceMotion: boolean;
  gyroEnabled: boolean;
  parentGyroGranted: boolean | undefined;
  onGyroReady: (() => void) | undefined;
  onSelectRole: ((role: RoleId) => void) | undefined;
}) {
  const portraitRef = useRef<HTMLDivElement>(null);
  const pointerDraggingRef = useRef(false);
  const [localGyroGranted, setLocalGyroGranted] = useState(() => isGyroGranted());
  const effectiveGyroGranted = Boolean(parentGyroGranted ?? localGyroGranted);
  const roleIdx = roles ? roles.indexOf(role) : -1;

  useEffect(() => {
    setLocalGyroGranted(isGyroGranted());
  }, [gyroEnabled, parentGyroGranted]);
  useRoleKeyboardNavigation(roles, roleIdx, onSelectRole);
  useCardGyroTilt(portraitRef, pointerDraggingRef, role, reduceMotion, gyroEnabled, effectiveGyroGranted);

  const showGyroUnlock = !reduceMotion && isGyroSupported() && needsGyroPermission() && !effectiveGyroGranted && isGyroSecure();
  const unlockGyro = async () => {
    const granted = await requestGyroPermission();
    setLocalGyroGranted(granted);
    if (granted) onGyroReady?.();
  };

  return { roleIdx, portraitRef, pointerDraggingRef, showGyroUnlock, unlockGyro };
}
