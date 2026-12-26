// Created 2026-12-26. Keep production preview and Vercel on the same security policy.
import { defineConfig } from 'vite'
import vercel from './vercel.json' with { type: 'json' }

const headers = source => Object.fromEntries(
  vercel.headers.find(rule => rule.source === source).headers.map(({ key, value }) => [key, value])
)

export default defineConfig({
  preview: { headers: headers('/(.*)') },
  plugins: [{
    name: 'preview-worker-cache-policy',
    configurePreviewServer(server) {
      server.middlewares.use('/sw.js', (req, res, next) => {
        for (const [key, value] of Object.entries(headers('/sw.js'))) res.setHeader(key, value)
        next()
      })
    },
  }],
})
