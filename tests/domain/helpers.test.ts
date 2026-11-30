import { describe, expect, it } from 'vitest';
import { cleanText, clipText } from '../../shared/text.js';
import { formatCoordinates } from '../../src/domain/format.js';
import { clamp, roundTo, truncateTo } from '../../src/domain/math.js';

describe('math helpers', () => {
  it('clamps to the unit interval by default', () => {
    expect(clamp(-0.2)).toBe(0);
    expect(clamp(0.4)).toBe(0.4);
    expect(clamp(7, 0, 5)).toBe(5);
  });

  it('rounds to a number of decimal places', () => {
    expect(roundTo(2.345, 2)).toBe(2.35);
    expect(roundTo(212.5)).toBe(213);
    expect(roundTo(0.1234, 3)).toBe(0.123);
  });

  it('truncates without rounding, ignoring floating-point noise', () => {
    expect(truncateTo(35.49, 0)).toBe(35);
    expect(truncateTo(9.1, 1)).toBe(9.1);
    expect(truncateTo(0.0719, 3)).toBe(0.071);
  });
});

describe('text helpers', () => {
  it('removes control and bidirectional characters and collapses whitespace', () => {
    expect(cleanText('  Delhi\u0000\n\tNCR‮  ')).toBe('Delhi NCR');
  });

  it('clips long text with an ellipsis and leaves short text alone', () => {
    expect(clipText('short', 10)).toBe('short');
    expect(clipText('Shut the windows by 6 pm', 10)).toBe('Shut the…');
    expect(clipText('Shut the windows by 6 pm', 10)).toHaveLength(9);
  });
});

describe('formatCoordinates', () => {
  it('names the hemisphere instead of using signs', () => {
    expect(formatCoordinates({ latitude: 28.6139, longitude: 77.209 })).toBe('28.61°N, 77.21°E');
    expect(formatCoordinates({ latitude: -33.8688, longitude: -70.6693 })).toBe('33.87°S, 70.67°W');
  });
});
