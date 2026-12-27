import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'

const GOOGLE = /google|doubleclick/
const notice = (page: Page) => page.getByRole('region', { name: 'Analytics cookies' })
async function toGoogle(page: Page): Promise<string[]> {
  const seen: string[] = []
  await page.route((url) => GOOGLE.test(url.hostname), (route) => {
    seen.push(route.request().url())
    return route.fulfill({ status: 200, contentType: 'text/javascript', body: '' })
  })
  return seen
}

test.describe('a first visit', () => {
  test.use({ storageState: { cookies: [], origins: [] } })

  test('nothing goes to Google unless the visitor accepts @phone', async ({ page }) => {
    const seen = await toGoogle(page)
    await page.goto('/')
    await expect(notice(page)).toBeVisible()
    await notice(page).getByRole('button', { name: 'Decline' }).click()
    await expect(notice(page)).toBeHidden()
    await page.reload()
    await expect(page.getByRole('heading', { name: 'Statewide' })).toBeVisible()
    await expect(notice(page)).toBeHidden()
    expect(seen).toEqual([])
  })

  test('accepting loads analytics within the security policy, and can be taken back', async ({ page }) => {
    const seen = await toGoogle(page)
    const blocked: string[] = []
    page.on('console', (m) => { if (/content security policy/i.test(m.text())) blocked.push(m.text()) })
    await page.goto('/about')
    await notice(page).getByRole('button', { name: 'Accept' }).click()
    await expect.poll(() => seen.length).toBe(1)
    expect(blocked).toEqual([])
    await page.getByRole('contentinfo').getByRole('button', { name: 'Cookie settings' }).click()
    await expect(notice(page)).toBeFocused()
    await Promise.all([page.waitForEvent('load'), notice(page).getByRole('button', { name: 'Decline' }).click()])
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    expect(seen).toHaveLength(1)
  })

  for (const [width, height] of [[1440, 900], [1180, 820], [1024, 768], [1920, 1080]] as const) {
    test(`the notice covers no control at ${width} by ${height}`, async ({ page }) => {
      await page.setViewportSize({ width, height })
      await page.goto('/')
      await expect(page.getByRole('heading', { name: 'Statewide' })).toBeVisible()
      const covered = await page.evaluate(() => {
        const card = document.querySelector('.consent')?.getBoundingClientRect()
        if (!card) return ['no card']
        return [...document.querySelectorAll('button, a, select, input, [role=slider]')].filter((e) => !e.closest('.consent')).filter((e) => {
          const b = e.getBoundingClientRect()
          return b.width > 0 && b.left < card.right && b.right > card.left && b.top < card.bottom && b.bottom > card.top
        }).map((e) => e.outerHTML.slice(0, 80))
      })
      expect(covered).toEqual([])
    })
  }

  test('on a phone, the page can scroll clear of the notice @phone', async ({ page }) => {
    await page.goto('/')
    await expect(notice(page)).toBeVisible()
    await page.evaluate(() => { scrollTo(0, document.documentElement.scrollHeight) })
    const [card, footer] = await Promise.all([notice(page).boundingBox(), page.getByRole('contentinfo').boundingBox()])
    if ((page.viewportSize()?.width ?? 0) < 960) expect((footer?.y ?? 0) + (footer?.height ?? 0)).toBeLessThanOrEqual((card?.y ?? 0) + 1)
  })

  test('the notice has no accessibility violations @phone', async ({ page }) => {
    await page.goto('/about')
    await expect(notice(page)).toBeVisible()
    expect((await new AxeBuilder({ page }).include('.consent').analyze()).violations).toEqual([])
  })
})

for (const path of ['/', '/districts', '/about']) {
  test(`the footer on ${path} has the build, the copyright and both policies @phone`, async ({ page }) => {
    await page.goto(path)
    const footer = page.getByRole('contentinfo')
    await expect(footer).toContainText(/© \d{4} Todd Greco/)
    await expect(footer).toContainText(/Version \d+\.\d+\.\d+, build \w+/)
    await expect(footer.getByRole('link', { name: 'Oregon Votes Atlas' })).toHaveAttribute('href', 'https://oregonvotes.mrballistic.com/')
    // The page can still be growing as its data arrives.
    await expect(async () => {
      await footer.scrollIntoViewIfNeeded()
      await expect(footer).toBeInViewport({ ratio: 0.9, timeout: 500 })
    }).toPass()
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
    await footer.getByRole('link', { name: 'Privacy' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Privacy' })).toBeInViewport()
    await page.getByRole('contentinfo').getByRole('link', { name: 'Terms' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Terms of use' })).toBeInViewport()
  })
}

for (const path of ['/privacy', '/terms']) {
  test(`${path} opens directly and has no accessibility violations @phone`, async ({ page }) => {
    expect((await page.goto(path))?.status()).toBe(200)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
  })
}
