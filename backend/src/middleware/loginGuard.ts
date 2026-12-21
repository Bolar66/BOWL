// Tunnuskohtainen kirjautumisrajoitus. IP-kohtainen raja (rateLimit) ei yksin riitä, koska
// hyökkääjä voi vaihtaa IP-osoitetta (esim. VPN tai bottiverkko) ja arvailla yhden tunnuksen
// salasanaa. Tämä laskee epäonnistuneet yritykset tunnusta kohden.
//
// Kompromissi: raja voi lukita tunnuksen myös oikealta omistajalta hetkeksi, jos joku arvailee sen
// salasanaa. Siksi lukitus on lyhyt eikä pysyvä.
const MAX_FAILURES = 10;
const WINDOW_MS = 15 * 60 * 1000;

const failures = new Map<string, { count: number; resetAt: number }>();

const keyFor = (username: string) => username.normalize('NFKC').toLowerCase();

// Palauttaa odotusajan sekunteina, jos tunnus on lukittu
export function loginLockedFor(username: string): number | null {
  const entry = failures.get(keyFor(username));
  if (!entry || entry.resetAt <= Date.now() || entry.count < MAX_FAILURES) return null;
  return Math.ceil((entry.resetAt - Date.now()) / 1000);
}

// Palauttaa true, kun tämä yritys lukitsi tunnuksen (tietoturvalokia varten)
export function recordLoginFailure(username: string): boolean {
  const key = keyFor(username);
  const now = Date.now();
  let entry = failures.get(key);
  if (!entry || entry.resetAt <= now) {
    entry = { count: 0, resetAt: now + WINDOW_MS };
    failures.set(key, entry);
  }
  entry.count += 1;
  if (failures.size > 10_000) {
    for (const [k, v] of failures) if (v.resetAt <= now) failures.delete(k);
  }
  return entry.count === MAX_FAILURES;
}

export function clearLoginFailures(username: string) {
  failures.delete(keyFor(username));
}
