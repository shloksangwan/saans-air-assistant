// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { planFor } from '../../src/app/derived.js';
import { markerFor, readingProps } from '../../src/app/views.js';
import { deriveInsights } from '../../src/domain/insights.js';
import { DEFAULT_PLACE } from '../../src/domain/places.js';
import { renderForecast } from '../../src/ui/components/forecastChart.js';
import { renderPlan } from '../../src/ui/components/planView.js';
import { readingFacts, renderReading } from '../../src/ui/components/reading.js';
import { el } from '../../src/ui/dom.js';
import { household, syntheticAirData, winterCycle } from '../helpers.js';

const data = syntheticAirData({ pm25: winterCycle(260, 120) });
const insights = deriveInsights(data, 'in')!;
const plan = planFor(DEFAULT_PLACE, insights, household())!;

describe('plan view', () => {
  it('renders the briefing, priorities and every section', () => {
    const root = el('div');
    renderPlan(root, { plan, briefing: null, briefingStatus: 'unavailable', model: null });
    expect(root.querySelector('.briefing__headline')?.textContent).toBe(plan.headline);
    expect(root.querySelectorAll('.priorities__list li')).toHaveLength(3);
    expect(root.querySelectorAll('.timeline .action').length).toBe(plan.routine.length);
    expect(root.textContent).toMatch(/rule engine/);
  });

  it('shows the model’s words as plain text, never markup', () => {
    const root = el('div');
    const briefing = {
      headline: '<img src=x onerror=alert(1)>Stay in',
      summary: '<script>steal()</script>',
      priorityIds: [plan.indoor[0]!.id],
      extraTips: [{ title: '<b>Tip</b>', detail: 'Wet-mop.' }],
    };
    renderPlan(root, { plan, briefing, briefingStatus: 'ready', model: 'gemini-test' });
    expect(root.querySelector('img, script, b')).toBeNull();
    expect(root.querySelector('.briefing__headline')?.textContent).toBe(briefing.headline);
    expect(root.textContent).toMatch(/Written by Gemini \(gemini-test\)/);
  });
});

describe('reading', () => {
  it('leads with the cigarette equivalent and names the dominant pollutant', () => {
    const [lead, detail] = readingFacts(insights);
    expect(lead).toMatch(/like smoking \d+(\.\d)? cigarettes/);
    expect(detail).toMatch(/Fine particles \(PM2\.5\) set today’s index/);
  });

  it('renders a labelled figure with a scale switch', () => {
    const root = el('section');
    renderReading(
      root,
      readingProps({ status: 'ready', place: DEFAULT_PLACE, data, error: null }, insights, 'in'),
      {
        onScaleChange: () => undefined,
        onRefresh: () => undefined,
      },
    );
    expect(root.querySelector('h1')?.textContent).toBe('Air quality in New Delhi');
    expect(root.querySelector('.numeral')?.textContent).toBe(String(insights.reading.aqi));
    expect(root.querySelectorAll('input[type="radio"][name="aqi-scale"]')).toHaveLength(2);
    expect(root.getAttribute('aria-busy')).toBe('false');
  });

  it('shows an alert with a retry button on errors', () => {
    const root = el('section');
    renderReading(
      root,
      readingProps(
        { status: 'error', place: DEFAULT_PLACE, data: null, error: 'Offline.' },
        null,
        'in',
      ),
      {
        onScaleChange: () => undefined,
        onRefresh: () => undefined,
      },
    );
    expect(root.querySelector('[role="alert"]')?.textContent).toMatch(/Offline\.Try again/);
  });
});

describe('forecast chart', () => {
  it('is a described picture explored with a native range input', () => {
    const root = el('div');
    renderForecast(root, insights);
    const chart = root.querySelector('svg.chart');
    expect(chart?.getAttribute('role')).toBe('img');
    expect(chart?.getAttribute('aria-label')).toMatch(/Hourly air-quality index/);
    expect(chart?.hasAttribute('tabindex')).toBe(false);

    const slider = root.querySelector('input[type="range"]') as HTMLInputElement;
    expect(root.querySelector(`label[for="${slider.id}"]`)).not.toBeNull();
    expect(slider.getAttribute('aria-valuetext')).toMatch(/\(now\)$/);

    slider.value = '0';
    slider.dispatchEvent(new Event('input'));
    expect(slider.getAttribute('aria-valuetext')).toMatch(/estimated by the model/);
    expect(root.querySelector('.chart__readout')?.textContent).toBe(
      slider.getAttribute('aria-valuetext'),
    );
  });

  it('includes a table of daily ranges', () => {
    const root = el('div');
    renderForecast(root, insights);
    expect(root.querySelector('table caption')?.textContent).toMatch(/Daily range/);
    expect(root.querySelector('tbody th')?.textContent).toBe('Today');
  });

  it('asks for a place when there is nothing to draw', () => {
    const root = el('div');
    renderForecast(root, null);
    expect(root.textContent).toMatch(/once a place is chosen/);
  });
});

describe('map markers', () => {
  it('colours a marker by its band and labels it with the reading', () => {
    expect(markerFor(DEFAULT_PLACE, insights)).toMatchObject({
      color: insights.reading.category.color,
      label: `New Delhi: ${insights.reading.aqi} Very poor`,
    });
    expect(markerFor(DEFAULT_PLACE, null)?.label).toBe('New Delhi: loading');
    expect(markerFor(null, insights)).toBeNull();
  });
});
