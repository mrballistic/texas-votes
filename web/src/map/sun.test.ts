import { describe, expect, it } from 'vitest'
import { mixSun, SUN } from './sun'

describe('the sun between dusk and day', () => {
  it('starts and ends exactly on each theme', () => {
    expect(mixSun(SUN.dusk, SUN.day, 0)).toEqual(SUN.dusk)
    expect(mixSun(SUN.dusk, SUN.day, 1)).toEqual(SUN.day)
  })
  it('moves shadows and edges together', () => {
    const half = mixSun(SUN.dusk, SUN.day, 0.5)
    expect(half.azimuth).toBeCloseTo((SUN.dusk.azimuth + SUN.day.azimuth) / 2)
    expect(half.reach).toBeCloseTo((SUN.dusk.reach + SUN.day.reach) / 2)
    expect(half.shadow[3]).toBeCloseTo((SUN.dusk.shadow[3] + SUN.day.shadow[3]) / 2)
    expect(half.edge[0]).toBeCloseTo((SUN.dusk.edge[0] + SUN.day.edge[0]) / 2)
  })
})
