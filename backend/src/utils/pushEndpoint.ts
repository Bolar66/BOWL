// Push-tilauksen osoite tulee selaimelta, ja palvelin lähettää siihen pyynnön, kun käyttäjälle
// tulee kutsu. Ilman rajausta kuka tahansa voisi tallentaa osoitteeksi esim. sisäverkon palvelun
// ja saada palvelimen lähettämään sinne pyyntöjä (SSRF). Siksi sallitaan vain selainvalmistajien
// omat ilmoituspalvelut.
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
  // Vain https oletusportissa, ei tunnuksia osoitteessa
  if (url.protocol !== 'https:' || url.port !== '' || url.username || url.password) return false;
  const host = url.hostname.toLowerCase();
  return ALLOWED_HOST_SUFFIXES.some(suffix => host === suffix || host.endsWith(`.${suffix}`));
}
