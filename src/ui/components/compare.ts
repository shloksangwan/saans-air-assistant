import { atmosphereFor } from '../../domain/atmosphere.js';
import { DAILY_AIR_M3, pm25PerBreath } from '../../domain/exposure.js';
import { formatAmount } from '../../domain/format.js';
import type { Insights } from '../../domain/insights.js';
import type { Place } from '../../domain/types.js';
import { applyAtmosphere } from '../atmosphere/applyAtmosphere.js';
import { ParticleField } from '../atmosphere/particles.js';
import { announce, el, prefersReducedMotion, replaceChildren } from '../dom.js';
import type { LoadStatus } from './reading.js';

export interface CompareSide {
  place: Place | null;
  insights: Insights | null;
  status: LoadStatus;
  error: string | null;
}

/** A hill town that usually breathes easier than the plains: the default comparison. */
export const DEFAULT_COMPARE_PLACE: Place = {
  name: 'Shimla',
  country: 'India',
  countryCode: 'IN',
  latitude: 31.1048,
  longitude: 77.1734,
  source: 'preset',
};

/** Cities people often compare against; picking one fetches its live data. */
export const COMPARE_PRESETS: readonly Place[] = [
  DEFAULT_COMPARE_PLACE,
  {
    name: 'Bengaluru',
    country: 'India',
    countryCode: 'IN',
    latitude: 12.9716,
    longitude: 77.5946,
    source: 'preset',
  },
  {
    name: 'Mumbai',
    country: 'India',
    countryCode: 'IN',
    latitude: 19.076,
    longitude: 72.8777,
    source: 'preset',
  },
  {
    name: 'Kolkata',
    country: 'India',
    countryCode: 'IN',
    latitude: 22.5726,
    longitude: 88.3639,
    source: 'preset',
  },
  {
    name: 'London',
    country: 'United Kingdom',
    countryCode: 'GB',
    latitude: 51.5072,
    longitude: -0.1276,
    source: 'preset',
  },
  {
    name: 'Zurich',
    country: 'Switzerland',
    countryCode: 'CH',
    latitude: 47.3769,
    longitude: 8.5417,
    source: 'preset',
  },
];

const BREATH_MS = 4_000;

interface Panel {
  root: HTMLElement;
  facts: HTMLElement;
  particles: ParticleField;
}

function createPanel(id: string): Panel {
  const canvas = el('canvas', { className: 'breath__particles' });
  const root = el(
    'article',
    { className: 'breath', attrs: { 'aria-labelledby': `${id}-title` } },
    el(
      'div',
      { className: 'breath__sky', attrs: { 'aria-hidden': 'true' } },
      canvas,
      el('div', { className: 'breath__haze' }),
    ),
  );
  const facts = el('div', { className: 'breath__facts', attrs: { id: `${id}-facts` } });
  root.appendChild(facts);
  return { root, facts, particles: new ParticleField(canvas, prefersReducedMotion) };
}

/** A child's daily PM2.5 intake in µg, from the 24-hour mean. */
function childDose(insights: Insights): number | null {
  return insights.pm25DailyMean === null ? null : insights.pm25DailyMean * DAILY_AIR_M3.child;
}

function fillPanel(panel: Panel, id: string, side: CompareSide, fallbackTitle: string): void {
  const { insights, place } = side;
  const title = el('h3', {
    className: 'breath__title',
    text: place?.name ?? fallbackTitle,
    attrs: { id: `${id}-title` },
  });
  if (side.status === 'error') {
    replaceChildren(
      panel.facts,
      title,
      el('p', { attrs: { role: 'alert' }, text: side.error ?? 'Could not load this city.' }),
    );
    return;
  }
  if (!insights) {
    replaceChildren(
      panel.facts,
      title,
      el('p', {
        className: 'muted',
        text: side.status === 'loading' ? 'Reading the air…' : 'Pick a city to compare.',
      }),
    );
    return;
  }
  const state = atmosphereFor(insights.reading.category.level, insights.severity);
  applyAtmosphere(panel.root, state);
  panel.particles.update({
    density: state.particleDensity * 1.4,
    speed: state.particleSpeed,
    color: state.palette.particle,
  });

  const dose = childDose(insights);
  const pm25 = insights.pm25DailyMean;
  replaceChildren(
    panel.facts,
    title,
    el(
      'p',
      { className: 'breath__aqi' },
      el('span', { className: 'breath__number', text: String(insights.reading.aqi) }),
      ` ${insights.reading.category.label}`,
    ),
    el(
      'dl',
      { className: 'breath__list' },
      el('dt', { text: 'A day of this air' }),
      el('dd', {
        text:
          insights.cigarettes === null ? '–' : `${formatAmount(insights.cigarettes)} cigarettes`,
      }),
      el('dt', { text: 'A child breathes in today' }),
      el('dd', { text: dose === null ? '–' : `${formatAmount(dose)} µg of PM2.5` }),
      el('dt', { text: 'In a single breath' }),
      el('dd', { text: pm25 === null ? '–' : `${formatAmount(pm25PerBreath(pm25))} µg` }),
    ),
  );
}

function verdict(home: CompareSide, other: CompareSide): string {
  const a = home.insights ? childDose(home.insights) : null;
  const b = other.insights ? childDose(other.insights) : null;
  if (a === null || b === null || !home.place || !other.place) return '';
  const [high, low, highName, lowName] =
    a >= b ? [a, b, home.place.name, other.place.name] : [b, a, other.place.name, home.place.name];
  const ratio = low > 0 ? high / low : Number.POSITIVE_INFINITY;
  if (ratio < 1.2)
    return `${home.place.name} and ${other.place.name} are breathing much the same air today.`;
  const times = Number.isFinite(ratio) ? `${formatAmount(ratio)} times` : 'far';
  return `A day in ${highName} puts ${times} more fine particles into a child’s lungs than a day in ${lowName}.`;
}

export interface CompareView {
  render: (home: CompareSide, other: CompareSide) => void;
}

/** "Breathe the difference": two skies side by side, and one breath taken in both. */
export function createCompare(
  root: HTMLElement,
  picker: HTMLElement,
  onPreset: (place: Place) => void,
): CompareView {
  const homePanel = createPanel('compare-home');
  const otherPanel = createPanel('compare-other');
  const statement = el('p', { className: 'compare__verdict', attrs: { 'aria-live': 'polite' } });
  const breathe = el('button', {
    className: 'button',
    text: 'Take a breath in both',
    attrs: { type: 'button' },
    on: {
      click: () => {
        homePanel.particles.inhale(BREATH_MS);
        otherPanel.particles.inhale(BREATH_MS);
        announce(statement.textContent ?? '');
      },
    },
  });
  const presets = el(
    'div',
    { className: 'compare__presets', attrs: { role: 'group', 'aria-label': 'Compare with' } },
    ...COMPARE_PRESETS.map((place) =>
      el('button', {
        className: 'chip chip--button',
        text: place.name,
        attrs: { type: 'button' },
        on: { click: () => onPreset(place) },
      }),
    ),
  );

  replaceChildren(
    root,
    el('div', { className: 'compare__controls' }, picker, presets),
    el('div', { className: 'compare__panels' }, homePanel.root, otherPanel.root),
    el('div', { className: 'compare__footer' }, statement, breathe),
  );

  return {
    render(home, other) {
      fillPanel(homePanel, 'compare-home', home, 'Your city');
      fillPanel(otherPanel, 'compare-other', other, 'Another city');
      statement.textContent = verdict(home, other);
      breathe.disabled = !home.insights || !other.insights;
    },
  };
}
