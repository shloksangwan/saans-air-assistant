import type { IncomingMessage, ServerResponse } from 'node:http';
import { createAssistantDeps } from '../server/assistant/handler.js';
import { handleNodeRequest } from '../server/node/nodeAdapter.js';

/** Vercel serverless function: POST /api/assistant. State lives as long as the warm instance. */
const deps = createAssistantDeps({
  GEMINI_API_KEY: process.env.GEMINI_API_KEY,
  GEMINI_MODEL: process.env.GEMINI_MODEL,
  GEMINI_FALLBACK_MODEL: process.env.GEMINI_FALLBACK_MODEL,
});

export default function handler(request: IncomingMessage, response: ServerResponse): Promise<void> {
  return handleNodeRequest(request, response, deps);
}
