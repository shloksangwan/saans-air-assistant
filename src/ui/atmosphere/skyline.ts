import { svg } from '../dom.js';

/**
 * Three layers of a city skyline. As smog thickens the far layer fades first, then the
 * middle one: the same loss of visibility people notice from their balconies.
 * Buildings come from a seeded generator so the city looks the same on every visit.
 */

function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1_664_525 + 1_013_904_223) % 4_294_967_296;
    return state / 4_294_967_296;
  };
}

interface LayerSpec {
  className: string;
  seed: number;
  minHeight: number;
  maxHeight: number;
  minWidth: number;
  maxWidth: number;
}

const WIDTH = 1600;
const HEIGHT = 320;

const LAYERS: readonly LayerSpec[] = [
  {
    className: 'skyline__far',
    seed: 7,
    minHeight: 110,
    maxHeight: 250,
    minWidth: 30,
    maxWidth: 70,
  },
  {
    className: 'skyline__mid',
    seed: 19,
    minHeight: 70,
    maxHeight: 190,
    minWidth: 40,
    maxWidth: 90,
  },
  {
    className: 'skyline__near',
    seed: 43,
    minHeight: 30,
    maxHeight: 120,
    minWidth: 50,
    maxWidth: 120,
  },
];

function layerPath(spec: LayerSpec): string {
  const random = seeded(spec.seed);
  const commands: string[] = [`M0 ${HEIGHT}`];
  let x = 0;
  while (x < WIDTH) {
    const width = spec.minWidth + random() * (spec.maxWidth - spec.minWidth);
    const top = HEIGHT - (spec.minHeight + random() * (spec.maxHeight - spec.minHeight));
    const roof = random();
    commands.push(`L${x.toFixed(0)} ${top.toFixed(0)}`);
    if (roof > 0.85) {
      // A dome or a water tank, common on Indian rooftops.
      const mid = x + width / 2;
      commands.push(`L${(mid - 10).toFixed(0)} ${top.toFixed(0)}`);
      commands.push(
        `Q${mid.toFixed(0)} ${(top - 26).toFixed(0)} ${(mid + 10).toFixed(0)} ${top.toFixed(0)}`,
      );
    } else if (roof > 0.7) {
      commands.push(`L${(x + width * 0.7).toFixed(0)} ${top.toFixed(0)}`);
      commands.push(`L${(x + width * 0.7).toFixed(0)} ${(top - 18).toFixed(0)}`);
      commands.push(`L${(x + width * 0.78).toFixed(0)} ${(top - 18).toFixed(0)}`);
      commands.push(`L${(x + width * 0.78).toFixed(0)} ${top.toFixed(0)}`);
    }
    commands.push(`L${(x + width).toFixed(0)} ${top.toFixed(0)}`);
    x += width;
  }
  commands.push(`L${WIDTH} ${HEIGHT}`, 'Z');
  return commands.join(' ');
}

export function createSkyline(): SVGSVGElement {
  return svg(
    'svg',
    {
      class: 'skyline',
      viewBox: `0 0 ${WIDTH} ${HEIGHT}`,
      preserveAspectRatio: 'xMidYMax slice',
      'aria-hidden': 'true',
      focusable: 'false',
    },
    ...LAYERS.map((layer) => svg('path', { class: layer.className, d: layerPath(layer) })),
  );
}
