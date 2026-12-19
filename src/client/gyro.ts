const GYRO_GRANTED_KEY = "court-gyro-granted";
const GYRO_ENABLED_KEY = "court-gyro-enabled";

export function applyHoloAtPoint(el: HTMLElement, x: number, y: number, active = true): void {
  const cx = Math.max(0, Math.min(1, x));
  const cy = Math.max(0, Math.min(1, y));
  const dx = cx - 0.5;
  const dy = cy - 0.5;
  const fromCenter = Math.min(1, Math.hypot(dx * 2, dy * 2));
  const bgX = 37 + cx * 26;
  const bgY = 33 + cy * 34;
  el.style.setProperty("--pointer-x", `${(cx * 100).toFixed(1)}%`);
  el.style.setProperty("--pointer-y", `${(cy * 100).toFixed(1)}%`);
  el.style.setProperty("--pointer-from-center", fromCenter.toFixed(3));
  el.style.setProperty("--pointer-from-top", cy.toFixed(3));
  el.style.setProperty("--pointer-from-left", cx.toFixed(3));
  el.style.setProperty("--bg-x", `${bgX.toFixed(1)}%`);
  el.style.setProperty("--bg-y", `${bgY.toFixed(1)}%`);
  el.style.setProperty("--tilt-x", `${(-dy * 20).toFixed(2)}deg`);
  el.style.setProperty("--tilt-y", `${(dx * 24).toFixed(2)}deg`);
  if (active) el.classList.add("is-tilting");
}

export function clearHoloTilt(el: HTMLElement): void {
  el.classList.remove("is-tilting");
  el.style.removeProperty("--tilt-x");
  el.style.removeProperty("--tilt-y");
  el.style.removeProperty("--pointer-x");
  el.style.removeProperty("--pointer-y");
  el.style.removeProperty("--pointer-from-center");
  el.style.removeProperty("--pointer-from-top");
  el.style.removeProperty("--pointer-from-left");
  el.style.removeProperty("--bg-x");
  el.style.removeProperty("--bg-y");
}

type RequestPermissionFn = () => Promise<"granted" | "denied">;

function getDeviceOrientationCtor(): { requestPermission?: RequestPermissionFn } | null {
  if (typeof window === "undefined") return null;
  const ctor = (window as unknown as { DeviceOrientationEvent?: { requestPermission?: RequestPermissionFn } }).DeviceOrientationEvent;
  return ctor ?? null;
}

export function isGyroSecure(): boolean {
  if (typeof window === "undefined") return true;
  return window.isSecureContext || location.hostname === "localhost" || location.hostname === "127.0.0.1";
}

export function isGyroSupported(): boolean {
  return Boolean(getDeviceOrientationCtor() || (typeof window !== "undefined" && "DeviceMotionEvent" in window));
}

export function needsGyroPermission(): boolean {
  return typeof getDeviceOrientationCtor()?.requestPermission === "function";
}

export function isGyroGranted(): boolean {
  if (!isGyroSupported()) return false;
  if (!needsGyroPermission()) return true;
  try {
    return sessionStorage.getItem(GYRO_GRANTED_KEY) === "true";
  } catch {
    return false;
  }
}

export function getStoredGyroEnabled(): boolean {
  try {
    return localStorage.getItem(GYRO_ENABLED_KEY) !== "false";
  } catch {
    return true;
  }
}

export async function probeGyroAutoGrant(): Promise<boolean> {
  if (isGyroGranted()) return true;
  const ctor = getDeviceOrientationCtor();
  if (!ctor || typeof ctor.requestPermission !== "function") return true;
  try {
    const result = await ctor.requestPermission();
    const ok = result === "granted";
    if (ok) {
      try { sessionStorage.setItem(GYRO_GRANTED_KEY, "true"); } catch {}
    }
    return ok;
  } catch {
    return false;
  }
}

export function setStoredGyroEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(GYRO_ENABLED_KEY, String(enabled));
  } catch {}
}

export async function requestGyroPermission(): Promise<boolean> {
  const ctor = getDeviceOrientationCtor();
  if (!ctor) return false;
  if (typeof ctor.requestPermission !== "function") {
    setStoredGyroEnabled(true);
    return true;
  }
  try {
    const result = await ctor.requestPermission();
    const ok = result === "granted";
    if (ok) {
      try { sessionStorage.setItem(GYRO_GRANTED_KEY, "true"); } catch {}
      setStoredGyroEnabled(true);
    }
    return ok;
  } catch {
    return false;
  }
}

/**
 * Subscribe to calibrated deviceorientation (with devicemotion gravity fallback)
 * throttled via requestAnimationFrame (~30fps) so card tilt and foil shine stay
 * responsive on both iOS and Android without draining battery.
 */
export function subscribeGyroTilt(
  onTilt: (x: number, y: number) => void,
  onUnavailable?: () => void,
): () => void {
  if (!isGyroSupported() || !isGyroGranted()) return () => {};

  let baseXAngle: number | null = null;
  let baseYAngle: number | null = null;
  let smoothX = 0.5;
  let smoothY = 0.5;
  let pendingXAngle: number | null = null;
  let pendingYAngle: number | null = null;
  let rafId = 0;
  let lastEmit = 0;
  let hasOrientation = false;
  let hasAnySensor = false;

  const noSensorTimer = window.setTimeout(() => {
    if (!hasAnySensor) onUnavailable?.();
  }, 1800);

  const flush = (now: number) => {
    rafId = 0;
    if (document.hidden || pendingXAngle === null || pendingYAngle === null) return;
    if (now - lastEmit < 28) {
      rafId = requestAnimationFrame(flush);
      return;
    }
    lastEmit = now;

    if (baseXAngle === null || baseYAngle === null) {
      baseXAngle = pendingXAngle;
      baseYAngle = pendingYAngle;
    }

    // Match pokemon-cards-css direct relative gamma (+/-16 deg) and beta (+/-18 deg) mapping
    let rawDx = pendingXAngle - baseXAngle;
    if (Math.abs(rawDx) > 90) {
      baseXAngle = pendingXAngle;
      rawDx = 0;
    }
    const dX = Math.max(-16, Math.min(16, rawDx));
    const dY = Math.max(-18, Math.min(18, pendingYAngle - baseYAngle));
    const targetX = 0.5 + dX / 32;
    const targetY = 0.5 + dY / 36;

    smoothX += (targetX - smoothX) * 0.36;
    smoothY += (targetY - smoothY) * 0.36;
    onTilt(smoothX, smoothY);
  };

  const scheduleSample = (xDeg: number, yDeg: number) => {
    hasAnySensor = true;
    window.clearTimeout(noSensorTimer);
    pendingXAngle = xDeg;
    pendingYAngle = yDeg;
    if (!rafId) rafId = requestAnimationFrame(flush);
  };

  const onOrientation = (event: DeviceOrientationEvent) => {
    if (typeof event.beta !== "number" || typeof event.gamma !== "number") return;
    hasOrientation = true;
    scheduleSample(event.gamma, event.beta);
  };

  const onMotion = (event: DeviceMotionEvent) => {
    if (hasOrientation) return;
    const g = event.accelerationIncludingGravity;
    if (!g || typeof g.x !== "number" || typeof g.y !== "number" || typeof g.z !== "number") return;
    const xDeg = Math.atan2(g.x, Math.hypot(g.y, g.z)) * (180 / Math.PI);
    const yDeg = Math.atan2(g.y, Math.hypot(g.x, g.z)) * (180 / Math.PI);
    scheduleSample(-xDeg, -yDeg);
  };

  window.addEventListener("deviceorientation", onOrientation, { passive: true });
  const motionFallbackTimer = window.setTimeout(() => {
    if (!hasOrientation && "DeviceMotionEvent" in window) {
      window.addEventListener("devicemotion", onMotion, { passive: true });
    }
  }, 450);

  return () => {
    window.clearTimeout(noSensorTimer);
    window.clearTimeout(motionFallbackTimer);
    window.removeEventListener("deviceorientation", onOrientation);
    window.removeEventListener("devicemotion", onMotion);
    if (rafId) cancelAnimationFrame(rafId);
  };
}
