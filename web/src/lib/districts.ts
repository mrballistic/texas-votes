import type { Look } from '@/map/morph'
import { marginStep } from './classify'
import { partyColor } from './colors'
import { formatPercent, formatPoints } from './format'
import { NO_DATA, toLook } from './looks'
import { PARTY_NAMES } from './parties'
import type {
  Chamber, ContestResult, Election, IndexOffice, Manifest, PartyCode, Plan, PlanContestMetrics,
  PlanMetricsIndex, Theme,
} from './types'

export const CHAMBERS: Record<Chamber, string> = {
  congress: 'US House', 'tx-senate': 'Texas Senate', 'tx-house': 'Texas House',
}
const OFFICES: readonly string[] = ['president', 'governor', 'us-senate'] satisfies IndexOffice[]

export interface DistrictsState {
  chamber: Chamber
  election: string
  contest: string
  /** Null when no plan of the chamber has boundaries. */
  a: string | null
  b: string | null
  /** True when the link asked for something that is not available. */
  bad: boolean
}

export const planLabel = (p: Plan): string =>
  `${p.first_year === p.last_year ? p.first_year : `${p.first_year} to ${p.last_year}`} lines (${p.id})`

/** The same plan in a menu, short enough for a phone. */
export const planChoice = (p: Plan, inUse: boolean): string =>
  planLabel(p).replace(' lines', '') + (p.has_geometry ? (inUse ? ', in use' : '') : ', no digital boundaries')

/** General elections with a statewide contest to run through the districts, newest first. */
export const districtElections = (manifest: Manifest): Election[] =>
  manifest.elections
    .filter((e) => e.type === 'general' && e.contests.some((c) => c.index))
    .toReversed()

export const plansOf = (manifest: Manifest, chamber: Chamber): Plan[] =>
  manifest.plans.filter((p) => p.chamber === chamber).toSorted((a, b) => b.first_year - a.first_year)

export function planInEffect(manifest: Manifest, chamber: Chamber, election: string): string | null {
  const drawn = plansOf(manifest, chamber).filter((p) => p.has_geometry)
  return (drawn.find((p) => p.elections.includes(election)) ?? drawn[0])?.id ?? null
}

export function openDistricts(manifest: Manifest, q: Record<string, unknown>): DistrictsState {
  let bad = false
  const known = <T extends string>(value: unknown, options: readonly T[]): T | null => {
    if (value === undefined) return null
    const found = options.find((o) => o === value)
    if (found === undefined) bad = true
    return found ?? null
  }
  const chamber = known(q.ch, Object.keys(CHAMBERS) as Chamber[]) ?? 'congress'
  const elections = districtElections(manifest)
  const fallback = elections.find((e) => e.contests.some((c) => c.id === 'president'))?.id ?? ''
  const election = known(q.e, elections.map((e) => e.id)) ?? fallback
  const contests = indexContests(elections.find((e) => e.id === election))
  const contest = known(q.c, contests) ?? (contests.includes('president') ? 'president' : (contests[0] ?? ''))
  const drawn = plansOf(manifest, chamber).filter((p) => p.has_geometry).map((p) => p.id)
  const a = known(q.a, drawn) ?? planInEffect(manifest, chamber, election)
  const b = known(q.b, drawn.filter((id) => id !== a))
  return { chamber, election, contest, a, b, bad }
}

export const indexContests = (election: Election | undefined): string[] =>
  election?.contests.filter((c) => c.index && OFFICES.includes(c.id)).map((c) => c.id) ?? []

export const toQuery = ({ chamber, election, contest, a, b }: DistrictsState): Record<string, string> => ({
  ch: chamber, e: election, c: contest, ...(a && { a }), ...(b && { b }),
})

export function districtLooks(m: PlanContestMetrics, all: readonly string[], theme: Theme): Map<string, Look> {
  const looks = new Map(all.map((id) => [id, toLook(NO_DATA[theme], 0)]))
  for (const { district, p1, p2, other, winner } of m.districts) {
    const total = p1 + p2 + other
    // Third candidates are published as one sum, so a third candidate's own margin is unknown.
    const third = winner !== m.p1 && winner !== m.p2
    const step = third ? 0 : marginStep(Math.abs(p1 - p2) / total)
    looks.set(String(district), toLook(total ? partyColor(winner, step, theme) : NO_DATA[theme], total))
  }
  return looks
}

/** Districts in a row, from the first party's safest to the second's. Anyone else's sit between them. */
export function seatOrder(m: PlanContestMetrics): string[] {
  if (!m.computable) return []
  const lean = ({ p1, p2, other, winner }: PlanContestMetrics['districts'][number]): number => {
    const margin = (p1 - p2) / Math.max(1, p1 + p2 + other)
    return winner === m.p1 ? 1 + margin : winner === m.p2 ? margin - 1 : margin / 2
  }
  return m.districts.toSorted((a, b) => lean(b) - lean(a)).map((d) => String(d.district))
}

/** District totals in the shape the tooltip and legend already read. */
export const districtResult = (m: PlanContestMetrics): ContestResult => {
  const parties = [m.p1 ?? 'OTH', m.p2 ?? 'OTH', 'OTH'] as const
  return {
    election_id: m.election_id, contest_id: m.contest_id, geography: 'county',
    candidates: parties.map((party) => ({ name: PARTY_NAMES[party], party })),
    units: m.districts.map((d) => String(d.district)),
    votes: m.districts.map((d) => [d.p1, d.p2, d.other]),
    statewide: parties.map((_, i) => m.districts.reduce((sum, d) => sum + ([d.p1, d.p2, d.other][i] ?? 0), 0)),
    sources: [], omitted_votes: null,
  }
}

export function whyNot(m: PlanContestMetrics): string | null {
  switch (m.reason) {
    case 'no_geometry': return 'This plan has no digital boundaries.'
    case 'split_counties':
      return `This election has county-level results only, and this plan splits ${m.split_counties.length} counties, so district totals cannot be computed.`
    case 'at_large': return 'This plan includes at-large seats, so district metrics do not apply.'
    case null: return null
  }
}

const people = (party: PartyCode): string =>
  party === 'REP' ? 'Republicans' : party === 'DEM' ? 'Democrats' : `${PARTY_NAMES[party]}s`

export type MetricId = 'seats' | 'votes' | 'gap' | 'median' | 'polsby' | 'reock'
export interface MetricRow {
  id: MetricId
  name: string
  a: string
  b: string | null
  /** B minus A. */
  difference: string | null
}

export function metricRows(a: PlanContestMetrics, b: PlanContestMetrics | null): MetricRow[] {
  const p1 = a.p1 ?? b?.p1 ?? 'REP'
  const p2 = a.p2 ?? b?.p2 ?? 'DEM'
  const carried = (m: PlanContestMetrics, party: PartyCode): number => m.districts.filter((d) => d.winner === party).length
  const seats = (m: PlanContestMetrics): number => carried(m, p2)
  const none = (x: number): boolean => formatPercent(Math.abs(x)) === '0.0%'
  const favors = (x: number): string => (none(x) ? 'Even' : `${formatPercent(Math.abs(x))} for ${people(x > 0 ? p1 : p2)}`)
  const moved = (x: number): string => (none(x) ? 'No change' : `${formatPoints(x)} toward ${people(x > 0 ? p1 : p2)}`)
  const score = (x: number): string => x.toFixed(3)
  const change = (x: number): string => `${x > 0 ? '+' : x < 0 ? '−' : ''}${Math.abs(x).toFixed(3)}`
  /** A seat that changes hands is one move. When plans differ in size, each party's count moves on its own. */
  const more = (): string => {
    if (!b) return 'Not available'
    const by = (party: PartyCode): number => carried(b, party) - carried(a, party)
    const say = (party: PartyCode): string[] => {
      const n = by(party)
      return n ? [`${Math.abs(n)} ${n > 0 ? 'more' : 'fewer'} ${PARTY_NAMES[party]}`] : []
    }
    const swap = by(p1) === -by(p2)
    return (swap ? say(by(p1) > 0 ? p1 : p2) : [...say(p1), ...say(p2)]).join(', ') || 'No change'
  }
  const split = (one: string, two: string): string => `${one} ${PARTY_NAMES[p1]}, ${two} ${PARTY_NAMES[p2]}`

  const row = (
    id: MetricId, name: string, get: (m: PlanContestMetrics) => number | null,
    show: (x: number, m: PlanContestMetrics) => string, compare: (x: number) => string,
  ): MetricRow => {
    const read = (m: PlanContestMetrics | null): number | null => (m?.computable || (m && (id === 'polsby' || id === 'reock')) ? get(m) : null)
    const [x, y] = [read(a), read(b)]
    return {
      id, name,
      a: x === null ? 'Not available' : show(x, a),
      b: b && (y === null ? 'Not available' : show(y, b)),
      difference: b && (x === null || y === null ? 'Not available' : compare(y - x)),
    }
  }
  const others = (m: PlanContestMetrics): string => {
    const n = m.districts.filter((d) => d.winner !== p1 && d.winner !== p2).length
    return n ? `, ${n} other` : ''
  }
  return [
    row('seats', 'Districts carried', seats, (n, m) =>
      split(String(carried(m, p1)), String(n)) + others(m), more),
    row('votes', 'Statewide vote, two parties', (m) => m.p1_vote_share, (x) =>
      split(formatPercent(x), formatPercent(1 - x)), moved),
    row('gap', 'Efficiency gap', (m) => m.efficiency_gap, favors, moved),
    row('median', 'Mean-median difference', (m) => m.mean_median, favors, moved),
    row('polsby', 'Compactness, Polsby-Popper', (m) => m.mean_polsby_popper, score, change),
    row('reock', 'Compactness, Reock', (m) => m.mean_reock, score, change),
  ]
}

export interface GapPoint {
  election: string
  date: string
  gap: number
}
export const gapSeries = (index: PlanMetricsIndex, contest: string): GapPoint[] =>
  index.rows.flatMap((r) =>
    r.contest_id === contest && r.efficiency_gap !== null
      ? [{ election: r.election_id, date: r.election_id.slice(0, 10), gap: r.efficiency_gap }]
      : [])
    .toSorted((x, y) => x.date.localeCompare(y.date))

export interface Explanation {
  name: string
  meaning: string
  formula: string
  sign: string | null
  /** Vote measures rest on estimated district totals; shapes do not. */
  estimate: boolean
}
export function explain(id: MetricId, p1: PartyCode, p2: PartyCode): Explanation {
  const [one, two] = [people(p1), people(p2)]
  const signed = `A result “for ${one}” means the lines helped ${one}; “for ${two}” means they helped ${two}.`
  const all: Record<MetricId, Omit<Explanation, 'estimate'>> = {
    seats: {
      name: 'Districts carried', sign: null,
      meaning: 'How many districts each party’s candidate would have carried if this contest had been decided district by district.',
      formula: 'Count of districts where a party’s candidate had the most votes',
    },
    votes: {
      name: 'Statewide vote, two parties', sign: 'The two shares always add up to 100%.',
      meaning: 'How the state split between the two leading parties, leaving everyone else out. Compare it with the share of districts carried.',
      formula: `votes for ${one} ÷ votes for ${one} and ${two}`,
    },
    gap: {
      name: 'Efficiency gap', sign: signed,
      meaning: 'Votes are wasted when they go to a loser, or to a winner beyond what winning took. The gap is how many more votes one party wasted than the other. Researchers often treat 7% as large.',
      formula: `(votes ${two} wasted − votes ${one} wasted) ÷ all votes for the two parties`,
    },
    median: {
      name: 'Mean-median difference', sign: signed,
      meaning: 'When one party’s voters are packed into a few districts, its share in the middle district drops below its average district.',
      formula: `share for ${one} in the median district − their average share across districts`,
    },
    polsby: {
      name: 'Compactness, Polsby-Popper', sign: 'Scores run from 0 to 1. A circle scores 1, and a district with a long, winding edge scores near 0.',
      meaning: 'How much area a district holds for the length of its edge, averaged across the plan.',
      formula: '4π × area ÷ perimeter²',
    },
    reock: {
      name: 'Compactness, Reock', sign: 'Scores run from 0 to 1. A circle scores 1, and a long, thin district scores near 0.',
      meaning: 'How much of the smallest circle around a district the district fills, averaged across the plan.',
      formula: 'district area ÷ area of the smallest circle that contains it',
    },
  }
  return { ...all[id], estimate: id !== 'polsby' && id !== 'reock' }
}
