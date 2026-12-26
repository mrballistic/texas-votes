import { defineStore } from 'pinia'
import { computed, ref, shallowRef } from 'vue'
import type { Chamber, Contest, Election, Geography, Manifest, Plan } from '@/lib/types'

export const BAD_LINK = 'That link pointed to data that is not available. Showing the default view.'
export const COUNTY_ONLY = 'County-level data only before 1996.'
export const LINES_CHANGED = 'Precinct lines changed, so your precinct is no longer selected.'
export const PLAY_INTERVAL = 1500

export type Timeline = 'general' | 'primary' | 'runoff'
export type PrimaryParty = 'DEM' | 'REP'
export type Overlay = Chamber | 'none'

const CHAMBERS: readonly string[] = ['none', 'congress', 'tx-senate', 'tx-house']

/** Texas has 254 counties, numbered with the odd numbers from 48001 to 48507. */
const isCounty = (id: string): boolean => /^48\d{3}$/.test(id) && Number(id) % 2 === 1 && Number(id) <= 48507

const timelineOf = (e: Election): Timeline =>
  e.type === 'primary' || e.type === 'runoff' ? e.type : 'general'

function required<T>(value: T | undefined, what: string): T {
  if (value === undefined) throw new Error(`The data has no ${what}`)
  return value
}

export const useView = defineStore('view', () => {
  const manifest = shallowRef<Manifest | null>(null)
  const electionId = ref('')
  const contestId = ref('')
  const geography = ref<Geography>('county')
  const unit = ref<string | null>(null)
  const chamber = ref<Overlay>('none')
  const playing = ref(false)
  const notice = ref<string | null>(null)
  /** The contest the visitor chose, kept while passing elections that lack it. */
  let chosen = 'president'
  let timer: ReturnType<typeof setInterval> | undefined

  const elections = computed(() => manifest.value?.elections ?? [])
  const election = computed<Election>(() =>
    required(elections.value.find((e) => e.id === electionId.value), 'elections'),
  )
  const contest = computed<Contest>(() =>
    required(election.value.contests.find((c) => c.id === contestId.value), 'contests'),
  )
  const timeline = computed(() => sameTimeline(election.value))
  const plan = computed<Plan | null>(
    () =>
      manifest.value?.plans.find(
        (p) => p.chamber === chamber.value && p.elections.includes(electionId.value),
      ) ?? null,
  )
  const fallback = computed(() =>
    required(
      elections.value.findLast(
        (e) => e.type === 'general' && e.contests.some((c) => c.id === 'president'),
      ),
      'presidential election',
    ),
  )
  const query = computed(() => {
    const q: Record<string, string> = {}
    if (electionId.value !== fallback.value.id) q.e = electionId.value
    if (contestId.value !== 'president') q.c = contestId.value
    if (geography.value !== 'county') q.g = geography.value
    if (unit.value) q.u = unit.value
    if (chamber.value !== 'none') q.ch = chamber.value
    return q
  })

  const sameTimeline = (like: Election): Election[] =>
    elections.value.filter(
      (e) => timelineOf(e) === timelineOf(like) && e.primary_party === like.primary_party,
    )

  const matches = (kind: Timeline, party: PrimaryParty) => (e: Election) =>
    timelineOf(e) === kind && (kind === 'general' || e.primary_party === party)

  const fits = (id: string): boolean =>
    geography.value === 'county'
      ? isCounty(id)
      : election.value.vintage !== null && id.startsWith(`${election.value.vintage}:`)

  /** Move to an election, keeping as much of the view as it supports. */
  function show(id: string, wanted = chosen): void {
    chosen = wanted
    electionId.value = id
    const { contests } = election.value
    contestId.value = (contests.find((c) => c.id === wanted) ?? contests[0])?.id ?? ''
    if (!contest.value.geographies.includes(geography.value)) {
      if (!election.value.vintage) notice.value = COUNTY_ONLY
      geography.value = 'county'
      unit.value = null
    }
    if (unit.value && !fits(unit.value)) {
      unit.value = null
      notice.value = LINES_CHANGED
    }
  }

  function open(data: Manifest, q: Record<string, unknown>): void {
    pause()
    manifest.value = data
    notice.value = null
    geography.value = 'county'
    unit.value = null
    let bad = false
    const known = (value: unknown, options: readonly string[]): string | null => {
      if (value === undefined) return null
      if (typeof value === 'string' && options.includes(value)) return value
      bad = true
      return null
    }
    const id = known(q.e, data.elections.map((e) => e.id)) ?? fallback.value.id
    show(id, 'president')
    const wanted = known(q.c, election.value.contests.map((c) => c.id))
    if (wanted) contestId.value = chosen = wanted
    chamber.value = (known(q.ch, CHAMBERS) ?? 'none') as Overlay
    if (known(q.g, ['county', 'precinct']) === 'precinct') {
      if (contest.value.geographies.includes('precinct')) geography.value = 'precinct'
      else notice.value = COUNTY_ONLY
    }
    if (typeof q.u === 'string' && fits(q.u)) unit.value = q.u
    else if (q.u !== undefined && geography.value === (q.g ?? 'county')) {
      const elsewhere = geography.value === 'precinct' && data.vintages.some((v) => String(q.u).startsWith(`${v.id}:`))
      if (elsewhere) notice.value = LINES_CHANGED
      else bad = true
    }
    if (bad) notice.value = BAD_LINK
  }

  function selectElection(id: string, wanted?: string): void {
    pause()
    show(id, wanted)
  }

  function selectContest(id: string): void {
    pause()
    show(electionId.value, id)
  }

  function setGeography(value: Geography): void {
    if (value === geography.value || !contest.value.geographies.includes(value)) return
    pause()
    geography.value = value
    unit.value = null
  }

  function setChamber(value: Overlay): void {
    pause()
    chamber.value = value
  }

  function selectUnit(id: string | null): void {
    pause()
    unit.value = id
  }

  function step(to: 1 | -1 | 'first' | 'last'): void {
    const list = timeline.value
    const here = list.findIndex((e) => e.id === electionId.value)
    const next =
      to === 'first' ? list[0] : to === 'last' ? list.at(-1) : here + to < 0 ? undefined : list[here + to]
    if (next) selectElection(next.id)
  }

  const hasTimeline = (kind: Timeline, party: PrimaryParty): boolean =>
    elections.value.some(matches(kind, party))

  function setTimeline(kind: Timeline, party: PrimaryParty = 'DEM'): void {
    const at = Date.parse(election.value.date)
    const distance = (e: Election): number => Math.abs(Date.parse(e.date) - at)
    const nearest = elections.value
      .filter(matches(kind, party))
      .toSorted((a, b) => distance(a) - distance(b))[0]
    if (nearest) selectElection(nearest.id)
  }

  function play(): void {
    const stops = timeline.value.filter((e) => e.contests.some((c) => c.id === contestId.value))
    let at = stops.findIndex((e) => e.id === electionId.value)
    const first = stops[0]
    if (at === stops.length - 1 && first) {
      at = 0
      show(first.id)
    }
    if (stops.length < 2) return
    playing.value = true
    clearInterval(timer)
    timer = setInterval(() => {
      const next = stops[++at]
      if (next) show(next.id)
      if (at >= stops.length - 1) pause()
    }, PLAY_INTERVAL)
  }

  function pause(): void {
    clearInterval(timer)
    playing.value = false
  }

  return {
    manifest, election, contest, geography, unit, chamber, playing, notice,
    timeline, plan, query,
    open, selectElection, selectContest, setGeography, setChamber, selectUnit, step,
    hasTimeline, setTimeline, play, pause,
  }
})
