import type { OutlineUnit } from '@/map/outlines'
import type { Place } from './types'

export interface MapLabel extends Place {
  /** Shown from this zoom. */
  from: number
}

export const cityLabels = (places: readonly Place[]): MapLabel[] =>
  places.map((p, i) => ({ ...p, from: i < 7 ? 0 : i < 14 ? 5.6 : 7 }))

const size = ({ bbox: [w, s, e, n] }: OutlineUnit): number => (e - w) * (n - s)

export const districtLabels = (units: readonly OutlineUnit[]): MapLabel[] =>
  units
    .toSorted((a, b) => size(b) - size(a))
    .map(({ id, center: [lon, lat] }) => ({ name: id, lon, lat, from: 0 }))

function inside(ring: readonly number[], x: number, y: number): boolean {
  let hit = false
  for (let i = 0; i + 3 < ring.length; i += 2) {
    const [x1 = 0, y1 = 0, x2 = 0, y2 = 0] = ring.slice(i, i + 4)
    if (y1 > y !== y2 > y && x < ((x2 - x1) * (y - y1)) / (y2 - y1) + x1) hit = !hit
  }
  return hit
}

/** The unit that contains a point, or null. */
export const unitAt = (units: readonly OutlineUnit[], lon: number, lat: number): string | null =>
  units.find(({ bbox: [w, s, e, n], rings }) =>
    lon >= w && lon <= e && lat >= s && lat <= n && rings.some((r) => inside(r, lon, lat)))?.id ?? null
