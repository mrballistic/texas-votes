import { describe, expect, it } from 'vitest'
import { cityLabels, behind, districtLabels, uncrowded, unitAt } from './labels'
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
  it('says who carried a district without relying on color', () => {
    expect(districtLabels([unit('7', 0, 0, 1)], new Map([['7', 'DEM']])).map((l) => l.name)).toEqual(['7 D'])
  })
  it('hides a name that would cover an earlier one or the heading', () => {
    const box = (x: number, y: number) => ({ left: x, top: y, right: x + 60, bottom: y + 20 })
    const heading = { left: 0, top: 0, right: 200, bottom: 80 }
    expect(uncrowded([box(300, 10), box(330, 20), null, box(180, 70), box(400, 100)], [heading]))
      .toEqual([true, false, false, false, true])
  })
  it('knows when a tower stands between a point and the viewer', () => {
    // A tower 10 high from y = 4 to 6, seen from below at 45 degrees.
    const height = (_: number, y: number) => (y >= 4 && y <= 6 ? 10 : 0)
    const view = { eye: [0, 1000, 1000] as const, highest: 10 }
    expect(behind([0, 0], 0, view, height)).toBe(true)
    expect(behind([0, 0], 9, view, height)).toBe(false)
    expect(behind([0, 7], 0, view, height)).toBe(false)
    expect(behind([0, 5], 10, view, height)).toBe(false)
  })
  it('looks toward where the viewer really is, so a tower off to the side hides nothing', () => {
    const height = (x: number, y: number) => (Math.abs(x) <= 1 && y >= 4 && y <= 6 ? 10 : 0)
    expect(behind([0, 0], 0, { eye: [0, 1000, 1000], highest: 10 }, height)).toBe(true)
    expect(behind([0, 0], 0, { eye: [1000, 1000, 1000], highest: 10 }, height)).toBe(false)
  })
  it('finds the block under a point', () => {
    const units = [unit('a', 0, 0, 1), unit('b', 5, 5, 4)]
    expect(unitAt(units, 6, 6)).toBe('b')
    expect(unitAt(units, 3, 3)).toBeNull()
  })
})
