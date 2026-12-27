import { defineStore } from 'pinia'
import { computed, ref, shallowRef } from 'vue'
import type { Chamber, Contest, Election, Geography, Manifest, Plan } from '@/lib/types'

export const BAD_LINK = 'Part of that link didn’t match our data. This is the closest view.'
export const LINES_CHANGED = 'Precinct lines changed, so your precinct is no longer selected.'
export const PLAY_INTERVAL = 1500

export type Timeline = 'general' | 'primary' | 'runoff'
export type PrimaryParty = 'DEM' | 'REP'
export type Overlay = Chamber | 'none'

const CHAMBERS: readonly string[] = ['none', 'congress', 'tx-senate', 'tx-house']

/** Why an election, or the contest being shown, is on the map by county only. */
export function noPrecincts(e: Election): string {
  if (e.vintage) return 'This contest has no precinct results'
  return e.date < '1996' ? 'Precinct maps begin in 1996' : `Precinct results for ${e.date.slice(0, 4)} aren’t out yet`
}
const countyOnly = (e: Election): string => `${noPrecincts(e)}, so this shows counties.`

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
  /** With precincts showing and none picked, the county the visitor came from. */
  const within = ref<string | null>(null)
  const playing = ref(false)
  const notice = ref<string | null>(null)
  /** A result is still loading, so playback waits. */
  const busy = ref(false)
  /** The contest the visitor chose, kept while passing elections that lack it. */
  let chosen = 'president'
  /** Likewise for precincts, while passing elections that have only counties. */
  let finest: Geography = 'county'
  /** What a district race changed on its own, to change back after it. */
  let borrowed: { geography: Geography; chamber: Overlay } | null = null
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
    notice.value = contestId.value === wanted ? null : missing(wanted)
    if (!contest.value.geographies.includes(geography.value)) {
      if (!election.value.vintage) notice.value = countyOnly(election.value)
      unit.value = countyHere()
      geography.value = 'county'
    } else if (finest === 'precinct' && geography.value === 'county' && contest.value.geographies.includes('precinct')) {
      within.value = unit.value
      geography.value = 'precinct'
      unit.value = null
    }
    if (unit.value && !fits(unit.value)) {
      unit.value = null
      notice.value = LINES_CHANGED
    }
  }

  function missing(wanted: string): string {
    const name = elections.value.flatMap((e) => e.contests).find((c) => c.id === wanted)?.name ?? 'that office'
    return `There was no race for ${name} in ${election.value.date.slice(0, 4)}. This is ${contest.value.name}.`
  }

  /** The county in view, whichever shapes are showing. */
  const countyHere = (): string | null =>
    geography.value === 'county' ? unit.value : (unit.value?.split(':')[1]?.slice(0, 5) ?? within.value)

  function open(data: Manifest, q: Record<string, unknown>): void {
    pause()
    manifest.value = data
    notice.value = null
    geography.value = finest = 'county'
    unit.value = within.value = borrowed = null
    let bad = false
    const known = (value: unknown, options: readonly string[]): string | null => {
      if (value === undefined) return null
      if (typeof value === 'string' && options.includes(value)) return value
      bad = true
      return null
    }
    const id = known(q.e, data.elections.map((e) => e.id)) ?? fallback.value.id
    show(id, 'president')
    notice.value = null
    const wanted = known(q.c, election.value.contests.map((c) => c.id))
    if (wanted) contestId.value = chosen = wanted
    chamber.value = (known(q.ch, CHAMBERS) ?? 'none') as Overlay
    if (known(q.g, ['county', 'precinct']) === 'precinct') {
      if (contest.value.geographies.includes('precinct')) geography.value = finest = 'precinct'
      else notice.value = countyOnly(election.value)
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
    const next = election.value.contests.find((c) => c.id === id)
    if (next?.district) {
      const from = borrowed ?? { geography: geography.value, chamber: chamber.value }
      // A district rarely follows county lines, so whole counties would overstate it.
      if (next.geographies.includes('precinct')) finest = 'precinct'
      chamber.value = 'congress'
      borrowed = from
    } else if (borrowed) {
      const { geography: before, chamber: lines } = borrowed
      if (before === 'county') setGeography('county')
      chamber.value = lines
      borrowed = null
    }
    show(electionId.value, id)
  }

  function setGeography(value: Geography): void {
    if (value === geography.value || !contest.value.geographies.includes(value)) return
    pause()
    borrowed = null
    const county = countyHere()
    geography.value = finest = value
    unit.value = value === 'county' ? county : null
    within.value = value === 'county' ? null : county
  }

  function setChamber(value: Overlay): void {
    pause()
    borrowed = null
    chamber.value = value
  }

  function selectUnit(id: string | null): void {
    pause()
    unit.value = id
  }

  /** Go to a county by name: pick it, or with precincts showing, look inside it. */
  function findCounty(id: string): void {
    selectUnit(geography.value === 'county' ? id : null)
    if (geography.value === 'precinct') within.value = id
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
      if (busy.value) return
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
    manifest, election, contest, geography, unit, within, chamber, playing, notice, busy,
    timeline, plan, query,
    open, selectElection, selectContest, setGeography, setChamber, selectUnit, findCounty, step,
    hasTimeline, setTimeline, play, pause,
  }
})
