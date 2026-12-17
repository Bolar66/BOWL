// Testit eivät koskaan käytä oikeaa tietokantaa eikä backend/.env-tiedoston arvoja:
// ympäristömuuttujat asetetaan ennen kuin yksikään sovelluksen moduuli latautuu.
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret';
process.env.DATABASE_URL = 'postgres://test:test@127.0.0.1:1/test';
process.env.PORT = '0'; // vapaa satunnainen portti
// Tyhjä arvo (ei delete): dotenv ei korvaa jo asetettua muuttujaa, joten .env ei ota push-ilmoituksia käyttöön
process.env.VAPID_PUBLIC_KEY = '';
process.env.VAPID_PRIVATE_KEY = '';
