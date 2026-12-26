import { describe, expect, it } from 'vitest'
import { cityLabels, districtLabels, unitAt } from './labels'
import type { OutlineUnit } from '@/map/outlines'

const unit = (id: string, w: number, s: number, size: number): OutlineUnit => ({
  id, name: id, center: [w + size / 2, s + size / 2], bbox: [w, s, w + size, s + size],
  rings: [[w, s, w + size, s, w + size, s + size, w, s + size, w, s]],
})

describe('labels', () => {
  it('holds smaller cities back until the map is closer', () => {
    const cities = Array.from({ length: 16 }, (_, i) => ({ name: `C${i}`, lat: 30, lon: -97 }))
    const at = cityLabels(cities).map((l) => l.from)
    expect([at[0], at[6], at[7], at[14]]).toEqual([0, 0, 5.6, 7])
  })
  it('numbers the largest districts first, so they win a collision', () => {
    expect(districtLabels([unit('7', 0, 0, 1), unit('23', 5, 5, 4)]).map((l) => l.name)).toEqual(['23', '7'])
  })
  it('finds the block under a point', () => {
    const units = [unit('a', 0, 0, 1), unit('b', 5, 5, 4)]
    expect(unitAt(units, 6, 6)).toBe('b')
    expect(unitAt(units, 3, 3)).toBeNull()
  })
})
