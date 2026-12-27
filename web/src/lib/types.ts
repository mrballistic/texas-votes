/** Shapes of the files the pipeline publishes under data/. */
export type PartyCode =
  | 'DEM' | 'REP' | 'POP' | 'GBK' | 'PRO' | 'SOC' | 'PRG'
  | 'SRD' | 'AIP' | 'LIB' | 'GRN' | 'IND' | 'WRI' | 'OTH'
export type Chamber = 'congress' | 'tx-senate' | 'tx-house'
export type Geography = 'county' | 'precinct'
/** What a block on the map stands for. */
export type BlockKind = Geography | 'district'
export type ElectionType = 'general' | 'special' | 'special-runoff' | 'primary' | 'runoff'
export type IndexOffice = 'president' | 'governor' | 'us-senate'
export type Theme = 'dusk' | 'day'

export interface Source {
  id: string
  name: string
  url: string
  years: string
  terms: string
  retrieved: string
}
export interface Contest {
  id: string
  name: string
  group: string
  district: number | null
  index: boolean
  geographies: Geography[]
}
export interface Election {
  id: string
  date: string
  type: ElectionType
  primary_party: 'DEM' | 'REP' | null
  geographies: Geography[]
  vintage: string | null
  contests: Contest[]
  /** US House districts no source has results for, usually uncontested races. */
  missing_districts: number[]
}
export interface Vintage {
  id: string
  pmtiles: string
  first_election: string
  last_election: string
}
export interface Plan {
  id: string
  chamber: Chamber
  districts: number
  first_year: number
  last_year: number
  elections: string[]
  has_geometry: boolean
  pmtiles: string | null
}
export interface Manifest {
  build_date: string
  schema_version: 1
  base_vintage: string
  sources: Source[]
  elections: Election[]
  vintages: Vintage[]
  plans: Plan[]
}
export interface Candidate {
  name: string
  party: PartyCode
}
export interface ContestResult {
  election_id: string
  contest_id: string
  geography: Geography
  candidates: Candidate[]
  statewide: number[]
  units: string[]
  votes: number[][]
  sources: string[]
  /** Official votes these figures leave out; null when there is no official total. */
  omitted_votes: number | null
}
/** units[id][electionIndex] is votes per party, or null with no result. */
export interface Series {
  elections: { id: string; date: string }[]
  parties: PartyCode[]
  units: Record<string, (number[] | null)[]>
}
export type NotComputable = 'no_geometry' | 'split_counties' | 'at_large'
export interface DistrictMetrics {
  district: number
  p1: number
  p2: number
  other: number
  winner: PartyCode
  polsby_popper: number
  reock: number
}
export interface PlanContestMetrics {
  plan_id: string
  election_id: string
  contest_id: string
  computable: boolean
  reason: NotComputable | null
  split_counties: string[]
  p1: PartyCode | null
  p2: PartyCode | null
  districts: DistrictMetrics[]
  efficiency_gap: number | null
  mean_median: number | null
  p1_seat_share: number | null
  p1_vote_share: number | null
  mean_polsby_popper: number | null
  mean_reock: number | null
}
export interface PlanMetricsIndex {
  plan_id: string
  rows: {
    election_id: string
    contest_id: string
    computable: boolean
    efficiency_gap: number | null
    mean_median: number | null
  }[]
}
export interface Reconciliation {
  rows: {
    election_id: string
    contest_id: string
    candidate: string
    published: number
    comparison: number
    comparison_source: string
    abs_diff: number
    pct_diff: number
  }[]
  omitted: { election_id: string; contest_id: string; candidate: string; votes: number }[]
  unmatched: { election_id: string; contest_id: string; candidate: string; votes: number }[]
  unverified: { election_id: string; contest_id: string }[]
}
export interface Place {
  name: string
  lat: number
  lon: number
}
