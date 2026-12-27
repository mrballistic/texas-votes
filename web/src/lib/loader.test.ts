import { describe, expect, it, vi } from 'vitest'
import { createLoader, LoadError } from './loader'

const ok = (body: unknown) => Promise.resolve(new Response(JSON.stringify(body)))

describe('loader', () => {
  it('shares one request between callers and then serves from memory', async () => {
    const fetcher = vi.fn(() => ok({ a: 1 }))
    const loader = createLoader({ fetcher })
    const both = await Promise.all([loader.get('x'), loader.get('x')])
    await loader.get('x')
    expect(both).toEqual([{ a: 1 }, { a: 1 }])
    expect(fetcher).toHaveBeenCalledTimes(1)
  })
  it('evicts the least recently used file', async () => {
    const fetcher = vi.fn(() => ok({}))
    const loader = createLoader({ fetcher, max: 2 })
    await loader.get('a')
    await loader.get('b')
    await loader.get('a')
    await loader.get('c')
    fetcher.mockClear()
    await loader.get('a')
    expect(fetcher).not.toHaveBeenCalled()
    await loader.get('b')
    expect(fetcher).toHaveBeenCalledTimes(1)
  })
  it('does not remember a failure', async () => {
    const fetcher = vi
      .fn<() => Promise<Response>>()
      .mockResolvedValueOnce(new Response('', { status: 404 }))
      .mockImplementation(() => ok({ fine: true }))
    const loader = createLoader({ fetcher })
    await expect(loader.get('x')).rejects.toBeInstanceOf(LoadError)
    await expect(loader.get('x')).resolves.toEqual({ fine: true })
  })
  it('reports a page that is not JSON as a load error', async () => {
    const loader = createLoader({ fetcher: () => Promise.resolve(new Response('<!doctype html>')) })
    await expect(loader.get('x')).rejects.toBeInstanceOf(LoadError)
  })
})
