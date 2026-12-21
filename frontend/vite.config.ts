import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv, type Plugin } from 'vite'

const BACKEND_URL = 'http://localhost:3001'

// Linkin esikatselukuva tarvitsee täydellisen osoitteen. Julkaisussa se annetaan buildissa (VITE_PUBLIC_URL);
// muuten __ORIGIN__ jää paikalleen ja backend korvaa sen tarjoillessaan sivun (paikallinen tuotantotila).
function publicOrigin(origin: string | undefined): Plugin {
  return {
    name: 'public-origin',
    transformIndexHtml: (html) => (origin ? html.split('__ORIGIN__').join(origin.replace(/\/$/, '')) : html),
  }
}

// Sisältöturvakäytäntö (CSP): selain saa ajaa vain tämän sivuston omia skriptejä ja ottaa yhteyttä vain
// omaan API:in. Kirjautumistunniste on selaimen muistissa, joten tämä on tärkein suoja XSS:ää vastaan:
// vaikka sivulle onnistuttaisiin syöttämään skripti, sitä ei ajeta eikä tunnistetta voi lähettää muualle.
// Julkaisussa sama käytäntö on render.yaml:ssa (staattisen sivuston otsakkeet); vite preview käyttää tätä.
export function contentSecurityPolicy(apiUrl: string | undefined): string {
  const api = apiUrl ? new URL(apiUrl).origin : ''
  const ws = api.replace(/^http/, 'ws')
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
  ].join('; ')
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => ({
  plugins: [react(), publicOrigin(loadEnv(mode, process.cwd()).VITE_PUBLIC_URL)],
  build: {
    rolldownOptions: {
      output: {
        // Kirjastot (React, framer-motion, Socket.IO…) omaan tiedostoonsa: ne muuttuvat harvoin, joten
        // selain pitää ne välimuistissa julkaisusta toiseen ja hakee uudelleen vain muuttuneen sovelluskoodin.
        codeSplitting: {
          groups: [{ name: 'vendor', test: /node_modules/ }],
        },
      },
    },
  },
  preview: {
    headers: { 'Content-Security-Policy': contentSecurityPolicy(loadEnv(mode, process.cwd()).VITE_SERVER_URL) },
  },
  server: {
    // Kuuntele myös lähiverkossa, jotta kaverit pääsevät samasta verkosta osoitteella http://<oma-ip>:5173
    host: true,
    // Jaettu koodi (../shared) on frontend-kansion ulkopuolella. Sallitaan vain se, ei koko repoa:
    // palvelin näkyy lähiverkossa, eikä esim. backend/.env saa olla luettavissa sen kautta.
    fs: { allow: ['.', '../shared'] },
    proxy: {
      '/api': BACKEND_URL,
      '/socket.io': { target: BACKEND_URL, ws: true },
    },
  },
}))
