import { ASSISTANT_LIMITS } from '../../../shared/assistant.js';
import { el } from '../dom.js';

export interface AskResult {
  text: string;
  source: string;
}

const SUGGESTIONS = [
  'Can the kids play outside this evening?',
  'Is a mask enough on my two-wheeler?',
  'When should I open the windows today?',
  'Do houseplants clean the air?',
];

/** Free-text questions, answered from today's data by Gemini or the offline rule engine. */
export function createAskBox(onAsk: (question: string) => Promise<AskResult>): HTMLElement {
  const log = el('ol', {
    className: 'ask__log',
    attrs: { 'aria-live': 'polite', 'aria-relevant': 'additions' },
  });
  const input = el('input', {
    attrs: {
      id: 'ask-input',
      type: 'text',
      name: 'question',
      maxlength: ASSISTANT_LIMITS.maxQuestionChars,
      autocomplete: 'off',
      placeholder: 'Ask about your day, your home or your health',
      required: true,
    },
  });
  const submit = el('button', { className: 'button', text: 'Ask', attrs: { type: 'submit' } });

  async function ask(raw: string): Promise<void> {
    const question = raw.trim().slice(0, ASSISTANT_LIMITS.maxQuestionChars);
    if (!question) {
      input.focus();
      return;
    }
    input.value = '';
    submit.disabled = true;
    const answer = el('p', { className: 'ask__answer', text: 'Thinking…' });
    const source = el('p', { className: 'ask__source' });
    log.appendChild(
      el(
        'li',
        { className: 'ask__turn' },
        el('p', { className: 'ask__question', text: question }),
        answer,
        source,
      ),
    );
    try {
      const result = await onAsk(question);
      answer.textContent = result.text;
      source.textContent = result.source;
    } catch {
      answer.textContent = 'Something went wrong while answering. Try asking again.';
    } finally {
      submit.disabled = false;
    }
  }

  const form = el(
    'form',
    {
      className: 'ask__form',
      on: {
        submit: (event) => {
          event.preventDefault();
          void ask(input.value);
        },
      },
    },
    el('label', {
      className: 'visually-hidden',
      text: 'Your question',
      attrs: { for: 'ask-input' },
    }),
    input,
    submit,
  );

  return el(
    'div',
    { className: 'ask' },
    form,
    el(
      'div',
      {
        className: 'ask__suggestions',
        attrs: { role: 'group', 'aria-label': 'Example questions' },
      },
      ...SUGGESTIONS.map((text) =>
        el('button', {
          className: 'chip chip--button',
          text,
          attrs: { type: 'button' },
          on: { click: () => void ask(text) },
        }),
      ),
    ),
    log,
  );
}
