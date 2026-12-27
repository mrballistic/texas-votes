import { describe, expect, it } from 'vitest'
import { candidateColor, contrast, mix, partyColor, partyInk } from './colors'
import { TIE } from './looks'
import type { PartyCode } from './types'

/** How different two colors look, in OKLab. */
function distance(a: string, b: string): number {
  const lab = (hex: string): number[] => {
    const [r = 0, g = 0, bl = 0] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * bl)
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * bl)
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * bl)
    return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
      0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s]
  }
  const [p, q] = [lab(a), lab(b)]
  return Math.hypot(...p.map((v, i) => v - (q[i] ?? 0)))
}

const PARTIES: PartyCode[] = ['DEM', 'REP', 'LIB', 'GRN', 'IND', 'WRI', 'OTH']

describe('colors', () => {
  it('mixes in equal parts', () => {
    expect(mix('#000000', '#ffffff', 0.5)).toBe('#808080')
  })
  it('gives each party five different steps in both themes', () => {
    for (const theme of ['dusk', 'day'] as const)
      for (const party of PARTIES)
        expect(new Set([0, 1, 2, 3, 4].map((s) => partyColor(party, s as 0, theme))).size).toBe(5)
  })
  it('makes the two main parties equally strong at a wide margin', () => {
    for (const [theme, ground] of [['dusk', '#231a42'], ['day', '#fdfbff']] as const) {
      const dem = contrast(partyColor('DEM', 3, theme), ground)
      const rep = contrast(partyColor('REP', 3, theme), ground)
      expect(Math.max(dem, rep) / Math.min(dem, rep)).toBeLessThan(1.6)
    }
  })
  it('keeps chart lines at 3:1 on the panel', () => {
    for (const [theme, panel] of [['dusk', '#231a42'], ['day', '#fdfbff']] as const)
      for (const party of PARTIES)
        expect(contrast(partyInk(party, theme), panel), `${party} ${theme}`).toBeGreaterThanOrEqual(3)
  })
  it('separates strong leads as clearly for one party as for the other', () => {
    for (const theme of ['dusk', 'day'] as const)
      for (const party of ['DEM', 'REP'] as const)
        for (const s of [0, 1, 2, 3] as const)
          expect(distance(partyColor(party, s, theme), partyColor(party, (s + 1) as 1, theme)), `${party} ${theme} ${s}`).toBeGreaterThan(0.06)
  })
  it('never shows an independent lead as a tie', () => {
    for (const theme of ['dusk', 'day'] as const)
      for (const s of [0, 1, 2, 3, 4] as const)
        expect(distance(partyColor('IND', s, theme), TIE[theme]), `${theme} ${s}`).toBeGreaterThan(0.04)
  })
  it('gives the eighth and later candidates one shared color', () => {
    expect(candidateColor(7, 4, 'dusk')).toBe(candidateColor(20, 4, 'dusk'))
    expect(candidateColor(6, 4, 'dusk')).not.toBe(candidateColor(7, 4, 'dusk'))
  })
})
