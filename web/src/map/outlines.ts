export interface OutlineUnit {
  id: string
  name: string
  center: [number, number]
  bbox: [number, number, number, number]
  /** Closed rings of alternating longitude and latitude. */
  rings: number[][]
}
export interface OutlineFile {
  units: OutlineUnit[]
}

/** Web Mercator, 0 to 1 across the world. */
export const mercatorX = (lon: number): number => (180 + lon) / 360
export const mercatorY = (lat: number): number =>
  (180 - (180 / Math.PI) * Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360))) / 360

const EARTH = 40_075_016.68
/** Mercator height of one meter, measured the way MapLibre measures extrusions. */
export const longitude = (x: number): number => x * 360 - 180
export const latitude = (y: number): number => (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI
export const mercatorMeter = (lat: number): number =>
  1 / (EARTH * Math.cos((lat * Math.PI) / 180))

export interface Segments {
  /** x1, y1, x2, y2 for each edge, relative to `origin`. */
  points: Float32Array
  /** First and end segment for each unit. */
  ranges: Map<string, [number, number]>
  origin: [number, number]
}

/** Every edge of every unit in one buffer, so heights are the only thing that changes. */
export function toSegments(units: readonly OutlineUnit[]): Segments {
  const first = units[0]?.center ?? [0, 0]
  const origin: [number, number] = [mercatorX(first[0]), mercatorY(first[1])]
  const values: number[] = []
  const ranges = new Map<string, [number, number]>()
  for (const unit of units) {
    const start = values.length / 4
    for (const ring of unit.rings) {
      const at = (i: number): [number, number] => [
        mercatorX(ring[i] ?? 0) - origin[0],
        mercatorY(ring[i + 1] ?? 0) - origin[1],
      ]
      for (let i = 0; i + 3 < ring.length; i += 2) values.push(...at(i), ...at(i + 2))
    }
    ranges.set(unit.id, [start, values.length / 4])
  }
  return { points: new Float32Array(values), ranges, origin }
}

/** Only the edges two units share, once each. A state's own border and coast separate nothing. */
export function sharedSegments(units: readonly OutlineUnit[]): Segments {
  const seen = new Set<string>()
  const shared = new Map<string, number[]>()
  for (const { rings } of units) {
    for (const ring of rings) {
      for (let i = 0; i + 3 < ring.length; i += 2) {
        const edge = ring.slice(i, i + 4)
        const [a, b] = [edge.slice(0, 2).join(), edge.slice(2).join()]
        if (a === b) continue
        const key = a < b ? `${a} ${b}` : `${b} ${a}`
        if (seen.has(key)) shared.set(key, edge)
        seen.add(key)
      }
    }
  }
  const [first] = units
  return toSegments(first ? [{ ...first, rings: [...shared.values()] }] : [])
}
