// Shared touch-control tuning for every fire room (owner feedback
// 2026-12-20: mobile movement/look felt hard, moving right hardest).
// Pure functions so the feel is unit-tested, not guessed.

export type SensitivityLevel = "low" | "normal" | "high";

export const SENSITIVITY_STORAGE_KEY = "gcc-sim-sensitivity";

export const SENSITIVITY_MULTIPLIER: Record<SensitivityLevel, number> = {
  low: 0.7,
  normal: 1,
  high: 1.35,
};

/** Joystick throw: pixels of thumb drag for full speed (was 55). */
export const JOYSTICK_THROW_PX = 40;
/** Deadzone as a fraction of full throw (was 0.08 ≈ 4.4px). */
export const JOYSTICK_DEADZONE = 0.04;
/** Walk speed m/s (was 2.6). */
export const WALK_SPEED = 2.9;

export function parseSensitivity(value: string | null): SensitivityLevel {
  return value === "low" || value === "high" ? value : "normal";
}

/**
 * Thumb drag (px from stick origin) -> movement vector in [-1, 1].
 * Shorter throw + tiny deadzone + a response curve that boosts the
 * mid-range (half drag ≈ 0.59 speed, was 0.50) and boosts the
 * lateral (left/right strafe) axis a further 18% — strafing right
 * with the left thumb was the hardest move. The sensitivity level
 * scales the final magnitude (clamped to 1).
 */
export function joystickVector(
  dxPx: number,
  dyPx: number,
  level: SensitivityLevel = "normal",
): { x: number; y: number } {
  const rawX = dxPx / JOYSTICK_THROW_PX;
  const rawY = dyPx / JOYSTICK_THROW_PX;
  const len = Math.hypot(rawX, rawY);
  if (len <= JOYSTICK_DEADZONE) return { x: 0, y: 0 };
  const clamped = Math.min(1, len);
  const rescaled = (clamped - JOYSTICK_DEADZONE) / (1 - JOYSTICK_DEADZONE);
  const curved = Math.pow(rescaled, 0.72);
  const scale = curved / len;
  let x = rawX * scale * 1.18; // lateral boost
  let y = rawY * scale;
  const mult = SENSITIVITY_MULTIPLIER[level];
  x *= mult;
  y *= mult;
  const outLen = Math.hypot(x, y);
  if (outLen > 1) {
    x /= outLen;
    y /= outLen;
  }
  return { x, y };
}

/**
 * Drag-look sensitivity, rad/px. Touch look was 0.0036 (a 200px
 * swipe turned ≈41° — several swipes to face the exit); now 0.0052
 * (≈60° per 200px). Spray-aim slide similar at 0.0062.
 */
export function lookSensitivity(
  level: SensitivityLevel = "normal",
  spraying = false,
): number {
  return (spraying ? 0.0062 : 0.0052) * SENSITIVITY_MULTIPLIER[level];
}

/** Desktop pointer-lock mouse look (unchanged at normal). */
export function mouseLookSensitivity(level: SensitivityLevel = "normal"): number {
  return 0.0026 * SENSITIVITY_MULTIPLIER[level];
}
