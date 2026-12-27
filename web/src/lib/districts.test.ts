import { describe, expect, it } from 'vitest'
import { manifest } from '@/test-data'
import { districtLooks, districtResult, explain, gapSeries, metricRows, openDistricts, planChoice, planLabel, seatOrder, toQuery, whyNot } from './districts'
import { NO_DATA, toLook } from './looks'
import type { DistrictMetrics, PlanContestMetrics, PlanMetricsIndex } from './types'

const d = (district: number, p1: number, p2: number, other = 0, winner: DistrictMetrics['winner'] = p1 > p2 ? 'REP' : 'DEM') =>
  ({ district, p1, p2, other, winner, polsby_popper: 0.2, reock: 0.3 })
const metrics = (over: Partial<PlanContestMetrics> = {}): PlanContestMetrics => ({
  plan_id: 'PLANC2', election_id: '2024-11-05_general', contest_id: 'president', computable: true, reason: null,
  split_counties: [], p1: 'REP', p2: 'DEM', districts: [d(1, 60, 40), d(2, 30, 70), d(3, 55, 45)],
  efficiency_gap: 0.124, mean_median: 0.031, p1_seat_share: 2 / 3, p1_vote_share: 0.483,
  mean_polsby_popper: 0.183, mean_reock: 0.371, ...over,
})

describe('opening the Districts view', () => {
  it('starts with the plan in effect for the latest presidential election', () => {
    expect(openDistricts(manifest, {})).toEqual({
      chamber: 'congress', election: '2024-11-05_general', contest: 'president', a: 'PLANC2', b: null, bad: false,
    })
  })
  it('restores a link and writes the same link back', () => {
    const q = { ch: 'congress', e: '2020-11-03_general', c: 'us-senate', a: 'PLANC2', b: 'PLANC1' }
    const state = openDistricts(manifest, q)
    expect(state).toMatchObject({ election: '2020-11-03_general', contest: 'us-senate', a: 'PLANC2', b: 'PLANC1', bad: false })
    expect(toQuery(state)).toEqual(q)
  })
  it.each([
    ['an unknown plan', { a: 'NOPE' }], ['a plan of another chamber', { a: 'PLANS0' }],
    ['the same plan twice', { a: 'PLANC2', b: 'PLANC2' }],
    ['a primary', { e: '2020-03-03_primary-dem' }], ['a plan without boundaries', { ch: 'tx-senate', a: 'PLANS0' }],
  ])('falls back and says so for %s', (_, q) => {
    expect(openDistricts(manifest, q).bad).toBe(true)
  })
  it('takes the first contest when an election lacks the one asked for', () => {
    expect(openDistricts(manifest, { e: '2022-11-08_general' })).toMatchObject({ contest: 'governor', bad: false })
  })
})

describe('district map', () => {
  it('colors by winner and stands each district on all its votes', () => {
    const looks = districtLooks(metrics({ districts: [d(1, 60, 40, 100)] }), [], 'day')
    expect(looks.get('1')?.h).toBe(200)
  })
  it('follows the recorded winner when a third candidate won', () => {
    const third = districtLooks(metrics({ districts: [d(1, 60, 40, 100, 'IND')] }), [], 'day')
    const first = districtLooks(metrics({ districts: [d(1, 60, 40, 100)] }), [], 'day')
    expect(third.get('1')).not.toEqual(first.get('1'))
  })
  it('lies flat and neutral when the numbers cannot be computed', () => {
    const looks = districtLooks(metrics({ computable: false, districts: [] }), ['1', '2'], 'dusk')
    expect([...looks]).toEqual([['1', toLook(NO_DATA.dusk, 0)], ['2', toLook(NO_DATA.dusk, 0)]])
  })
  it('gives the tooltip party totals', () => {
    const r = districtResult(metrics({ districts: [d(7, 60, 40, 5)] }))
    expect([r.units, r.votes, r.candidates.map((c) => c.name)]).toEqual([['7'], [[60, 40, 5]], ['Republican', 'Democratic', 'Other']])
  })
})

describe('seats in a row', () => {
  it('runs from the safest seat of one party to the safest of the other', () => {
    const m = metrics({ districts: [d(1, 51, 49), d(2, 20, 80), d(3, 90, 10), d(4, 45, 55), d(5, 30, 20, 50, 'IND')] })
    expect(seatOrder(m)).toEqual(['3', '1', '5', '4', '2'])
  })
  it('has none when they cannot be computed', () => {
    expect(seatOrder(metrics({ computable: false }))).toEqual([])
  })
})

describe('explanations', () => {
  it('name the parties and never say P1 or P2', () => {
    for (const id of ['seats', 'votes', 'gap', 'median', 'polsby', 'reock'] as const)
      expect(JSON.stringify(explain(id, 'REP', 'DEM'))).not.toMatch(/P[12]\b/)
    expect(explain('gap', 'REP', 'DEM').formula).toBe('(votes Democrats wasted − votes Republicans wasted) ÷ all votes for the two parties')
  })
  it('call only vote measures estimates', () => {
    expect([explain('gap', 'REP', 'DEM').estimate, explain('reock', 'REP', 'DEM').estimate]).toEqual([true, false])
  })
})

describe('metrics', () => {
  it('names the party a score favors', () => {
    const rows = metricRows(metrics(), null)
    const row = (id: string) => rows.find((r) => r.id === id)
    expect(row('gap')?.a).toBe('12.4% for Republicans')
    expect(row('median')?.a).toBe('3.1% for Republicans')
    expect(row('seats')?.a).toBe('2 Republican, 1 Democratic')
    expect(row('votes')?.a).toBe('48.3% Republican, 51.7% Democratic')
    expect(row('polsby')?.a).toBe('0.183')
    expect(row('gap')?.difference).toBeNull()
  })
  it('subtracts plan A from plan B', () => {
    const rows = metricRows(metrics(), metrics({ efficiency_gap: -0.026, mean_reock: 0.4, districts: [d(1, 10, 90), d(2, 1, 9), d(3, 6, 4)] }))
    const row = (id: string) => rows.find((r) => r.id === id)
    expect(row('gap')?.b).toBe('2.6% for Democrats')
    expect(row('gap')?.difference).toBe('15.0 points toward Democrats')
    expect(row('seats')?.difference).toBe('1 more Democratic')
    expect(row('reock')?.difference).toBe('+0.029')
  })
  it('counts each party on its own when the plans differ in size', () => {
    const seats = (r: number, dem: number) => metrics({ districts: [
      ...Array.from({ length: r }, (_, i) => d(i, 6, 4)), ...Array.from({ length: dem }, (_, i) => d(50 + i, 4, 6))] })
    const difference = (a: PlanContestMetrics, b: PlanContestMetrics) => metricRows(a, b).find((r) => r.id === 'seats')?.difference
    expect(difference(seats(27, 11), seats(26, 10))).toBe('1 fewer Republican, 1 fewer Democratic')
    expect(difference(seats(24, 12), seats(27, 11))).toBe('3 more Republican, 1 fewer Democratic')
    expect(difference(seats(24, 12), seats(24, 14))).toBe('2 more Democratic')
    expect(difference(seats(24, 12), seats(24, 12))).toBe('No change')
  })
  it('says why a pair has no numbers', () => {
    expect(whyNot(metrics({ computable: false, reason: 'split_counties', split_counties: ['1', '2'] })))
      .toBe('This election has county-level results only, and this plan splits 2 counties, so district totals cannot be computed.')
    expect(whyNot(metrics())).toBeNull()
  })
  it('charts the gap toward one fixed party, whoever led', () => {
    const index: PlanMetricsIndex = { plan_id: 'PLANC2', rows: [
      { election_id: '2020-11-03_general', contest_id: 'president', computable: true, efficiency_gap: 0.05, mean_median: 0 },
      { election_id: '1992-11-03_general', contest_id: 'president', computable: false, efficiency_gap: null, mean_median: null },
      { election_id: '2020-11-03_general', contest_id: 'us-senate', computable: true, efficiency_gap: 0.01, mean_median: 0 },
    ] }
    expect(gapSeries(index, 'president')).toEqual([{ election: '2020-11-03_general', date: '2020-11-03', gap: 0.05 }])
  })
})

it('labels plans by their years', () => {
  const [one] = manifest.plans
  expect(one && planLabel(one)).toBe('2012 to 2020 lines (PLANC1)')
  expect(one && planChoice(one, true)).toBe('2012 to 2020 (PLANC1), in use')
  expect(one && planChoice({ ...one, has_geometry: false }, false)).toBe('2012 to 2020 (PLANC1), no digital boundaries')
})
