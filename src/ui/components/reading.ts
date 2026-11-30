import type { ScaleId } from '../../../shared/assistant.js';
import { SCALES } from '../../domain/aqi/scales.js';
import { formatAge, formatAmount, formatClock } from '../../domain/format.js';
import type { Insights } from '../../domain/insights.js';
import { POLLUTANTS, whoMultiple } from '../../domain/pollutants.js';
import type { Place } from '../../domain/types.js';
import { el, replaceChildren } from '../dom.js';

export type LoadStatus = 'idle' | 'loading' | 'ready' | 'error';

export interface ReadingProps {
  status: LoadStatus;
  place: Place | null;
  insights: Insights | null;
  scale: ScaleId;
  error: string | null;
  fetchedAt: number | null;
}

export interface ReadingCallbacks {
  onScaleChange: (scale: ScaleId) => void;
  onRefresh: () => void;
}

function scaleSwitch(current: ScaleId, onChange: (scale: ScaleId) => void): HTMLElement {
  return el(
    'fieldset',
    { className: 'segmented' },
    el('legend', { className: 'visually-hidden', text: 'AQI scale' }),
    ...(['in', 'us'] as const).map((id) =>
      el(
        'label',
        { className: 'segmented__option' },
        el('input', {
          attrs: { type: 'radio', name: 'aqi-scale', value: id, checked: id === current },
          on: { change: () => onChange(id) },
        }),
        el('span', { text: SCALES[id].name }),
      ),
    ),
  );
}

function placeHeading(place: Place | null): HTMLElement {
  const where = place
    ? [place.region, place.country].filter((part) => part && part !== place.name).join(', ')
    : '';
  return el(
    'div',
    { className: 'reading__place' },
    el(
      'h1',
      { className: 'reading__title' },
      el('span', { className: 'visually-hidden', text: 'Air quality in ' }),
      place?.name ?? 'Your city',
    ),
    where ? el('p', { className: 'reading__where', text: where }) : null,
  );
}

function problem(message: string | null, onRetry: () => void): HTMLElement {
  return el(
    'div',
    { className: 'reading__problem', attrs: { role: 'alert' } },
    el('p', { text: message ?? 'The air-quality service did not answer.' }),
    el('button', {
      className: 'button',
      text: 'Try again',
      attrs: { type: 'button' },
      on: { click: onRetry },
    }),
  );
}

function waiting(place: Place | null): HTMLElement[] {
  return [
    el(
      'p',
      { className: 'reading__aqi' },
      el('span', {
        className: 'numeral numeral--waiting',
        text: '···',
        attrs: { 'aria-hidden': 'true' },
      }),
    ),
    el('p', {
      className: 'reading__verdict',
      text: place
        ? `Reading the air over ${place.name}…`
        : 'Search for a city or use your location.',
    }),
  ];
}

/** The emotional fact first (cigarettes), then which pollutant set the index and by how much. */
export function readingFacts(insights: Insights): string[] {
  const { reading, cigarettes, current } = insights;
  const lead =
    cigarettes !== null && cigarettes >= 0.5
      ? `Breathing this for a day is like smoking ${formatAmount(cigarettes)} ${cigarettes < 1.5 ? 'cigarette' : 'cigarettes'}.`
      : 'Breathing this for a day is close to the WHO’s healthy limit.';

  const dominant = POLLUTANTS[reading.dominant];
  const average = reading.averages[reading.dominant];
  if (average !== undefined && reading.dominant !== 'co') {
    const multiple = formatAmount(whoMultiple(reading.dominant, average));
    return [
      lead,
      `${dominant.name} (${dominant.label}) set today’s index: ${formatAmount(average)} µg/m³, ${multiple}× the WHO ${dominant.whoGuideline.period} guideline.`,
    ];
  }
  return current.pm2_5 === null
    ? [lead]
    : [lead, `PM2.5 right now: ${formatAmount(current.pm2_5)} µg/m³.`];
}

function readingMeta(props: ReadingProps, insights: Insights, callbacks: ReadingCallbacks) {
  const fetched = props.fetchedAt ? `fetched ${formatAge(props.fetchedAt, Date.now())}` : '';
  return el(
    'div',
    { className: 'reading__meta' },
    scaleSwitch(props.scale, callbacks.onScaleChange),
    el(
      'p',
      { className: 'reading__updated' },
      el('span', { text: `Model hour ${formatClock(insights.now, insights.timeZone)} local time` }),
      el('span', { text: fetched }),
    ),
    el('button', {
      className: 'button button--quiet',
      text: 'Refresh',
      attrs: { type: 'button' },
      on: { click: callbacks.onRefresh },
    }),
  );
}

function readingFigure(insights: Insights): HTMLElement {
  const { reading, scale } = insights;
  return el(
    'p',
    { className: 'reading__aqi' },
    el('span', { className: 'numeral', text: String(reading.aqi) }),
    el('span', { className: 'visually-hidden', text: ` on the ${scale.name} scale: ` }),
    el('span', { className: 'reading__category', text: reading.category.label }),
  );
}

/** The hero: the place, the number, and what it means in one line. */
export function renderReading(
  root: HTMLElement,
  props: ReadingProps,
  callbacks: ReadingCallbacks,
): void {
  const { status, place, insights } = props;
  root.setAttribute('aria-busy', String(status === 'loading'));
  const heading = placeHeading(place);

  if (status === 'error') {
    replaceChildren(root, heading, problem(props.error, callbacks.onRefresh));
    return;
  }
  if (!insights || status === 'loading') {
    replaceChildren(root, heading, ...waiting(place));
    return;
  }
  const [lead, detail] = readingFacts(insights);
  replaceChildren(
    root,
    heading,
    readingFigure(insights),
    el('p', { className: 'reading__fact reading__fact--lead', text: lead }),
    detail ? el('p', { className: 'reading__fact', text: detail }) : null,
    readingMeta(props, insights, callbacks),
  );
}
