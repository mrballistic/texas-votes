import { describe, expect, it } from 'vitest'
import { latitude, longitude, mercatorMeter, mercatorX, mercatorY, sharedSegments, toSegments, type OutlineUnit } from './outlines'

const unit = (id: string, west: number): OutlineUnit => ({
  id, name: id, center: [west + 0.5, 30.5], bbox: [west, 30, west + 1, 31],
  rings: [[west, 30, west + 1, 30, west + 1, 31, west, 30]],
})

describe('outlines', () => {
  it('projects like Web Mercator', () => {
    expect([mercatorX(-180), mercatorX(0), mercatorY(0)]).toEqual([0, 0.5, 0.5])
    expect(mercatorY(30)).toBeLessThan(0.5)
    expect([longitude(mercatorX(-97.5)), latitude(mercatorY(30.25))]).toEqual([expect.closeTo(-97.5, 9), expect.closeTo(30.25, 9)])
    expect(mercatorMeter(60) / mercatorMeter(0)).toBeCloseTo(2, 6)
  })
  it('keeps each unit’s edges together', () => {
    const { points, ranges, origin } = toSegments([unit('a', -100), unit('b', -99)])
    expect([...ranges]).toEqual([['a', [0, 3]], ['b', [3, 6]]])
    expect(points).toHaveLength(24)
    expect((points[0] ?? 0) + origin[0]).toBeCloseTo(mercatorX(-100), 7)
    expect(points[2]).toBeCloseTo(points[4] ?? 0, 7)
  })
  it('keeps only the lines between units, each once', () => {
    const box = (id: string, w: number): OutlineUnit => ({
      ...unit(id, w), rings: [[w, 30, w + 1, 30, w + 1, 31, w, 31, w, 30]],
    })
    const { points, origin } = sharedSegments([box('a', -100), box('b', -99)])
    expect(points).toHaveLength(4)
    expect((points[0] ?? 0) + origin[0]).toBeCloseTo(mercatorX(-99), 7)
    expect((points[2] ?? 0) + origin[0]).toBeCloseTo(mercatorX(-99), 7)
    expect(sharedSegments([box('a', -100)]).points).toHaveLength(0)
  })
  it('accepts an empty file', () => {
    expect(toSegments([]).points).toHaveLength(0)
  })
})
