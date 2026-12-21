// The address of a push subscription comes from the browser, and the server sends a request to it when the
// user gets an invite. Without a limit anyone could store the address of, say, an internal service and make
// the server send requests there (SSRF). That is why only the browser vendors' own push services are allowed.
const ALLOWED_HOST_SUFFIXES = [
  'fcm.googleapis.com', // Chrome, Edge (Android), Opera, Samsung Internet
  'push.services.mozilla.com', // Firefox
  'notify.windows.com', // Edge (Windows)
  'push.apple.com', // Safari (macOS, iOS)
];

export function isAllowedPushEndpoint(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 1000) return false;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  // Only https on the default port, no credentials in the address
  if (url.protocol !== 'https:' || url.port !== '' || url.username || url.password) return false;
  const host = url.hostname.toLowerCase();
  return ALLOWED_HOST_SUFFIXES.some(suffix => host === suffix || host.endsWith(`.${suffix}`));
}
