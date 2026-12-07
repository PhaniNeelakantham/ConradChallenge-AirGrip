import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// On localhost, answer POST /api/ask the same way the Vercel function does
function localAiApi() {
  return {
    name: 'airgrip-local-ai-api',
    configureServer(server) {
      const env = loadEnv(server.config.mode, process.cwd(), '')
      server.middlewares.use('/api/ask', async (req, res) => {
        const send = (status, body) => {
          res.statusCode = status
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify(body))
        }
        if (req.method !== 'POST') return send(405, { error: 'Use POST.' })
        let raw = ''
        for await (const chunk of req) raw += chunk
        let body = {}
        try {
          body = JSON.parse(raw || '{}')
        } catch {
          return send(400, { error: 'Bad request.' })
        }
        const { askGemini } = await server.ssrLoadModule('/api/_lib/askGemini.js')
        const { status, body: out } = await askGemini(body, env)
        send(status, out)
      })
    },
  }
}

// On localhost, answer POST /api/notify the same way the Vercel function does
function localNotifyApi() {
  return {
    name: 'airgrip-local-notify-api',
    configureServer(server) {
      const env = loadEnv(server.config.mode, process.cwd(), '')
      server.middlewares.use('/api/notify', async (req, res) => {
        const send = (status, body) => {
          res.statusCode = status
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify(body))
        }
        try {
          let raw = ''
          for await (const chunk of req) raw += chunk
          const { notifyStaff } = await server.ssrLoadModule('/api/_lib/notifyStaff.js')
          const { status, body } = await notifyStaff(
            { method: req.method, authorization: req.headers.authorization, body: raw },
            env
          )
          send(status, body)
        } catch (e) {
          // Never take the dev server down over a notification
          send(500, { error: String(e?.message ?? e) })
        }
      })
    },
  }
}

// AirGrip Clinic (therapists) is its own page, therapist.html, at /therapist,
// with its own manifest and service worker. Serve it there in development, and
// keep the patient app's manifest and service worker out of it.
function clinicPage() {
  return {
    name: 'airgrip-clinic-page',
    configureServer(server) {
      server.middlewares.use((req, _res, next) => {
        const [path, query = ''] = req.url.split('?')
        if (path === '/therapist' || path.startsWith('/therapist/')) {
          req.url = `/therapist.html${query ? `?${query}` : ''}`
        }
        next()
      })
    },
    // The PWA plugin adds its manifest link and registerSW script to every page
    // as the build finishes, so tidy the Clinic page after everything else
    closeBundle() {
      const file = resolve(process.cwd(), 'dist', 'therapist.html')
      if (!existsSync(file)) return
      const html = readFileSync(file, 'utf8')
        .replace(/<link rel="manifest" href="\/?manifest\.webmanifest"[^>]*>/g, '')
        .replace(/<script id="vite-plugin-pwa:register-sw"[^>]*><\/script>/g, '')
      writeFileSync(file, html)
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    localAiApi(),
    localNotifyApi(),
    // PWA: manifest + auto-updating service worker
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        name: 'AirGrip',
        short_name: 'AirGrip',
        description: 'Fun hand and wrist exercises with progress you can see.',
        theme_color: '#1f2a6b',
        background_color: '#f3f5fa',
        display: 'standalone',
        start_url: '/',
        scope: '/',
        icons: [
          { src: 'pwa-64x64.png', sizes: '64x64', type: 'image/png' },
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2}'],
        // The AI helper's server, and AirGrip Clinic (its own page and service worker)
        navigateFallbackDenylist: [/^\/api\//, /^\/therapist/],
        globIgnores: ['**/therapist.html', '**/therapist-sw.js', '**/clinic-*'],
      },
    }),
    clinicPage(),
  ],
  build: {
    rollupOptions: {
      input: { main: 'index.html', clinic: 'therapist.html' },
    },
  },
})
