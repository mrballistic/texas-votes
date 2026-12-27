import type { Step } from './classify'
import type { PartyCode, Theme } from './types'

type Ramp = readonly [string, string, string, string, string]

/** What close margins fade toward, so a tight race looks undecided and not pale. */
const NEUTRAL: Record<Theme, string> = { dusk: '#3a2f5c', day: '#efe8f4' }

const MAIN: Record<Theme, Record<'DEM' | 'REP', Ramp>> = {
  dusk: {
    DEM: ['#3e4d92', '#3f69c4', '#3f86ee', '#4da2ff', '#7cc0ff'],
    REP: ['#5c2f50', '#86304e', '#b2344a', '#e0434d', '#ff5b54'],
  },
  day: {
    DEM: ['#b0bff0', '#809be8', '#5078de', '#2b57c9', '#143a9f'],
    REP: ['#f0b5b5', '#e88a8c', '#da5a61', '#c5303f', '#9c1530'],
  },
}

const NEUTRAL_PARTY = { dusk: '#b3a9cc', day: '#6a6080' }
const OTHER: Partial<Record<PartyCode, Record<Theme, string>>> = {
  LIB: { dusk: '#d9b98a', day: '#8a5f1c' },
  IND: { dusk: '#45c7c0', day: '#0b7f74' },
  GRN: { dusk: '#5fc79a', day: '#1f7a53' },
}

/** Primary and runoff candidates, by statewide votes. The eighth and later share one color. */
const CANDIDATES: Record<Theme, readonly string[]> = {
  dusk: ['#2fc4b2', '#f79a4b', '#a48bff', '#f07fc0', '#9ccc52', '#f3d36b', '#c79a7a', '#9a90b5'],
  day: ['#0b7f74', '#b8560b', '#5b3fc4', '#b8297f', '#4a7a10', '#8f6b00', '#7a4a2a', '#6a6080'],
}

const FADE = [0.4, 0.55, 0.7, 0.85, 1] as const

const channels = (hex: string): number[] =>
  [1, 3, 5].map((start) => Number.parseInt(hex.slice(start, start + 2), 16))

export function mix(from: string, to: string, share: number): string {
  const end = channels(to)
  const mixed = channels(from).map((c, i) => Math.round(c + ((end[i] ?? 0) - c) * share))
  return `#${mixed.map((c) => c.toString(16).padStart(2, '0')).join('')}`
}

const isMain = (party: PartyCode): party is 'DEM' | 'REP' => party === 'DEM' || party === 'REP'

export function partyColor(party: PartyCode, step: Step, theme: Theme): string {
  if (isMain(party)) return MAIN[theme][party][step]
  return mix(NEUTRAL[theme], OTHER[party]?.[theme] ?? NEUTRAL_PARTY[theme], FADE[step])
}

/** The party's color for bars, lines and swatches. */
export const partyInk = (party: PartyCode, theme: Theme): string =>
  partyColor(party, isMain(party) ? 3 : 4, theme)

export function candidateColor(index: number, step: Step, theme: Theme): string {
  const colors = CANDIDATES[theme]
  return mix(NEUTRAL[theme], colors[Math.min(index, colors.length - 1)] ?? '', FADE[step])
}

function luminance(hex: string): number {
  const [r = 0, g = 0, b = 0] = channels(hex)
    .map((c) => c / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** WCAG contrast ratio. */
export function contrast(a: string, b: string): number {
  const [low = 0, high = 0] = [luminance(a), luminance(b)].sort((x, y) => x - y)
  return (high + 0.05) / (low + 0.05)
}
