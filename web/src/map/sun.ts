import type { LightSpecification } from 'maplibre-gl'
import type { Theme } from '@/lib/types'

interface Sun {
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
