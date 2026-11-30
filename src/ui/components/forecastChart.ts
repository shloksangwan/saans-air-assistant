import { categoryFor } from '../../domain/aqi/scales.js';
import { HOUR, type TimeWindow } from '../../domain/forecast.js';
import { formatDay } from '../../domain/format.js';
import type { Insights } from '../../domain/insights.js';
import { el, replaceChildren, svg } from '../dom.js';
import {
  CHART,
  buildScales,
  describeForecast,
  describeHour,
  linePath,
  plotHeight,
  plotWidth,
  type ChartScales,
} from './forecastModel.js';

const { width: W, height: H, pad: PAD } = CHART;
const OFF_CHART = -10;

function bandLayer(insights: Insights, s: ChartScales): SVGGElement[] {
  return insights.scale.categories
    .filter((category) => category.min < s.yMax)
    .map((category) => {
      const top = s.y(Math.min(category.max + 1, s.yMax));
      return svg(
        'g',
        { class: 'chart__band' },
        svg('rect', {
          x: PAD.left,
          width: plotWidth,
          y: top,
          height: s.y(category.min) - top,
          fill: category.color,
        }),
        svg(
          'text',
          { x: W - PAD.right + 8, y: s.y(category.min) - 4, class: 'chart__band-label' },
          category.label,
        ),
      );
    });
}

function dayLayer(insights: Insights, s: ChartScales): SVGGElement[] {
  return insights.days.map((day) => {
    const x = s.x(day.dayStart);
    return svg(
      'g',
      { class: 'chart__day' },
      svg('line', { x1: x, x2: x, y1: PAD.top, y2: H - PAD.bottom }),
      svg('text', { x: x + 4, y: H - 12 }, formatDay(day.dayStart + 12 * HOUR, insights.timeZone)),
    );
  });
}

function windowMark(window: TimeWindow, s: ChartScales, label: string, labelY: number) {
  return svg(
    'g',
    { class: `chart__window chart__window--${label.toLowerCase()}` },
    svg('rect', {
      x: s.x(window.start),
      width: s.x(window.end) - s.x(window.start),
      y: PAD.top,
      height: plotHeight,
    }),
    svg('text', { x: s.x(window.start) + 3, y: labelY }, label),
  );
}

function windowLayer(insights: Insights, s: ChartScales): SVGGElement[] {
  // "Cleanest" sits at the top of the plot and "Worst" at the bottom, so nearby windows never collide.
  return [
    insights.cleanest ? windowMark(insights.cleanest, s, 'Cleanest', PAD.top + 14) : null,
    insights.worst ? windowMark(insights.worst, s, 'Worst', H - PAD.bottom - 8) : null,
  ].filter((mark): mark is SVGGElement => mark !== null);
}

function nowMarker(now: number, s: ChartScales): SVGGElement {
  const x = s.x(now);
  return svg(
    'g',
    { class: 'chart__now' },
    svg('line', { x1: x, x2: x, y1: PAD.top, y2: H - PAD.bottom }),
    svg('text', { x: x + 4, y: PAD.top - 9 }, 'Now'),
  );
}

interface ForecastView {
  chart: SVGSVGElement;
  slider: HTMLElement;
  readout: HTMLElement;
}

/**
 * The chart is a picture (role="img" with a written summary). Exploring it hour by hour
 * is done with a native range input, which keyboards and screen readers already know;
 * pointing at the chart moves the same input.
 */
function forecastView(insights: Insights): ForecastView {
  const points = insights.aqiPoints;
  const s = buildScales(points);
  const { now } = insights;
  const cursor = svg('line', {
    class: 'chart__cursor',
    y1: PAD.top,
    y2: H - PAD.bottom,
    x1: OFF_CHART,
    x2: OFF_CHART,
  });
  const dot = svg('circle', { class: 'chart__dot', r: 5, cx: OFF_CHART, cy: OFF_CHART });
  const chart = svg(
    'svg',
    {
      class: 'chart',
      viewBox: `0 0 ${W} ${H}`,
      role: 'img',
      'aria-label': describeForecast(insights),
    },
    ...bandLayer(insights, s),
    ...dayLayer(insights, s),
    ...windowLayer(insights, s),
    svg('path', {
      class: 'chart__line chart__line--past',
      d: linePath(
        points.filter((p) => p.time <= now),
        s,
      ),
    }),
    svg('path', {
      class: 'chart__line chart__line--future',
      d: linePath(
        points.filter((p) => p.time >= now),
        s,
      ),
    }),
    nowMarker(now, s),
    cursor,
    dot,
  );

  const readout = el('p', { className: 'chart__readout' });
  const input = el('input', {
    className: 'chart__slider',
    attrs: {
      id: 'forecast-hour',
      type: 'range',
      min: 0,
      max: Math.max(0, points.length - 1),
      step: 1,
    },
  });

  const show = (index: number) => {
    const point = points[index];
    if (!point) return;
    const text = describeHour(point, insights);
    const x = s.x(point.time);
    cursor.setAttribute('x1', String(x));
    cursor.setAttribute('x2', String(x));
    dot.setAttribute('cx', String(point.value === null ? OFF_CHART : x));
    dot.setAttribute('cy', String(point.value === null ? OFF_CHART : s.y(point.value)));
    input.value = String(index);
    input.setAttribute('aria-valuetext', text);
    readout.textContent = text;
  };

  input.addEventListener('input', () => show(Number(input.value)));
  chart.addEventListener('pointermove', (event) => {
    const box = chart.getBoundingClientRect();
    const fraction =
      ((event.clientX - box.left) / box.width) * (W / plotWidth) - PAD.left / plotWidth;
    show(s.indexAt(fraction));
  });
  show(
    Math.max(
      0,
      points.findIndex((point) => point.time === now),
    ),
  );

  const slider = el(
    'div',
    { className: 'chart__explore' },
    el('label', { attrs: { for: 'forecast-hour' }, text: 'Explore the forecast hour by hour' }),
    input,
  );
  return { chart, slider, readout };
}

function dayTable(insights: Insights): HTMLElement {
  const { days, timeZone, scale, now } = insights;
  const upcoming = days.filter((day) => day.dayStart + 24 * HOUR > now);
  const headers = ['Day', 'Lowest hourly AQI', 'Highest hourly AQI', 'Mostly'];
  return el(
    'table',
    { className: 'days' },
    el('caption', {
      className: 'visually-hidden',
      text: 'Daily range of the hourly air-quality index',
    }),
    el(
      'thead',
      {},
      el('tr', {}, ...headers.map((text) => el('th', { text, attrs: { scope: 'col' } }))),
    ),
    el(
      'tbody',
      {},
      ...upcoming.map((day, i) =>
        el(
          'tr',
          {},
          el('th', {
            text: i === 0 ? 'Today' : formatDay(day.dayStart + 12 * HOUR, timeZone),
            attrs: { scope: 'row' },
          }),
          el('td', { text: String(Math.round(day.min)) }),
          el('td', { text: String(Math.round(day.max)) }),
          el('td', { text: categoryFor(scale, day.mean).label }),
        ),
      ),
    ),
  );
}

export function renderForecast(root: HTMLElement, insights: Insights | null): void {
  if (!insights || insights.aqiPoints.every((point) => point.value === null)) {
    replaceChildren(
      root,
      el('p', { className: 'muted', text: 'The forecast appears here once a place is chosen.' }),
    );
    return;
  }
  const { chart, slider, readout } = forecastView(insights);
  replaceChildren(
    root,
    el('div', { className: 'chart__frame' }, chart),
    slider,
    readout,
    el('p', {
      className: 'chart__note muted',
      text: 'Each hour uses that hour’s pollutant levels, so you can see the daily cycle. The headline number above uses the official 24-hour average. Solid line: model estimate; dashed: forecast.',
    }),
    dayTable(insights),
  );
}
