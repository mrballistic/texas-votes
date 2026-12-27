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
  await expect(page.getByText('No votes for this contest here.')).toHaveCount(0)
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
  if (hasTouch) await expect(page.locator('.sight > .tip')).toHaveCount(0)
})

test('a tap on a phone answers on the map itself @phone', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone')
  await page.goto('/')
  await settled(page)
  const { x, y } = await harris(page)
  await page.touchscreen.tap(x, y)
  const card = page.getByRole('button', { name: 'See all results for Harris County' })
  await expect(card).toBeInViewport()
  // The map makes room, so the card never covers the county just picked.
  await page.waitForTimeout(700)
  const place = await harris(page)
  expect(place.y).toBeLessThan((await card.boundingBox())?.y ?? 0)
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
  await expect(page.getByText('Part of that link didn’t match our data.')).toBeVisible()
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
  await expect(page.getByRole('heading', { name: 'District 10', exact: true })).toBeVisible()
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

test('each page describes itself to link previews, and a wrong address is a real 404', async ({ page }) => {
  const districts = await page.request.get('/districts?a=PLANC2193')
  expect(districts.status()).toBe(200)
  const html = await districts.text()
  expect(html).toContain('<title>Districts | Texas Votes Atlas</title>')
  expect(html).toContain('share-districts.png')
  expect(districts.headers()['content-security-policy']).toContain("default-src 'self'")
  expect((await page.request.get('/share-districts.png')).ok()).toBe(true)
  const lost = await page.goto('/no-such-page')
  expect(lost?.status()).toBe(404)
  await page.getByRole('link', { name: 'Open the Texas Votes Atlas' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toContainText('President')
})

test('nothing on the site breaks the security policy', async ({ page }) => {
  const blocked: string[] = []
  page.on('console', (m) => { if (/Content.Security.Policy/i.test(m.text())) blocked.push(m.text()) })
  await page.goto('/')
  await settled(page)
  await page.goto('/districts')
  await expect(page.getByRole('heading', { name: 'One election, different lines' })).toBeVisible()
  await page.goto('/about')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  expect(blocked).toEqual([])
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
  // Without the button, the slider once fell into a column of no width.
  const track = await page.locator('.track').boundingBox()
  expect(track?.width).toBeGreaterThan(300)
  await page.mouse.click((track?.x ?? 0) + 2, (track?.y ?? 0) + 20)
  await expect(page).toHaveURL(/e=1992/)
})

test('reduced motion changes the theme at once', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  const color = await page.evaluate(async () => {
    document.querySelector<HTMLElement>('header .theme')?.click()
    for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame)
    return getComputedStyle(document.querySelector('.panel, h1') ?? document.body).color
  })
  expect(color).toBe('rgb(34, 24, 61)')
})

test('a quick load never dims the panel, even with reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await settled(page)
  await page.route('**/data/results/**', async (route) => { await new Promise((done) => setTimeout(done, 100)); await route.continue() })
  const lowest = page.evaluate(async () => {
    let lowest = 1
    for (const end = performance.now() + 800; performance.now() < end;) {
      await new Promise(requestAnimationFrame)
      const panel = document.querySelector('.place')
      if (panel) lowest = Math.min(lowest, Number(getComputedStyle(panel).opacity))
    }
    return lowest
  })
  await page.getByRole('slider').press('Home')
  expect(await lowest).toBe(1)
})

test('text stays readable at every moment of a theme change', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Statewide' })).toBeVisible()
  await page.waitForTimeout(500)
  const lowest = await page.evaluate(async () => {
    const light = (color: string) => {
      const [r = 0, g = 0, b = 0] = (color.match(/[\d.]+/g) ?? []).map(Number).map((c) => c / 255)
        .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
      return 0.2126 * r + 0.7152 * g + 0.0722 * b
    }
    const panel = document.querySelector('.panel')
    document.querySelector<HTMLElement>('header .theme')?.click()
    let lowest = 21
    for (const end = performance.now() + 900; performance.now() < end;) {
      await new Promise(requestAnimationFrame)
      if (!panel) return 0
      const { color, backgroundColor } = getComputedStyle(panel)
      const [a, b] = [light(color), light(backgroundColor)]
      lowest = Math.min(lowest, (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05))
    }
    return lowest
  })
  expect(lowest).toBeGreaterThan(2)
})

test('Back undoes the last choice', async ({ page }) => {
  await page.goto('/')
  await settled(page)
  await page.getByLabel('Find a county or city').fill('Travis')
  await page.getByRole('option', { name: 'Travis County' }).click()
  await expect(page.getByRole('heading', { name: 'Travis County' })).toBeVisible()
  await page.getByRole('slider').press('Home')
  await expect(page).toHaveURL(/e=1992/)
  await page.goBack()
  await expect(page).toHaveURL(/\?u=48453$/)
  await page.goBack()
  await expect(page.getByRole('heading', { name: 'Statewide' })).toBeVisible()
})

test('a map that loses its graphics comes back where it was', async ({ page }) => {
  await page.goto('/')
  await settled(page)
  await atlas(page, 'a.fit([-98, 30, -97, 31])')
  await page.waitForTimeout(400)
  await page.waitForFunction(() => !(window as unknown as { atlas: Atlas }).atlas.map.isMoving())
  const before = await atlas<number>(page, 'a.map.getZoom()')
  await page.evaluate(() => {
    const w = window as unknown as { atlas?: unknown }
    delete w.atlas
    document.querySelector<HTMLCanvasElement>('.canvas canvas')?.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext()
  })
  await page.waitForFunction(() => 'atlas' in window)
  await page.waitForFunction(() => ((window as unknown as { atlas: Atlas }).atlas.look('48201')?.h ?? 0) > 0)
  // At full height at once, in the same place: no second opening.
  expect(await atlas<number>(page, 'a.ground.rise')).toBe(1)
  expect(await atlas<number>(page, 'a.map.getZoom()')).toBeCloseTo(before, 1)
})

test('names never slide under the heading', async ({ page }) => {
  await page.setViewportSize({ width: 1180, height: 820 })
  await page.goto('/')
  await settled(page)
  const hidden = await page.evaluate(() => {
    const heading = document.querySelector('.heading')?.getBoundingClientRect()
    return heading && [...document.querySelectorAll<HTMLElement>('.labels span')].filter((l) => {
      const b = l.getBoundingClientRect()
      return l.style.opacity === '1' && b.left < heading.right && b.right > heading.left && b.top < heading.bottom && b.bottom > heading.top
    }).length
  })
  expect(hidden).toBe(0)
})

for (const [width, height, touch] of [[1180, 820, true], [1440, 900, false]] as const) {
  test(`a picked county shows its whole history, years included, at ${width} by ${height}`, async ({ browser }) => {
    const page = await browser.newPage({ viewport: { width, height }, hasTouch: touch, isMobile: touch })
    await page.goto('/?u=48453')
    const chart = page.getByRole('group', { name: /Share of votes/ })
    await expect(chart).toBeVisible()
    await page.evaluate(() => document.fonts.ready)
    const bottom = async (of: ReturnType<Page['locator']>): Promise<number> => {
      const box = await of.boundingBox()
      return (box?.y ?? 0) + (box?.height ?? 0)
    }
    expect(await bottom(chart)).toBeLessThanOrEqual(await bottom(page.locator('.panel')))
    await page.close()
  })
}

test('focus returns to where it was after a dialog, and to the results after a choice', async ({ page }) => {
  await page.goto('/')
  const opener = page.getByRole('button', { name: 'Data table' })
  await opener.click()
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click()
  await expect(opener).toBeFocused()
  await opener.click()
  await page.getByRole('dialog').getByRole('button', { name: 'Harris County' }).click()
  await expect(page.getByRole('heading', { name: 'Harris County' })).toBeFocused()
  await page.getByRole('button', { name: 'Clear selection' }).click()
  await expect(page.getByRole('heading', { name: 'Statewide' })).toBeFocused()
  await page.goto('/districts')
  const about = page.getByRole('button', { name: 'About Efficiency gap' })
  await about.click()
  await page.keyboard.press('Escape')
  await expect(about).toBeFocused()
})

test('blocks left behind are not drawn, or they would flicker through nearly flat ones', async ({ page }) => {
  const opacity = () => page.evaluate(() => {
    const { map } = (window as unknown as { atlas: { map: import('maplibre-gl').Map } }).atlas
    return Object.fromEntries(map.getStyle().layers.filter((l) => l.type === 'fill-extrusion')
      .map(({ id }) => [id.startsWith('vtd') ? 'precinct' : id, map.getPaintProperty(id, 'fill-extrusion-opacity')]))
  })
  await page.goto('/?e=2020-11-03_general&c=president&g=precinct')
  await page.waitForFunction(() => 'atlas' in window)
  await expect.poll(opacity).toEqual({ precinct: 1 })
  await page.getByRole('button', { name: 'Counties' }).click()
  await expect.poll(opacity).toEqual({ precinct: 0, counties: 1 })
  await page.getByRole('button', { name: 'Precincts' }).click()
  await expect.poll(opacity).toEqual({ precinct: 1, counties: 0 })
})

test('candidate names in a primary legend sit on a surface, as they can run over the map', async ({ page }) => {
  await page.goto('/?e=2020-03-03_primary-dem&c=president')
  await expect(page.locator('.legend')).toContainText('lead')
  await expect(page.locator('.legend')).not.toHaveCSS('background-color', /(\/ 0|, 0)\)$/)
})

test('the legend explains the gray around a single district, by precinct too', async ({ page }) => {
  await page.goto('/?e=2012-11-06_general&c=us-house-10&g=precinct')
  await expect(page.locator('.legend')).toContainText('No votes for this contest')
})

test('with reduced motion, the page jumps to the results and the browser bar follows the theme @phone', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/?u=48201')
  await page.evaluate(() => {
    Element.prototype.scrollIntoView = (options) => {
      document.body.dataset.scroll = typeof options === 'object' ? options.behavior : ''
    }
  })
  await expect(page.getByRole('heading', { name: 'Harris County' })).toBeVisible()
  const card = page.locator('button.card')
  if ((page.viewportSize()?.width ?? 0) < 600) {
    await card.click()
    await expect(page.locator('body')).toHaveAttribute('data-scroll', 'auto')
  }
  const bar = page.locator('meta[name=theme-color]')
  const before = await bar.getAttribute('content')
  await page.locator('header .theme').click()
  await expect(bar).not.toHaveAttribute('content', before ?? '')
})

test('a notice keeps its words while it fades', async ({ page }) => {
  await page.goto('/?e=1850-01-01_general')
  await expect(page.locator('.v-snackbar__content')).toHaveText(/\w/)
  await page.evaluate(() => {
    const look = (): void => {
      const box = document.querySelector('.v-snackbar__content')
      if (box && !box.textContent.trim()) document.body.dataset.blank = 'yes'
      requestAnimationFrame(look)
    }
    look()
  })
  await page.getByRole('slider').press('Home')
  await expect(page.locator('.v-snackbar__content')).toBeHidden()
  await expect(page.locator('body')).not.toHaveAttribute('data-blank')
})

test('chart years answer to the space bar', async ({ page }) => {
  await page.goto('/?u=48201')
  await page.getByRole('button', { name: /^2012: .*Show this election/ }).press(' ')
  await expect(page).toHaveURL(/e=2012/)
})

test('a map whose shapes fail to load says so and can try again', async ({ page }) => {
  await page.route('**/*.pmtiles', (route) => route.abort())
  await page.goto('/')
  await expect(page.getByRole('alert')).toContainText('The map failed to load')
  await page.unroute('**/*.pmtiles')
  await page.getByRole('alert').getByRole('button', { name: 'Retry' }).click()
  await settled(page)
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('a page whose code is gone says so instead of doing nothing', async ({ page }) => {
  await page.goto('/')
  await settled(page)
  await page.route('**/assets/DistrictsView*', (route) => route.abort())
  await page.getByRole('link', { name: 'Districts' }).click()
  await expect(page.getByRole('alert')).toContainText('That page failed to load')
  await page.unroute('**/assets/DistrictsView*')
  await page.getByRole('alert').getByRole('button', { name: 'Reload' }).click()
  await expect(page.getByRole('heading', { name: 'One election, different lines' })).toBeVisible()
})

test('swiping up from the timeline keeps the election, and a tap still picks one', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Only Chromium can send raw touches')
  await page.setViewportSize({ width: 820, height: 1180 })
  await page.goto('/')
  await settled(page)
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 })
  const track = await page.locator('.track').boundingBox()
  const [x, y] = [(track?.x ?? 0) + (track?.width ?? 0) * 0.5, (track?.y ?? 0) + 20]
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', at?: number) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: at === undefined ? [] : [{ x, y: at }] })
  await touch('touchStart', y)
  for (let i = 1; i <= 10; i++) await touch('touchMove', y - i * 20)
  await touch('touchEnd')
  await page.waitForTimeout(400)
  await expect(page).not.toHaveURL(/e=/)
  await page.evaluate(() => { scrollTo(0, 0) })
  await touch('touchStart', y)
  await touch('touchEnd')
  await expect(page).toHaveURL(/e=/)
})

test('one finger scrolls past the district maps', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium' || !test.info().project.name.startsWith('desktop'), 'Only Chromium can send raw touches')
  const context = await page.context().browser()?.newContext({ hasTouch: true, isMobile: true, viewport: { width: 820, height: 1180 }, baseURL: 'http://localhost:4179' })
  if (!context) throw new Error('No browser')
  const tablet = await context.newPage()
  await tablet.goto('/districts')
  await expect(tablet.locator('.plan canvas')).toBeVisible()
  await tablet.waitForTimeout(1500)
  const box = await tablet.locator('.plan canvas').boundingBox()
  const cdp = await context.newCDPSession(tablet)
  // Raw touches, because Chromium's ready-made scroll gesture never moves its finger on Linux.
  const [x, y] = [(box?.x ?? 0) + 400, (box?.y ?? 0) + 350]
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
  for (let i = 1; i <= 12; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y - i * 20 }] })
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await expect.poll(() => tablet.evaluate(() => scrollY)).toBeGreaterThan(100)
  await context.close()
})

test('filled buttons look like buttons', async ({ page }) => {
  await page.goto('/districts')
  await page.getByRole('button', { name: 'About Efficiency gap' }).click()
  const close = page.getByRole('button', { name: 'Close' })
  await expect(close).toBeVisible()
  expect(await close.evaluate((b) => getComputedStyle(b).backgroundColor)).not.toBe('rgba(0, 0, 0, 0)')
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
  await expect(page.getByRole('dialog')).toContainText('votes Democrats wasted')
})

test('sources and checks are listed', async ({ page }) => {
  await page.goto('/about')
  await expect(page.getByRole('link', { name: /Legislative Council election returns/ })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Oddities in the data' })).toBeVisible()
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
