import { describe, expect, it } from 'vitest'
import { effectScope, ref } from 'vue'
import { useAsync } from './useAsync'

function deferred<T>() {
  let resolve!: (v: T) => void
  let reject!: (e: Error) => void
  const promise = new Promise<T>((a, b) => { resolve = a; reject = b })
  return { promise, resolve, reject }
}

const flushPromises = (): Promise<void> => new Promise((done) => { setTimeout(done) })

describe('useAsync', () => {
  it('ignores an old answer that arrives late', async () => {
    const jobs = { a: deferred<string>(), b: deferred<string>() }
    const key = ref<'a' | 'b'>('a')
    const state = effectScope().run(() => useAsync(() => jobs[key.value].promise))
    key.value = 'b'
    await flushPromises()
    jobs.b.resolve('new')
    await flushPromises()
    jobs.a.resolve('old')
    await flushPromises()
    expect(state?.value.value).toBe('new')
    expect(state?.loading.value).toBe(false)
  })
  it('keeps the last value while loading and on failure, and can retry', async () => {
    const jobs = [deferred<string>(), deferred<string>(), deferred<string>()]
    let call = 0
    const key = ref(0)
    const state = effectScope().run(() => useAsync(() => key.value < 0 ? null : (jobs[call++]?.promise ?? null)))
    jobs[0]?.resolve('one')
    await flushPromises()
    key.value = 1
    await flushPromises()
    expect([state?.value.value, state?.loading.value]).toEqual(['one', true])
    jobs[1]?.reject(new Error('offline'))
    await flushPromises()
    expect([state?.value.value, state?.failed.value]).toEqual(['one', true])
    state?.retry()
    jobs[2]?.resolve('two')
    await flushPromises()
    expect([state?.value.value, state?.failed.value]).toEqual(['two', false])
  })
  it('clears when there is nothing to load', async () => {
    const on = ref(true)
    const state = effectScope().run(() => useAsync(() => (on.value ? Promise.resolve('x') : null)))
    await flushPromises()
    on.value = false
    await flushPromises()
    expect(state?.value.value).toBeNull()
  })
})
