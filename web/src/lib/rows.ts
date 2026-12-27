import { classifyUnit } from './classify'
import type { ContestResult, PartyCode, Series } from './types'

const SMALL = 0.01
const TREND_SHARE = 0.05
const LEADING_SHARE = 0.05

export interface Bar {
  /** Position in the result's candidate list; null for Others. */
  index: number | null
  name: string
  party: PartyCode | null
  votes: number
  share: number
}

/** Candidates in one place, or statewide when `unit` is null. */
export function bars(result: ContestResult, unit: string | null): Bar[] {
  const votes = unit === null ? result.statewide : result.votes[result.units.indexOf(unit)]
  const total = votes?.reduce((sum, v) => sum + v, 0) ?? 0
  if (!votes || !total) return []
  const all = result.candidates
    .map(({ name, party }, index): Bar => {
      const count = votes[index] ?? 0
      return { index, name, party, votes: count, share: count / total }
    })
    .filter((b) => b.votes > 0)
    .toSorted((a, b) => b.votes - a.votes)
  const small = all.filter((b) => b.share < SMALL)
  if (small.length < 2) return all
  const rest = small.reduce((sum, b) => sum + b.votes, 0)
  return [
    ...all.filter((b) => b.share >= SMALL),
    { index: null, name: 'Others', party: null, votes: rest, share: rest / total },
  ]
}

/** The bars to show before anyone asks for the rest. One more would take no more room than the button. */
export function leading(all: readonly Bar[]): readonly Bar[] {
  const top = all.filter((b, i) => i < 2 || b.share > LEADING_SHARE)
  return all.length - top.length < 2 ? all : top
}

export interface TableRow {
  id: string
  place: string
  leader: string
  margin: number
  total: number
  votes: number[]
}

export function tableRows(result: ContestResult, nameOf: (id: string) => string): TableRow[] {
  // “Precinct 1, Travis County” sorts under Travis.
  const key = (row: TableRow): string => row.place.split(', ').toReversed().join(', ')
  return result.units
    .map((id, i): TableRow => {
      const votes = result.votes[i] ?? []
      const outcome = classifyUnit(votes)
      return {
        id, place: nameOf(id), votes, total: outcome.total,
        leader: outcome.kind === 'win' ? (result.candidates[outcome.leader]?.name ?? '') : outcome.kind === 'tie' ? 'Tie' : 'No votes',
        margin: outcome.kind === 'win' ? outcome.margin : 0,
      }
    })
    .toSorted((a, b) => key(a).localeCompare(key(b), 'en', { numeric: true }))
}

function cell(value: string | number): string {
  if (typeof value === 'number') return String(value)
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe
}

export function csv(result: ContestResult, nameOf: (id: string) => string): string {
  const head = ['unit_id', 'place', ...result.candidates.map((c) => `${c.name} (${c.party})`), 'total']
  const rows = result.units.map((id, i) => {
    const votes = result.votes[i] ?? []
    return [id, nameOf(id), ...votes, votes.reduce((sum, v) => sum + v, 0)]
  })
  return [head, ...rows].map((row) => row.map(cell).join(',')).join('\r\n')
}

export interface TrendPoint {
  election: string
  date: string
  share: number
  votes: number
}
export interface Trend {
  lines: { party: PartyCode; points: (TrendPoint | null)[] }[]
  totals: { election: string; date: string; total: number | null }[]
}

export function trend(series: Series, unit: string): Trend | null {
  const rows = series.units[unit]
  if (!rows?.some((r) => r?.some((v) => v > 0))) return null
  const sums = rows.map((r) => r?.reduce((sum, v) => sum + v, 0) ?? 0)
  const lines = series.parties
    .map((party, p) => ({
      party,
      points: series.elections.map((e, i): TrendPoint | null => {
        const votes = rows[i]?.[p]
        const total = sums[i] ?? 0
        return votes === undefined || !total ? null : { election: e.id, date: e.date, votes, share: votes / total }
      }),
    }))
    .filter((l) => l.points.some((p) => p && p.share >= TREND_SHARE))
  return {
    lines,
    totals: series.elections.map((e, i) => ({ election: e.id, date: e.date, total: sums[i] || null })),
  }
}
