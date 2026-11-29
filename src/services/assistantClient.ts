import type {
  AssistantBriefing,
  AssistantContext,
  AssistantRequest,
  AssistantResponse,
} from '../../shared/assistant.js';
import { HttpError, fetchJson, isAbortError } from './http.js';

export const ASSISTANT_ENDPOINT = '/api/assistant';
const TIMEOUT_MS = 20_000;

/** Set once the server reports that no model is configured, so we stop asking. */
let modelConfigured = true;

async function post(
  request: AssistantRequest,
  signal?: AbortSignal,
): Promise<AssistantResponse | null> {
  if (!modelConfigured) return null;
  try {
    const body = await fetchJson(ASSISTANT_ENDPOINT, {
      signal,
      timeoutMs: TIMEOUT_MS,
      init: {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(request),
      },
    });
    return isAssistantResponse(body) ? body : null;
  } catch (error) {
    if (isAbortError(error)) throw error;
    if (error instanceof HttpError && error.status === 503) modelConfigured = false;
    // No key configured, rate-limited, offline or upstream failure: the caller falls back.
    return null;
  }
}

function isAssistantResponse(body: unknown): body is AssistantResponse {
  if (typeof body !== 'object' || body === null) return false;
  const candidate = body as Partial<AssistantResponse>;
  return (
    candidate.source === 'gemini' && (candidate.mode === 'briefing' || candidate.mode === 'ask')
  );
}

/** The model's personal briefing, or null when the rule engine should speak alone. */
export async function requestBriefing(
  context: AssistantContext,
  signal?: AbortSignal,
): Promise<{ briefing: AssistantBriefing; model: string } | null> {
  const response = await post({ mode: 'briefing', context }, signal);
  return response?.mode === 'briefing'
    ? { briefing: response.briefing, model: response.model }
    : null;
}

export async function askAssistant(
  context: AssistantContext,
  question: string,
  signal?: AbortSignal,
): Promise<{ answer: string; model: string } | null> {
  const response = await post({ mode: 'ask', context, question }, signal);
  return response?.mode === 'ask' ? { answer: response.answer, model: response.model } : null;
}
