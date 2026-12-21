// Kirjautumistunnisteen (JWT) myöntöaika millisekunteina. Allekirjoitusta ei tarkisteta täällä:
// sen tekee palvelin. Tietoa käytetään vain päättämään, milloin tunniste kannattaa uusia.
export function tokenIssuedAt(token: string): number | null {
  const part = token.split('.')[1];
  if (!part) return null;
  try {
    const json = atob(part.replace(/-/g, '+').replace(/_/g, '/'));
    const payload: unknown = JSON.parse(json);
    if (payload && typeof payload === 'object' && 'iat' in payload && typeof payload.iat === 'number') return payload.iat * 1000;
  } catch {
    // Rikkinäinen tunniste: palvelin hylkää sen joka tapauksessa
  }
  return null;
}
