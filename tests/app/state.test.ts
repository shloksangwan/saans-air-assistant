// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_HOUSEHOLD } from '../../shared/household.js';
import {
  createInitialState,
  emptySlot,
  sanitizePlace,
  sanitizeScale,
} from '../../src/app/state.js';
import { DEFAULT_COMPARE_PLACE, DEFAULT_PLACE } from '../../src/domain/places.js';

const pune = {
  name: 'Pune',
  latitude: 18.52,
  longitude: 73.86,
  country: 'India',
  countryCode: 'IN',
};

afterEach(() => window.localStorage.clear());

describe('sanitizePlace', () => {
  it('keeps a valid place and marks it as restored', () => {
    expect(sanitizePlace(pune)).toEqual({ ...pune, source: 'preset' });
  });

  it.each([
    ['not an object', 'Pune'],
    ['missing name', { latitude: 1, longitude: 1 }],
    ['latitude off the planet', { name: 'X', latitude: 95, longitude: 0 }],
    ['text coordinates', { name: 'X', latitude: '1', longitude: '2' }],
  ])('rejects %s', (_case, raw) => {
    expect(sanitizePlace(raw)).toBeNull();
  });

  it('drops over-long or non-text optional fields and caps the name', () => {
    const place = sanitizePlace({
      ...pune,
      name: 'N'.repeat(200),
      region: 'R'.repeat(200),
      country: 7,
    });
    expect(place?.name).toHaveLength(80);
    expect(place).not.toHaveProperty('region');
    expect(place).not.toHaveProperty('country');
  });
});

describe('sanitizeScale', () => {
  it('accepts only known scales', () => {
    expect(sanitizeScale('in')).toBe('in');
    expect(sanitizeScale('us')).toBe('us');
    expect(sanitizeScale('uk')).toBeNull();
  });
});

describe('createInitialState', () => {
  it('starts in New Delhi on India’s scale with the default household', () => {
    const state = createInitialState();
    expect(state.home).toEqual(emptySlot(DEFAULT_PLACE));
    expect(state.other).toEqual(emptySlot(DEFAULT_COMPARE_PLACE));
    expect(state.scale).toBe('in');
    expect(state.household).toEqual(DEFAULT_HOUSEHOLD);
    expect(state.briefingStatus).toBe('idle');
  });

  it('restores saved choices and defaults the scale from the saved place', () => {
    window.localStorage.setItem(
      'saans:place',
      JSON.stringify({ name: 'Zurich', latitude: 47.37, longitude: 8.54, countryCode: 'CH' }),
    );
    window.localStorage.setItem(
      'saans:household',
      JSON.stringify({ ...DEFAULT_HOUSEHOLD, adults: 3 }),
    );
    const state = createInitialState();
    expect(state.home.place?.name).toBe('Zurich');
    expect(state.scale).toBe('us');
    expect(state.household.adults).toBe(3);
  });

  it('ignores corrupted storage', () => {
    window.localStorage.setItem('saans:place', '{not json');
    window.localStorage.setItem('saans:scale', JSON.stringify('nope'));
    const state = createInitialState();
    expect(state.home.place).toEqual(DEFAULT_PLACE);
    expect(state.scale).toBe('in');
  });
});
