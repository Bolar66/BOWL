import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv, type Plugin } from 'vite'
import { contentSecurityPolicy } from '../shared/csp.ts'

const BACKEND_URL = 'http://localhost:3001'

// The link preview image needs an absolute URL. In production it is given in the build (VITE_PUBLIC_URL);
// otherwise __ORIGIN__ stays in place and the backend replaces it when it serves the page (a local production
// build).
function publicOrigin(origin: string | undefined): Plugin {
  return {
    name: 'public-origin',
    transformIndexHtml: (html) => (origin ? html.split('__ORIGIN__').join(origin.replace(/\/$/, '')) : html),
  }
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => ({
  // Render tells the commit that it builds. A report of a fault carries it (src/monitoring/faults.ts).
  define: { __APP_VERSION__: JSON.stringify((process.env.RENDER_GIT_COMMIT ?? 'dev').slice(0, 7)) },
  plugins: [react(), publicOrigin(loadEnv(mode, process.cwd()).VITE_PUBLIC_URL)],
  build: {
    rolldownOptions: {
      output: {
        // Libraries (React, framer-motion, Socket.IO…) go into a file of their own: they rarely change, so
        // the browser keeps them in the cache from one release to the next and fetches only the changed app
        // code. The 3D library is as big as all the others together and only the trivia show needs it, so it is
        // loaded with the studio.
        codeSplitting: {
          groups: [{ name: 'vendor', test: /node_modules[\\/](?!three[\\/])/ }],
        },
      },
    },
  },
  preview: {
    headers: { 'Content-Security-Policy': contentSecurityPolicy(loadEnv(mode, process.cwd()).VITE_SERVER_URL) },
  },
  server: {
    // Also listen on the local network, so that friends on the same network can join at http://<own-ip>:5173
    host: true,
    // The shared code (../shared) is outside the frontend folder. Only that folder is allowed, not the whole
    // repo: the server is visible on the local network, and e.g. backend/.env must not be readable through
    // it.
    fs: { allow: ['.', '../shared'] },
    proxy: {
      '/api': BACKEND_URL,
      '/socket.io': { target: BACKEND_URL, ws: true },
    },
  },
}))
