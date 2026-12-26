import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'

const HARRIS = { id: '48201', lon: -95.4, lat: 29.86 }

interface Atlas {
  map: { getZoom: () => number; getCenter: () => { lng: number }; isMoving: () => boolean; areTilesLoaded: () => boolean }
  ground: { project: (lon: number, lat: number, votes: number, kind: string) => { x: number; y: number } }
  look: (id: string) => { h: number } | undefined
}
const atlas = <T>(page: Page, read: string): Promise<T> => page.evaluate(`(() => { const a = window.atlas; return ${read} })()`)

async function settled(page: Page): Promise<void> {
  await page.waitForFunction((id) => {
    const a = (window as unknown as { atlas?: Atlas }).atlas
    return !!a && !a.map.isMoving() && a.map.areTilesLoaded() && (a.look(id)?.h ?? 0) > 0
  }, HARRIS.id)
}
async function harris(page: Page): Promise<{ x: number; y: number }> {
  const at = await atlas<{ x: number; y: number }>(page,
    `a.ground.project(${HARRIS.lon}, ${HARRIS.lat}, a.look('${HARRIS.id}').h, 'county')`)
  const box = await page.locator('.canvas').boundingBox()
  return { x: at.x + (box?.x ?? 0), y: at.y + (box?.y ?? 0) }
}

test.beforeEach(({ page }) => {
  page.on('pageerror', (error) => { throw error })
})

test('opens on the latest presidential election @phone', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toContainText('President')
  await expect(page.getByRole('heading', { name: 'Statewide' })).toBeVisible()
  await expect(page).toHaveTitle('President, 2020 | Texas Votes Atlas')
  await settled(page)
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
})

test('choosing a county on the map shows its results and history @phone', async ({ page, hasTouch }) => {
  await page.goto('/')
  await settled(page)
  const { x, y } = await harris(page)
  if (hasTouch) await page.touchscreen.tap(x, y)
  else await page.mouse.click(x, y)
  await expect(page.getByRole('heading', { name: 'Harris County' })).toBeVisible()
  await expect(page).toHaveURL(/u=48201/)
  await expect(page.getByRole('group', { name: /Share of votes/ })).toBeVisible()
  // A tap must not leave a tooltip behind.
  if (hasTouch) await expect(page.locator('.tip')).toHaveCount(0)
})

test('pinching zooms and dragging pans', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Only Chromium can send several touches at once')
  await page.goto('/')
  await settled(page)
  const before = await atlas<number>(page, 'a.map.getZoom()')
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 2 })
  const fingers = async (from: number[], to: number[]): Promise<void> => {
    const points = (xs: number[]) => xs.map((x, id) => ({ x, y: 480, id }))
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points(from) })
    for (let i = 1; i <= 10; i++) {
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchMove', touchPoints: points(from.map((x, f) => x + (((to[f] ?? x) - x) * i) / 10)),
      })
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  }
  await fingers([560, 640], [440, 760])
  await expect.poll(() => atlas<number>(page, 'a.map.getZoom()')).toBeGreaterThan(before + 0.8)
  await expect.poll(() => atlas<boolean>(page, 'a.map.isMoving()')).toBe(false)
  const middle = await atlas<number>(page, 'a.map.getCenter().lng')
  await fingers([500], [700])
  await expect.poll(() => atlas<number>(page, 'a.map.getCenter().lng')).toBeLessThan(middle)
})

test('the timeline moves with the keyboard and keeps the contest', async ({ page }) => {
  await page.goto('/?u=48201')
  const slider = page.getByRole('slider', { name: 'Election date' })
  await slider.focus()
  await page.keyboard.press('Home')
  await expect(slider).toHaveAttribute('aria-valuetext', 'November 3, 1992, general election')
  await expect(page).toHaveURL(/e=1992-11-03_general/)
  await expect(page.getByRole('button', { name: 'Precincts' })).toBeDisabled()
  await page.keyboard.press('ArrowRight')
  await expect(slider).toHaveAttribute('aria-valuetext', /1996/)
  await expect(page.getByRole('heading', { level: 1 })).toContainText('President')
  await expect(page.getByRole('heading', { name: 'Harris County' })).toBeVisible()
})

test('a link that names missing data falls back and says so', async ({ page }) => {
  await page.goto('/?e=1850-01-01_general')
  await expect(page.getByText('That link pointed to data that is not available.')).toBeVisible()
  await expect(page.getByRole('heading', { level: 1 })).toContainText('President')
})

test('the data table sorts places and downloads CSV', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Data table' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('button', { name: 'Harris County' })).toBeVisible()
  const download = page.waitForEvent('download')
  await dialog.getByRole('button', { name: 'Download CSV' }).click()
  expect((await download).suggestedFilename()).toBe('2020-11-03_general_president_county.csv')
  await dialog.getByRole('button', { name: 'Harris County' }).click()
  await expect(page.getByRole('heading', { name: 'Harris County' })).toBeVisible()
})

test('places outside a contest are gray, not the last winner', async ({ page }) => {
  await page.route('**/us-house-10/county.json', async (route) => {
    const result = await (await route.fetch()).json() as { units: string[]; votes: number[][] }
    const at = result.units.indexOf(HARRIS.id)
    result.units.splice(at, 1)
    result.votes.splice(at, 1)
    await route.fulfill({ json: result })
  })
  await page.goto('/?e=2012-11-06_general')
  await settled(page)
  const harrisColor = () => atlas<string>(page, `(() => {
    const own = a.map.getFeatureState({ source: 'counties', sourceLayer: 'counties', id: '${HARRIS.id}' })
    return 'h' in own ? 'its own' : JSON.stringify(a.map.getPaintProperty('counties', 'fill-extrusion-color'))
  })()`)
  expect(await harrisColor()).toBe('its own')
  await page.getByRole('button', { name: 'President', exact: true }).click()
  await page.getByText(/District 10/).last().click()
  await expect(page.getByRole('heading', { level: 1 })).toContainText('District 10')
  await expect.poll(harrisColor).toContain('#4b4460')
  await expect(page.getByRole('heading', { name: 'Whole district' })).toBeVisible()
})

test('a result that fails to load never leaves old numbers under a new heading', async ({ page }) => {
  await page.goto('/')
  await settled(page)
  await page.route('**/2012-11-06_general/president/county.json', (route) => route.abort())
  await page.goto('/?e=2020-11-03_general')
  await settled(page)
  await page.getByRole('slider').press('ArrowLeft')
  await expect(page.getByRole('alert')).toContainText('failed to load')
  await expect(page.getByRole('heading', { name: 'Statewide' })).toHaveCount(0)
  await page.unroute('**/2012-11-06_general/president/county.json')
  await page.getByRole('button', { name: 'Retry' }).click()
  await expect(page.getByRole('heading', { name: 'Statewide' })).toBeVisible()
  await expect(page.getByText(/November 6, 2012/)).toBeVisible()
})

test('each view is as you left it when you come back', async ({ page }) => {
  await page.goto('/?u=48201')
  await expect(page.getByRole('heading', { name: 'Harris County' })).toBeVisible()
  await page.getByRole('link', { name: 'Districts' }).click()
  await expect(page.getByRole('heading', { name: 'One election, different lines' })).toBeVisible()
  await page.getByRole('link', { name: 'Explore' }).click()
  await expect(page.getByRole('heading', { name: 'Harris County' })).toBeVisible()
})

test('text changes color along with the sky, never ahead of it', async ({ page }) => {
  await page.goto('/')
  const button = page.getByRole('button', { name: 'Switch to day' })
  await expect(button).toBeVisible()
  const { early, late } = await button.evaluate(async (b: HTMLElement) => {
    const link = document.querySelector('header nav a') ?? document.body
    const color = () => getComputedStyle(link).color
    b.click()
    await new Promise((done) => setTimeout(done, 60))
    const early = color()
    await new Promise((done) => setTimeout(done, 1300))
    return { early, late: color() }
  })
  expect(late).toBe('rgb(27, 18, 56)')
  expect(early).not.toBe(late)
})

test('the theme choice survives a reload', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Switch to day' }).click()
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'day')
})

test('without WebGL the results are still readable', async ({ page }) => {
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null
  })
  await page.goto('/')
  await expect(page.getByText('This browser could not draw the 3D map.')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Statewide' })).toBeVisible()
})

test('reduced motion removes autoplay', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await settled(page)
  await expect(page.getByRole('button', { name: 'Play through elections' })).toHaveCount(0)
})

test('a failed contest file offers a retry', async ({ page }) => {
  let broken = true
  await page.route('**/data/results/**', (route) => (broken ? route.fulfill({ status: 500 }) : route.continue()))
  await page.goto('/')
  await expect(page.getByText('Results for this contest failed to load.')).toBeVisible()
  broken = false
  await page.getByRole('button', { name: 'Retry' }).click()
  await expect(page.getByRole('heading', { name: 'Statewide' })).toBeVisible()
})

test('two plans compare side by side', async ({ page }) => {
  await page.goto('/districts')
  await expect(page.getByRole('heading', { name: 'How the plan scores' })).toBeVisible()
  const plan = page.getByLabel('Plan B')
  const other = await plan.locator('option:not([disabled])').nth(1).getAttribute('value')
  await plan.selectOption(other)
  await expect(page.getByRole('columnheader', { name: 'Difference (B minus A)' })).toBeVisible()
  await expect(page.locator('.plan canvas')).toHaveCount(2)
  await page.getByRole('button', { name: 'About Efficiency gap' }).click()
  await expect(page.getByRole('dialog')).toContainText('votes P2 wasted')
})

test('sources and checks are listed', async ({ page }) => {
  await page.goto('/about')
  await expect(page.getByRole('link', { name: /Legislative Council election returns/ })).toBeVisible()
})

for (const path of ['/?u=48201', '/districts', '/about'])
  for (const theme of ['dusk', 'day'])
    test(`${path} has no accessibility violations at ${theme} @phone`, async ({ page }) => {
      await page.addInitScript((t) => { localStorage.setItem('txvotes.theme', t) }, theme)
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.goto(path)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      await page.waitForTimeout(1200)
      const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag22aa']).analyze()
      expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => `${n.target.join(' ')} ${n.failureSummary?.slice(0, 160) ?? ''}`).slice(0, 4).join(' | ')}`)).toEqual([])
    })

test('district fields and scores fit the screen, and chart labels are readable @phone', async ({ page }) => {
  await page.goto('/districts')
  await expect(page.getByRole('heading', { name: /plan/ }).first()).toBeVisible()
  await page.getByLabel('Plan B').selectOption(await page.locator('label:has-text("Plan B") option:enabled').nth(1).getAttribute('value'))
  await expect(page.getByLabel('Efficiency gap by election')).toBeVisible()
  const measure = () => page.evaluate(() => {
    const right = (e: Element | null) => e?.getBoundingClientRect().right ?? NaN
    const outside = [...document.querySelectorAll('.fields label span')]
      .filter((span) => !(right(span.querySelector('.v-icon')) <= right(span.querySelector('select')))).length
    const scroll = document.querySelector('.facts .scroll')
    const label = document.querySelector<SVGTextElement>('.facts svg[role=group] text')
    return {
      outside,
      spill: scroll ? scroll.scrollWidth - scroll.clientWidth : NaN,
      size: label ? parseFloat(getComputedStyle(label).fontSize) * (label.getScreenCTM()?.a ?? 0) : 0,
    }
  })
  await expect.poll(async () => (await measure()).size).toBeGreaterThanOrEqual(12)
  const found = await measure()
  expect(found.outside).toBe(0)
  expect(found.spill).toBeLessThanOrEqual(1)
})
