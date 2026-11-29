import type { AssistantBriefing } from '../../../shared/assistant.js';
import { prioritizedActions, topActions } from '../../domain/assistant/context.js';
import { formatAmount } from '../../domain/format.js';
import type { Action, ImpactKind, Plan } from '../../domain/recommendations/types.js';
import { el, replaceChildren } from '../dom.js';

export type BriefingStatus = 'idle' | 'loading' | 'ready' | 'unavailable';

export interface PlanViewProps {
  plan: Plan | null;
  briefing: AssistantBriefing | null;
  briefingStatus: BriefingStatus;
  model: string | null;
}

const IMPACT_LABEL: Readonly<Record<ImpactKind, string>> = {
  exposure: 'Less in your lungs',
  emissions: 'Less in the air',
  safety: 'Safety',
  health: 'Health',
};

function impactBlock(action: Action): HTMLElement {
  return el(
    'div',
    { className: `impact impact--${action.impact.kind}` },
    el('p', { className: 'impact__kind', text: IMPACT_LABEL[action.impact.kind] }),
    el('p', { className: 'impact__headline', text: action.impact.headline }),
    el(
      'details',
      { className: 'impact__basis' },
      el('summary', { text: 'How this is worked out' }),
      el('p', { text: action.impact.basis }),
    ),
  );
}

function actionItem(action: Action, withTime: boolean): HTMLLIElement {
  return el(
    'li',
    { className: `action action--${action.kind}`, attrs: { id: `action-${action.id}` } },
    withTime ? el('p', { className: 'action__time', text: action.timeLabel ?? '' }) : null,
    el(
      'div',
      { className: 'action__body' },
      action.audience ? el('p', { className: 'action__audience', text: action.audience }) : null,
      el('h4', { className: 'action__title', text: action.title }),
      el('p', { className: 'action__detail', text: action.detail }),
    ),
    impactBlock(action),
  );
}

function sourceNote(status: BriefingStatus, model: string | null): HTMLElement {
  const text =
    status === 'loading'
      ? 'Personalising with Gemini…'
      : status === 'ready'
        ? `Written by Gemini (${model ?? 'model'}) from the figures below. Every number comes from Saans’s own calculations.`
        : 'From Saans’s rule engine. Add a Gemini key on the server for a personal briefing.';
  return el('p', {
    className: `briefing__source briefing__source--${status}`,
    text,
    attrs: { 'aria-live': 'polite' },
  });
}

/** The assistant's plan: briefing, top priorities, the day's routine, indoor hacks and swaps. */
export function renderPlan(root: HTMLElement, props: PlanViewProps): void {
  const { plan, briefing, briefingStatus, model } = props;
  if (!plan) {
    replaceChildren(
      root,
      el('p', {
        className: 'plan__empty',
        text: 'Your plan appears here once the air has been read.',
      }),
    );
    return;
  }

  const useModel = briefingStatus === 'ready' && briefing !== null;
  const priorities = useModel ? prioritizedActions(plan, briefing) : [];
  const first = priorities.length > 0 ? priorities : topActions(plan);

  replaceChildren(
    root,
    el(
      'div',
      { className: 'briefing' },
      el('p', {
        className: 'briefing__headline',
        text: useModel ? briefing.headline : plan.headline,
      }),
      el('p', { className: 'briefing__summary', text: useModel ? briefing.summary : plan.summary }),
      sourceNote(briefingStatus, model),
      el('a', {
        className: 'briefing__edit',
        attrs: { href: '#household-title' },
        text: 'Change your household details',
      }),
    ),
    el(
      'div',
      { className: 'priorities' },
      el('h3', { text: 'Start with these' }),
      el(
        'ol',
        { className: 'priorities__list' },
        ...first.map((action) =>
          el(
            'li',
            {},
            el('a', { attrs: { href: `#action-${action.id}` }, text: action.title }),
            el('span', { className: 'priorities__impact', text: action.impact.headline }),
          ),
        ),
      ),
    ),
    useModel && briefing.extraTips.length > 0
      ? el(
          'div',
          { className: 'tips' },
          el('h3', { text: 'Also worth knowing' }),
          el(
            'ul',
            {},
            ...briefing.extraTips.map((tip) =>
              el('li', {}, el('strong', { text: tip.title }), ` ${tip.detail}`),
            ),
          ),
        )
      : null,
    plan.totals.avoidedUg > 0 || plan.totals.co2KgPerYear > 0
      ? el(
          'p',
          { className: 'totals' },
          plan.totals.avoidedUg > 0
            ? el(
                'span',
                {},
                'Together these steps keep about ',
                el('strong', { text: `${formatAmount(plan.totals.avoidedUg)} µg` }),
                ' of PM2.5 out of your household’s lungs today',
              )
            : null,
          plan.totals.avoidedUg > 0 && plan.totals.co2KgPerYear > 0
            ? ', and the swaps save '
            : plan.totals.co2KgPerYear > 0
              ? 'The swaps save '
              : '.',
          plan.totals.co2KgPerYear > 0
            ? el(
                'span',
                {},
                el('strong', { text: `${formatAmount(plan.totals.co2KgPerYear)} kg of CO₂` }),
                ' a year.',
              )
            : null,
        )
      : null,
    section('Your day', 'Timed to today’s forecast.', plan.routine, true),
    section(
      'Cleaner air indoors',
      'Most of the day is spent at home. These work hardest there.',
      plan.indoor,
      false,
    ),
    section(
      'Lower-emission choices',
      'What your household adds to the air everyone breathes.',
      plan.sustainable,
      false,
    ),
  );
}

function section(
  title: string,
  intro: string,
  actions: Action[],
  withTime: boolean,
): HTMLElement | null {
  if (actions.length === 0) return null;
  return el(
    'section',
    { className: 'plan__section' },
    el('h3', { text: title }),
    el('p', { className: 'plan__intro', text: intro }),
    el(
      'ol',
      { className: withTime ? 'timeline' : 'ledger' },
      ...actions.map((action) => actionItem(action, withTime)),
    ),
  );
}
