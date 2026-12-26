import { describe, expect, it } from 'vitest'
import { heightExpression, METERS_PER_VOTE, zoomFactor } from './scale'

describe('block heights', () => {
  it('are full size at state zoom and shrink as you zoom in', () => {
    expect(zoomFactor(4)).toBe(1)
    expect(zoomFactor(5)).toBe(1)
    expect(zoomFactor(8)).toBeLessThan(zoomFactor(6))
    expect(zoomFactor(20)).toBe(zoomFactor(14))
  })
  it('grow on screen while you zoom, only more slowly than the map', () => {
    expect(zoomFactor(9) * 2 ** 9).toBeGreaterThan(zoomFactor(8) * 2 ** 8)
  })
  it('use the same curve in the map style', () => {
    const e = heightExpression('county') as unknown[]
    const base = (e[1] as [string, number])[1]
    expect(base ** 9).toBeCloseTo(zoomFactor(14), 8)
    expect((e[4] as unknown[])[2]).toBe(METERS_PER_VOTE.county)
  })
})
