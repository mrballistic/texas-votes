import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs'
import { writeFile } from 'node:fs/promises'
import { resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import vue from '@vitejs/plugin-vue'
import type { Connect, Plugin } from 'vite'
import vuetify from 'vite-plugin-vuetify'
import { defineConfig } from 'vitest/config'
import { headOf, PAGES, SECURITY_POLICY, sitemap } from './site'

const dataDir = resolve(import.meta.dirname, process.env.VITE_DATA_DIR ?? '../data/publish')

/** What the footer says about this build. GitHub numbers its own; anything built elsewhere says so. */
const { version } = JSON.parse(readFileSync(resolve(import.meta.dirname, 'package.json'), 'utf8')) as { version: string }
const build = {
  version, number: process.env.GITHUB_RUN_NUMBER ?? 'local', commit: process.env.GITHUB_SHA ?? null, year: new Date().getFullYear(),
}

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

/** One HTML file per page, because link previews and many crawlers never run the app. The server sends /districts to districts.html. */
function pages(): Plugin {
  const [home] = PAGES
  let out = ''
  const route: Connect.NextHandleFunction = (req, res, next) => {
    const [path = '', query] = (req.url ?? '').split('?')
    const page = PAGES.find((p) => p.path === path)
    if (page && page !== home) req.url = `/${page.file}${query === undefined ? '' : `?${query}`}`
    else if (path !== '/' && !existsSync(resolve(out, `.${path}`))) {
      res.statusCode = 404
      res.setHeader('Content-Type', 'text/html')
      createReadStream(resolve(out, '404.html')).pipe(res)
      return
    }
    next()
  }
  return {
    name: 'pages',
    configResolved: (config) => { out = resolve(config.root, config.build.outDir) },
    configurePreviewServer: (server) => void server.middlewares.use(route),
    transformIndexHtml: { order: 'pre', handler: (html, { server }) => (server && home ? html.replace('<!--head-->', headOf(home)) : html) },
    // Taken from the bundle, not from disk: worker builds run plugins too, and must not touch these files.
    async writeBundle(_, bundle) {
      const index = bundle['index.html']
      if (index?.type !== 'asset') return
      const template = String(index.source)
      await Promise.all([
        ...PAGES.map((page) => writeFile(resolve(out, page.file), template.replace('<!--head-->', headOf(page)))),
        writeFile(resolve(out, 'sitemap.xml'), sitemap()),
      ])
    },
  }
}

export default defineConfig({
  define: { __BUILD__: JSON.stringify(build) },
  base: process.env.VITE_BASE_PATH ?? '/',
  plugins: [vue(), vuetify({ autoImport: true }), publishedData(), pages()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  optimizeDeps: { exclude: ['maplibre-gl'] },
  preview: { headers: { 'Content-Security-Policy': SECURITY_POLICY } },
  worker: { format: 'es' },
  build: { target: 'es2023' },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.ts', 'site.test.ts'],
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
