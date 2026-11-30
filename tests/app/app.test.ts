// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { AirData, Place } from '../../src/domain/types.js';
import type * as OpenMeteo from '../../src/services/openMeteo.js';

const getAirData = vi.fn<(place: Place) => Promise<AirData>>();

vi.mock('../../src/services/openMeteo.js', async (importOriginal) => ({
  ...(await importOriginal<typeof OpenMeteo>()),
  getAirData: (place: Place) => getAirData(place),
}));
vi.mock('../../src/services/assistantClient.js', () => ({
  requestBriefing: vi.fn().mockResolvedValue(null),
  askAssistant: vi.fn().mockResolvedValue(null),
}));

const { startApp } = await import('../../src/app/app.js');
const { syntheticAirData, winterCycle } = await import('../helpers.js');

const smog = syntheticAirData({ pm25: winterCycle(260, 120) });
const clean = syntheticAirData({ pm25: winterCycle(18, 6), others: { pm10: 25 } });

const $ = <T extends Element = HTMLElement>(selector: string) => {
  const found = document.querySelector<T>(selector);
  if (!found) throw new Error(`Nothing matches ${selector}`);
  return found;
};

/** Lets pending promises and debounced work settle. */
const settle = (ms = 1_000) => vi.advanceTimersByTimeAsync(ms);

let firstLoads: string[] = [];

beforeAll(async () => {
  vi.useFakeTimers();
  const page = readFileSync('index.html', 'utf8');
  const body = /<body[^>]*>([\s\S]*)<\/body>/.exec(page)?.[1] ?? '';
  document.body.innerHTML = body.replace(/<script[\s\S]*?<\/script>/g, '');
  localStorage.clear();
  getAirData.mockImplementation(async (place) => (place.name === 'New Delhi' ? smog : clean));
  startApp();
  await settle();
  firstLoads = getAirData.mock.calls.map(([place]) => place.name);
});

afterAll(() => vi.useRealTimers());

describe('the app, end to end', () => {
  it('loads Delhi and the comparison city on first visit', () => {
    expect(firstLoads).toEqual(['New Delhi', 'Shimla']);
  });

  it('shows the reading and names it in the tab title', () => {
    expect($('#reading h1').textContent).toBe('Air quality in New Delhi');
    expect($('#reading').getAttribute('aria-busy')).toBe('false');
    expect(document.title).toMatch(/^\d+ Very poor in New Delhi · Saans$/);
  });

  it('tells screen-reader users what the air is like', () => {
    expect($('#announcer').textContent).toMatch(/^Air quality in New Delhi.*: \d+, Very poor\.$/);
  });

  it('builds the household plan and says the rule engine wrote it', () => {
    expect($('#plan-root .briefing__headline').textContent).toMatch(/New Delhi/);
    expect($('#plan-root').textContent).toMatch(/rule engine/);
    expect(document.querySelectorAll('#plan-root .action').length).toBeGreaterThan(5);
  });

  it('saves household changes and rebuilds the plan', async () => {
    const before = $('#plan-root').textContent;
    const children = Number($<HTMLInputElement>('#household-children').value);
    $<HTMLButtonElement>('button[aria-label="One more: Children"]').click();
    await settle();
    expect(JSON.parse(localStorage.getItem('saans:household') ?? '{}')).toMatchObject({
      children: children + 1,
    });
    expect($('#plan-root').textContent).not.toBe(before);
  });

  it('draws the pollutants, the forecast and its slider', () => {
    expect(document.querySelectorAll('#air-root .pollutant').length).toBeGreaterThan(3);
    expect($('#air-root .pollutant--dominant').textContent).toMatch(/PM2\.5/);
    expect($<HTMLInputElement>('#forecast-root input[type="range"]').max).not.toBe('');
  });

  it('compares two cities side by side', () => {
    const titles = [...document.querySelectorAll('#compare-root .breath__title')].map(
      (title) => title.textContent,
    );
    expect(titles).toEqual(['New Delhi', 'Shimla']);
    expect($('#compare-root .compare__verdict').textContent).toMatch(
      /^A day in New Delhi puts .+ more fine particles into a child’s lungs than a day in Shimla\.$/,
    );
    expect($<HTMLButtonElement>('#compare-root .compare__footer button').disabled).toBe(false);
  });

  it('loads a preset city into the comparison', async () => {
    const mumbai = [
      ...document.querySelectorAll<HTMLButtonElement>('.compare__presets button'),
    ].find((button) => button.textContent === 'Mumbai');
    mumbai?.click();
    await settle();
    expect(getAirData).toHaveBeenLastCalledWith(expect.objectContaining({ name: 'Mumbai' }));
    expect(document.querySelectorAll('#compare-root .breath__title')[1]?.textContent).toBe(
      'Mumbai',
    );
  });

  it('answers a typed question from the rule engine when the model is away', async () => {
    const input = $<HTMLInputElement>('#ask-input');
    input.value = 'Can my father walk in the park?';
    $<HTMLFormElement>('#ask-root form').requestSubmit();
    await settle();
    const turn = $('#ask-root .ask__turn:last-child');
    expect(turn.querySelector('.ask__question')?.textContent).toBe(
      'Can my father walk in the park?',
    );
    expect(turn.querySelector('.ask__answer')?.textContent).not.toBe('Thinking…');
    expect(turn.querySelector('.ask__source')?.textContent).toMatch(/rule engine/);
    expect(input.value).toBe('');
  });

  it('answers an example question with one click', async () => {
    const before = document.querySelectorAll('#ask-root .ask__turn').length;
    $<HTMLButtonElement>('.ask__suggestions button').click();
    await settle();
    expect(document.querySelectorAll('#ask-root .ask__turn')).toHaveLength(before + 1);
  });

  it('offers a message for neighbours that can be copied', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    expect($('#advisory-root pre').textContent).toMatch(/New Delhi/);
    $<HTMLButtonElement>('#advisory-root .advisory__actions button').click();
    await settle(0);
    expect(writeText).toHaveBeenCalledWith($('#advisory-root pre').textContent);
    expect($('#advisory-root [role="status"]').textContent).toMatch(/^Copied\./);
  });

  it('keeps the current reading when location is declined', async () => {
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: {
        getCurrentPosition: (_ok: unknown, fail: (error: { code: number }) => void) =>
          fail({ code: 1 }),
      },
    });
    const locate = $<HTMLButtonElement>('#locate-me');
    locate.click();
    await settle();
    expect(locate.disabled).toBe(false);
    expect(locate.textContent).toBe('Use my location');
    expect($('#reading h1').textContent).toBe('Air quality in New Delhi');
    expect($('#announcer').textContent).toMatch(/permission was declined/);
  });
});
