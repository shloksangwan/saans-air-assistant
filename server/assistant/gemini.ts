/**
 * Minimal client for the Gemini `generateContent` REST endpoint with JSON output.
 * The API key travels in a header, never in the URL, so it cannot leak into logs.
 */

export const GEMINI_ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models';

export class GeminiError extends Error {
  constructor(
    message: string,
    readonly status: number | null = null,
  ) {
    super(message);
    this.name = 'GeminiError';
  }
}

export interface GeminiRequest {
  apiKey: string;
  model: string;
  systemInstruction: string;
  prompt: string;
  responseSchema: unknown;
  timeoutMs: number;
  fetchImpl?: typeof fetch;
}

const MODEL_PATTERN = /^[a-z0-9.-]{3,60}$/;

/** Returns the parsed JSON object the model produced. */
export async function generateJson(request: GeminiRequest): Promise<unknown> {
  const { apiKey, model, systemInstruction, prompt, responseSchema, timeoutMs } = request;
  if (!MODEL_PATTERN.test(model)) throw new GeminiError('Invalid model name.');
  const fetchImpl = request.fetchImpl ?? fetch;

  let response: Response;
  try {
    response = await fetchImpl(`${GEMINI_ENDPOINT}/${model}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      signal: AbortSignal.timeout(timeoutMs),
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemInstruction }] },
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.4,
          maxOutputTokens: 4096,
          responseMimeType: 'application/json',
          responseSchema,
        },
      }),
    });
  } catch {
    throw new GeminiError('Could not reach Gemini.');
  }

  if (!response.ok)
    throw new GeminiError(`Gemini answered with status ${response.status}.`, response.status);

  const body = (await response.json().catch(() => null)) as {
    candidates?: { content?: { parts?: { text?: unknown }[] }; finishReason?: string }[];
  } | null;
  const candidate = body?.candidates?.[0];
  const text = candidate?.content?.parts
    ?.map((part) => (typeof part.text === 'string' ? part.text : ''))
    .join('');
  if (!text)
    throw new GeminiError(
      `Gemini returned no text (${candidate?.finishReason ?? 'unknown reason'}).`,
    );

  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new GeminiError('Gemini returned malformed JSON.');
  }
}
