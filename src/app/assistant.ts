import type { AssistantContext } from '../../shared/assistant.js';
import { toAssistantContext } from '../domain/assistant/context.js';
import { answerLocally } from '../domain/assistant/localAnswer.js';
import { askAssistant, requestBriefing } from '../services/assistantClient.js';
import { shortPlaceName } from '../services/geocoding.js';
import { isAbortError } from '../services/http.js';
import type { AskResult } from '../ui/components/askBox.js';
import type { AppState } from './state.js';
import type { Store } from './store.js';

/** Wait for the household form to settle before spending a model call. */
export const BRIEFING_DEBOUNCE_MS = 900;

/** The facts the language model may use, or null until a place and plan exist. */
export function assistantContextOf(state: AppState): AssistantContext | null {
  const { insights, plan, household, home } = state;
  if (!insights || !plan || !home.place) return null;
  return toAssistantContext(insights, plan, household, shortPlaceName(home.place));
}

/**
 * Asks the model for a personal briefing whenever the plan changes. Requests are
 * debounced, a newer request cancels an older one, and a reply for a plan that has
 * since changed is dropped.
 */
export class BriefingScheduler {
  private timer: ReturnType<typeof setTimeout> | undefined;
  private controller: AbortController | null = null;

  constructor(
    private readonly store: Store<AppState>,
    private readonly request: typeof requestBriefing = requestBriefing,
    private readonly debounceMs = BRIEFING_DEBOUNCE_MS,
  ) {}

  schedule(): void {
    clearTimeout(this.timer);
    this.controller?.abort();
    this.timer = setTimeout(() => void this.run(), this.debounceMs);
  }

  private async run(): Promise<void> {
    const state = this.store.get();
    const context = assistantContextOf(state);
    if (!context) return;
    const { plan } = state;
    this.controller = new AbortController();
    try {
      const result = await this.request(context, this.controller.signal);
      if (this.store.get().plan !== plan) return;
      this.store.update(
        result
          ? { briefing: result.briefing, briefingModel: result.model, briefingStatus: 'ready' }
          : { briefing: null, briefingStatus: 'unavailable' },
      );
    } catch (error) {
      if (!isAbortError(error)) this.store.update({ briefingStatus: 'unavailable' });
    }
  }
}

/** Answers a free-text question with the model, falling back to the rule engine. */
export async function answerQuestion(
  state: AppState,
  question: string,
  ask: typeof askAssistant = askAssistant,
): Promise<AskResult> {
  const context = assistantContextOf(state);
  const { insights, plan, household } = state;
  if (!context || !insights || !plan) {
    return { text: 'Choose a place first, so the answer can use its air.', source: '' };
  }
  const remote = await ask(context, question);
  if (remote) {
    return {
      text: remote.answer,
      source: `Answered by Gemini (${remote.model}) from today’s data.`,
    };
  }
  return {
    text: answerLocally(question, insights, plan, household).text,
    source: 'Answered by Saans’s rule engine from today’s data.',
  };
}
