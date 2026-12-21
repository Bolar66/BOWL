// The most common leaked passwords and their base words (NIST SP 800-63B: a new password must not be a known
// leaked or easily guessed one). The list ships with the app, so a password is never sent to an outside
// service to be checked.

// Exact matches (lower case). Passwords under 8 characters are already rejected for their length.
const COMMON = new Set([
  '12345678', '123456789', '1234567890', '12345678910', '87654321', '11111111', '00000000', '88888888',
  '12341234', '11223344', '12121212', '01234567', '98765432', '147258369', '123123123', '11112222',
  'password', 'password1', 'password12', 'password123', 'passw0rd', 'p@ssw0rd', 'p@ssword', 'pa$$word',
  'qwertyui', 'qwertyuiop', 'qwerty123', 'qwerty12', 'qwerty1234', '1q2w3e4r', '1q2w3e4r5t', 'q1w2e3r4',
  'asdfghjk', 'asdfghjkl', 'zxcvbnm1', 'zxcvbnma', 'qazwsxed', '1qaz2wsx', 'qazwsxedc', 'aaaaaaaa',
  'iloveyou', 'iloveyou1', 'sunshine', 'princess', 'football', 'baseball', 'superman', 'starwars',
  'whatever', 'trustno1', 'letmein1', 'welcome1', 'welcome123', 'admin123', 'administrator', 'changeme',
  'computer', 'internet', 'michelle', 'jennifer', 'charlie1', 'liverpool', 'chelsea1', 'midnight',
  'mustang1', 'shadow12', 'master12', 'dragon12', 'monkey12', 'abcd1234', 'abc12345', 'abcdefgh',
  'qwer1234', 'asdf1234', 'zaq12wsx', 'test1234', 'testtest', 'hello123', 'loveyou1', 'freedom1',
  // Finnish favourites
  'salasana', 'salasana1', 'salasana12', 'salasana123', 'salasana!', 'salasanani', 'tunnussana',
  'suomi100', 'suomi123', 'suomi2017', 'perkele1', 'perkele123', 'jokerit1', 'leijonat', 'hyvinvointi',
  'kissakala', 'koirakissa', 'kesaloma', 'joulupukki', 'mansikka', 'aurinko1', 'rakkaus1', 'sisukas1',
  'helsinki', 'helsinki1', 'tampere1', 'turku123', 'kalakukko', 'mammutti',
  // Names from this app
  'bowl1234', 'bowlbowl', 'kpslpeli', 'kpsl1234', 'kivipaperisakset', 'kivipaperi', 'lippuvisa',
]);

// Base words followed only by digits or symbols (e.g. "salasana2026!", "qwerty99")
const BASE_WORDS = new Set([
  'password', 'salasana', 'qwerty', 'qwertz', 'azerty', 'asdfgh', 'zxcvbn', 'iloveyou', 'letmein',
  'welcome', 'admin', 'test', 'abc', 'abcd', 'monkey', 'dragon', 'master', 'shadow', 'football',
  'tervetuloa', 'perkele', 'suomi', 'kissa', 'koira', 'bowl', 'kpsl', 'lippuvisa', 'moikka', 'hei',
]);

// One character repeated, or just a rising or falling run of digits
function isTrivial(password: string): boolean {
  if (/^(.)\1+$/.test(password)) return true;
  if (!/^\d+$/.test(password)) return false;
  const digits = [...password].map(Number);
  const step = (digits[1] ?? 0) - (digits[0] ?? 0);
  return (step === 1 || step === -1) && digits.every((d, i) => i === 0 || d - (digits[i - 1] ?? 0) === step);
}

// Removes digits and symbols from the end ("salasana2026!" → "salasana"). The loop goes through the string
// once; the matching regular expression ([\d\W_]+$) could be slow on long runs of digits (ReDoS).
function stripSuffix(text: string): string {
  const chars = [...text];
  let end = chars.length;
  while (end > 0 && !/^[\p{L}]$/u.test(chars[end - 1]!)) end--;
  return chars.slice(0, end).join('');
}

/** Whether the password is well known, trivial or the same as the username (ignoring case) */
export function isWeakPassword(password: string, username?: string): boolean {
  const lower = password.toLowerCase();
  if (COMMON.has(lower) || isTrivial(lower)) return true;
  const base = stripSuffix(lower);
  if (base !== lower && BASE_WORDS.has(base)) return true;
  if (username) {
    const name = username.toLowerCase().replace(/\s+/g, '');
    if (name.length >= 3 && (lower === name || base === name)) return true;
  }
  return false;
}
