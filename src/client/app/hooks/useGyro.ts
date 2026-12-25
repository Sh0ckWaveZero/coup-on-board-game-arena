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
import type { LiveValues } from "./useLiveValues";
import type { TableState } from "./useTableState";
import type { ShowToast } from "./useToast";

/** Tilting the phone moves the light on holographic cards. Also owns the inspected card, because opening one asks for permission. */
export function useGyro({ live, table, reduceMotion, soloReformation, showToast }: {
  live: LiveValues;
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

  const handleInspectRole = useCallback((role: RoleId) => {
    if (!live.current.reduceMotion && gyroEnabled && !isGyroGranted() && needsGyroPermission() && isGyroSecure()) {
      void requestGyroPermission().then((ok) => {
        if (ok) {
          setGyroGranted(true);
          setGyroEnabled(true);
        }
      });
    }
    setInspectRole(role);
  }, [gyroEnabled, live]);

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
