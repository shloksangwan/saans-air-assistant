import type { AtmosphereState } from '../../domain/atmosphere.js';

/**
 * Writes the atmosphere into CSS custom properties on `target`. Colours and numbers are
 * registered with @property in tokens.css, so the browser animates between states.
 */
export function applyAtmosphere(target: HTMLElement, state: AtmosphereState): void {
  const { palette } = state;
  const vars: Record<string, string> = {
    '--sky-top': palette.skyTop,
    '--sky-horizon': palette.skyHorizon,
    '--sky-ink': palette.skyInk,
    '--ground': palette.ground,
    '--raised': palette.raised,
    '--ink': palette.ink,
    '--ink-muted': palette.inkMuted,
    '--accent': palette.accent,
    '--on-accent': palette.onAccent,
    '--sun': palette.sun,
    '--skyline-far': palette.skyline[0],
    '--skyline-mid': palette.skyline[1],
    '--skyline-near': palette.skyline[2],
    '--haze': String(state.haze),
    '--far-visibility': String(state.skylineVisibility[0]),
    '--mid-visibility': String(state.skylineVisibility[1]),
    '--near-visibility': String(state.skylineVisibility[2]),
    '--sun-glow': String(state.sunGlow),
    '--numeral-weight': String(state.numeralWeight),
    '--numeral-width': `${state.numeralWidth}%`,
  };
  for (const [name, value] of Object.entries(vars)) target.style.setProperty(name, value);
  target.dataset.level = String(state.level);
}
