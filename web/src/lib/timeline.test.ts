import { describe, expect, it } from 'vitest'
import { nearest, ticks } from './timeline'
import type { Election } from './types'

const e = (date: string, type: Election['type'] = 'general'): Election =>
  ({ id: `${date}_${type}`, date, type }) as Election

describe('timeline', () => {
  const list = [e('1992-11-03'), e('1993-05-01', 'special'), e('1994-11-08'), e('2024-11-05')]
  it('spaces elections by real time', () => {
    const [a, , c, d] = ticks(list)
    expect([a?.at, d?.at]).toEqual([0, 1])
    expect(c?.at).toBeCloseTo(2 / 32, 2)
  })
  it('labels years of regular elections only', () => {
    expect(ticks(list).map((t) => t.year)).toEqual(['1992', null, '1994', '2024'])
  })
  it('centers a single election', () => {
    expect(ticks([e('2020-03-03')])[0]?.at).toBe(0.5)
  })
  it('snaps to the closest election', () => {
    expect(nearest(ticks(list), 0.9)?.id).toBe('2024-11-05_general')
    expect(nearest(ticks(list), 0.017)?.id).toBe('1993-05-01_special')
    expect(nearest([], 0.5)).toBeUndefined()
  })
})
