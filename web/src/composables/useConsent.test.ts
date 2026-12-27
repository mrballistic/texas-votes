import { beforeEach, describe, expect, it, vi } from 'vitest'

const tags = (): string[] => [...document.querySelectorAll('script')].map((s) => s.src)
const fresh = async () => { vi.resetModules(); return import('./useConsent') }

describe('analytics consent', () => {
  beforeEach(() => {
    localStorage.clear()
    document.head.replaceChildren()
    delete window.dataLayer
  })
  it('asks on a first visit, and loads nothing meanwhile', async () => {
    const consent = await fresh()
    consent.start()
    expect(consent.asking.value).toBe(true)
    expect(tags()).toEqual([])
  })
  it('remembers a no', async () => {
    const first = await fresh()
    first.start()
    first.choose('denied')
    expect(first.asking.value).toBe(false)
    const second = await fresh()
    second.start()
    expect(second.asking.value).toBe(false)
    expect(tags()).toEqual([])
  })
  it('loads the tag once after a yes, with the advertising features off', async () => {
    const consent = await fresh()
    consent.start()
    consent.choose('granted')
    consent.choose('granted')
    expect(tags()).toEqual(['https://www.googletagmanager.com/gtag/js?id=G-CWEHQPGMV8'])
    const sent = (window.dataLayer ?? []).map((entry) => Array.from(entry as ArrayLike<unknown>))
    expect(sent.find(([kind]) => kind === 'config')).toEqual(['config', 'G-CWEHQPGMV8', { allow_google_signals: false, allow_ad_personalization_signals: false }])
  })
  it('asks again each visit when storage is blocked', async () => {
    const get = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked') })
    const consent = await fresh()
    consent.start()
    expect(consent.asking.value).toBe(true)
    get.mockRestore()
  })
})
