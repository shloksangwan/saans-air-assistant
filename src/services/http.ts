export class HttpError extends Error {
  constructor(
    message: string,
    readonly status: number | null,
  ) {
    super(message);
    this.name = 'HttpError';
  }
}

export interface FetchJsonOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
  init?: RequestInit;
  fetchImpl?: typeof fetch;
}

const DEFAULT_TIMEOUT_MS = 12_000;

/** Combines the caller's signal (if any) with a timeout. */
function withTimeout(signal: AbortSignal | undefined, timeoutMs: number): AbortSignal {
  const timeout = AbortSignal.timeout(timeoutMs);
  return signal ? AbortSignal.any([signal, timeout]) : timeout;
}

/** GET or POST returning parsed JSON. Throws HttpError for network, status and parse failures. */
export async function fetchJson(url: string, options: FetchJsonOptions = {}): Promise<unknown> {
  const { signal, timeoutMs = DEFAULT_TIMEOUT_MS, init, fetchImpl = fetch } = options;
  let response: Response;
  try {
    response = await fetchImpl(url, { ...init, signal: withTimeout(signal, timeoutMs) });
  } catch (error) {
    if (signal?.aborted) throw error;
    const timedOut = error instanceof DOMException && error.name === 'TimeoutError';
    throw new HttpError(timedOut ? 'The request timed out.' : 'Could not reach the server.', null);
  }
  if (!response.ok) {
    throw new HttpError(`The server answered with status ${response.status}.`, response.status);
  }
  try {
    return await response.json();
  } catch {
    throw new HttpError('The server sent a response that is not valid JSON.', response.status);
  }
}

export function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError';
}
