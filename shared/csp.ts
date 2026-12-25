// Content Security Policy (CSP): the browser may run only this site's own scripts and connect only to its own
// API. The login token is in the browser's storage, so this is the most important protection against XSS:
// even if a script were injected into the page, it would not run and the token could not be sent elsewhere.
// In production the same policy is in render.yaml (headers of the static site). vite preview uses this one, and so does the backend
// when it serves the pages itself.
export function contentSecurityPolicy(apiUrl: string | undefined): string {
  const api = apiUrl ? new URL(apiUrl).origin : '';
  const ws = api.replace(/^http/, 'ws');
  return [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self'",
    `img-src 'self' data: ${api}`.trim(),
    `connect-src 'self' ${api} ${ws}`.trim(),
    "font-src 'self'",
    "media-src 'self'",
    "manifest-src 'self'",
    "worker-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
}
