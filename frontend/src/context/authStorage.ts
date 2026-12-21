// Kirjautuminen tallennetaan sekä välilehtikohtaisesti (sessionStorage) että pysyvästi (localStorage).
// Välilehden oma kirjautuminen voittaa, joten eri välilehdillä voi olla eri käyttäjä
// (kätevä testatessa). Uusi välilehti aloittaa viimeksi kirjautuneena käyttäjänä.
export function readStored(key: string): string | null {
  try {
    return sessionStorage.getItem(key) ?? localStorage.getItem(key);
  } catch {
    return null;
  }
}

// Socket-yhteydet lukevat tunnisteen tästä aina yhdistäessään, joten taustalla uusittu tunniste
// otetaan käyttöön ilman, että avoin peliyhteys katkaistaan
export function currentToken(): string | null {
  return readStored('token');
}

export function writeStored(key: string, value: string | null) {
  try {
    for (const storage of [sessionStorage, localStorage]) {
      if (value === null) storage.removeItem(key);
      else storage.setItem(key, value);
    }
  } catch {
    // Selaimen tallennustila ei käytössä (esim. yksityinen tila) — kirjautuminen säilyy vain muistissa
  }
}
