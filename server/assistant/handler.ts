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

export interface AssistantEnv {
  GEMINI_API_KEY?: string;
  GEMINI_MODEL?: string;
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

  try {
    const raw = await generateJson({
      apiKey,
      model,
      systemInstruction: SYSTEM_INSTRUCTION,
      prompt: buildUserPrompt(assistantRequest),
      responseSchema: schemaFor(assistantRequest),
      timeoutMs: deps.timeoutMs ?? 15_000,
      ...(deps.fetchImpl ? { fetchImpl: deps.fetchImpl } : {}),
    });

    let body: AssistantResponse | null = null;
    if (assistantRequest.mode === 'briefing') {
      const allowedIds = new Set(assistantRequest.context.actions.map((action) => action.id));
      const briefing = parseBriefing(raw, allowedIds);
      if (briefing) body = { source: 'gemini', model, mode: 'briefing', briefing };
    } else {
      const answer = parseAnswer(raw);
      if (answer) body = { source: 'gemini', model, mode: 'ask', answer };
    }
    if (!body)
      return fail(502, 'upstream_error', 'The language model returned an unusable answer.');

    deps.cache.set(key, body, deps.now());
    return { status: 200, headers: { 'X-Cache': 'MISS' }, body };
  } catch (error) {
    if (!(error instanceof GeminiError)) throw error;
    deps.log?.(error.message);
    return fail(502, 'upstream_error', 'The language model is unavailable right now.');
  }
}
