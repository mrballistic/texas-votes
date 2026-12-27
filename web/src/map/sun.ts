import type { LightSpecification } from 'maplibre-gl'
import type { Theme } from '@/lib/types'

export interface Sun {
  /** Where the light comes from, in degrees clockwise from north. */
  azimuth: number
  /** Shadow length for each unit of height. */
  reach: number
  light: LightSpecification
  shadow: [number, number, number, number]
  edge: [number, number, number, number]
  outline: [number, number, number, number]
  /** District lines. */
  line: [number, number, number, number]
}

/** One sun per theme. Light, shadow direction and edge color always change together. */
export const SUN: Record<Theme, Sun> = {
  dusk: {
    azimuth: 325,
    reach: 0.85,
    light: { anchor: 'map', color: '#ffffff', intensity: 0.34, position: [1.4, 325, 55] },
    shadow: [0.03, 0.01, 0.08, 0.5],
    edge: [0.09, 0.05, 0.19, 0.75],
    outline: [1, 0.95, 0.84, 1],
    line: [1, 0.95, 0.84, 0.95],
  },
  day: {
    azimuth: 290,
    reach: 0.5,
    light: { anchor: 'map', color: '#ffffff', intensity: 0.26, position: [1.4, 290, 35] },
    shadow: [0.3, 0.22, 0.42, 0.3],
    edge: [1, 0.98, 0.96, 0.7],
    outline: [0.08, 0.05, 0.17, 1],
    line: [0.08, 0.05, 0.17, 0.9],
  },
}

/** The sun `t` of the way from one hour to another. MapLibre fades its own light, so that part simply switches. */
export function mixSun(from: Sun, to: Sun, t: number): Sun {
  if (t <= 0) return from
  if (t >= 1) return to
  const mix = (a: number, b: number): number => a + (b - a) * t
  const color = (key: 'shadow' | 'edge' | 'outline' | 'line'): Sun['shadow'] => {
    const [a, b] = [from[key], to[key]]
    return [mix(a[0], b[0]), mix(a[1], b[1]), mix(a[2], b[2]), mix(a[3], b[3])]
  }
  return {
    azimuth: mix(from.azimuth, to.azimuth), reach: mix(from.reach, to.reach), light: to.light,
    shadow: color('shadow'), edge: color('edge'), outline: color('outline'), line: color('line'),
  }
}
