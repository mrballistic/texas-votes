import { describe, expect, it } from 'vitest'
import { createRecent } from './recent'

describe('recent', () => {
  it('counts only what happened inside the window', () => {
    let now = 0
    const recent = createRecent(60_000, () => now)
    for (let i = 1; i <= 5; i++) expect(recent()).toBe(i)
    now = 61_000
    expect(recent()).toBe(1)
  })
})
