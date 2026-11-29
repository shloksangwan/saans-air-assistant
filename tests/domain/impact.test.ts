import { describe, expect, it } from 'vitest';
import {
  carKmEquivalent,
  commuteFootprint,
  commuteSwapSavings,
  idlingCo2PerWeek,
  openBurningPm25,
} from '../../src/domain/emissions.js';
import {
  BREATHING_RATE_M3_PER_HOUR,
  cigarettesPerDay,
  commuteDose,
  commuteHours,
  householdDailyDose,
  inhaledDose,
  percentReduction,
  pm25PerBreath,
} from '../../src/domain/exposure.js';
import { household } from '../helpers.js';

describe('exposure model', () => {
  it('multiplies concentration, breathing rate, time and microenvironment', () => {
    expect(inhaledDose(100, 'moderate', 1)).toBeCloseTo(100 * BREATHING_RATE_M3_PER_HOUR.moderate);
    expect(inhaledDose(100, 'sleep', 8, 0.5)).toBeCloseTo(100 * 0.3 * 8 * 0.5);
  });

  it('never returns a negative dose', () => {
    expect(inhaledDose(-5, 'rest', 1)).toBe(0);
    expect(inhaledDose(50, 'rest', -1)).toBe(0);
  });

  it('uses 22 µg/m³ for a day as one cigarette', () => {
    expect(cigarettesPerDay(22)).toBe(1);
    expect(cigarettesPerDay(165)).toBeCloseTo(7.5);
  });

  it('works out the PM2.5 in one breath', () => {
    expect(pm25PerBreath(200)).toBeCloseTo(0.1);
  });

  it('bounds percent reduction between 0 and 100', () => {
    expect(percentReduction(100, 40)).toBe(60);
    expect(percentReduction(100, 150)).toBe(0);
    expect(percentReduction(0, 10)).toBe(0);
  });

  it('treats working from home as no commute', () => {
    expect(commuteHours('work_from_home', 10)).toBe(0);
    expect(commuteDose('work_from_home', 10, 200)).toBe(0);
  });

  it('ranks the metro below open-air commutes for exposure', () => {
    const metro = commuteDose('metro', 10, 150);
    expect(metro).toBeLessThan(commuteDose('two_wheeler', 10, 150));
    expect(metro).toBeLessThan(commuteDose('auto_rickshaw', 10, 150));
    expect(metro).toBeLessThan(commuteDose('cycle', 10, 150));
  });

  it('scales the household dose with its members', () => {
    const small = householdDailyDose(household({ adults: 1, children: 0, elderly: 0 }), 100, 1);
    const large = householdDailyDose(household({ adults: 2, children: 0, elderly: 0 }), 100, 1);
    expect(large).toBeCloseTo(small * 2);
  });
});

describe('emissions model', () => {
  it('counts both directions on working days', () => {
    expect(commuteFootprint('car', 10).co2KgPerWeek).toBeCloseTo(10 * 2 * 5 * 0.14);
  });

  it('never reports negative savings', () => {
    const savings = commuteSwapSavings('metro', 'car', 10);
    expect(savings.co2KgPerWeek).toBe(0);
    expect(savings.pm25GPerYear).toBe(0);
  });

  it('saves two thirds when three people share a car', () => {
    const solo = commuteFootprint('car', 10).co2KgPerWeek;
    expect(commuteSwapSavings('car', 'car', 10, { sharedBy: 3 }).co2KgPerWeek).toBeCloseTo((solo * 2) / 3);
  });

  it('converts open burning into an equivalent car distance', () => {
    expect(openBurningPm25(5)).toBe(50);
    expect(carKmEquivalent(openBurningPm25(5))).toBeCloseTo(50 / 0.035);
  });

  it('computes idling CO₂ from fuel burned', () => {
    expect(idlingCo2PerWeek(60, 1)).toBeCloseTo(0.8 * 2.3);
  });
});
