// Every screen, state and motion a design review needs. Usage: node scripts/captures.mjs <folder> [stills|motion|touch]
import { chromium } from '@playwright/test'

const [dir, only] = process.argv.slice(2)
const base = process.env.BASE ?? 'http://localhost:5199'
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu'] })
const open = async (theme, size, options = {}) => {
  const [width, height] = size.split('x').map(Number)
  const context = await browser.newContext({ viewport: { width, height }, ...options })
  await context.addInitScript((t) => { if (!localStorage.getItem('txvotes.theme')) localStorage.setItem('txvotes.theme', t) }, theme)
  const page = await context.newPage()
  page.on('pageerror', (e) => { console.log('pageerror', e.message) })
  return page
}
const done = (page) => page.context().close()
const go = async (page, path, wait = 4500) => { await page.goto(base + path); await page.waitForTimeout(wait) }

async function stills(theme, size) {
  const shot = (page, name, full) => page.screenshot({ path: `${dir}/${name}-${size}-${theme}.png`, fullPage: !!full })
  const page = await open(theme, size)
  await go(page, '/'); await shot(page, 'explore')
  await go(page, '/?u=48453'); await shot(page, 'explore-travis')
  await page.locator('.panel').evaluate((p) => { p.scrollTop = p.scrollHeight; p.lastElementChild.scrollIntoView({ block: 'end' }) })
  await page.waitForTimeout(300); await shot(page, 'explore-travis-end')
  if (size === '1180x820') {
    await go(page, '/?ch=congress'); await shot(page, 'explore-congress')
    await go(page, '/?g=precinct', 5500); await shot(page, 'explore-precinct')
    await page.evaluate(() => { window.atlas.fit([-98, 30.1, -97.5, 30.5]) }); await page.waitForTimeout(5000); await shot(page, 'explore-austin')
  }
  await go(page, '/districts?a=PLANC2193&b=PLANC235'); await shot(page, 'districts-compare')
  await page.locator('.facts').scrollIntoViewIfNeeded(); await page.evaluate(() => { document.querySelector('.facts').scrollIntoView() }); await page.waitForTimeout(400); await shot(page, 'districts-scores')
  await go(page, '/districts'); await shot(page, 'districts')
  await go(page, '/about', 900); await shot(page, 'about', true)
  await done(page)
}
async function frames(page, name, act, times) {
  const cdp = await page.context().newCDPSession(page)
  const got = []
  cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => { got.push([metadata.timestamp * 1000, data]); void cdp.send('Page.screencastFrameAck', { sessionId }) })
  await cdp.send('Page.startScreencast', { format: 'png', everyNthFrame: 1 })
  await page.waitForTimeout(150)
  const t0 = await page.evaluate(() => Date.now())
  await act()
  await page.waitForTimeout(times.at(-1) + 300)
  await cdp.send('Page.stopScreencast')
  const { writeFile } = await import('node:fs/promises')
  for (const t of times) {
    const best = got.toSorted((a, b) => Math.abs(a[0] - t0 - t) - Math.abs(b[0] - t0 - t))[0]
    if (best) await writeFile(`${dir}/motion-${name}-${String(t).padStart(4, '0')}ms.png`, Buffer.from(best[1], 'base64'))
  }
}
const STEPS = [0, 225, 450, 675, 900, 1600]
async function motion(reduced) {
  const page = await open('dusk', '1180x820', reduced ? { reducedMotion: 'reduce' } : {})
  const times = reduced ? [0, 150] : STEPS
  const tag = reduced ? 'reduced-' : ''
  await go(page, '/?e=2020-11-03_general')
  await page.getByRole('slider').focus()
  await frames(page, `${tag}election`, async () => { await page.keyboard.press('End') }, times)
  await frames(page, `${tag}to-day`, () => page.getByRole('button', { name: 'Switch to day' }).click(), times)
  await frames(page, `${tag}to-dusk`, () => page.getByRole('button', { name: 'Switch to dusk' }).click(), times)
  await frames(page, `${tag}to-flat`, () => page.getByRole('button', { name: 'Flat' }).click(), times)
  await frames(page, `${tag}to-3d`, () => page.getByRole('button', { name: '3D' }).click(), times)
  if (!reduced) await frames(page, 'opening', () => page.reload(), [300, 600, 900, 1200, 1500, 2400])
  await done(page)
}
async function touch() {
  const page = await open('dusk', '1180x820', { hasTouch: true })
  await go(page, '/')
  const cdp = await page.context().newCDPSession(page)
  const shot = (name) => page.screenshot({ path: `${dir}/touch-${name}.png` })
  const move = async (from, to) => {
    const at = (k) => from.map(([x, y], id) => ({ id, x: x + (to[id][0] - x) * k, y: y + (to[id][1] - y) * k }))
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(0) })
    for (let i = 1; i <= 12; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(i / 12) }); await page.waitForTimeout(16) }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await page.waitForTimeout(1500)
  }
  await shot('0-start')
  await page.touchscreen.tap(430, 420); await page.waitForTimeout(900); await shot('1-tap')
  await move([[430, 420]], [[540, 380]]); await shot('2-drag')
  await move([[390, 420], [470, 420]], [[290, 420], [570, 420]]); await shot('3-pinch')
  const s = await page.getByRole('slider').boundingBox()
  await move([[s.x + s.width - 40, s.y + 25]], [[s.x + s.width * 0.5, s.y + 25]]); await shot('4-timeline')
  await page.evaluate(() => { document.querySelector('.canvas canvas').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext() })
  await page.waitForTimeout(60); await shot('5-context-lost'); await page.waitForTimeout(4000); await shot('6-context-recovered')
  await done(page)
}
const SIZES = ['1440x900', '1180x820', '820x1180', '390x844']
if (!only || only === 'stills') for (const size of SIZES) await Promise.all(['dusk', 'day'].map((t) => stills(t, size)))
if (!only || only === 'motion') { await motion(false); await motion(true) }
if (!only || only === 'touch') await touch()
await browser.close()
