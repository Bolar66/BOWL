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

// https://vite.dev/config/
export default defineConfig(({ mode }) => ({
  plugins: [react(), publicOrigin(loadEnv(mode, process.cwd()).VITE_PUBLIC_URL)],
  server: {
    // Kuuntele myös lähiverkossa, jotta kaverit pääsevät samasta verkosta osoitteella http://<oma-ip>:5173
    host: true,
    proxy: {
      '/api': BACKEND_URL,
      '/socket.io': { target: BACKEND_URL, ws: true },
    },
  },
}))
