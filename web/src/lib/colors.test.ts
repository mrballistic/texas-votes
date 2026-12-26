import { describe, expect, it } from 'vitest'
import { candidateColor, contrast, mix, partyColor, partyInk } from './colors'
import type { PartyCode } from './types'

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
  it('gives the eighth and later candidates one shared color', () => {
    expect(candidateColor(7, 4, 'dusk')).toBe(candidateColor(20, 4, 'dusk'))
    expect(candidateColor(6, 4, 'dusk')).not.toBe(candidateColor(7, 4, 'dusk'))
  })
})
