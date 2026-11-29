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

/** The hero: the place, the number, and what it means in one line. */
export function renderReading(
  root: HTMLElement,
  props: ReadingProps,
  callbacks: ReadingCallbacks,
): void {
  const { status, place, insights } = props;
  root.setAttribute('aria-busy', String(status === 'loading'));
  const placeName = place?.name ?? 'Your city';
  const where = place
    ? [place.region, place.country].filter((part) => part && part !== place.name).join(', ')
    : '';

  const heading = el(
    'div',
    { className: 'reading__place' },
    el(
      'h1',
      { className: 'reading__title' },
      el('span', { className: 'visually-hidden', text: 'Air quality in ' }),
      placeName,
    ),
    where ? el('p', { className: 'reading__where', text: where }) : null,
  );

  if (status === 'error') {
    replaceChildren(
      root,
      heading,
      el(
        'div',
        { className: 'reading__problem', attrs: { role: 'alert' } },
        el('p', { text: props.error ?? 'The air-quality service did not answer.' }),
        el('button', {
          className: 'button',
          text: 'Try again',
          attrs: { type: 'button' },
          on: { click: callbacks.onRefresh },
        }),
      ),
    );
    return;
  }

  if (!insights || status === 'loading') {
    replaceChildren(
      root,
      heading,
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
    );
    return;
  }

  const { reading, cigarettes, current, timeZone } = insights;
  const pm25 = current.pm2_5;
  const dominant = POLLUTANTS[reading.dominant];
  const dominantValue = insights.reading.averages[reading.dominant];

  const facts: (HTMLElement | null)[] = [
    cigarettes !== null && cigarettes >= 0.5
      ? el(
          'p',
          { className: 'reading__fact reading__fact--lead' },
          `Breathing this for a day is like smoking ${formatAmount(cigarettes)} ${cigarettes < 1.5 ? 'cigarette' : 'cigarettes'}.`,
        )
      : el(
          'p',
          { className: 'reading__fact reading__fact--lead' },
          'Breathing this for a day is close to the WHO’s healthy limit.',
        ),
    dominantValue !== undefined && reading.dominant !== 'co'
      ? el(
          'p',
          { className: 'reading__fact' },
          `${dominant.name} (${dominant.label}) set today’s index: ${formatAmount(dominantValue)} µg/m³, ${formatAmount(whoMultiple(reading.dominant, dominantValue))}× the WHO ${dominant.whoGuideline.period} guideline.`,
        )
      : pm25 !== null
        ? el('p', { className: 'reading__fact' }, `PM2.5 right now: ${formatAmount(pm25)} µg/m³.`)
        : null,
  ];

  replaceChildren(
    root,
    heading,
    el(
      'p',
      { className: 'reading__aqi' },
      el('span', { className: 'numeral', text: String(reading.aqi) }),
      el('span', { className: 'visually-hidden', text: ` on the ${insights.scale.name} scale: ` }),
      el('span', { className: 'reading__category', text: reading.category.label }),
    ),
    ...facts,
    el(
      'div',
      { className: 'reading__meta' },
      scaleSwitch(props.scale, callbacks.onScaleChange),
      el(
        'p',
        { className: 'reading__updated' },
        el('span', { text: `Model hour ${formatClock(insights.now, timeZone)} local time` }),
        el('span', {
          text: props.fetchedAt ? `fetched ${formatAge(props.fetchedAt, Date.now())}` : '',
        }),
      ),
      el('button', {
        className: 'button button--quiet',
        text: 'Refresh',
        attrs: { type: 'button' },
        on: { click: callbacks.onRefresh },
      }),
    ),
  );
}
