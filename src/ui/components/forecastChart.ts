import { categoryFor } from '../../domain/aqi/scales.js';
import { HOUR, type TimedValue } from '../../domain/forecast.js';
import { formatDay, formatHour, formatWeekday, formatWindow } from '../../domain/format.js';
import type { Insights } from '../../domain/insights.js';
import { el, replaceChildren, svg } from '../dom.js';

const W = 960;
const H = 300;
const PAD = { top: 26, right: 92, bottom: 34, left: 8 } as const;

interface Scales {
  x: (time: number) => number;
  y: (value: number) => number;
  start: number;
  end: number;
  yMax: number;
}

function buildScales(points: readonly TimedValue[]): Scales {
  const start = points.at(0)?.time ?? 0;
  const end = points.at(-1)?.time ?? start + HOUR;
  const max = Math.max(...points.map((p) => p.value ?? 0));
  const yMax = Math.min(500, Math.max(150, Math.ceil((max + 20) / 50) * 50));
  return {
    start,
    end,
    yMax,
    x: (time) => PAD.left + ((time - start) / (end - start)) * (W - PAD.left - PAD.right),
    y: (value) => PAD.top + (1 - value / yMax) * (H - PAD.top - PAD.bottom),
  };
}

function linePath(points: readonly TimedValue[], s: Scales): string {
  let d = '';
  let pen = false;
  for (const point of points) {
    if (point.value === null) {
      pen = false;
      continue;
    }
    d += `${pen ? 'L' : 'M'}${s.x(point.time).toFixed(1)} ${s.y(point.value).toFixed(1)}`;
    pen = true;
  }
  return d;
}

function describe(insights: Insights): string {
  const { days, timeZone, cleanest, worst, trend } = insights;
  const today = days.find(
    (day) => insights.now >= day.dayStart && insights.now < day.dayStart + 24 * HOUR,
  );
  const parts = [
    `Hourly air-quality index for the past two days and the next four.`,
    today ? `Today ranges from ${Math.round(today.min)} to ${Math.round(today.max)}.` : '',
    cleanest ? `Cleanest in the next 24 hours: ${formatWindow(cleanest, timeZone)}.` : '',
    worst ? `Worst: ${formatWindow(worst, timeZone)}.` : '',
    `The trend is ${trend}.`,
  ];
  return parts.filter(Boolean).join(' ');
}

function chart(insights: Insights, readout: HTMLElement): SVGSVGElement {
  const points = insights.aqiPoints;
  const s = buildScales(points);
  const { timeZone, scale, now } = insights;
  const past = points.filter((p) => p.time <= now);
  const future = points.filter((p) => p.time >= now);

  const bands = scale.categories
    .filter((category) => category.min < s.yMax)
    .map((category) =>
      svg(
        'g',
        { class: 'chart__band' },
        svg('rect', {
          x: PAD.left,
          width: W - PAD.left - PAD.right,
          y: s.y(Math.min(category.max + 1, s.yMax)),
          height: s.y(category.min) - s.y(Math.min(category.max + 1, s.yMax)),
          fill: category.color,
        }),
        svg(
          'text',
          { x: W - PAD.right + 8, y: s.y(category.min) - 4, class: 'chart__band-label' },
          category.label,
        ),
      ),
    );

  const midnights = insights.days.map((day) =>
    svg(
      'g',
      { class: 'chart__day' },
      svg('line', {
        x1: s.x(day.dayStart),
        x2: s.x(day.dayStart),
        y1: PAD.top,
        y2: H - PAD.bottom,
      }),
      svg(
        'text',
        { x: s.x(day.dayStart) + 4, y: H - 12 },
        formatDay(day.dayStart + 12 * HOUR, timeZone),
      ),
    ),
  );

  const windows = [
    insights.cleanest
      ? {
          window: insights.cleanest,
          label: 'Cleanest',
          className: 'chart__window--clean',
          labelY: PAD.top + 14,
        }
      : null,
    insights.worst
      ? {
          window: insights.worst,
          label: 'Worst',
          className: 'chart__window--worst',
          labelY: H - PAD.bottom - 8,
        }
      : null,
  ]
    .filter((item) => item !== null)
    .map(({ window, label, className, labelY }) =>
      svg(
        'g',
        { class: `chart__window ${className}` },
        svg('rect', {
          x: s.x(window.start),
          width: s.x(window.end) - s.x(window.start),
          y: PAD.top,
          height: H - PAD.top - PAD.bottom,
        }),
        svg('text', { x: s.x(window.start) + 3, y: labelY }, label),
      ),
    );

  const cursor = svg('line', {
    class: 'chart__cursor',
    y1: PAD.top,
    y2: H - PAD.bottom,
    x1: -10,
    x2: -10,
  });
  const dot = svg('circle', { class: 'chart__dot', r: 5, cx: -10, cy: -10 });

  const root = svg(
    'svg',
    {
      class: 'chart',
      viewBox: `0 0 ${W} ${H}`,
      role: 'img',
      tabindex: 0,
      'aria-label': describe(insights),
      'aria-describedby': 'forecast-readout',
    },
    ...bands,
    ...midnights,
    ...windows,
    svg('path', { class: 'chart__line chart__line--past', d: linePath(past, s) }),
    svg('path', { class: 'chart__line chart__line--future', d: linePath(future, s) }),
    svg(
      'g',
      { class: 'chart__now' },
      svg('line', { x1: s.x(now), x2: s.x(now), y1: PAD.top, y2: H - PAD.bottom }),
      svg('text', { x: s.x(now) + 4, y: PAD.top - 9 }, 'Now'),
    ),
    cursor,
    dot,
  );

  let index = points.findIndex((p) => p.time === now);
  const show = (i: number) => {
    const point = points[Math.max(0, Math.min(points.length - 1, i))];
    if (!point) return;
    index = points.indexOf(point);
    const x = s.x(point.time);
    cursor.setAttribute('x1', String(x));
    cursor.setAttribute('x2', String(x));
    if (point.value === null) {
      dot.setAttribute('cx', '-10');
      readout.textContent = `${formatWeekday(point.time, timeZone)} ${formatHour(point.time, timeZone)}: no data`;
      return;
    }
    dot.setAttribute('cx', String(x));
    dot.setAttribute('cy', String(s.y(point.value)));
    const label = categoryFor(scale, point.value).label;
    const tense =
      point.time > now ? 'forecast' : point.time === now ? 'now' : 'measured by the model';
    readout.textContent = `${formatWeekday(point.time, timeZone)} ${formatHour(point.time, timeZone)}: ${Math.round(point.value)}, ${label.toLowerCase()} (${tense})`;
  };

  root.addEventListener('pointermove', (event) => {
    const box = root.getBoundingClientRect();
    const x = ((event.clientX - box.left) / box.width) * W;
    const time = s.start + ((x - PAD.left) / (W - PAD.left - PAD.right)) * (s.end - s.start);
    show(Math.round((time - s.start) / HOUR));
  });
  root.addEventListener('keydown', (event) => {
    const step = event.shiftKey ? 24 : 1;
    if (event.key === 'ArrowRight') show(index + step);
    else if (event.key === 'ArrowLeft') show(index - step);
    else if (event.key === 'Home') show(0);
    else if (event.key === 'End') show(points.length - 1);
    else return;
    event.preventDefault();
  });
  root.addEventListener('focus', () => show(index));
  return root;
}

function dayTable(insights: Insights): HTMLElement {
  const { days, timeZone, scale, now } = insights;
  const upcoming = days.filter((day) => day.dayStart + 24 * HOUR > now);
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
      el(
        'tr',
        {},
        ...['Day', 'Lowest hourly AQI', 'Highest hourly AQI', 'Mostly'].map((h) =>
          el('th', { text: h, attrs: { scope: 'col' } }),
        ),
      ),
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
  if (!insights || insights.aqiPoints.every((p) => p.value === null)) {
    replaceChildren(
      root,
      el('p', { className: 'muted', text: 'The forecast appears here once a place is chosen.' }),
    );
    return;
  }
  const readout = el('p', {
    className: 'chart__readout',
    attrs: { id: 'forecast-readout', 'aria-live': 'polite' },
    text: 'Point at the chart, or focus it and use the arrow keys, to read each hour.',
  });
  replaceChildren(
    root,
    el('div', { className: 'chart__frame' }, chart(insights, readout)),
    readout,
    el('p', {
      className: 'chart__note muted',
      text: 'Each hour uses that hour’s pollutant levels, so you can see the daily cycle. The headline number above uses the official 24-hour average. Solid line: model analysis; dashed: forecast.',
    }),
    dayTable(insights),
  );
}
