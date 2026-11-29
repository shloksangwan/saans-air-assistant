import { MICROENVIRONMENT_FACTOR, inhaledDose, percentReduction } from '../exposure.js';
import { MOSQUITO_COIL_CIGARETTES } from '../emissions.js';
import { formatAmount, formatPercent } from '../format.js';
import type { Action, Rule } from './types.js';

const SLEEP_HOURS = 8;

function indoor(action: Omit<Action, 'kind'>): Action {
  return { kind: 'indoor', ...action };
}

/** Purifier owners: make the bedroom the clean room. */
export const purifierBedroomRule: Rule = (ctx) => {
  if (!ctx.household.hasPurifier || ctx.level < 2) return null;
  const people = ctx.members;
  const sealed =
    inhaledDose(ctx.pm25Day, 'sleep', SLEEP_HOURS, MICROENVIRONMENT_FACTOR.indoorsClosed) * people;
  const filtered =
    inhaledDose(ctx.pm25Day, 'sleep', SLEEP_HOURS, MICROENVIRONMENT_FACTOR.indoorsPurifier) *
    people;
  return indoor({
    id: 'indoor-purifier-bedroom',
    title: 'Make the bedroom your clean room',
    detail:
      'Run the purifier on high with the door shut for 30 minutes before bed, then leave it on auto. One room done well beats a whole house done badly.',
    impact: {
      kind: 'exposure',
      headline: `${formatPercent(percentReduction(sealed, filtered))} less PM2.5 while you sleep`,
      basis: `A purifier sized for the room brings indoor PM2.5 to about 30% of outdoors: ${formatAmount(sealed)} µg down to ${formatAmount(filtered)} µg for the household over 8 hours.`,
      avoidedUg: sealed - filtered,
    },
    priority: 85,
  });
};

/** No purifier: a fan-and-filter build costs a fraction of one. */
export const diyPurifierRule: Rule = (ctx) => {
  if (ctx.household.hasPurifier || ctx.level < 2) return null;
  const people = ctx.members;
  const closed =
    inhaledDose(ctx.pm25Day, 'sleep', SLEEP_HOURS, MICROENVIRONMENT_FACTOR.indoorsClosed) * people;
  const filtered =
    inhaledDose(ctx.pm25Day, 'sleep', SLEEP_HOURS, MICROENVIRONMENT_FACTOR.indoorsPurifier) *
    people;
  return indoor({
    id: 'indoor-diy-purifier',
    title: 'Build a fan-and-filter purifier for the bedroom',
    detail:
      'Strap a HEPA filter to the back of a table or box fan, airflow going through the filter. Tested home builds clean a closed bedroom much like a shop purifier, for a fraction of the price.',
    impact: {
      kind: 'exposure',
      headline: `Up to ${formatPercent(percentReduction(closed, filtered))} less PM2.5 while you sleep`,
      basis: `Brings indoor PM2.5 from about 80% to about 30% of outdoors in a closed room: ${formatAmount(closed - filtered)} µg less for the household per night.`,
      avoidedUg: closed - filtered,
    },
    priority: ctx.sensitive ? 84 : 72,
  });
};

/** Taping gaps stops the leaks that let smog in. */
export const sealGapsRule: Rule = (ctx) => {
  if (ctx.level < 3) return null;
  const people = ctx.members;
  const leaky =
    inhaledDose(ctx.pm25Day, 'rest', 24, MICROENVIRONMENT_FACTOR.indoorsClosed) * people * 0.5;
  const sealed =
    inhaledDose(ctx.pm25Day, 'rest', 24, MICROENVIRONMENT_FACTOR.indoorsSealed) * people * 0.5;
  return indoor({
    id: 'indoor-seal-gaps',
    title: 'Seal window gaps with tape or a rolled towel',
    detail:
      ctx.household.home === 'independent_house'
        ? 'A house has more doors, vents and frames than a flat, and most smog enters through their gaps. Foam tape and a draught-stopper under each outside door cost little and work all winter.'
        : 'Most smog enters through gaps in frames and under doors, not open windows. Foam tape costs little and works all winter.',
    impact: {
      kind: 'exposure',
      headline: `${formatPercent(percentReduction(leaky, sealed))} less PM2.5 leaking indoors`,
      basis:
        'Sealing brings indoor PM2.5 from about 80% to about 65% of outdoors (shown for half a day at home).',
      avoidedUg: leaky - sealed,
    },
    priority: 58,
  });
};

/** Homes on a main road get traffic fumes on top of the city-wide smog. */
export const roadSideRule: Rule = (ctx) => {
  if (!ctx.household.nearBusyRoad || ctx.level < 1) return null;
  return indoor({
    id: 'indoor-road-side',
    title: 'Keep road-facing windows shut; air out from the quieter side',
    detail:
      'Exhaust and road dust are densest within about 100 m of heavy traffic, and peak at rush hour. Sleep and study in the rooms facing away from the road if you can.',
    impact: {
      kind: 'exposure',
      headline: 'Avoids the extra pollution right beside the road',
      basis:
        'Roadside PM2.5 and NO₂ run well above the citywide reading in traffic studies, falling off within a block.',
    },
    priority: 52 + ctx.level * 2,
  });
};

export const wetMopRule: Rule = (ctx) => {
  if (ctx.level < 2) return null;
  return indoor({
    id: 'indoor-wet-mop',
    title: 'Wet-mop instead of sweeping',
    detail:
      'A dry broom throws settled dust and soot back into the air you breathe. A damp mop or cloth traps it.',
    impact: {
      kind: 'exposure',
      headline: 'Less settled dust kicked back up',
      basis: 'Sweeping re-suspends coarse and fine dust that has drifted in.',
    },
    priority: 40,
  });
};

export const incenseRule: Rule = (ctx) => {
  if (ctx.level < 1) return null;
  return indoor({
    id: 'indoor-no-coils',
    title: 'Skip mosquito coils and incense indoors',
    detail:
      'Use a net or a plug-in repellent instead, and light diyas or agarbatti near an open window, briefly.',
    impact: {
      kind: 'exposure',
      headline: `One coil is like ${MOSQUITO_COIL_CIGARETTES}+ cigarettes of PM2.5`,
      basis:
        'Burning one mosquito coil releases as much fine particulate as 75–137 cigarettes (Liu et al., 2003).',
    },
    priority: 50 + ctx.level * 2,
  });
};

export const cookingRule: Rule = (ctx) => {
  if (ctx.household.cooking === 'biomass_or_kerosene') {
    return indoor({
      id: 'indoor-cooking-fuel',
      title: 'Cook on LPG or induction where you can',
      detail:
        'Smoke from wood, dung and kerosene fills the kitchen with far more PM2.5 than the street outside. Until you switch, cook with the door and window open and keep children out of the kitchen.',
      impact: {
        kind: 'health',
        headline: 'Removes the biggest smoke source in the home',
        basis:
          'WHO: household smoke from solid fuels can push indoor fine-particle levels up to 100 times the acceptable limit.',
      },
      priority: 92,
    });
  }
  return indoor({
    id: 'indoor-cooking-exhaust',
    title: 'Run the chimney or exhaust fan while cooking',
    detail:
      'Frying and tadka send indoor PM2.5 soaring for an hour. Cook with lids on and keep the exhaust running until 10 minutes after.',
    impact: {
      kind: 'exposure',
      headline: 'Clears most cooking smoke at the source',
      basis: 'A hood vented outdoors removes the bulk of cooking particles before they spread.',
    },
    priority: ctx.level >= 3 ? 45 : 35,
  });
};

export const plantsMythRule: Rule = () =>
  indoor({
    id: 'indoor-plants-myth',
    title: 'Don’t count on houseplants to clean the air',
    detail:
      'You would need hundreds of plants per room to match one purifier. Keep them for joy, and spend on a filter instead.',
    impact: {
      kind: 'health',
      headline: 'Spend where it works',
      basis:
        'A review of 40 years of studies found plants remove far less than normal ventilation (Cummings & Waring, 2019).',
    },
    priority: 15,
  });

export const INDOOR_RULES: readonly Rule[] = [
  purifierBedroomRule,
  diyPurifierRule,
  cookingRule,
  sealGapsRule,
  roadSideRule,
  incenseRule,
  wetMopRule,
  plantsMythRule,
];
