// Measure frame rate while the map changes: node scripts/frames.mjs [base url]
import { chromium } from '@playwright/test'

const browser = await chromium.launch({ channel: 'chromium', headless: false, args: ['--window-position=2000,2000'] }).catch(() => chromium.launch({ args: ['--use-angle=metal', '--enable-gpu'] }))
const page = await browser.newPage({ viewport: { width: 1366, height: 1024 }, deviceScaleFactor: 2 })
const measure = async (name, act, ms = 1500) => {
  await page.evaluate(() => { window.times = []; const t = (n) => { window.times.push(n); window.raf = requestAnimationFrame(t) }; requestAnimationFrame(t) })
  await act()
  await page.waitForTimeout(ms)
  const gaps = await page.evaluate(() => { cancelAnimationFrame(window.raf); return window.times.slice(1).map((t, i) => t - window.times[i]) })
  gaps.sort((a, b) => a - b)
  console.log(name.padEnd(26), 'median', gaps[gaps.length >> 1].toFixed(1), 'ms  p95', gaps[Math.floor(gaps.length * 0.95)].toFixed(1), ' worst', gaps.at(-1).toFixed(0))
}
for (const [kind, path] of [['county', '/?'], ['precinct', '/?g=precinct&'], ['precinct + lines', '/?g=precinct&ch=tx-house&']]) {
  await page.goto((process.argv[2] ?? 'http://localhost:5199') + path + 'e=2016-11-08_general')
  await page.waitForTimeout(6000)
  const slider = page.locator('[role=slider]')
  await slider.focus()
  await measure(`${kind}: election`, () => page.keyboard.press('ArrowRight'))
  await measure(`${kind}: drag`, async () => {
    await page.mouse.move(500, 600); await page.mouse.down()
    for (let i = 0; i < 40; i++) { await page.mouse.move(500 + i * 3, 600); await page.waitForTimeout(12) }
    await page.mouse.up()
  }, 500)
}
await browser.close()
