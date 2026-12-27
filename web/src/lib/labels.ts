import type { OutlineUnit } from '@/map/outlines'
import type { PartyCode, Place } from './types'

export interface MapLabel extends Place {
  /** Shown from this zoom. */
  from: number
  /** Shown only while this area is large enough on screen to hold the name. */
  within?: OutlineUnit['bbox']
}

export interface Box {
  left: number
  top: number
  right: number
  bottom: number
}

export interface Sight {
  /** Unit direction along the ground from the map toward the viewer. */
  toward: readonly [number, number]
  /** How much a line of sight climbs for each unit along the ground. */
  rise: number
  /** Nothing stands taller than this. */
  highest: number
}

const STEPS = 28
/** Whether something taller stands between a point and the viewer. All lengths share one unit. */
export function behind([x, y]: readonly [number, number], z: number, { toward, rise, highest }: Sight, height: (x: number, y: number) => number): boolean {
  const far = (highest - z) / rise
  for (let i = 1; i <= STEPS; i++) {
    const along = (far * i) / STEPS
    // The small allowance keeps a point on a roof from being hidden by that same roof.
    if (height(x + toward[0] * along, y + toward[1] * along) > z + along * rise + highest * 0.01) return true
  }
  return false
}

/** Which names can show, first come first served, without covering each other or `taken`. */
export function uncrowded(names: readonly (Box | null)[], taken: readonly Box[]): boolean[] {
  const full = [...taken]
  return names.map((box) => {
    if (!box || full.some((b) => box.left < b.right && box.right > b.left && box.top < b.bottom && box.bottom > b.top)) return false
    full.push(box)
    return true
  })
}

export const cityLabels = (places: readonly Place[]): MapLabel[] =>
  places.map((p, i) => ({ ...p, from: i < 7 ? 0 : i < 14 ? 5.6 : 7 }))

const size = ({ bbox: [w, s, e, n] }: OutlineUnit): number => (e - w) * (n - s)

/** County names, once the map is close enough to hold them. */
export const countyLabels = (units: readonly OutlineUnit[]): MapLabel[] =>
  units.map(({ name, center: [lon, lat], bbox }) => ({ name: `${name} County`, lon, lat, from: 7, within: bbox }))

/** `winners` adds a party letter, so a district reads without color. */
export const districtLabels = (units: readonly OutlineUnit[], winners?: ReadonlyMap<string, PartyCode | null>): MapLabel[] =>
  units
    .toSorted((a, b) => size(b) - size(a))
    .map(({ id, center: [lon, lat], bbox }) => {
      const winner = winners?.get(id)
      return { name: winner ? `${id} ${winner[0] ?? ''}` : id, lon, lat, from: 0, within: bbox }
    })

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
