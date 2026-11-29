import type { PollutantId } from '../../shared/assistant.js';

export { POLLUTANT_IDS } from '../../shared/assistant.js';
export type { PollutantId } from '../../shared/assistant.js';

export interface PollutantInfo {
  id: PollutantId;
  /** Short chemical label, e.g. "PM2.5". */
  label: string;
  /** Plain-language name for families. */
  name: string;
  /** Unit the value is shown in. Internally every concentration is µg/m³. */
  displayUnit: 'µg/m³' | 'mg/m³';
  /** WHO 2021 air-quality guideline in µg/m³ and its averaging period. */
  whoGuideline: { value: number; period: '24-hour' | '8-hour' };
  /** Where it comes from in a winter city. */
  sources: string;
}

export const POLLUTANTS: Readonly<Record<PollutantId, PollutantInfo>> = {
  pm2_5: {
    id: 'pm2_5',
    label: 'PM2.5',
    name: 'Fine particles',
    displayUnit: 'µg/m³',
    whoGuideline: { value: 15, period: '24-hour' },
    sources:
      'Vehicle exhaust, crop and garbage burning, wood and coal fires. Small enough to enter the blood.',
  },
  pm10: {
    id: 'pm10',
    label: 'PM10',
    name: 'Coarse dust',
    displayUnit: 'µg/m³',
    whoGuideline: { value: 45, period: '24-hour' },
    sources: 'Road and construction dust, plus everything in PM2.5.',
  },
  no2: {
    id: 'no2',
    label: 'NO₂',
    name: 'Nitrogen dioxide',
    displayUnit: 'µg/m³',
    whoGuideline: { value: 25, period: '24-hour' },
    sources: 'Traffic and gas burning. Highest next to busy roads.',
  },
  so2: {
    id: 'so2',
    label: 'SO₂',
    name: 'Sulphur dioxide',
    displayUnit: 'µg/m³',
    whoGuideline: { value: 40, period: '24-hour' },
    sources: 'Coal power plants, industry and diesel generators.',
  },
  co: {
    id: 'co',
    label: 'CO',
    name: 'Carbon monoxide',
    displayUnit: 'mg/m³',
    whoGuideline: { value: 4_000, period: '24-hour' },
    sources: 'Incomplete burning: traffic, stoves and heaters in closed rooms.',
  },
  o3: {
    id: 'o3',
    label: 'O₃',
    name: 'Ozone',
    displayUnit: 'µg/m³',
    whoGuideline: { value: 100, period: '8-hour' },
    sources: 'Forms in sunlight from traffic fumes. Peaks in the afternoon.',
  },
};

/** Converts an internal µg/m³ value into the pollutant's display unit. */
export function toDisplayUnit(id: PollutantId, ugm3: number): number {
  return POLLUTANTS[id].displayUnit === 'mg/m³' ? ugm3 / 1000 : ugm3;
}

/** How many times the WHO guideline a concentration is (1 = exactly at the guideline). */
export function whoMultiple(id: PollutantId, ugm3: number): number {
  return ugm3 / POLLUTANTS[id].whoGuideline.value;
}
