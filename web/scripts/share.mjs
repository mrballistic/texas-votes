// Draw the link-preview images and app icons from the running app. Usage: BASE=http://localhost:5199 node scripts/share.mjs
import { readFile } from 'node:fs/promises'
import { chromium } from '@playwright/test'

const base = process.env.BASE ?? 'http://localhost:5199'
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu'] })

async function card(file, path, words) {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, colorScheme: 'dark' })
  await page.addInitScript(() => localStorage.setItem('rc-analytics-consent', 'denied')) // no cookie notice
  await page.goto(base + path)
  await page.addStyleTag({ content: `
    header.bar, footer, .title, .place, .strip, .corner, .key, .ask, .under, .facts, figcaption { display: none !important; }
    .explore { grid-template-rows: minmax(0, 1fr) !important; }
    .stage { grid-area: 1 / 1 / 2 / 3 !important; }
    
    .maps { position: fixed !important; inset: 0 !important; height: 540px !important; }
    .share { position: fixed; z-index: 99; color: #fff6ee; font-family: var(--font); }
    .share b { display: block; font-weight: 760; letter-spacing: -0.03em; line-height: 0.98; }
    .share span { display: block; font-weight: 500; line-height: 1.25; }` })
  await page.evaluate(({ title, line, style }) => {
    const box = document.createElement('div')
    box.className = 'share'
    box.style.cssText = style.box
    const b = document.createElement('b')
    b.style.fontSize = style.size
    b.textContent = title
    const span = document.createElement('span')
    span.style.cssText = `font-size:30px;margin-top:${style.gap ?? 0}`
    span.textContent = line
    box.append(b, span)
    document.body.append(box)
  }, words)
  await page.waitForTimeout(5000)
  await page.screenshot({ path: `public/${file}` })
  await page.close()
}

async function icon(file, size, inset) {
  const svg = (await readFile('public/favicon.svg', 'utf8')).replace('rx="6"', 'rx="0"')
    .replace('v12a6 6 0 0 1-6 6H6a6 6 0 0 1-6-6z', 'v18H0z')
  const page = await browser.newPage({ viewport: { width: size, height: size } })
  await page.setContent(`<style>body{margin:0;background:#2b1a5c}svg{display:block;width:${size}px;height:${size}px;transform:scale(${1 - inset})}</style>${svg}`)
  await page.screenshot({ path: `public/${file}` })
  await page.close()
}

await Promise.all([
  card('share.png', '/', {
    title: 'Texas Votes Atlas', line: 'Elections since 1992, down to the precinct.',
    style: { box: 'left:812px;top:206px;width:350px', size: '78px', gap: '20px' },
  }),
  card('share-districts.png', '/districts?a=PLANC2193&b=PLANC235', {
    title: 'One election, different lines', line: 'Texas Votes Atlas',
    style: { box: 'left:0;right:0;bottom:0;padding:26px 56px 30px;display:flex;align-items:baseline;justify-content:space-between;background:#231a42', size: '50px' },
  }),
  icon('apple-touch-icon.png', 180, 0), icon('icon-192.png', 192, 0), icon('icon-512.png', 512, 0), icon('icon-maskable.png', 512, 0),
])
await browser.close()
