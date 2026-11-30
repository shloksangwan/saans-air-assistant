import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AssistantBriefing } from '../../shared/assistant.js';
import { BriefingScheduler, answerQuestion, assistantContextOf } from '../../src/app/assistant.js';
import { connectDerivedState, planFor } from '../../src/app/derived.js';
import { emptySlot, type AppState } from '../../src/app/state.js';
import { Store } from '../../src/app/store.js';
import { DEFAULT_PLACE } from '../../src/domain/places.js';
import { deriveInsights } from '../../src/domain/insights.js';
import { household, syntheticAirData, winterCycle } from '../helpers.js';

const briefing: AssistantBriefing = {
  headline: 'Very poor air in New Delhi',
  summary: 'Stay in.',
  priorityIds: [],
  extraTips: [],
};

function readyState(): AppState {
  const data = syntheticAirData({ pm25: winterCycle(260, 120) });
  const insights = deriveInsights(data, 'in');
  return {
    scale: 'in',
    household: household(),
    home: { status: 'ready', place: DEFAULT_PLACE, data, error: null },
    other: emptySlot(null),
    insights,
    otherInsights: null,
    plan: planFor(DEFAULT_PLACE, insights, household()),
    briefing: null,
    briefingStatus: 'loading',
    briefingModel: null,
  };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('assistantContextOf', () => {
  it('needs a place, insights and a plan', () => {
    expect(assistantContextOf({ ...readyState(), plan: null })).toBeNull();
    expect(assistantContextOf(readyState())?.place).toBe('New Delhi, India');
  });
});

describe('BriefingScheduler', () => {
  it('waits for the form to settle and sends one request', async () => {
    const store = new Store(readyState());
    const request = vi.fn().mockResolvedValue({ briefing, model: 'gemini-test' });
    const scheduler = new BriefingScheduler(store, request, 900);
    scheduler.schedule();
    scheduler.schedule();
    await vi.advanceTimersByTimeAsync(899);
    expect(request).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(request).toHaveBeenCalledTimes(1);
    expect(store.get()).toMatchObject({
      briefing,
      briefingModel: 'gemini-test',
      briefingStatus: 'ready',
    });
  });

  it('marks the briefing unavailable when the model does not answer', async () => {
    const store = new Store(readyState());
    const scheduler = new BriefingScheduler(store, vi.fn().mockResolvedValue(null), 10);
    scheduler.schedule();
    await vi.advanceTimersByTimeAsync(10);
    expect(store.get().briefingStatus).toBe('unavailable');
  });

  it('drops a reply that arrives after the plan changed', async () => {
    const store = new Store(readyState());
    let reply: (value: unknown) => void = () => undefined;
    const request = vi.fn(() => new Promise((done) => (reply = done)));
    const scheduler = new BriefingScheduler(store, request as never, 10);
    scheduler.schedule();
    await vi.advanceTimersByTimeAsync(10);
    store.update({
      plan: planFor(DEFAULT_PLACE, store.get().insights, household({ children: 0 })),
    });
    reply({ briefing, model: 'gemini-test' });
    await vi.runAllTimersAsync();
    expect(store.get().briefing).toBeNull();
  });
});

describe('answerQuestion', () => {
  it('asks the user to pick a place first', async () => {
    const answer = await answerQuestion(
      { ...readyState(), insights: null },
      'Is it safe?',
      vi.fn(),
    );
    expect(answer.text).toMatch(/Choose a place first/);
  });

  it('uses the model when it answers', async () => {
    const ask = vi.fn().mockResolvedValue({ answer: 'Stay indoors.', model: 'gemini-test' });
    const answer = await answerQuestion(readyState(), 'Can the kids play outside?', ask);
    expect(answer).toEqual({
      text: 'Stay indoors.',
      source: 'Answered by Gemini (gemini-test) from today’s data.',
    });
  });

  it('falls back to the rule engine', async () => {
    const answer = await answerQuestion(
      readyState(),
      'Which purifier should I buy?',
      vi.fn().mockResolvedValue(null),
    );
    expect(answer.source).toMatch(/rule engine/);
    expect(answer.text).toMatch(/AQI is/);
  });
});

describe('connectDerivedState', () => {
  it('turns air data into insights, a plan and a briefing request', () => {
    const state = { ...readyState(), insights: null, plan: null };
    const store = new Store<AppState>(state);
    const schedule = vi.fn();
    connectDerivedState(store, { schedule } as unknown as BriefingScheduler);
    expect(store.get().insights?.reading.category.label).toBe('Very poor');
    expect(store.get().plan?.headline).toMatch(/New Delhi/);
    expect(store.get().briefingStatus).toBe('loading');
    expect(schedule).toHaveBeenCalled();
  });

  it('flags a spot without enough data', () => {
    const data = syntheticAirData();
    const empty = {
      ...data,
      series: {
        ...data.series,
        values: {
          ...data.series.values,
          pm2_5: data.series.time.map(() => null),
          pm10: data.series.time.map(() => null),
        },
      },
    };
    const store = new Store<AppState>({
      ...readyState(),
      home: { status: 'ready' as const, place: DEFAULT_PLACE, data: empty, error: null },
    });
    connectDerivedState(store, { schedule: vi.fn() } as unknown as BriefingScheduler);
    expect(store.get().home.status).toBe('error');
    expect(store.get().insights).toBeNull();
  });
});
