import { createReadStream, existsSync, statSync } from 'node:fs'
import { resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import vue from '@vitejs/plugin-vue'
import type { Connect, Plugin } from 'vite'
import vuetify from 'vite-plugin-vuetify'
import { defineConfig } from 'vitest/config'

const dataDir = resolve(import.meta.dirname, process.env.VITE_DATA_DIR ?? '../data/publish')

/** Serve the published data at /data/ in dev and preview, with the byte ranges PMTiles needs. */
function publishedData(): Plugin {
  const serve: Connect.NextHandleFunction = (req, res, next) => {
    const path = decodeURIComponent((req.url ?? '').split('?')[0] ?? '')
    if (!path.startsWith('/data/')) {
      next()
      return
    }
    const file = resolve(dataDir, path.slice('/data/'.length))
    if (!file.startsWith(dataDir + sep) || !existsSync(file) || !statSync(file).isFile()) {
      res.statusCode = 404
      res.end()
      return
    }
    const { size } = statSync(file)
    res.setHeader('Accept-Ranges', 'bytes')
    res.setHeader(
      'Content-Type',
      file.endsWith('.json') ? 'application/json' : 'application/octet-stream',
    )
    const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? '')
    if (range) {
      const start = Number(range[1])
      const end = Math.min(range[2] ? Number(range[2]) : size - 1, size - 1)
      res.statusCode = 206
      res.setHeader('Content-Range', `bytes ${start}-${end}/${size}`)
      res.setHeader('Content-Length', end - start + 1)
      createReadStream(file, { start, end }).pipe(res)
      return
    }
    res.setHeader('Content-Length', size)
    createReadStream(file).pipe(res)
  }
  return {
    name: 'published-data',
    configureServer: (server) => void server.middlewares.use(serve),
    configurePreviewServer: (server) => void server.middlewares.use(serve),
  }
}

export default defineConfig({
  base: process.env.VITE_BASE_PATH ?? '/',
  plugins: [vue(), vuetify({ autoImport: true }), publishedData()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  optimizeDeps: { exclude: ['maplibre-gl'] },
  worker: { format: 'es' },
  build: { target: 'es2023' },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.ts'],
    setupFiles: ['src/test-setup.ts'],
    server: { deps: { inline: ['vuetify'] } },
    coverage: {
      // Logic only. Screens and the WebGL map run in the browser tests under e2e/.
      include: ['src/{lib,stores,map}/**/*.ts', 'src/composables/useAsync.ts'],
      exclude: ['src/**/*.test.ts', 'src/lib/data.ts', 'src/map/{controller,groundLayer}.ts'],
      thresholds: { lines: 80, branches: 80, functions: 80, statements: 80 },
    },
  },
})
