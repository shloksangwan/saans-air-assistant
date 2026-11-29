/**
 * One source of truth for the security headers. `vercel.json` repeats them for the
 * static site (a test keeps the two in sync), and the dev/preview server sends them too.
 */

export const CONNECT_SOURCES = [
  "'self'",
  'https://air-quality-api.open-meteo.com',
  'https://api.open-meteo.com',
  'https://geocoding-api.open-meteo.com',
] as const;

export const MAP_TILE_ORIGIN = 'https://tile.openstreetmap.org';

/** Directives that also work inside a <meta> tag. */
export const CSP_DIRECTIVES = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  `img-src 'self' data: ${MAP_TILE_ORIGIN}`,
  "font-src 'self'",
  `connect-src ${CONNECT_SOURCES.join(' ')}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
] as const;

/** Full policy for HTTP headers (frame-ancestors is ignored in <meta>). */
export const CONTENT_SECURITY_POLICY = [...CSP_DIRECTIVES, "frame-ancestors 'none'"].join('; ');

export const SECURITY_HEADERS: Readonly<Record<string, string>> = {
  'Content-Security-Policy': CONTENT_SECURITY_POLICY,
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'geolocation=(self), camera=(), microphone=(), payment=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'X-Frame-Options': 'DENY',
};

/** Extra headers for API responses: never cached by shared caches, never sniffed. */
export const API_HEADERS: Readonly<Record<string, string>> = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
};
