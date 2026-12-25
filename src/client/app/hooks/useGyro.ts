import { useCallback, useEffect, useState } from "react";
import { m } from "../../../paraglide/messages";
import type { RoleId } from "../../../shared/engine";
import {
  applyHoloAtPoint,
  clearHoloTilt,
  getStoredGyroEnabled,
  isGyroGranted,
  isGyroSecure,
  isGyroSupported,
  needsGyroPermission,
  probeGyroAutoGrant,
  requestGyroPermission,
  setStoredGyroEnabled,
  subscribeGyroTilt,
} from "../../lib/gyro";
import type { TableState } from "./useTableState";
import type { ShowToast } from "./useToast";

/** Tilting the phone moves the light on holographic cards. Also owns the inspected card. */
export function useGyro({ table, reduceMotion, soloReformation, showToast }: {
  table: TableState;
  reduceMotion: boolean;
  /** Changes which cards the setup gallery shows, so the tilt has to pick them up again. */
  soloReformation: boolean;
  showToast: ShowToast;
}) {
  const { screen, dealActive } = table;
  const [gyroEnabled, setGyroEnabled] = useState<boolean>(() => getStoredGyroEnabled());
  const [gyroGranted, setGyroGranted] = useState<boolean>(() => isGyroGranted());
  const [inspectRole, setInspectRole] = useState<RoleId | null>(null);

  // Inspecting a card never prompts for motion access; the tilt toggle and the inspect view's unlock button do.
  const handleInspectRole = useCallback((role: RoleId) => setInspectRole(role), []);

  const handleGyroToggle = useCallback(async () => {
    if (!isGyroSecure()) {
      showToast(m["app.gyro_requires_https"]());
      return;
    }
    if (!gyroGranted && needsGyroPermission()) {
      const ok = await requestGyroPermission();
      setGyroGranted(ok);
      setGyroEnabled(ok);
      if (!ok) {
        showToast(m["app.gyro_permission_denied"]());
      }
    } else {
      setGyroEnabled((value) => !value);
    }
  }, [gyroGranted, showToast]);

  useEffect(() => {
    setStoredGyroEnabled(gyroEnabled);
  }, [gyroEnabled]);

  useEffect(() => {
    if (!isGyroSupported() || isGyroGranted()) return;
    void probeGyroAutoGrant().then((ok) => {
      if (ok) setGyroGranted(true);
    });
  }, []);

  useEffect(() => {
    if (reduceMotion || !gyroEnabled || !gyroGranted || inspectRole) return;
    const selector = screen === "setup"
      ? ".role-gallery .holo-card"
      : screen === "game" && !dealActive
        ? ".hand-cards .holo-card"
        : "";
    if (!selector) return;

    const resetCards = () => {
      document.querySelectorAll<HTMLElement>(selector).forEach((el) => clearHoloTilt(el));
    };
    const stop = subscribeGyroTilt(
      (x, y) => {
        document.querySelectorAll<HTMLElement>(selector).forEach((el) => applyHoloAtPoint(el, x, y, true));
      },
      resetCards,
    );
    return () => {
      stop();
      resetCards();
    };
  }, [reduceMotion, gyroEnabled, gyroGranted, screen, dealActive, inspectRole, soloReformation]);

  return { gyroEnabled, setGyroEnabled, gyroGranted, setGyroGranted, inspectRole, setInspectRole, handleInspectRole, handleGyroToggle };
}
