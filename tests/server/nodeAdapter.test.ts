import type { IncomingMessage, ServerResponse } from 'node:http';
import { Readable } from 'node:stream';
import { describe, expect, it, vi } from 'vitest';
import vercelHandler from '../../api/assistant.js';
import { ASSISTANT_LIMITS } from '../../shared/assistant.js';
import { createAssistantDeps, type AssistantDeps } from '../../server/assistant/handler.js';
import { clientIdOf, handleNodeRequest } from '../../server/node/nodeAdapter.js';

interface FakeRequest {
  method?: string;
  headers?: Record<string, string | string[]>;
  chunks?: string[];
  body?: unknown;
  remoteAddress?: string;
}

function fakeRequest({
  method = 'POST',
  headers = {},
  chunks = [],
  body,
  remoteAddress = '10.0.0.9',
}: FakeRequest = {}): IncomingMessage & { body?: unknown } {
  const stream = Readable.from(chunks.map((chunk) => Buffer.from(chunk)));
  return Object.assign(stream, {
    method,
    headers: { 'content-type': 'application/json', ...headers },
    socket: { remoteAddress },
    ...(body === undefined ? {} : { body }),
  }) as unknown as IncomingMessage & { body?: unknown };
}

function fakeResponse() {
  const sent = { status: 0, headers: {} as Record<string, string>, body: undefined as unknown };
  const response = {
    writeHead(status: number, headers: Record<string, string>) {
      sent.status = status;
      sent.headers = headers;
      return response;
    },
    end(text: string) {
      sent.body = JSON.parse(text) as unknown;
      return response;
    },
  };
  return { response: response as unknown as ServerResponse, sent };
}

function deps(overrides: Partial<AssistantDeps> = {}): AssistantDeps {
  return { ...createAssistantDeps({}), log: () => undefined, ...overrides };
}

async function send(request: IncomingMessage, options: Partial<AssistantDeps> = {}) {
  const { response, sent } = fakeResponse();
  await handleNodeRequest(request, response, deps(options));
  return sent;
}

describe('handleNodeRequest', () => {
  it('answers every request as uncached JSON', async () => {
    const sent = await send(fakeRequest({ method: 'GET' }));
    expect(sent.status).toBe(405);
    expect(sent.headers).toMatchObject({
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      Allow: 'POST',
    });
  });

  it('refuses bodies that are not JSON', async () => {
    const sent = await send(fakeRequest({ headers: { 'content-type': 'text/plain' } }));
    expect(sent.status).toBe(415);
  });

  it('reads a streamed body and hands it to the validator', async () => {
    const sent = await send(fakeRequest({ chunks: ['{"mode":', '"nonsense"}'] }));
    expect(sent.status).toBe(400);
    expect(sent.body).toMatchObject({ error: 'invalid_request' });
  });

  it('rejects malformed JSON', async () => {
    const sent = await send(fakeRequest({ chunks: ['{not json'] }));
    expect(sent).toMatchObject({ status: 400, body: { message: 'Request body must be JSON.' } });
  });

  it('rejects a body declared too large before reading it', async () => {
    const tooBig = String(ASSISTANT_LIMITS.maxBodyBytes + 1);
    const sent = await send(fakeRequest({ headers: { 'content-length': tooBig } }));
    expect(sent).toMatchObject({ status: 413, body: { error: 'payload_too_large' } });
  });

  it('stops reading a body that grows too large', async () => {
    const chunk = 'x'.repeat(ASSISTANT_LIMITS.maxBodyBytes / 2);
    const sent = await send(fakeRequest({ chunks: [chunk, chunk, chunk] }));
    expect(sent.status).toBe(413);
  });

  it('accepts a body the host already parsed, as an object or a string', async () => {
    expect((await send(fakeRequest({ body: { mode: 'nonsense' } }))).status).toBe(400);
    const text = await send(fakeRequest({ body: '{oops' }));
    expect(text.body).toMatchObject({ message: 'Request body must be JSON.' });
  });

  it('hides unexpected failures behind a generic 500', async () => {
    const log = vi.fn();
    const rateLimiter = {
      check: () => {
        throw new Error('limiter exploded');
      },
    } as unknown as AssistantDeps['rateLimiter'];
    const sent = await send(fakeRequest({ body: {} }), { rateLimiter, log });
    expect(sent).toMatchObject({ status: 500, body: { message: 'Something went wrong.' } });
    expect(log).toHaveBeenCalledWith('limiter exploded');
  });
});

describe('the Vercel function', () => {
  it('serves the same handler', async () => {
    const { response, sent } = fakeResponse();
    await vercelHandler(fakeRequest({ method: 'GET' }), response);
    expect(sent).toMatchObject({ status: 405, body: { error: 'method_not_allowed' } });
  });
});

describe('clientIdOf', () => {
  it('uses the first forwarded address, then the socket', () => {
    const forwarded = { 'x-forwarded-for': '203.0.113.7, 10.0.0.1' };
    expect(clientIdOf(fakeRequest({ headers: forwarded }))).toBe('203.0.113.7');
    expect(clientIdOf(fakeRequest({ headers: { 'x-forwarded-for': ['198.51.100.2'] } }))).toBe(
      '198.51.100.2',
    );
    expect(clientIdOf(fakeRequest())).toBe('10.0.0.9');
    expect(clientIdOf(fakeRequest({ remoteAddress: '' }))).toBe('unknown');
  });
});
