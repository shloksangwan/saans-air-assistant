import type { Connect, Plugin } from 'vite';
import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';
import { createAssistantDeps } from './server/assistant/handler.js';
import { CSP_DIRECTIVES, SECURITY_HEADERS } from './server/http/securityHeaders.js';
import { handleNodeRequest } from './server/node/nodeAdapter.js';

/**
 * Serves POST /api/assistant from the same handler the Vercel function uses,
 * so `pnpm dev` and `pnpm preview` behave like production. The key is read from
 * .env on the server side only.
 */
function assistantApi(env: Record<string, string>): Plugin {
  const deps = createAssistantDeps({
    GEMINI_API_KEY: env.GEMINI_API_KEY,
    GEMINI_MODEL: env.GEMINI_MODEL,
    GEMINI_FALLBACK_MODEL: env.GEMINI_FALLBACK_MODEL,
  });
  const middleware: Connect.NextHandleFunction = (request, response) => {
    void handleNodeRequest(request, response, deps);
  };
  return {
    name: 'saans-assistant-api',
    configureServer(server) {
      server.middlewares.use('/api/assistant', middleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use((_request, response, next) => {
        for (const [name, value] of Object.entries(SECURITY_HEADERS))
          response.setHeader(name, value);
        next();
      });
      server.middlewares.use('/api/assistant', middleware);
    },
  };
}

/** Adds the Content-Security-Policy as a <meta> tag to built pages, for static hosts without header support. */
function cspMeta(): Plugin {
  return {
    name: 'saans-csp-meta',
    apply: 'build',
    transformIndexHtml: () => [
      {
        tag: 'meta',
        attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP_DIRECTIVES.join('; ') },
        injectTo: 'head-prepend',
      },
    ],
  };
}

export default defineConfig(({ mode }) => ({
  plugins: [assistantApi(loadEnv(mode, process.cwd(), 'GEMINI_')), cspMeta()],
  build: {
    target: 'es2022',
    cssCodeSplit: true,
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    coverage: {
      provider: 'v8',
      include: ['src/**', 'server/**', 'shared/**', 'api/**'],
      // The entry point only imports styles and calls startApp(), which the app test covers.
      exclude: ['src/main.ts'],
      reporter: ['text', 'html'],
      // CI fails if coverage drops below these floors.
      thresholds: { statements: 85, branches: 75, functions: 85, lines: 87 },
    },
  },
}));
