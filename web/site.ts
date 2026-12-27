/** The public address, and what each page says about itself to search engines and link previews. */
export const SITE = 'https://texasvotes.mrballistic.com'
export const NAME = 'Texas Votes Atlas'

export interface Page {
  path: string
  file: string
  title: string
  description: string
  image: string
  alt: string
}
export const PAGES: readonly Page[] = [
  {
    path: '/', file: 'index.html', title: NAME,
    description: 'Texas election results from 1992 to 2026 on a 3D map. See how any county or precinct voted, and how that changed.',
    image: '/share.png', alt: 'A 3D map of Texas counties at dusk. Color shows who won, and height shows votes cast.',
  },
  {
    path: '/districts', file: 'districts.html', title: `Districts | ${NAME}`,
    description: 'Run one Texas election through district lines from other years, and see who would have carried each district.',
    image: '/share-districts.png', alt: 'Two 3D maps of the same Texas election, counted by two sets of US House districts.',
  },
  {
    path: '/about', file: 'about.html', title: `Sources and methods | ${NAME}`,
    description: 'Where every number in the Texas Votes Atlas comes from, how districts are estimated, and how the totals check against official results.',
    image: '/share.png', alt: 'A 3D map of Texas counties at dusk. Color shows who won, and height shows votes cast.',
  },
  {
    path: '/privacy', file: 'privacy.html', title: `Privacy | ${NAME}`,
    description: 'What the Texas Votes Atlas records about a visit, what it never does, and how to change your mind about analytics cookies.',
    image: '/share.png', alt: 'A 3D map of Texas counties at dusk. Color shows who won, and height shows votes cast.',
  },
  {
    path: '/terms', file: 'terms.html', title: `Terms of use | ${NAME}`,
    description: 'The Texas Votes Atlas is free and unofficial. What you can do with it, and what it does not promise.',
    image: '/share.png', alt: 'A 3D map of Texas counties at dusk. Color shows who won, and height shows votes cast.',
  },
]
const escape = (text: string): string => text.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')

export function headOf({ path, title, description, image, alt }: Page): string {
  const tags: [string, string, string][] = [
    ['name', 'description', description],
    ['property', 'og:type', 'website'], ['property', 'og:site_name', NAME], ['property', 'og:locale', 'en_US'],
    ['property', 'og:title', title], ['property', 'og:description', description], ['property', 'og:url', SITE + path],
    ['property', 'og:image', SITE + image], ['property', 'og:image:type', 'image/png'],
    ['property', 'og:image:width', '1200'], ['property', 'og:image:height', '630'], ['property', 'og:image:alt', alt],
    ['name', 'twitter:card', 'summary_large_image'], ['name', 'twitter:title', title],
    ['name', 'twitter:description', description], ['name', 'twitter:image', SITE + image], ['name', 'twitter:image:alt', alt],
  ]
  const about = path === '/' ? {
    '@context': 'https://schema.org', '@type': 'Dataset', name: 'Texas election results, 1992 to 2026', url: SITE,
    description: 'Texas election results by county from 1992 and by precinct from 1996 to 2024, with estimates by congressional and legislative district. Unofficial; compiled from public records.',
    isAccessibleForFree: true, temporalCoverage: '1992/2026', spatialCoverage: { '@type': 'Place', name: 'Texas, United States' },
    keywords: ['Texas', 'elections', 'precinct', 'county', 'redistricting'],
    distribution: [{ '@type': 'DataDownload', encodingFormat: 'application/json', contentUrl: `${SITE}/data/manifest.json` }],
  } : null
  return [
    `<title>${escape(title)}</title>`,
    `<link rel="canonical" href="${SITE}${path}" />`,
    ...tags.map(([kind, key, value]) => `<meta ${kind}="${key}" content="${escape(value)}" />`),
    ...(about ? [`<script type="application/ld+json">${JSON.stringify(about).replace(/</g, '\\u003c')}</script>`] : []),
  ].join('\n    ')
}

export const sitemap = (): string =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${
    PAGES.map((p) => `  <url><loc>${SITE}${p.path}</loc></url>`).join('\n')}\n</urlset>\n`

/** Google's own list for Analytics. The script itself loads only after a yes (see useConsent.ts). */
const GOOGLE = {
  script: 'https://*.googletagmanager.com',
  connect: 'https://*.google-analytics.com https://*.analytics.google.com https://*.googletagmanager.com https://analytics.google.com',
  img: 'https://*.google-analytics.com https://*.googletagmanager.com',
}
/** Vite's own preview uses this too, so the browser tests run under the live site's rules. */
export const SECURITY_POLICY = [
  "default-src 'self'", `script-src 'self' ${GOOGLE.script}`, `connect-src 'self' ${GOOGLE.connect}`, `img-src 'self' data: blob: ${GOOGLE.img}`,
  "worker-src 'self' blob:",
  "style-src 'self' 'unsafe-inline'", "font-src 'self' data:", "object-src 'none'", "base-uri 'self'", "frame-ancestors 'self'",
].join('; ')
