import type { IncomingMessage, ServerResponse } from 'node:http';
import { ASSISTANT_LIMITS } from '../../shared/assistant.js';
import { handleAssistantRequest, type AssistantDeps } from '../assistant/handler.js';
import { API_HEADERS } from '../http/securityHeaders.js';

class BodyError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** Some hosts (e.g. Vercel) parse JSON bodies before our code runs. */
type RequestWithBody = IncomingMessage & { body?: unknown };

async function readJsonBody(request: RequestWithBody): Promise<unknown> {
  if (request.body !== undefined) {
    return typeof request.body === 'string' ? parseJson(request.body) : request.body;
  }
  const declared = Number(request.headers['content-length'] ?? 0);
  if (declared > ASSISTANT_LIMITS.maxBodyBytes)
    throw new BodyError(413, 'Request body is too large.');

  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as string);
    size += buffer.length;
    if (size > ASSISTANT_LIMITS.maxBodyBytes)
      throw new BodyError(413, 'Request body is too large.');
    chunks.push(buffer);
  }
  return parseJson(Buffer.concat(chunks).toString('utf8'));
}

function parseJson(text: string): unknown {
  if (text.length > ASSISTANT_LIMITS.maxBodyBytes)
    throw new BodyError(413, 'Request body is too large.');
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new BodyError(400, 'Request body must be JSON.');
  }
}

/** First address in X-Forwarded-For (set by the hosting proxy), else the socket address. */
export function clientIdOf(request: IncomingMessage): string {
  const forwarded = request.headers['x-forwarded-for'];
  const first = (Array.isArray(forwarded) ? forwarded[0] : forwarded)?.split(',')[0]?.trim();
  return first || request.socket.remoteAddress || 'unknown';
}

function send(
  response: ServerResponse,
  status: number,
  headers: Record<string, string>,
  body: unknown,
): void {
  response.writeHead(status, { ...API_HEADERS, ...headers });
  response.end(JSON.stringify(body));
}

/** Adapts Node's request/response objects to the framework-free handler. */
export async function handleNodeRequest(
  request: RequestWithBody,
  response: ServerResponse,
  deps: AssistantDeps,
): Promise<void> {
  try {
    const contentType = request.headers['content-type'] ?? '';
    if (request.method === 'POST' && !contentType.includes('application/json')) {
      send(response, 415, {}, { error: 'invalid_request', message: 'Send JSON.' });
      return;
    }
    const body = request.method === 'POST' ? await readJsonBody(request) : undefined;
    const result = await handleAssistantRequest(
      { method: request.method ?? 'GET', body, clientId: clientIdOf(request) },
      deps,
    );
    send(response, result.status, result.headers, result.body);
  } catch (error) {
    if (error instanceof BodyError) {
      const code = error.status === 413 ? 'payload_too_large' : 'invalid_request';
      send(response, error.status, {}, { error: code, message: error.message });
      return;
    }
    deps.log?.(error instanceof Error ? error.message : 'Unexpected error');
    send(response, 500, {}, { error: 'upstream_error', message: 'Something went wrong.' });
  }
}
