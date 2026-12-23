import { defineConfig } from 'vite'
import { forgePlugin } from './tools/forge/vite-forge.ts'

// `./` keeps a build served from a host root working (local `npm start`, Netlify).
// GitHub Pages serves this repo at /elemental-bastions/. The Pages workflow sets
// PAGES_BASE from actions/configure-pages (example: "/elemental-bastions") so the
// built script, style, and manifest URLs are rooted there.
function siteBase(): string {
  const raw = process.env.PAGES_BASE?.trim() ?? ''
  if (raw === '' || raw === '/' || raw === '.' || raw === './') return './'
  const withSlash = raw.endsWith('/') ? raw : `${raw}/`
  return withSlash.startsWith('/') ? withSlash : `/${withSlash}`
}

export default defineConfig({
  base: siteBase(),
  plugins: [forgePlugin()],
  server: { host: '0.0.0.0', port: 47321, strictPort: true },
  preview: { host: '0.0.0.0', port: 47321, strictPort: true },
  build: { target: 'es2022', chunkSizeWarningLimit: 900 },
})
