import {
  COMMUTE_MODES,
  COOKING_FUELS,
  HEALTH_CONDITIONS,
  HEATING_TYPES,
  HOME_TYPES,
  HOUSEHOLD_LIMITS,
  sanitizeHousehold,
  type Household,
} from '../../../shared/household.js';
import {
  COMMUTE_LABELS,
  CONDITION_LABELS,
  COOKING_LABELS,
  HEATING_LABELS,
  HOME_LABELS,
} from '../../domain/labels.js';
import { el } from '../dom.js';

type Counter = 'adults' | 'children' | 'elderly';

const COUNTERS: readonly { key: Counter; label: string; hint: string }[] = [
  { key: 'adults', label: 'Adults', hint: '' },
  { key: 'children', label: 'Children', hint: 'under 14' },
  { key: 'elderly', label: 'Elders', hint: '65 and over' },
];

function stepper(
  key: Counter,
  label: string,
  hint: string,
  value: number,
  onStep: () => void,
): HTMLElement {
  const id = `household-${key}`;
  const input = el('input', {
    className: 'stepper__value',
    attrs: {
      id,
      name: key,
      type: 'number',
      inputmode: 'numeric',
      min: 0,
      max: HOUSEHOLD_LIMITS.maxMembersPerGroup,
      value,
    },
  });
  const step = (delta: number) => () => {
    input.value = String(
      Math.min(HOUSEHOLD_LIMITS.maxMembersPerGroup, Math.max(0, Number(input.value || 0) + delta)),
    );
    onStep();
  };
  return el(
    'div',
    { className: 'stepper' },
    el(
      'label',
      { attrs: { for: id } },
      label,
      hint ? el('span', { className: 'field__hint', text: ` ${hint}` }) : null,
    ),
    el(
      'div',
      { className: 'stepper__controls' },
      el('button', {
        className: 'stepper__button',
        text: '−',
        attrs: { type: 'button', 'aria-label': `One fewer: ${label}` },
        on: { click: step(-1) },
      }),
      input,
      el('button', {
        className: 'stepper__button',
        text: '+',
        attrs: { type: 'button', 'aria-label': `One more: ${label}` },
        on: { click: step(1) },
      }),
    ),
  );
}

function select<T extends string>(
  name: string,
  label: string,
  options: readonly T[],
  labels: Record<T, string>,
  value: T,
): HTMLElement {
  const id = `household-${name}`;
  return el(
    'div',
    { className: 'field' },
    el('label', { text: label, attrs: { for: id } }),
    el(
      'select',
      { attrs: { id, name } },
      ...options.map((option) =>
        el('option', {
          text: labels[option],
          attrs: { value: option, selected: option === value },
        }),
      ),
    ),
  );
}

function toggle(name: keyof Household, label: string, checked: boolean): HTMLElement {
  return el(
    'label',
    { className: 'toggle' },
    el('input', { attrs: { type: 'checkbox', name, checked } }),
    el('span', { text: label }),
  );
}

function readForm(form: HTMLFormElement): Household {
  const data = new FormData(form);
  const number = (name: string) => Number(data.get(name) ?? 0);
  return sanitizeHousehold({
    adults: number('adults'),
    children: number('children'),
    elderly: number('elderly'),
    conditions: data.getAll('conditions'),
    commute: data.get('commute'),
    commuteKm: number('commuteKm'),
    home: data.get('home'),
    nearBusyRoad: data.has('nearBusyRoad'),
    cooking: data.get('cooking'),
    heating: data.get('heating'),
    hasPurifier: data.has('hasPurifier'),
    outdoorExercise: data.has('outdoorExercise'),
  });
}

/** The household profile. Changes apply instantly; nothing leaves the device except as plan context. */
export function createHouseholdForm(
  initial: Household,
  onChange: (household: Household) => void,
): HTMLFormElement {
  const emit = () => {
    const household = readForm(form);
    distance.disabled = household.commute === 'work_from_home';
    onChange(household);
  };

  const distance = el('input', {
    attrs: {
      id: 'household-commuteKm',
      name: 'commuteKm',
      type: 'number',
      inputmode: 'decimal',
      min: 0,
      max: HOUSEHOLD_LIMITS.maxCommuteKm,
      step: 0.5,
      value: initial.commuteKm,
      disabled: initial.commute === 'work_from_home',
    },
  });

  const form = el(
    'form',
    {
      className: 'household',
      attrs: { 'aria-labelledby': 'household-title', novalidate: true },
      on: {
        input: emit,
        change: emit,
        submit: (event) => event.preventDefault(),
      },
    },
    el('h3', {
      className: 'household__title',
      text: 'Your household',
      attrs: { id: 'household-title' },
    }),
    el('p', { className: 'household__note', text: 'Saved on this device only.' }),
    el(
      'fieldset',
      { className: 'household__group household__people' },
      el('legend', { text: 'Who lives here' }),
      ...COUNTERS.map(({ key, label, hint }) => stepper(key, label, hint, initial[key], emit)),
    ),
    el(
      'fieldset',
      { className: 'household__group' },
      el('legend', { text: 'Health conditions at home' }),
      el(
        'div',
        { className: 'chips' },
        ...HEALTH_CONDITIONS.map((condition) =>
          el(
            'label',
            { className: 'chip' },
            el('input', {
              attrs: {
                type: 'checkbox',
                name: 'conditions',
                value: condition,
                checked: initial.conditions.includes(condition),
              },
            }),
            el('span', { text: CONDITION_LABELS[condition] }),
          ),
        ),
      ),
    ),
    el(
      'fieldset',
      { className: 'household__group household__commute' },
      el('legend', { text: 'Daily commute' }),
      select('commute', 'Usually travel', COMMUTE_MODES, COMMUTE_LABELS, initial.commute),
      el(
        'div',
        { className: 'field' },
        el('label', { text: 'Kilometres each way', attrs: { for: 'household-commuteKm' } }),
        distance,
      ),
    ),
    el(
      'fieldset',
      { className: 'household__group' },
      el('legend', { text: 'Home' }),
      el(
        'div',
        { className: 'chips' },
        ...HOME_TYPES.map((home) =>
          el(
            'label',
            { className: 'chip' },
            el('input', {
              attrs: { type: 'radio', name: 'home', value: home, checked: initial.home === home },
            }),
            el('span', { text: HOME_LABELS[home] }),
          ),
        ),
      ),
      select('cooking', 'Cooking fuel', COOKING_FUELS, COOKING_LABELS, initial.cooking),
      select('heating', 'Winter heating', HEATING_TYPES, HEATING_LABELS, initial.heating),
      toggle('nearBusyRoad', 'We live near a busy road', initial.nearBusyRoad),
      toggle('hasPurifier', 'We have an air purifier', initial.hasPurifier),
      toggle('outdoorExercise', 'Someone walks or exercises outdoors', initial.outdoorExercise),
    ),
  );
  return form;
}
