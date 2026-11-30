/** Small numeric helpers shared across the domain layer. */

export function clamp(value: number, min = 0, max = 1): number {
  return Math.min(max, Math.max(min, value));
}

/** Rounds to `digits` decimal places; halves round up, as with Math.round. */
export function roundTo(value: number, digits = 0): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

/**
 * Cuts (never rounds) to `digits` decimal places, as the US EPA requires before a
 * breakpoint lookup. The epsilon absorbs floating-point noise such as 9.1 → 9.0999….
 */
export function truncateTo(value: number, digits: number): number {
  const factor = 10 ** digits;
  return Math.floor(value * factor + 1e-9) / factor;
}
