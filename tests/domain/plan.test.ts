import { describe, expect, it } from 'vitest';
import { ACTION_ID_PATTERN } from '../../shared/assistant.js';
import { buildCommunityAdvisory } from '../../src/domain/advisory.js';
import { HEALTH_GUIDANCE } from '../../src/domain/aqi/health.js';
import { answerLocally } from '../../src/domain/assistant/localAnswer.js';
import {
  prioritizedActions,
  toAssistantContext,
  topActions,
} from '../../src/domain/assistant/context.js';
import { deriveInsights, type Insights } from '../../src/domain/insights.js';
import { PLAN_LIMITS, allActions, buildPlan } from '../../src/domain/recommendations/engine.js';
import { household, syntheticAirData, winterCycle } from '../helpers.js';

const place = { name: 'Delhi', countryCode: 'IN' };

function insightsFor(peak: number, trough = peak, pm10 = 120): Insights {
  const insights = deriveInsights(
    syntheticAirData({ pm25: winterCycle(peak, trough), others: { pm10 } }),
    'in',
  );
  if (!insights) throw new Error('expected insights');
  return insights;
}

const smoggy = insightsFor(260, 120);
const clean = insightsFor(12, 12, 20);

describe('deriveInsights', () => {
  it('finds the cleanest waking window in the afternoon of a winter cycle', () => {
    expect(smoggy.reading.category.label).toBe('Very poor');
    expect(smoggy.cleanest).not.toBeNull();
    const hour = new Date((smoggy.cleanest!.start + smoggy.utcOffsetSeconds) * 1000).getUTCHours();
    expect(hour).toBeGreaterThanOrEqual(12);
    expect(hour).toBeLessThan(18);
  });

  it('computes cigarette equivalents from the 24-hour mean', () => {
    expect(clean.cigarettes).toBeCloseTo(12 / 22);
  });
});

describe('buildPlan', () => {
  it('produces unique, well-formed action ids within the section limits', () => {
    const plan = buildPlan(
      smoggy,
      household({ heating: 'wood_or_coal', conditions: ['asthma'] }),
      place,
    );
    const ids = allActions(plan).map((action) => action.id);
    expect(new Set(ids).size).toBe(ids.length);
    ids.forEach((id) => expect(id).toMatch(ACTION_ID_PATTERN));
    expect(plan.routine.length).toBeLessThanOrEqual(PLAN_LIMITS.routine);
    expect(plan.indoor.length).toBeLessThanOrEqual(PLAN_LIMITS.indoor);
    expect(plan.sustainable.length).toBeLessThanOrEqual(PLAN_LIMITS.sustainable);
  });

  it('orders the routine by time of day', () => {
    const plan = buildPlan(smoggy, household(), place);
    const times = plan.routine.map((action) => action.time ?? 0);
    expect(times).toEqual([...times].sort((a, b) => a - b));
  });

  it('never reports negative impact', () => {
    const plan = buildPlan(smoggy, household({ commute: 'car' }), place);
    for (const action of allActions(plan)) {
      expect(action.impact.avoidedUg ?? 0).toBeGreaterThanOrEqual(0);
      expect(action.impact.co2KgPerYear ?? 0).toBeGreaterThanOrEqual(0);
    }
    expect(plan.totals.avoidedUg).toBeGreaterThan(0);
  });

  it('puts carbon-monoxide safety first when the family heats with charcoal', () => {
    const plan = buildPlan(clean, household({ heating: 'wood_or_coal' }), place);
    expect(topActions(plan, 1)[0]?.id).toBe('routine-heater-safety');
  });

  it('only gives child-specific advice to households with children', () => {
    const withKids = allActions(buildPlan(smoggy, household({ children: 2 }), place)).map(
      (a) => a.id,
    );
    const without = allActions(buildPlan(smoggy, household({ children: 0 }), place)).map(
      (a) => a.id,
    );
    expect(
      withKids.some((id) => id.startsWith('routine-play') || id === 'routine-school-run'),
    ).toBe(true);
    expect(without.some((id) => id.startsWith('routine-play') || id === 'routine-school-run')).toBe(
      false,
    );
  });

  it('moves exercise indoors on very poor days and keeps it outside on clean days', () => {
    const ids = (insights: Insights) =>
      allActions(buildPlan(insights, household({ outdoorExercise: true }), place)).map((a) => a.id);
    expect(ids(smoggy)).toContain('routine-exercise-indoors');
    expect(ids(clean)).toContain('routine-exercise-ok');
  });

  describe('on middling days', () => {
    const adultsOnly = household({
      outdoorExercise: true,
      children: 0,
      elderly: 0,
      conditions: [],
    });
    const exercise = (insights: Insights, who = adultsOnly) =>
      allActions(buildPlan(insights, who, place)).find((a) => a.id.startsWith('routine-exercise'));

    it('moves the workout to a clearly cleaner afternoon', () => {
      const action = exercise(insightsFor(95, 30));
      expect(action?.id).toBe('routine-exercise-move');
      expect(action?.title).toMatch(/^Move your workout from .+ to .+/);
      expect(action?.impact.avoidedUg).toBeGreaterThan(0);
    });

    it('makes it easier when no hour is much cleaner', () => {
      const action = exercise(insightsFor(75));
      expect(action?.id).toBe('routine-exercise-ease');
      expect(action?.impact.headline).toMatch(/less PM2\.5 inhaled/);
    });

    it('takes it indoors sooner for a household with someone sensitive', () => {
      const poor = insightsFor(110);
      expect(poor.reading.category.level).toBe(3);
      expect(exercise(poor)?.id).not.toBe('routine-exercise-indoors');
      expect(exercise(poor, { ...adultsOnly, conditions: ['asthma'] })?.id).toBe(
        'routine-exercise-indoors',
      );
    });

    it('leaves exercise out for households that do not exercise outdoors', () => {
      expect(
        exercise(insightsFor(95, 30), { ...adultsOnly, outdoorExercise: false }),
      ).toBeUndefined();
    });
  });

  it('suggests a purifier build only to households without one', () => {
    const ids = (hasPurifier: boolean) =>
      buildPlan(smoggy, household({ hasPurifier }), place).indoor.map((a) => a.id);
    expect(ids(false)).toContain('indoor-diy-purifier');
    expect(ids(true)).toContain('indoor-purifier-bedroom');
    expect(ids(true)).not.toContain('indoor-diy-purifier');
  });

  it('adds road-side advice only for homes near traffic', () => {
    const ids = (nearBusyRoad: boolean) =>
      allActions(buildPlan(smoggy, household({ nearBusyRoad }), place)).map((a) => a.id);
    expect(ids(true)).toContain('indoor-road-side');
    expect(ids(false)).not.toContain('indoor-road-side');
  });

  it('follows the selected scale’s wording in the headline', () => {
    const us = deriveInsights(syntheticAirData({ pm25: winterCycle(260, 120) }), 'us')!;
    expect(buildPlan(us, household(), place).headline).toMatch(/^Very unhealthy air in Delhi/);
    expect(buildPlan(smoggy, household(), place).headline).toMatch(/^Very poor air in Delhi/);
  });

  it('quantifies the commute swap for private vehicles', () => {
    const plan = buildPlan(smoggy, household({ commute: 'car', commuteKm: 12 }), place);
    const swap = plan.sustainable.find((a) => a.id === 'swap-commute-transit');
    expect(swap?.impact.co2KgPerYear).toBeCloseTo((0.14 - 0.02) * 12 * 2 * 5 * 48);
  });

  it('writes a headline that names the place', () => {
    expect(buildPlan(smoggy, household(), place).headline).toContain('Delhi');
  });
});

describe('assistant context', () => {
  const plan = buildPlan(smoggy, household(), place);
  const context = toAssistantContext(smoggy, plan, household(), 'Delhi, India');

  it('sends only rule-engine facts', () => {
    expect(context.aqi).toBe(smoggy.reading.aqi);
    expect(context.actions.map((a) => a.id)).toEqual(
      allActions(plan)
        .map((a) => a.id)
        .slice(0, 14),
    );
  });

  it('applies the model ranking using known ids only', () => {
    const first = plan.indoor[0]!;
    const ranked = prioritizedActions(plan, {
      headline: 'h',
      summary: 's',
      priorityIds: ['made-up-id', first.id, first.id],
      extraTips: [],
    });
    expect(ranked).toEqual([first]);
  });
});

describe('local answers', () => {
  const plan = buildPlan(smoggy, household({ hasPurifier: false }), place);

  it.each([
    ['Which air purifier should I buy?', 'purifier'],
    ['Can my kids play outside?', 'children'],
    ['Should I wear an N95?', 'mask'],
    ['Do plants help?', 'plants'],
    ['Is it safe to go out today?', 'safety'],
    ['Tell me something', 'general'],
  ])('“%s” → %s', (question, topic) => {
    const answer = answerLocally(question, smoggy, plan, household());
    expect(answer.topic).toBe(topic);
    expect(answer.text).toContain(`AQI is ${smoggy.reading.aqi}`);
  });
});

describe('community advisory', () => {
  it('includes the reading, the cleanest window and the no-burning ask', () => {
    const text = buildCommunityAdvisory(smoggy, 'Delhi');
    expect(text).toContain(`AQI ${smoggy.reading.aqi}`);
    expect(text).toContain('Cleanest time today');
    expect(text).toContain('No burning');
  });

  it('asks smoggy neighbourhoods to protect children, elders and bedrooms', () => {
    const text = buildCommunityAdvisory(smoggy, 'Delhi');
    expect(text).toContain('Breathing it all day is like smoking');
    expect(text).toMatch(/Keep children’s outdoor play to .+, or indoors\./);
    expect(text).toContain('Elders: skip the dawn walk');
    expect(text).toContain('Share rides');
    expect(text).toContain('Shut windows in the evening');
    expect(text).not.toContain(HEALTH_GUIDANCE[0].everyone);
  });

  it('keeps clean-air advice light: no cigarettes, no smog asks, the everyday guidance', () => {
    const text = buildCommunityAdvisory(clean, 'Delhi');
    expect(clean.reading.category.level).toBeLessThanOrEqual(1);
    expect(text).not.toContain('cigarettes');
    expect(text).not.toContain('children');
    expect(text).not.toContain('Elders');
    expect(text).not.toContain('Shut windows');
    expect(text).toContain('No burning');
    expect(text).toContain(HEALTH_GUIDANCE[clean.reading.category.level].everyone);
  });

  it('falls back to a generic children’s ask when there is no cleanest window', () => {
    const text = buildCommunityAdvisory({ ...smoggy, cleanest: null }, 'Delhi');
    expect(text).not.toContain('Cleanest time today');
    expect(text).toContain('Keep children’s outdoor play short, or indoors.');
  });

  it('is plain text with one bullet per ask and a data credit at the end', () => {
    const lines = buildCommunityAdvisory(smoggy, 'Delhi').split('\n');
    expect(lines[0]).toMatch(/^Air update for Delhi, /);
    expect(lines.at(-1)).toBe('Data: Open-Meteo / Copernicus CAMS, via Saans.');
    const bullets = lines.filter((line) => line.startsWith('• '));
    expect(bullets).toHaveLength(5);
  });
});
