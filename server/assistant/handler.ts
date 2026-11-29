import { createHash } from 'node:crypto';
import type {
  AssistantErrorBody,
  AssistantErrorCode,
  AssistantRequest,
  AssistantResponse,
} from '../../shared/assistant.js';
import { GeminiError, generateJson } from './gemini.js';
import { SlidingWindowRateLimiter, TtlCache } from './limits.js';
import { parseAnswer, parseBriefing } from './output.js';
import { SYSTEM_INSTRUCTION, buildUserPrompt, schemaFor } from './prompt.js';
import { validateAssistantRequest } from './validation.js';

export const DEFAULT_MODEL = 'gemini-flash-latest';
/** Lighter model tried once when the main one is overloaded or too slow. */
export const FALLBACK_MODEL = 'gemini-flash-lite-latest';
/** Per attempt, so the main and fallback attempts fit inside the browser's 20 s wait. */
const ATTEMPT_TIMEOUT_MS = 9_000;

export interface AssistantEnv {
  GEMINI_API_KEY?: string;
  GEMINI_MODEL?: string;
  GEMINI_FALLBACK_MODEL?: string;
}

export interface AssistantDeps {
  env: AssistantEnv;
  rateLimiter: SlidingWindowRateLimiter;
  cache: TtlCache<AssistantResponse>;
  now: () => number;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  log?: (message: string) => void;
}

export interface AssistantHttpRequest {
  method: string;
  body: unknown;
  /** Anonymous client identifier for rate limiting (e.g. the IP address). */
  clientId: string;
}

export interface AssistantHttpResponse {
  status: number;
  headers: Record<string, string>;
  body: AssistantResponse | AssistantErrorBody;
}

/** Shared state for one server process. */
export function createAssistantDeps(env: AssistantEnv): AssistantDeps {
  return {
    env,
    rateLimiter: new SlidingWindowRateLimiter(20, 10 * 60 * 1000),
    cache: new TtlCache<AssistantResponse>(15 * 60 * 1000),
    now: Date.now,
    log: (message) => console.warn(`[assistant] ${message}`),
  };
}

function fail(
  status: number,
  error: AssistantErrorCode,
  message: string,
  headers: Record<string, string> = {},
): AssistantHttpResponse {
  return { status, headers, body: { error, message } };
}

function cacheKey(model: string, request: AssistantRequest): string {
  return createHash('sha256').update(model).update(JSON.stringify(request)).digest('hex');
}

/**
 * The `/api/assistant` endpoint, independent of any server framework:
 * method check → rate limit → validation → cache → Gemini → output validation.
 */
export async function handleAssistantRequest(
  request: AssistantHttpRequest,
  deps: AssistantDeps,
): Promise<AssistantHttpResponse> {
  if (request.method !== 'POST') {
    return fail(405, 'method_not_allowed', 'Use POST.', { Allow: 'POST' });
  }

  const waitMs = deps.rateLimiter.check(request.clientId, deps.now());
  if (waitMs > 0) {
    return fail(429, 'rate_limited', 'Too many requests. Try again in a few minutes.', {
      'Retry-After': String(Math.ceil(waitMs / 1000)),
    });
  }

  const validation = validateAssistantRequest(request.body);
  if (!validation.ok) return fail(400, 'invalid_request', validation.error);

  const apiKey = deps.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return fail(
      503,
      'assistant_unavailable',
      'The language model is not configured; the app uses its rule engine.',
    );
  }

  const model = deps.env.GEMINI_MODEL?.trim() || DEFAULT_MODEL;
  const assistantRequest = validation.value;
  const key = cacheKey(model, assistantRequest);
  const cached = deps.cache.get(key, deps.now());
  if (cached) return { status: 200, headers: { 'X-Cache': 'HIT' }, body: cached };

  const fallback = deps.env.GEMINI_FALLBACK_MODEL?.trim() || FALLBACK_MODEL;
  const models = fallback === model ? [model] : [model, fallback];
  let raw: unknown;
  let usedModel = model;
  for (const [index, candidate] of models.entries()) {
    try {
      raw = await generateJson({
        apiKey,
        model: candidate,
        systemInstruction: SYSTEM_INSTRUCTION,
        prompt: buildUserPrompt(assistantRequest),
        responseSchema: schemaFor(assistantRequest),
        timeoutMs: deps.timeoutMs ?? ATTEMPT_TIMEOUT_MS,
        ...(deps.fetchImpl ? { fetchImpl: deps.fetchImpl } : {}),
      });
      usedModel = candidate;
      break;
    } catch (error) {
      if (!(error instanceof GeminiError)) throw error;
      const canRetry = error.retryable && index < models.length - 1;
      deps.log?.(canRetry ? `${error.message} Retrying with ${models[index + 1]}.` : error.message);
      if (!canRetry)
        return fail(502, 'upstream_error', 'The language model is unavailable right now.');
    }
  }

  let body: AssistantResponse | null = null;
  if (assistantRequest.mode === 'briefing') {
    const allowedIds = new Set(assistantRequest.context.actions.map((action) => action.id));
    const briefing = parseBriefing(raw, allowedIds);
    if (briefing) body = { source: 'gemini', model: usedModel, mode: 'briefing', briefing };
  } else {
    const answer = parseAnswer(raw);
    if (answer) body = { source: 'gemini', model: usedModel, mode: 'ask', answer };
  }
  if (!body) return fail(502, 'upstream_error', 'The language model returned an unusable answer.');

  deps.cache.set(key, body, deps.now());
  return { status: 200, headers: { 'X-Cache': 'MISS' }, body };
}
