import type {
  CommuteMode,
  CookingFuel,
  HealthCondition,
  HeatingType,
  HomeType,
} from '../../shared/household.js';

export const COMMUTE_LABELS: Readonly<Record<CommuteMode, string>> = {
  car: 'Car',
  two_wheeler: 'Two-wheeler',
  auto_rickshaw: 'Auto-rickshaw',
  bus: 'Bus',
  metro: 'Metro',
  cycle: 'Bicycle',
  walk: 'On foot',
  work_from_home: 'Work from home',
};

/** The mode as it reads mid-sentence: "by two-wheeler", "on foot". */
export const COMMUTE_PHRASES: Readonly<Record<CommuteMode, string>> = {
  car: 'by car',
  two_wheeler: 'by two-wheeler',
  auto_rickshaw: 'by auto-rickshaw',
  bus: 'by bus',
  metro: 'by metro',
  cycle: 'by bicycle',
  walk: 'on foot',
  work_from_home: 'from home',
};

export const CONDITION_LABELS: Readonly<Record<HealthCondition, string>> = {
  asthma: 'Asthma',
  copd: 'COPD',
  heart_disease: 'Heart disease',
  pregnancy: 'Pregnancy',
  allergies: 'Allergies',
};

export const HOME_LABELS: Readonly<Record<HomeType, string>> = {
  apartment: 'Apartment',
  independent_house: 'House',
};

export const COOKING_LABELS: Readonly<Record<CookingFuel, string>> = {
  lpg_or_png: 'LPG or piped gas',
  induction: 'Induction or electric',
  biomass_or_kerosene: 'Wood, dung or kerosene',
};

export const HEATING_LABELS: Readonly<Record<HeatingType, string>> = {
  none: 'No heating',
  electric: 'Electric heater',
  gas: 'Gas heater',
  wood_or_coal: 'Angithi, wood or coal',
};
