import type { OutlineUnit } from '@/map/outlines'
import { place } from './looks'

type Box = OutlineUnit['bbox']

/** The part of Texas a local contest covers, or null when it covers more than half the counties. */
export function reach(units: readonly string[], counties: readonly OutlineUnit[]): Box | null {
  const ids = new Set(units.map((id) => place(id, new Map()).county))
  const found = counties.filter((c) => ids.has(c.id))
  if (!found.length || found.length > counties.length / 2) return null
  return found.map((c) => c.bbox).reduce<Box>(
    ([w, s, e, n], b) => [Math.min(w, b[0]), Math.min(s, b[1]), Math.max(e, b[2]), Math.max(n, b[3])],
    [Infinity, Infinity, -Infinity, -Infinity],
  )
}
