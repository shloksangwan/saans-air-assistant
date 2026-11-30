import {
  COMMUTE_PROFILES,
  MICROENVIRONMENT_FACTOR,
  N95_REAL_WORLD_REDUCTION,
  commuteDose,
  inhaledDose,
  percentReduction,
} from '../exposure.js';
import { HOUR, type TimeWindow } from '../forecast.js';
import { formatAmount, formatPercent } from '../format.js';
import { COMMUTE_PHRASES } from '../labels.js';
import { nextLocalHour } from './context.js';
import type { Action, Rule, RuleContext } from './types.js';

/** A 45-minute walk, run or yoga session. */
const WORKOUT_HOURS = 0.75;
/** An hour of outdoor play. */
const PLAY_HOURS = 1;
/** The school run, one way, on foot or two wheels. */
const SCHOOL_RUN_HOURS = 0.5;
const SLEEP_HOURS = 8;

function routine(action: Omit<Action, 'kind'>): Action {
  return { kind: 'routine', ...action };
}

/** A cleaner window must cut PM2.5 by at least this much to be worth moving a workout. */
const WORTH_MOVING = 0.85;

function exerciseOk(ctx: RuleContext): Action {
  return routine({
    id: 'routine-exercise-ok',
    title: 'Keep your outdoor workout',
    detail: `The air is ${ctx.categoryLabel.toLowerCase()} today, so a walk or run outside is fine.`,
    time: ctx.morning.time,
    timeLabel: ctx.hour(ctx.morning.time),
    impact: {
      kind: 'health',
      headline: 'No change needed today',
      basis: `AQI ${ctx.aqi} is within the acceptable range.`,
    },
    priority: 25,
  });
}

function exerciseMoved(ctx: RuleContext, window: TimeWindow, laterPm25: number): Action {
  const morningPm25 = ctx.morning.pm25 ?? ctx.pm25Now;
  const before = inhaledDose(morningPm25, 'moderate', WORKOUT_HOURS);
  const after = inhaledDose(laterPm25, 'moderate', WORKOUT_HOURS);
  const morning = ctx.hour(ctx.morning.time);
  return routine({
    id: 'routine-exercise-move',
    title: `Move your workout from ${morning} to ${ctx.window(window)}`,
    detail: `Cold mornings trap smog low over the city. Around ${ctx.window(window)} PM2.5 is forecast near ${formatAmount(laterPm25)} µg/m³, against ${formatAmount(morningPm25)} at ${morning}.`,
    time: window.start,
    timeLabel: ctx.window(window),
    impact: {
      kind: 'exposure',
      headline: `${formatPercent(percentReduction(before, after))} less PM2.5 inhaled on the workout`,
      basis: `45 minutes of brisk exercise moves about 1.2 m³ of air through your lungs: ${formatAmount(before)} µg at ${morning} against ${formatAmount(after)} µg later.`,
      avoidedUg: before - after,
    },
    priority: 60 + ctx.level * 5,
  });
}

function exerciseEased(ctx: RuleContext): Action {
  const pm25 = ctx.morning.pm25 ?? ctx.pm25Now;
  const brisk = inhaledDose(pm25, 'moderate', WORKOUT_HOURS);
  const easy = inhaledDose(pm25, 'light', WORKOUT_HOURS);
  return routine({
    id: 'routine-exercise-ease',
    title: 'Keep today’s workout easy: a walk, not a run',
    detail:
      'The air stays similar all day, so timing will not help much. Lower intensity means slower, shallower breaths and fewer particles reaching the lungs.',
    time: ctx.morning.time,
    timeLabel: ctx.hour(ctx.morning.time),
    impact: {
      kind: 'exposure',
      headline: `${formatPercent(percentReduction(brisk, easy))} less PM2.5 inhaled on the workout`,
      basis: `Brisk exercise moves about 1.6 m³ of air an hour, an easy walk about 0.7 m³: ${formatAmount(brisk)} µg against ${formatAmount(easy)} µg.`,
      avoidedUg: brisk - easy,
    },
    priority: 55 + ctx.level * 5,
  });
}

function exerciseIndoors(ctx: RuleContext): Action {
  const pm25 = ctx.morning.pm25 ?? ctx.pm25Now;
  const { hasPurifier } = ctx.household;
  const factor = hasPurifier
    ? MICROENVIRONMENT_FACTOR.indoorsPurifier
    : MICROENVIRONMENT_FACTOR.indoorsClosed;
  const outdoors = inhaledDose(pm25, 'moderate', WORKOUT_HOURS);
  const indoors = inhaledDose(pm25, 'moderate', WORKOUT_HOURS, factor);
  return routine({
    id: 'routine-exercise-indoors',
    title: 'Work out indoors today',
    detail: `Hard breathing outside at AQI ${ctx.aqi} pulls fine particles deep into the lungs. Yoga, stairs or skipping indoors with the windows shut keep the habit without the smog.`,
    time: ctx.morning.time,
    timeLabel: ctx.hour(ctx.morning.time),
    impact: {
      kind: 'exposure',
      headline: `${formatPercent(percentReduction(outdoors, indoors))} less PM2.5 inhaled on the workout`,
      basis: `${formatAmount(outdoors)} µg outdoors against about ${formatAmount(indoors)} µg indoors ${hasPurifier ? 'with the purifier on' : 'with windows shut'}.`,
      avoidedUg: outdoors - indoors,
    },
    priority: 80,
  });
}

/**
 * Outdoor exercise, by how bad the air is: keep it when the air is fine; move it to a
 * clearly cleaner window; otherwise make it easier; indoors when the air is too dirty
 * (or merely unhealthy for a household with sensitive members).
 */
export const exerciseRule: Rule = (ctx) => {
  if (!ctx.household.outdoorExercise) return null;
  if (ctx.level <= 1) return exerciseOk(ctx);
  const tooDirty = ctx.level >= 4 || (ctx.level === 3 && ctx.sensitive);
  if (tooDirty) return exerciseIndoors(ctx);
  const morningPm25 = ctx.morning.pm25 ?? ctx.pm25Now;
  const { cleanest, cleanestPm25 } = ctx;
  if (cleanest && cleanestPm25 !== null && cleanestPm25 < morningPm25 * WORTH_MOVING) {
    return exerciseMoved(ctx, cleanest, cleanestPm25);
  }
  return exerciseEased(ctx);
};

/** Keeps children's walk to school away from the traffic plume. */
export const schoolRunRule: Rule = (ctx) => {
  const { children } = ctx.household;
  if (children === 0 || ctx.level < 2) return null;
  const roadside =
    inhaledDose(
      ctx.morning.pm25 ?? ctx.pm25Now,
      'light',
      SCHOOL_RUN_HOURS,
      MICROENVIRONMENT_FACTOR.roadside,
    ) * children;
  const quiet =
    inhaledDose(
      ctx.morning.pm25 ?? ctx.pm25Now,
      'light',
      SCHOOL_RUN_HOURS,
      MICROENVIRONMENT_FACTOR.quietStreet,
    ) * children;
  const time = nextLocalHour(ctx.now, ctx.utcOffsetSeconds, 8);
  return routine({
    id: 'routine-school-run',
    title: 'Take the school run through quieter lanes',
    detail:
      ctx.level >= 4
        ? 'Exhaust is thickest right beside traffic, and children breathe more air for their size. Ask the school to hold assembly and games indoors until the air improves.'
        : 'Exhaust is thickest right beside traffic, and children breathe more air for their size. Even one street back from the main road helps.',
    audience: children === 1 ? 'Your child' : 'Your children',
    time,
    timeLabel: ctx.hour(time),
    impact: {
      kind: 'exposure',
      headline: `${formatPercent(percentReduction(roadside, quiet))} less PM2.5 on the way to school`,
      basis:
        'Roadside PM2.5 runs about 30% above the general reading in commuter studies; a side street sits close to the background level.',
      avoidedUg: roadside - quiet,
    },
    priority: 70 + ctx.level * 3,
  });
};

/** For two-wheeler, auto, bus, cycle and walking commutes: a lower-exposure way to travel today. */
export const commuteRule: Rule = (ctx) => {
  const { commute, commuteKm } = ctx.household;
  if (commute === 'work_from_home' || commuteKm <= 0 || ctx.level < 2) return null;
  const time = nextLocalHour(ctx.now, ctx.utcOffsetSeconds, 9);
  const pm25 = ctx.morning.pm25 ?? ctx.pm25Now;
  const current = commuteDose(commute, commuteKm, pm25);

  if (commute === 'car') {
    const hours = (2 * commuteKm) / COMMUTE_PROFILES.car.speedKmh;
    const open = inhaledDose(pm25, 'rest', hours, MICROENVIRONMENT_FACTOR.carWindowsOpen);
    return routine({
      id: 'routine-car-recirculate',
      title: 'Drive with windows up and the AC on recirculate',
      detail:
        'Fresh-air mode pulls in the exhaust of the vehicle in front. Recirculation keeps cabin PM2.5 well below the road outside.',
      time,
      timeLabel: ctx.hour(time),
      impact: {
        kind: 'exposure',
        headline: `${formatPercent(percentReduction(open, current))} less PM2.5 on the round trip`,
        basis: `${formatAmount(open)} µg with windows open against ${formatAmount(current)} µg on recirculation, for ${commuteKm} km each way.`,
        avoidedUg: open - current,
      },
      priority: 55 + ctx.level * 3,
    });
  }

  if (commute === 'metro') return null;

  const viaMetro = commuteDose('metro', commuteKm, pm25);
  const masked = current * (1 - N95_REAL_WORLD_REDUCTION);
  const useMetro = commuteKm >= 3;
  const after = useMetro ? viaMetro : masked;
  return routine({
    id: useMetro ? 'routine-commute-metro' : 'routine-commute-mask',
    title: useMetro
      ? `Take the metro or an AC bus instead of going ${COMMUTE_PHRASES[commute]}`
      : `Wear a well-fitted N95 for the trip ${COMMUTE_PHRASES[commute]}`,
    detail: useMetro
      ? `Open-air travel in traffic is the most polluted part of a city day. Closed, filtered carriages cut what you breathe on your ${commuteKm} km trip.`
      : 'For a short trip a mask beats a detour. Pinch the nose clip and check for leaks: a loose mask filters little.',
    time,
    timeLabel: ctx.hour(time),
    impact: {
      kind: 'exposure',
      headline: `${formatPercent(percentReduction(current, after))} less PM2.5 on the round trip`,
      basis: useMetro
        ? `About ${formatAmount(current)} µg ${COMMUTE_PHRASES[commute]} against ${formatAmount(viaMetro)} µg by metro, at today's morning levels.`
        : `A real-world N95 fit removes roughly 60%: ${formatAmount(current)} µg down to ${formatAmount(masked)} µg.`,
      avoidedUg: current - after,
    },
    priority: 60 + ctx.level * 4,
  });
};

/** Lets fresh air in when the outdoor air is at its cleanest. */
export const ventilateRule: Rule = (ctx) => {
  if (ctx.level <= 1) {
    return routine({
      id: 'routine-ventilate-freely',
      title: 'Open the windows and let the house breathe',
      detail:
        'Outdoor air is clean today, so ventilating clears cooking fumes, damp and stale air.',
      time: ctx.cleanest?.start ?? nextLocalHour(ctx.now, ctx.utcOffsetSeconds, 11),
      timeLabel: ctx.cleanest ? ctx.window(ctx.cleanest) : 'Any time',
      impact: {
        kind: 'health',
        headline: 'Fresher indoor air at no cost',
        basis: 'Indoor air collects cooking smoke and CO₂ when a home stays shut.',
      },
      priority: 30,
    });
  }
  const { cleanest, worst, cleanestPm25, worstPm25 } = ctx;
  if (!cleanest || !worst || cleanestPm25 === null || worstPm25 === null) return null;
  if (cleanest.mean > worst.mean * 0.85) return null;
  return routine({
    id: 'routine-ventilate-window',
    title: `Air out the house between ${ctx.window(cleanest)}`,
    detail: `That is the cleanest stretch of the day (AQI about ${Math.round(cleanest.mean)}, against ${Math.round(worst.mean)} around ${ctx.hour(worst.start)}). Ten minutes of cross-breeze clears cooking fumes without letting in the worst of the smog.`,
    time: cleanest.start,
    timeLabel: ctx.window(cleanest),
    impact: {
      kind: 'exposure',
      headline: `${formatPercent(percentReduction(worstPm25, cleanestPm25))} cleaner air coming in`,
      basis: `Forecast PM2.5 of ${formatAmount(cleanestPm25)} µg/m³ in that window against ${formatAmount(worstPm25)} µg/m³ at the worst time.`,
    },
    priority: 55,
  });
};

/** Shuts the house before the evening build-up, earlier when the air is stagnant. */
export const closeUpRule: Rule = (ctx) => {
  if (ctx.level < 2) return null;
  const evening = nextLocalHour(ctx.now - 6 * HOUR, ctx.utcOffsetSeconds, 18);
  const time = ctx.worst && ctx.worst.start < evening ? ctx.worst.start : evening;
  const people = ctx.members;
  const open =
    inhaledDose(ctx.pm25Day, 'sleep', SLEEP_HOURS, MICROENVIRONMENT_FACTOR.indoorsWindowsOpen) *
    people;
  const shut =
    inhaledDose(ctx.pm25Day, 'sleep', SLEEP_HOURS, MICROENVIRONMENT_FACTOR.indoorsClosed) * people;
  return routine({
    id: 'routine-close-up',
    title: ctx.stagnantTonight
      ? `Shut the windows by ${ctx.hour(time)}: the air goes still tonight`
      : `Shut the windows by ${ctx.hour(time)}`,
    detail: ctx.stagnantTonight
      ? 'Tonight the layer of air over the city drops below 300 m with almost no wind, so smoke and exhaust stay trapped at street level until morning.'
      : 'Smog builds after sunset as the ground cools. Close up before it does and keep it closed overnight.',
    time,
    timeLabel: ctx.hour(time),
    impact: {
      kind: 'exposure',
      headline: `${formatPercent(percentReduction(open, shut))} less PM2.5 for everyone overnight`,
      basis: `Shut windows keep indoor PM2.5 nearer 80% of outdoors than 90%: ${formatAmount(open - shut)} µg less across ${people} ${people === 1 ? 'person' : 'people'} over 8 hours of sleep.`,
      avoidedUg: open - shut,
    },
    priority: ctx.stagnantTonight ? 70 : 50,
  });
};

/** Schedules children's outdoor play. */
export const playRule: Rule = (ctx) => {
  const { children } = ctx.household;
  if (children === 0 || ctx.level < 2) return null;
  const pm25 = ctx.worstPm25 ?? ctx.pm25Now;
  const atWorst = inhaledDose(pm25, 'moderate', PLAY_HOURS) * children;

  if (ctx.level <= 3 && ctx.cleanest && ctx.cleanestPm25 !== null) {
    const atBest = inhaledDose(ctx.cleanestPm25, 'moderate', PLAY_HOURS) * children;
    return routine({
      id: 'routine-play-window',
      title: `Save outdoor play for ${ctx.window(ctx.cleanest)}`,
      detail:
        'Running games mean deep, fast breaths. Keeping them to the cleanest hours protects growing lungs without cancelling play.',
      audience: children === 1 ? 'Your child' : 'Your children',
      time: ctx.cleanest.start,
      timeLabel: ctx.window(ctx.cleanest),
      impact: {
        kind: 'exposure',
        headline: `${formatPercent(percentReduction(atWorst, atBest))} less PM2.5 per hour of play`,
        basis: `An hour of active play at the worst time is about ${formatAmount(atWorst)} µg; in the cleanest window about ${formatAmount(atBest)} µg.`,
        avoidedUg: atWorst - atBest,
      },
      priority: 72,
    });
  }

  const indoors =
    inhaledDose(pm25, 'moderate', PLAY_HOURS, MICROENVIRONMENT_FACTOR.indoorsClosed) * children;
  return routine({
    id: 'routine-play-indoors',
    title: 'Move play indoors today',
    detail:
      'Board games, dancing, a blanket fort: anything active that keeps the windows shut until the air improves.',
    audience: children === 1 ? 'Your child' : 'Your children',
    time: nextLocalHour(ctx.now, ctx.utcOffsetSeconds, 16),
    timeLabel: 'Afternoon',
    impact: {
      kind: 'exposure',
      headline: `${formatPercent(percentReduction(atWorst, indoors))} less PM2.5 per hour of play`,
      basis: `${formatAmount(atWorst)} µg outdoors against ${formatAmount(indoors)} µg in a closed room.`,
      avoidedUg: atWorst - indoors,
    },
    priority: 82,
  });
};

/** Elders: avoid cold, smoggy dawns. */
export const eldersRule: Rule = (ctx) => {
  if (ctx.household.elderly === 0 || ctx.level < 3) return null;
  const time = nextLocalHour(ctx.now, ctx.utcOffsetSeconds, 6);
  return routine({
    id: 'routine-elders-dawn',
    title: 'Keep elders in at dawn',
    detail:
      'Cold air and smog together tighten blood vessels and airways; heart attacks and asthma flare-ups rise on smoggy winter mornings. A walk after the sun is up, or a few rounds of the corridor, is safer.',
    audience: ctx.household.elderly === 1 ? 'Your elder' : 'Your elders',
    time,
    timeLabel: ctx.hour(time),
    impact: {
      kind: 'health',
      headline: 'Lower strain on heart and lungs',
      basis: 'Dawn combines the day’s lowest temperature with its shallowest, most polluted air.',
    },
    priority: 68,
  });
};

/** Charcoal angithis kill by carbon monoxide every winter; this one is non-negotiable. */
export const heaterSafetyRule: Rule = (ctx) => {
  if (ctx.household.heating !== 'wood_or_coal') return null;
  const time = nextLocalHour(ctx.now, ctx.utcOffsetSeconds, 22);
  return routine({
    id: 'routine-heater-safety',
    title: 'Put out the angithi before anyone sleeps',
    detail:
      'Charcoal and coal in a closed room build up carbon monoxide, which has no smell and kills in sleep every winter. Douse it outside and air the room before bed.',
    time,
    timeLabel: ctx.hour(time),
    impact: {
      kind: 'safety',
      headline: 'Prevents carbon-monoxide poisoning',
      basis: 'CO from a smouldering fire can reach lethal levels in a sealed room within hours.',
    },
    priority: 98,
  });
};

/** Medicines and warning signs for people with heart and lung conditions. */
export const medicineRule: Rule = (ctx) => {
  const conditions = ctx.household.conditions.filter((c) => c !== 'allergies' && c !== 'pregnancy');
  if (conditions.length === 0 || ctx.level < 2) return null;
  const time = nextLocalHour(ctx.now, ctx.utcOffsetSeconds, 8);
  return routine({
    id: 'routine-medicines',
    title: 'Keep inhalers and heart medicines within reach',
    detail:
      'Smog days bring more breathlessness and chest tightness. Follow your action plan, and call a doctor early if relievers are needed more often than usual.',
    audience: 'Anyone with asthma, COPD or heart disease',
    time,
    timeLabel: 'All day',
    impact: {
      kind: 'health',
      headline: 'Faster response to flare-ups',
      basis: 'Hospital visits for asthma and heart problems rise on high-PM2.5 days.',
    },
    priority: 66 + ctx.level * 2,
  });
};

export const ROUTINE_RULES: readonly Rule[] = [
  heaterSafetyRule,
  exerciseRule,
  playRule,
  schoolRunRule,
  commuteRule,
  eldersRule,
  medicineRule,
  ventilateRule,
  closeUpRule,
];
