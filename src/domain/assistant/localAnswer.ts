import type { Household } from '../../../shared/household.js';
import { HEALTH_GUIDANCE } from '../aqi/health.js';
import { formatAmount, formatWindow } from '../format.js';
import type { Insights } from '../insights.js';
import { allActions } from '../recommendations/engine.js';
import type { Action, Plan } from '../recommendations/types.js';

/**
 * Offline answers for the "Ask Saans" box, used when the language model is not
 * configured or fails. Each topic matches on keywords (English and common Hindi
 * words) and answers from the same plan the page shows.
 */
interface Topic {
  id: string;
  keywords: RegExp;
  actionIds: readonly string[];
  fallback: string;
}

const TOPICS: readonly Topic[] = [
  {
    id: 'purifier',
    keywords: /purifier|filter|hepa|cadr/i,
    actionIds: ['indoor-purifier-bedroom', 'indoor-diy-purifier'],
    fallback:
      'Pick a purifier whose CADR in m³/h is about five times the room volume (floor area × ceiling height), run it with doors and windows shut, and change the filter on schedule.',
  },
  {
    id: 'mask',
    keywords: /mask|n95|n99|ffp2|kn95/i,
    actionIds: ['routine-commute-mask'],
    fallback:
      'Only a well-fitted N95 or FFP2 helps against PM2.5; cloth and surgical masks filter little. Pinch the nose clip, check for leaks, and replace it when breathing gets harder. Masks are not for children under two.',
  },
  {
    id: 'exercise',
    keywords: /exercise|walk|run|jog|gym|yoga|workout|cycling|sair/i,
    actionIds: ['routine-exercise-move', 'routine-exercise-indoors', 'routine-exercise-ok'],
    fallback:
      'Hard exercise multiplies how much air you breathe. Use the cleanest hours of the day, or move it indoors when the air is unhealthy.',
  },
  {
    id: 'children',
    keywords: /child|children|kid|baby|school|play|bachch|baccha/i,
    actionIds: ['routine-play-window', 'routine-play-indoors', 'routine-school-run'],
    fallback:
      'Children breathe more air for their body size and their lungs are still growing. Keep active play to the cleanest hours and away from traffic.',
  },
  {
    id: 'commute',
    keywords: /commute|office|travel|metro|bus|car|bike|scooter|auto|drive/i,
    actionIds: [
      'routine-commute-metro',
      'routine-car-recirculate',
      'routine-commute-mask',
      'swap-commute-transit',
    ],
    fallback:
      'Closed, filtered transport such as the metro gives the lowest exposure; open two-wheelers and autos in traffic give the highest.',
  },
  {
    id: 'windows',
    keywords: /window|ventilat|fresh air|open/i,
    actionIds: ['routine-ventilate-window', 'routine-ventilate-freely', 'routine-close-up'],
    fallback:
      'Ventilate briefly in the cleanest part of the day and keep windows shut overnight, when smog sits lowest.',
  },
  {
    id: 'cooking',
    keywords: /cook|kitchen|stove|chulha|tadka|fry/i,
    actionIds: ['indoor-cooking-fuel', 'indoor-cooking-exhaust'],
    fallback:
      'Cooking is one of the biggest indoor sources. Use the exhaust or chimney, lids, and cleaner fuels.',
  },
  {
    id: 'plants',
    keywords: /plant|money plant|snake plant|tulsi/i,
    actionIds: ['indoor-plants-myth'],
    fallback: 'Houseplants do very little for indoor air; you would need hundreds per room.',
  },
  {
    id: 'heating',
    keywords: /heater|angithi|coal|fire|warm|heating|blower/i,
    actionIds: ['routine-heater-safety', 'swap-heating'],
    fallback:
      'Electric heaters add no smoke indoors. Never sleep with a charcoal or coal fire in a closed room: carbon monoxide kills silently.',
  },
  {
    id: 'burning',
    keywords: /burn|leaves|garbage|rubbish|stubble|parali|diwali|cracker/i,
    actionIds: ['swap-no-burning', 'swap-report'],
    fallback:
      'Burning leaves, rubbish or firecrackers releases smoke right where people breathe. Compost, hand waste over, and report burning.',
  },
  {
    id: 'health',
    keywords: /asthma|inhaler|copd|heart|pregnan|cough|breath|chest|elder|grand|dadi|nani|parents/i,
    actionIds: ['routine-medicines', 'routine-elders-dawn'],
    fallback:
      'People with asthma, COPD, heart disease, pregnant people and elders should stay indoors with filtered air on bad days, keep medicines handy and see a doctor early if symptoms worsen.',
  },
];

function describe(action: Action): string {
  const when = action.timeLabel ? ` (${action.timeLabel})` : '';
  return `${action.title}${when}. ${action.detail} Impact: ${action.impact.headline}.`;
}

export interface LocalAnswer {
  topic: string;
  text: string;
}

export function answerLocally(
  question: string,
  insights: Insights,
  plan: Plan,
  household: Household,
): LocalAnswer {
  const { reading } = insights;
  const level = reading.category.level;
  const opener = `Right now the AQI is ${reading.aqi} (${reading.category.label.toLowerCase()}).`;
  const topic = TOPICS.find((candidate) => candidate.keywords.test(question));
  const actions = allActions(plan);

  if (topic) {
    const match = actions.find((action) => topic.actionIds.includes(action.id));
    const body = match ? describe(match) : topic.fallback;
    return { topic: topic.id, text: `${opener} ${body}` };
  }

  if (/safe|go out|outside|bahar|today|aaj/i.test(question)) {
    const guidance = HEALTH_GUIDANCE[level];
    const sensitive = household.children + household.elderly > 0 || household.conditions.length > 0;
    const window = insights.cleanest
      ? ` If you need to go out, aim for ${formatWindow(insights.cleanest, insights.timeZone)}.`
      : '';
    return {
      topic: 'safety',
      text: `${opener} ${guidance.everyone}${sensitive ? ` For your family’s sensitive members: ${guidance.sensitive}` : ''}${window}`,
    };
  }

  const top = [...actions].sort((a, b) => b.priority - a.priority).slice(0, 2);
  const cigarettes =
    insights.cigarettes !== null && insights.cigarettes >= 0.5
      ? ` A full day of this air is like ${formatAmount(insights.cigarettes)} cigarettes.`
      : '';
  return {
    topic: 'general',
    text: `${opener}${cigarettes} The two things that matter most for your household today: ${top.map((a) => a.title.toLowerCase()).join('; and ')}.`,
  };
}
