import { describe, expect, it } from 'vitest'
import { frame, onScreen } from './frame'

const view = { width: 1440, height: 720, padding: { top: 100, right: 400, bottom: 30, left: 60 } }
const box: [number, number][] = [[-106.6, 25.8], [-106.6, 36.5], [-93.5, 36.5], [-93.5, 25.8]]

describe('frame', () => {
  it.each([[0, 0], [48, -12], [60, 30]])('fits every point inside the padding at pitch %i, bearing %i', (pitch, bearing) => {
    const camera = frame(box, view, { pitch, bearing })
    const at = box.map((p) => onScreen(p, camera, view))
    const xs = at.map(([x]) => x)
    const ys = at.map(([, y]) => y)
    expect(Math.min(...xs)).toBeGreaterThan(59)
    expect(Math.max(...xs)).toBeLessThan(1041)
    expect(Math.min(...ys)).toBeGreaterThan(99)
    expect(Math.max(...ys)).toBeLessThan(691)
    const wide = (Math.max(...xs) - Math.min(...xs)) / 980
    const high = (Math.max(...ys) - Math.min(...ys)) / 590
    expect(Math.max(wide, high)).toBeCloseTo(1, 2)
  })
  it('still finds a camera when the padding is larger than the view', () => {
    const camera = frame(box, { ...view, width: 120, height: 80 }, { pitch: 48, bearing: -12 })
    expect([...camera.center, camera.zoom].every(Number.isFinite)).toBe(true)
  })
  it('stops at the closest zoom allowed', () => {
    expect(frame([[-97.7, 30.2], [-97.701, 30.201]], view, { pitch: 48, bearing: 0 }, 13).zoom).toBe(13)
  })
})
