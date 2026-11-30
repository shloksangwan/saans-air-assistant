// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AssistantContext } from '../../shared/assistant.js';
import { HttpError, fetchJson, isAbortError } from '../../src/services/http.js';
import { GeolocationError, currentPosition } from '../../src/services/geolocation.js';
import { household } from '../helpers.js';

const context = {
  place: 'Delhi, India',
  household: household(),
  actions: [],
} as unknown as AssistantContext;

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

/** A fresh copy of the client, since it remembers when the server has no model configured. */
const loadClient = () => import('../../src/services/assistantClient.js');

describe('assistant client', () => {
  it('posts the request as JSON and returns the briefing', async () => {
    const briefing = { headline: 'Stay in', summary: '', priorityIds: [], extraTips: [] };
    const fetchMock = vi.fn(async () =>
      Response.json({ source: 'gemini', model: 'gemini-test', mode: 'briefing', briefing }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const { requestBriefing } = await loadClient();
    expect(await requestBriefing(context)).toEqual({ briefing, model: 'gemini-test' });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/assistant');
    expect(init).toMatchObject({ method: 'POST', headers: { 'Content-Type': 'application/json' } });
    expect(JSON.parse(String(init.body))).toMatchObject({ mode: 'briefing' });
  });

  it('returns the answer to a question', async () => {
    vi.stubGlobal('fetch', async () =>
      Response.json({ source: 'gemini', model: 'gemini-test', mode: 'ask', answer: 'Yes.' }),
    );
    const { askAssistant } = await loadClient();
    expect(await askAssistant(context, 'Can we go out?')).toEqual({
      answer: 'Yes.',
      model: 'gemini-test',
    });
  });

  it('ignores replies that do not look like the assistant', async () => {
    vi.stubGlobal('fetch', async () => Response.json({ source: 'someone-else', mode: 'ask' }));
    const { askAssistant } = await loadClient();
    expect(await askAssistant(context, 'Hello?')).toBeNull();
  });

  it('stops asking once the server says no model is configured', async () => {
    const fetchMock = vi.fn(async () =>
      Response.json({ error: 'assistant_unavailable' }, { status: 503 }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const { requestBriefing } = await loadClient();
    expect(await requestBriefing(context)).toBeNull();
    expect(await requestBriefing(context)).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('keeps trying after a temporary failure', async () => {
    const fetchMock = vi.fn(async () => Response.json({ error: 'rate_limited' }, { status: 429 }));
    vi.stubGlobal('fetch', fetchMock);
    const { requestBriefing } = await loadClient();
    await requestBriefing(context);
    await requestBriefing(context);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('passes a cancellation through to the caller', async () => {
    vi.stubGlobal(
      'fetch',
      (_url: string, init: RequestInit) =>
        new Promise((_resolve, reject) =>
          init.signal?.addEventListener('abort', () =>
            reject(new DOMException('Aborted', 'AbortError')),
          ),
        ),
    );
    const { requestBriefing } = await loadClient();
    const controller = new AbortController();
    const pending = requestBriefing(context, controller.signal);
    controller.abort();
    await expect(pending).rejects.toSatisfy(isAbortError);
  });
});

describe('fetchJson network failures', () => {
  it('explains a network failure and a timeout in plain words', async () => {
    const offline = fetchJson('/x', {
      fetchImpl: async () => Promise.reject(new TypeError('Failed to fetch')),
    });
    await expect(offline).rejects.toMatchObject({
      message: 'Could not reach the server.',
      status: null,
    });

    const slow = fetchJson('/x', {
      fetchImpl: async () => Promise.reject(new DOMException('Timed out', 'TimeoutError')),
    });
    await expect(slow).rejects.toThrow(new HttpError('The request timed out.', null));
  });
});

describe('currentPosition', () => {
  function stubGeolocation(getCurrentPosition: Geolocation['getCurrentPosition']) {
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: { getCurrentPosition },
    });
  }

  it('resolves to coordinates, asking only for city-level accuracy', async () => {
    const spy = vi.fn<Geolocation['getCurrentPosition']>((ok) =>
      ok({ coords: { latitude: 28.6, longitude: 77.2 } } as GeolocationPosition),
    );
    stubGeolocation(spy);
    await expect(currentPosition()).resolves.toEqual({ latitude: 28.6, longitude: 77.2 });
    expect(spy.mock.calls[0]?.[2]).toMatchObject({ enableHighAccuracy: false });
  });

  it.each([
    [1, /permission was declined/],
    [2, /could not find its location/],
    [3, /took too long/],
  ])('explains error code %i', async (code, message) => {
    stubGeolocation((_ok, fail) => fail?.({ code } as GeolocationPositionError));
    await expect(currentPosition()).rejects.toThrow(message);
  });

  it('explains when the browser has no geolocation at all', async () => {
    const descriptor = Object.getOwnPropertyDescriptor(navigator, 'geolocation');
    // @ts-expect-error -- removing the API to simulate an old or locked-down browser
    delete navigator.geolocation;
    const original = Object.getPrototypeOf(navigator) as object;
    const had = 'geolocation' in original;
    const protoDescriptor = Object.getOwnPropertyDescriptor(original, 'geolocation');
    if (had) delete (original as { geolocation?: unknown }).geolocation;
    await expect(currentPosition()).rejects.toBeInstanceOf(GeolocationError);
    if (protoDescriptor) Object.defineProperty(original, 'geolocation', protoDescriptor);
    if (descriptor) Object.defineProperty(navigator, 'geolocation', descriptor);
  });
});
