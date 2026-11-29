import { HEALTH_GUIDANCE } from '../../domain/aqi/health.js';
import { formatAmount } from '../../domain/format.js';
import type { Insights } from '../../domain/insights.js';
import { POLLUTANT_IDS, POLLUTANTS, toDisplayUnit, whoMultiple } from '../../domain/pollutants.js';
import { el, replaceChildren } from '../dom.js';

function pollutantRow(insights: Insights, id: (typeof POLLUTANT_IDS)[number]): HTMLElement {
  const info = POLLUTANTS[id];
  const value = insights.current[id];
  const subIndex = insights.reading.subIndices[id];
  const dominant = insights.reading.dominant === id;
  const share = subIndex === undefined ? 0 : Math.min(100, (subIndex / insights.scale.max) * 100);
  const multiple = value === null ? null : whoMultiple(id, value);

  return el(
    'li',
    { className: `pollutant${dominant ? ' pollutant--dominant' : ''}` },
    el(
      'div',
      { className: 'pollutant__name' },
      el(
        'p',
        { className: 'pollutant__label' },
        el('abbr', { text: info.label, attrs: { title: info.name } }),
      ),
      el('p', {
        className: 'pollutant__plain',
        text: dominant ? `${info.name}, sets the index` : info.name,
      }),
    ),
    el(
      'p',
      { className: 'pollutant__value' },
      value === null
        ? el('span', { text: 'Not reported here' })
        : el(
            'span',
            {},
            el('strong', { text: formatAmount(toDisplayUnit(id, value)) }),
            ` ${info.displayUnit}`,
          ),
    ),
    el(
      'div',
      {
        className: 'pollutant__bar',
        attrs: {
          role: 'img',
          'aria-label':
            subIndex === undefined
              ? `${info.label}: no sub-index`
              : `${info.label} sub-index ${subIndex} of ${insights.scale.max}`,
        },
      },
      el('span', { className: 'pollutant__fill', style: { '--share': `${share.toFixed(1)}%` } }),
    ),
    el(
      'p',
      { className: 'pollutant__who' },
      multiple === null
        ? ''
        : multiple >= 1
          ? `${formatAmount(multiple)}× the WHO ${info.whoGuideline.period} guideline`
          : 'Within the WHO guideline',
    ),
    el('p', { className: 'pollutant__sources', text: info.sources }),
  );
}

/** Pollutant breakdown, the health message for today's band, and the scale explained. */
export function renderAirDetails(root: HTMLElement, insights: Insights | null): void {
  if (!insights) {
    replaceChildren(
      root,
      el('p', {
        className: 'muted',
        text: 'Pollutant readings appear here once a place is chosen.',
      }),
    );
    return;
  }
  const { reading, scale } = insights;
  const guidance = HEALTH_GUIDANCE[reading.category.level];

  replaceChildren(
    root,
    el(
      'div',
      { className: 'guidance' },
      el('h3', { text: `What “${reading.category.label}” means` }),
      el('p', { className: 'guidance__meaning', text: guidance.meaning }),
      el(
        'dl',
        { className: 'guidance__list' },
        el('dt', { text: 'Everyone' }),
        el('dd', { text: guidance.everyone }),
        el('dt', { text: 'Children, elders, pregnancy, heart or lung conditions' }),
        el('dd', { text: guidance.sensitive }),
      ),
    ),
    el(
      'div',
      { className: 'pollutants' },
      el('h3', { text: 'Pollutants this hour' }),
      el(
        'ul',
        { className: 'pollutants__list' },
        ...POLLUTANT_IDS.map((id) => pollutantRow(insights, id)),
      ),
    ),
    el(
      'div',
      { className: 'scale' },
      el('h3', { text: `The ${scale.name} scale` }),
      el(
        'p',
        { className: 'muted' },
        `Set by the ${scale.authority}. Each pollutant gets a sub-index from official breakpoints, averaged over 24 hours for particles; the highest one is the AQI.`,
      ),
      el(
        'ol',
        { className: 'scale__bands' },
        ...scale.categories.map((category) => {
          const here = category.level === reading.category.level;
          return el(
            'li',
            {
              className: `scale__band${here ? ' scale__band--here' : ''}`,
              style: { '--band': category.color },
              attrs: { 'aria-current': here ? 'true' : undefined },
            },
            el('span', { className: 'scale__range', text: `${category.min}–${category.max}` }),
            el('span', { className: 'scale__label', text: category.label }),
            here ? el('span', { className: 'scale__here', text: 'Today' }) : null,
            el('span', {
              className: 'scale__meaning',
              text: HEALTH_GUIDANCE[category.level].meaning,
            }),
          );
        }),
      ),
    ),
  );
}
