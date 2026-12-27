import { describe, expect, it } from 'vitest'
import { partyColor } from './colors'
import { colorOf, looksOf, place } from './looks'
import type { ContestResult } from './types'

const result: ContestResult = {
  election_id: '2024-11-05_general', contest_id: 'president', geography: 'county',
  candidates: [{ name: 'A', party: 'REP' }, { name: 'B', party: 'DEM' }],
  statewide: [160, 140], units: ['48001', '48003', '48005'],
  votes: [[90, 10], [50, 50], [0, 0]], sources: ['S1'], omitted_votes: 0,
}

describe('looks', () => {
  it('uses votes for height and the winner’s margin step for color', () => {
    const look = looksOf(result, 'dusk').get('48001')
    expect(look?.h).toBe(100)
    const hex = partyColor('REP', 4, 'dusk')
    expect(look?.r).toBe(Number.parseInt(hex.slice(1, 3), 16))
  })
  it('gives ties and empty places neither side’s color', () => {
    const looks = looksOf(result, 'day')
    const main = [0, 1, 2, 3, 4].flatMap((s) => [partyColor('DEM', s as 0, 'day'), partyColor('REP', s as 0, 'day')])
    for (const id of ['48003', '48005']) {
      const { r = 0, g = 0, b = 0 } = looks.get(id) ?? {}
      const hex = `#${[r, g, b].map((c) => c.toString(16).padStart(2, '0')).join('')}`
      expect(main).not.toContain(hex)
    }
    expect(looks.get('48005')?.h).toBe(0)
  })
  it('colors candidates, not parties, in a primary', () => {
    const primary = { ...result, election_id: '2024-03-05_primary-rep' }
    expect(colorOf(primary, 0, 4, 'dusk')).not.toBe(colorOf(result, 0, 4, 'dusk'))
    expect(colorOf(primary, 0, 4, 'dusk')).not.toBe(colorOf(primary, 1, 4, 'dusk'))
  })
  it('names places', () => {
    const counties = new Map([['48453', 'Travis']])
    expect(place('48453', counties)).toEqual({ name: 'Travis County', county: '48453' })
    expect(place('vtd2024pg:48453-0101', counties)).toEqual({ name: 'Precinct 0101, Travis County', county: '48453' })
  })
})
