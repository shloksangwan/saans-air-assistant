import {
  WEEKS_PER_YEAR,
  carKmEquivalent,
  commuteFootprint,
  commuteSwapSavings,
  idlingCo2PerWeek,
  openBurningPm25,
} from '../emissions.js';
import { formatAmount } from '../format.js';
import { COMMUTE_PHRASES } from '../labels.js';
import type { Action, Rule } from './types.js';

/** A typical pile of swept leaves or household rubbish. */
const BURN_PILE_KG = 5;
const IDLING_MINUTES_PER_DAY = 10;

function sustainable(action: Omit<Action, 'kind'>): Action {
  return { kind: 'sustainable', ...action };
}

/** Moves a private commute onto public transport. */
export const commuteSwapRule: Rule = (ctx) => {
  const { commute, commuteKm } = ctx.household;
  if (!['car', 'two_wheeler', 'auto_rickshaw'].includes(commute) || commuteKm < 2) return null;
  const savings = commuteSwapSavings(commute, 'metro', commuteKm);
  const before = commuteFootprint(commute, commuteKm);
  return sustainable({
    id: 'swap-commute-transit',
    title: `Switch your commute ${COMMUTE_PHRASES[commute]} to metro or bus`,
    detail: `Your ${commuteKm} km commute emits about ${formatAmount(before.co2KgPerWeek)} kg of CO₂ a week ${COMMUTE_PHRASES[commute]}. Even three days a week on public transport makes a dent, and takes one more engine off the road on smog days.`,
    impact: {
      kind: 'emissions',
      headline: `${formatAmount(savings.co2KgPerYear)} kg CO₂ saved a year`,
      basis: `Per passenger-km: ${COMMUTE_PHRASES[commute]} against about 0.02 kg CO₂ by metro; also ${formatAmount(savings.pm25GPerYear)} g less PM2.5 from exhaust, brakes and road dust.`,
      co2KgPerYear: savings.co2KgPerYear,
    },
    priority: 55 + ctx.level * 3,
  });
};

export const carpoolRule: Rule = (ctx) => {
  const { commute, commuteKm } = ctx.household;
  if (commute !== 'car' || commuteKm < 2) return null;
  const savings = commuteSwapSavings('car', 'car', commuteKm, { sharedBy: 3 });
  return sustainable({
    id: 'swap-carpool',
    title: 'Share the drive with two colleagues or neighbours',
    detail:
      'Three people in one car instead of three cars. Many offices and housing societies run carpool groups.',
    impact: {
      kind: 'emissions',
      headline: `${formatAmount(savings.co2KgPerYear)} kg CO₂ saved a year`,
      basis: 'Your share of the trip falls to a third.',
      co2KgPerYear: savings.co2KgPerYear,
    },
    priority: 50,
  });
};

export const idlingRule: Rule = (ctx) => {
  const { commute } = ctx.household;
  if (commute !== 'car' && commute !== 'two_wheeler') return null;
  const perWeek = idlingCo2PerWeek(IDLING_MINUTES_PER_DAY);
  return sustainable({
    id: 'swap-engine-off',
    title: 'Switch the engine off at long red lights',
    detail:
      'At signals longer than 10 seconds, turning the engine off saves fuel and stops exhaust pooling at the junction, where pedestrians and children wait.',
    impact: {
      kind: 'emissions',
      headline: `${formatAmount(perWeek * WEEKS_PER_YEAR)} kg CO₂ saved a year`,
      basis: `An idling engine burns about 0.8 litres an hour; ${IDLING_MINUTES_PER_DAY} minutes a day adds up to ${formatAmount(perWeek)} kg CO₂ a week.`,
      co2KgPerYear: perWeek * WEEKS_PER_YEAR,
    },
    priority: 35,
  });
};

export const noBurningRule: Rule = (ctx) => {
  const pm25 = openBurningPm25(BURN_PILE_KG);
  return sustainable({
    id: 'swap-no-burning',
    title: 'Never burn leaves or rubbish: compost it or hand it over',
    detail:
      'Burning happens at street level, right where people breathe. Ask your housing society or market to ban it and set up a compost pit.',
    impact: {
      kind: 'emissions',
      headline: `${formatAmount(pm25)} g of PM2.5 kept out of your street per pile`,
      basis: `Burning ${BURN_PILE_KG} kg of leaves releases about ${formatAmount(pm25)} g of PM2.5, as much as ${formatAmount(carKmEquivalent(pm25))} km of driving.`,
    },
    priority: 45 + ctx.level * 4,
  });
};

export const heatingSwapRule: Rule = (ctx) => {
  if (ctx.household.heating !== 'wood_or_coal') return null;
  return sustainable({
    id: 'swap-heating',
    title: 'Replace the angithi with an electric heater on a thermostat',
    detail:
      'No smoke indoors, no carbon monoxide, and no soot added to the neighbourhood’s air. Warm layers and a draught-stopper under the door mean it runs less.',
    impact: {
      kind: 'emissions',
      headline: 'Ends a smoke source inside and outside',
      basis: 'Charcoal and coal fires emit PM2.5 and CO directly into the room and the lane.',
    },
    priority: 70,
  });
};

export const remoteWorkRule: Rule = (ctx) => {
  const { commute, commuteKm } = ctx.household;
  if (ctx.level < 4 || commute === 'work_from_home' || commute === 'walk' || commute === 'cycle')
    return null;
  const perDay = commuteFootprint(commute, commuteKm, 1).co2KgPerWeek;
  return sustainable({
    id: 'swap-remote-day',
    title: 'Ask to work from home on severe-air days',
    detail:
      'City smog action plans, such as Delhi’s GRAP, ask offices to allow remote work at the worst stages. It spares your lungs and the road.',
    impact: {
      kind: 'emissions',
      headline:
        perDay > 0
          ? `${formatAmount(perDay)} kg CO₂ and a whole commute avoided per day`
          : 'A whole commute’s exposure avoided',
      basis: `Your round trip of ${commuteKm * 2} km ${COMMUTE_PHRASES[commute]} is skipped entirely.`,
    },
    priority: 62,
  });
};

export const reportBurningRule: Rule = (ctx) => {
  if (ctx.countryCode !== 'IN' || ctx.level < 2) return null;
  return sustainable({
    id: 'swap-report',
    title: 'Report garbage burning and dusty construction',
    detail:
      'The CPCB’s Sameer app and city apps such as Green Delhi send complaints straight to the agency that can act.',
    impact: {
      kind: 'emissions',
      headline: 'One report can stop a neighbourhood source',
      basis: 'Open burning and uncovered construction are among the largest local winter sources.',
    },
    priority: 30,
  });
};

export const SUSTAINABLE_RULES: readonly Rule[] = [
  heatingSwapRule,
  commuteSwapRule,
  remoteWorkRule,
  noBurningRule,
  carpoolRule,
  idlingRule,
  reportBurningRule,
];
