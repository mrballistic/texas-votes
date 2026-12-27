// Screenshot the running app. Usage: node scripts/shot.mjs out.png [--theme day] [--size 1440x900]
//   [--path '/?g=precinct'] [--wait ms] [--run 'js run in the page'] [--after ms]
import { parseArgs } from 'node:util'
import { chromium } from '@playwright/test'

const { values: o, positionals: [out = 'shot.png'] } = parseArgs({
  allowPositionals: true,
  options: {
    theme: { type: 'string', default: 'dusk' }, size: { type: 'string', default: '1440x900' },
    path: { type: 'string', default: '/' }, wait: { type: 'string', default: '4000' },
    run: { type: 'string' }, after: { type: 'string', default: '1800' },
    base: { type: 'string', default: 'http://localhost:5199' }, full: { type: 'boolean', default: false },
  },
})
const [width, height] = o.size.split('x').map(Number)
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu'] })
const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 })
page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) console.log(m.type(), m.text().slice(0, 400)) })
page.on('pageerror', (e) => { console.log('pageerror', e.message.slice(0, 600)) })
await page.addInitScript((t) => { localStorage.setItem('txvotes.theme', t) }, o.theme)
await page.goto(o.base + o.path)
await page.waitForTimeout(Number(o.wait))
if (o.run) {
  console.log(JSON.stringify(await page.evaluate(o.run)))
  await page.waitForTimeout(Number(o.after))
}
await page.screenshot({ path: out, fullPage: o.full })
await browser.close()
