import { COUNTRIES, type Country } from './countries';
import { shuffle } from '../trivia/random';

// The neighbours of the countries by land, for the question "which countries are its neighbours?". Overseas parts are
// left out: nobody is asked whether France is a neighbour of Brazil.
const BORDERS: Record<string, string> = {
  // Europe
  fi: 'se no ru', se: 'no fi', no: 'se fi ru', dk: 'de', ee: 'lv ru', lv: 'ee lt ru by', lt: 'lv by pl ru', de: 'dk pl cz at ch fr lu be nl',
  fr: 'be lu de ch it mc es ad', gb: 'ie', ie: 'gb', it: 'fr ch at si sm va', es: 'pt fr ad gi', pt: 'es', nl: 'be de', be: 'nl de lu fr',
  ch: 'de fr it at li', at: 'de cz sk hu si it ch li', pl: 'de cz sk ua by lt ru', cz: 'de pl sk at', hu: 'at sk ua ro rs hr si',
  gr: 'al mk bg tr', hr: 'si hu rs ba me', ru: 'no fi ee lv lt pl by ua ge az kz cn mn kp', ua: 'ru by pl sk hu ro md',
  rs: 'hu ro bg mk me ba hr xk', ba: 'hr rs me', si: 'it at hu hr', sk: 'cz pl ua hu at', ro: 'ua md bg rs hu', bg: 'ro rs mk gr tr',
  by: 'ru ua pl lt lv', md: 'ro ua', mk: 'xk rs bg gr al', al: 'me xk mk gr', me: 'hr ba rs xk al', xk: 'rs me al mk', lu: 'be de fr',
  li: 'ch at', mc: 'fr', ad: 'fr es', sm: 'it', va: 'it', gi: 'es',
  // Asia
  tr: 'gr bg ge am az ir iq sy', cn: 'ru mn kp vn la mm in bt np pk af tj kg kz hk mo', kr: 'kp', kp: 'kr cn ru', in: 'pk cn np bt bd mm',
  pk: 'ir af cn in', th: 'mm la kh my', vn: 'cn la kh', id: 'my pg tl', sa: 'jo iq kw qa ae om ye', il: 'lb sy jo eg ps',
  ir: 'iq tr am az tm af pk', ae: 'sa om', lb: 'il sy', ge: 'ru tr am az', am: 'ge az ir tr', az: 'ru ge am ir tr', kz: 'ru cn kg uz tm',
  uz: 'kz kg tj af tm', mn: 'ru cn', np: 'cn in', bd: 'in mm', my: 'th id bn', kh: 'th la vn', la: 'cn vn kh th mm', mm: 'bd in cn la th',
  af: 'pk ir tm uz tj cn', iq: 'tr ir kw sa jo sy', sy: 'tr iq jo il lb', jo: 'sy iq sa il ps', kw: 'iq sa', qa: 'sa', om: 'ae sa ye',
  ye: 'sa om', ps: 'il eg jo', tm: 'kz uz af ir', tj: 'af uz kg cn', kg: 'kz uz tj cn', bt: 'cn in', bn: 'my', tl: 'id', hk: 'cn', mo: 'cn',
  // North America
  us: 'ca mx', ca: 'us', mx: 'us gt bz', pa: 'cr co', cr: 'ni pa', do: 'ht', ht: 'do', sv: 'gt hn', gt: 'mx bz sv hn', hn: 'gt sv ni',
  ni: 'hn cr', bz: 'mx gt',
  // South America
  br: 'uy ar py bo pe co ve gy sr', ar: 'cl bo py br uy', cl: 'pe bo ar', co: 'pa ve br pe ec', pe: 'ec co br bo cl', ve: 'co br gy',
  ec: 'co pe', bo: 'pe br py ar cl', py: 'bo br ar', uy: 'ar br', gy: 've br sr', sr: 'gy br',
  // Oceania
  pg: 'id',
  // Africa
  za: 'na bw zw mz sz ls', eg: 'ly sd il ps', ng: 'bj ne td cm', ke: 'et so tz ug ss', ma: 'dz eh', gh: 'ci bf tg', tn: 'dz ly',
  dz: 'tn ly ne ml mr ma eh', ly: 'tn dz ne td sd eg', et: 'er dj so ke ss sd', tz: 'ke ug rw bi cd zm mw mz', ug: 'ke ss cd rw tz',
  rw: 'ug tz bi cd', cm: 'ng td cf cg ga gq', sn: 'mr ml gn gw gm', ci: 'lr gn ml bf gh', cd: 'cg cf ss ug rw bi tz zm ao',
  ao: 'cg cd zm na', mz: 'tz mw zm zw za sz', zw: 'zm mz za bw', zm: 'cd tz mw mz zw bw na ao', mr: 'eh dz ml sn', ml: 'dz ne bf ci gn sn mr',
  ne: 'dz ly td ng bj bf ml', td: 'ly sd cf cm ng ne', sd: 'eg ly td cf ss et er', ss: 'sd et ke ug cd cf', er: 'sd et dj', dj: 'er et so',
  so: 'dj et ke', cf: 'td sd ss cd cg cm', cg: 'ga cm cf cd ao', ga: 'gq cm cg', gq: 'cm ga', bj: 'tg bf ne ng', tg: 'gh bf bj',
  bf: 'ml ne bj tg gh ci', gn: 'gw sn ml ci lr sl', gw: 'sn gn', sl: 'gn lr', lr: 'sl gn ci', gm: 'sn', mw: 'tz mz zm', ls: 'za', sz: 'za mz',
  bw: 'na zw za zm', na: 'ao zm bw za', bi: 'rw tz cd', eh: 'ma dz mr',
};

// Neither right nor wrong, so the two never meet in a question: overseas parts and small enclaves, disputed borders, and
// bridges and tunnels
const ARGUABLE = [
  'dk ca', 'gl ca', 'gl dk', 'fr br', 'fr sr', 'fr nl', 'fr sx', 'es ma', 'gb es', 'gb gi', 'gb cy', 'gb fr', 'dk se', 'rs al', 'in af', 'ae qa',
  'sa bh', 'my sg', 'zw na', 'us cu', 'hk mo', 'ma mr',
].map(pair => pair.split(' '));

const TERRITORIES = new Set(COUNTRIES.filter(c => c.tier === 4).map(c => c.code));

export const neighboursOf = (code: string): string[] => BORDERS[code]?.split(' ') ?? [];
export const arguableOf = (code: string): string[] => ARGUABLE.filter(pair => pair.includes(code)).map(([a, b]) => (a === code ? b! : a!));

// How many neighbours a country has in all, when everybody would count them in the same way
export function neighbourCount(code: string): number | null {
  const all = neighboursOf(code);
  return arguableOf(code).length > 0 || all.some(c => TERRITORIES.has(c)) ? null : all.length;
}

export type Nearness = 'far' | 'mixed' | 'similar';
const OPTIONS = 4;
// Two names in an option at most, so that they fit on a button
const NAMES = 2;

export interface NeighbourOptions { right: string; options: string[] }
// An option is one or two country codes: "no+fi"
export const codesOf = (option: string) => option.split('+');

// Four options with the names of countries, and only one of them has neighbours of this country. The others are
// neighbours of some other country, on hard levels one that is close. Null, if the country is an island.
export function neighbourOptions(code: string, pool: readonly Country[], nearness: Nearness): NeighbourOptions | null {
  const known = new Set(pool.map(c => c.code));
  const own = shuffle(neighboursOf(code).filter(c => known.has(c)));
  if (own.length === 0) return null;
  const right = own.slice(0, NAMES);

  const continent = COUNTRIES.find(c => c.code === code)!.continent;
  const others = shuffle(pool.filter(c => c.code !== code && neighboursOf(c.code).length > 0));
  const [near, far] = [others.filter(c => c.continent === continent), others.filter(c => c.continent !== continent)];
  const close = near.filter(c => neighboursOf(code).includes(c.code));
  const sources = nearness === 'similar' ? [...close, ...near, ...far] : nearness === 'far' ? [...far, ...near] : others;

  // A country is in one option only, so that nobody can rule one out by comparing them
  const taken = new Set([code, ...neighboursOf(code), ...arguableOf(code)]);
  const wrong: string[][] = [];
  for (const source of sources) {
    if (wrong.length === OPTIONS - 1) break;
    const names = shuffle(neighboursOf(source.code).filter(c => known.has(c) && !taken.has(c))).slice(0, right.length);
    if (names.length < right.length) continue;
    names.forEach(c => taken.add(c));
    wrong.push(names);
  }
  if (wrong.length < OPTIONS - 1) return null;
  return { right: right.join('+'), options: shuffle([right, ...wrong]).map(names => names.join('+')) };
}
