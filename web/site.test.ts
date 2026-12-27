import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { headOf, PAGES, SECURITY_POLICY, SITE, sitemap } from './site'

const size = (file: string): [number, number] => {
  const png = readFileSync(`public${file}`)
  return [png.readUInt32BE(16), png.readUInt32BE(20)]
}

describe('what other sites see', () => {
  it.each(PAGES.map((p) => [p.path, p] as const))('%s has its own card, at the size it claims', (path, page) => {
    const head = headOf(page)
    expect(head).toContain(`<link rel="canonical" href="${SITE}${path}" />`)
    expect(head).toContain(`property="og:image" content="${SITE}${page.image}"`)
    expect(size(page.image)).toEqual([1200, 630])
    expect(page.description.length).toBeLessThanOrEqual(160)
  })
  it('lists every page once', () => {
    expect(sitemap().match(/<loc>/g)).toHaveLength(PAGES.length)
    expect(new Set(PAGES.map((p) => p.title)).size).toBe(PAGES.length)
  })
  it('has the icons the manifest names', () => {
    const { icons } = JSON.parse(readFileSync('public/site.webmanifest', 'utf8')) as { icons: { src: string; sizes: string }[] }
    for (const { src, sizes } of icons) expect(size(src).join('x')).toBe(sizes)
  })
  it('uses the same security policy as the server', () => {
    expect(readFileSync('../deploy/texasvotes.conf', 'utf8')).toContain(`Content-Security-Policy "${SECURITY_POLICY}"`)
  })
})
