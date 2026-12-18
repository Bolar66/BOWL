import bcrypt from 'bcrypt';

// Salasanojen tiivisteet (bcrypt). Kustannuskerroin 12: yksi tarkistus kestää noin 0,2 s, mikä on
// kirjautujalle huomaamaton mutta hidastaa vuotaneen tietokannan murtamista ~4× verrattuna arvoon 10.
const COST = 12;

// Vierastunnuksella ei ole salasanaa; tämä merkintä on tiivisteen paikalla, eikä se täsmää mihinkään
export const GUEST_PASSWORD_MARKER = 'guest';

// Tarkistus, kun käyttäjää ei löydy: sama työmäärä kuin oikeassa tarkistuksessa, jottei vastausajasta
// voi päätellä, onko tunnus olemassa
const DUMMY_HASH = bcrypt.hashSync('ei-kenenkaan-salasana', COST);

export function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, COST);
}

export async function verifyPassword(password: string, hash: string | null | undefined): Promise<boolean> {
  if (!hash || hash === GUEST_PASSWORD_MARKER) {
    await bcrypt.compare(password, DUMMY_HASH);
    return false;
  }
  return bcrypt.compare(password, hash);
}

// Vanhalla kertoimella tehty tiiviste päivitetään, kun käyttäjä seuraavan kerran kirjautuu
export function needsRehash(hash: string): boolean {
  return hash !== GUEST_PASSWORD_MARKER && bcrypt.getRounds(hash) < COST;
}
