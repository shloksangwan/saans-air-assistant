import type { SeverityLevel } from './scales.js';

export interface HealthGuidance {
  /** What the band means, in one sentence. */
  meaning: string;
  everyone: string;
  sensitive: string;
}

/**
 * Guidance per severity level, written from the EPA's "Air Quality Guide" and the
 * CPCB's health statements. Sensitive groups: children, older adults, pregnant
 * people, and anyone with heart or lung disease.
 */
export const HEALTH_GUIDANCE: Readonly<Record<SeverityLevel, HealthGuidance>> = {
  0: {
    meaning: 'Air poses little or no risk.',
    everyone: 'Enjoy time outside and open the windows.',
    sensitive: 'No special precautions needed.',
  },
  1: {
    meaning: 'Acceptable for most people; a few unusually sensitive people may notice it.',
    everyone: 'Normal activity is fine.',
    sensitive: 'If you notice coughing or breathlessness, shorten long or hard outdoor exercise.',
  },
  2: {
    meaning: 'Sensitive groups may feel effects; most people will not.',
    everyone: 'Long outdoor workouts are better moved to the cleaner part of the day.',
    sensitive: 'Cut down on long or hard activity outside and keep reliever medicines handy.',
  },
  3: {
    meaning: 'Everyone may begin to feel effects; sensitive groups more seriously.',
    everyone: 'Shorten time outdoors and avoid hard exercise outside.',
    sensitive:
      'Stay indoors as much as possible and use a purifier in the room you spend most time in.',
  },
  4: {
    meaning: 'Health alert: the risk of effects is raised for everyone.',
    everyone: 'Avoid outdoor exercise. Wear a well-fitting N95 if you must be out for long.',
    sensitive:
      'Stay indoors with windows shut and a purifier running. Watch for chest pain or wheezing.',
  },
  5: {
    meaning: 'Emergency conditions: everyone is likely to be affected.',
    everyone: 'Stay indoors, keep activity light, and seal the room you sleep in.',
    sensitive: 'Remain indoors with filtered air. Seek medical help early if symptoms appear.',
  },
};
