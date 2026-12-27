import { describe, expect, it } from 'vitest'
import { bars, csv, leading, tableRows, trend } from './rows'
import type { ContestResult, Series } from './types'

const result: ContestResult = {
  election_id: '2016-11-08_general', contest_id: 'president', geography: 'county',
  candidates: [
    { name: 'Al Big', party: 'REP' }, { name: 'Bo “Red” Lee', party: 'DEM' },
    { name: 'Cy Small', party: 'LIB' }, { name: 'Di Tiny', party: 'GRN' },
  ],
  statewide: [600, 390, 6, 4], units: ['48003', '48001'],
  votes: [[500, 90, 6, 4], [100, 300, 0, 0]], sources: ['S1'], omitted_votes: 0,
}
const names = (id: string) => (id === '48001' ? 'Anderson, TX' : '=Andrews')

describe('bars', () => {
  it('sorts by votes and folds candidates under 1% into Others', () => {
    expect(bars(result, null).map((b) => [b.name, b.votes])).toEqual([
      ['Al Big', 600], ['Bo “Red” Lee', 390], ['Others', 10],
    ])
    expect(bars(result, '48001').map((b) => b.name)).toEqual(['Bo “Red” Lee', 'Al Big'])
  })
  it('keeps a lone small candidate under their own name', () => {
    const one = { ...result, statewide: [600, 390, 6, 0] }
    expect(bars(one, null).at(-1)?.name).toBe('Cy Small')
  })
  it('is empty for a place without results', () => {
    expect(bars(result, '48999')).toEqual([])
  })
})

describe('data table', () => {
  it('lists every place by name with its leader', () => {
    const rows = tableRows(result, names)
    expect(rows.map((r) => [r.place, r.leader, r.total])).toEqual([
      ['=Andrews', 'Al Big', 600], ['Anderson, TX', 'Bo “Red” Lee', 400],
    ])
  })
  it('exports quoted CSV that a spreadsheet will not run as a formula', () => {
    const lines = csv(result, names).split('\r\n')
    expect(lines[0]).toBe('unit_id,place,Al Big (REP),Bo “Red” Lee (DEM),Cy Small (LIB),Di Tiny (GRN),total')
    expect(lines[1]).toBe('48003,\'=Andrews,500,90,6,4,600')
    expect(lines[2]).toBe('48001,"Anderson, TX",100,300,0,0,400')
  })
})

describe('trend', () => {
  const series: Series = {
    elections: [{ id: 'a', date: '1992-11-03' }, { id: 'b', date: '1996-11-05' }, { id: 'c', date: '2000-11-07' }],
    parties: ['DEM', 'REP', 'LIB'],
    units: { u: [[50, 48, 2], null, [40, 58, 2]], empty: [null, null, null] },
  }
  it('keeps parties that reached 5% and leaves gaps where there is no result', () => {
    const t = trend(series, 'u')
    expect(t?.lines.map((l) => l.party)).toEqual(['DEM', 'REP'])
    expect(t?.lines[0]?.points.map((p) => p?.share ?? null)).toEqual([0.5, null, 0.4])
    expect(t?.totals.map((p) => p.total)).toEqual([100, null, 100])
  })
  it('is null when the place has nothing', () => {
    expect(trend(series, 'empty')).toBeNull()
    expect(trend(series, 'missing')).toBeNull()
  })
})

describe('the candidates worth showing first', () => {
  const list = (...shares: number[]) => shares.map((share, index) => ({ index, name: `C${index}`, party: 'OTH' as const, votes: share * 100, share }))
  it('are the top two and anyone over 5%', () => {
    expect(leading(list(0.5, 0.3, 0.1, 0.04, 0.03, 0.03))).toHaveLength(3)
    expect(leading(list(0.96, 0.02, 0.01, 0.01))).toHaveLength(2)
  })
  it('are everyone when only one would be left out', () => {
    expect(leading(list(0.56, 0.42, 0.02))).toHaveLength(3)
  })
})
