// Drive the map with real multi-touch input and report what the camera did.
import { chromium, devices } from '@playwright/test'

const [size = '1180x820', out = '/tmp/txv/touch'] = process.argv.slice(2)
const [width, height] = size.split('x').map(Number)
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu'] })
const { defaultBrowserType: _, ...ipad } = devices['iPad Pro 11']
const context = await browser.newContext({ ...ipad, userAgent: undefined, viewport: { width, height }, deviceScaleFactor: 2 })
const page = await context.newPage()
page.on('pageerror', (e) => { console.log('pageerror', e.message) })
await page.goto('http://localhost:5199/')
await page.waitForTimeout(4500)
const cdp = await context.newCDPSession(page)
const camera = () => page.evaluate(() => {
  const m = window.atlas.map
  const c = m.getCenter()
  return { lon: +c.lng.toFixed(2), lat: +c.lat.toFixed(2), zoom: +m.getZoom().toFixed(2), pitch: +m.getPitch().toFixed(1), bearing: +m.getBearing().toFixed(1), url: location.search, scroll: scrollY, wide: document.documentElement.scrollWidth, tip: !!document.querySelector('.tip') }
})
const box = await page.locator('.canvas').first().boundingBox()
const [cx, cy] = [width > 959 ? width * 0.36 : width / 2, box.y + box.height * 0.55]
async function gesture(name, from, to) {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: from.map(([x, y], id) => ({ x, y, id })) })
  for (let i = 1; i <= 12; i++) {
    const at = from.map(([x, y], id) => ({ id, x: x + (to[id][0] - x) * i / 12, y: y + (to[id][1] - y) * i / 12 }))
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at })
    await page.waitForTimeout(16)
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await page.waitForTimeout(900)
  console.log(name.padEnd(8), JSON.stringify(await camera()))
}
console.log('start   ', JSON.stringify(await camera()))
await page.screenshot({ path: `${out}-start.png` })
await page.touchscreen.tap(cx, cy)
await page.waitForTimeout(700)
console.log('tap     ', JSON.stringify(await camera()))
await gesture('drag', [[cx, cy]], [[cx + 120, cy - 60]])
await gesture('pinch', [[cx - 40, cy], [cx + 40, cy]], [[cx - 150, cy], [cx + 150, cy]])
await gesture('twist', [[cx - 100, cy], [cx + 100, cy]], [[cx - 60, cy - 90], [cx + 60, cy + 90]])
await gesture('tilt', [[cx - 50, cy], [cx + 50, cy]], [[cx - 50, cy - 90], [cx + 50, cy - 90]])
const slider = await page.locator('[role=slider]').boundingBox()
await gesture('timeline', [[slider.x + slider.width - 40, slider.y + 25]], [[slider.x + slider.width * 0.4, slider.y + 25]])
await page.screenshot({ path: `${out}-end.png` })
await browser.close()
