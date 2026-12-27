import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { manifest } from '@/test-data'
import { BAD_LINK, LINES_CHANGED, noPrecincts, useView } from './view'

function open(query: Record<string, string> = {}) {
  const view = useView()
  view.open(manifest, query)
  return view
}

beforeEach(() => {
  setActivePinia(createPinia())
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

describe('opening', () => {
  it('starts at the latest presidential general election by county', () => {
    const view = open()
    expect([view.election.id, view.contest.id, view.geography, view.unit, view.chamber]).toEqual([
      '2024-11-05_general', 'president', 'county', null, 'none',
    ])
    expect(view.query).toEqual({})
    expect(view.notice).toBeNull()
  })
  it('restores a link exactly', () => {
    const query = { e: '2020-11-03_general', c: 'us-senate', g: 'precinct', u: 'new:48453-0001', ch: 'congress' }
    expect(open(query).query).toEqual(query)
  })
  it.each([
    [{ e: '1890-01-01_general' }],
    [{ c: 'mayor' }],
    [{ g: 'galaxy' }],
    [{ ch: 'city-council' }],
    [{ u: 'zzz' }],
    [{ u: '99999' }],
    [{ u: '48002' }],
  ])('ignores %o with a notice', (query) => {
    const view = open(query)
    expect(view.query).toEqual({})
    expect(view.notice).toBe(BAD_LINK)
  })
  it('drops a precinct from another set of precinct lines', () => {
    const view = open({ e: '2020-11-03_general', g: 'precinct', u: 'old:48453-0001' })
    expect(view.unit).toBeNull()
    expect(view.notice).toBe(LINES_CHANGED)
  })
  it('refuses precincts for a county-only election', () => {
    const view = open({ e: '1992-11-03_general', g: 'precinct' })
    expect(view.geography).toBe('county')
    expect(view.notice).toBe('Precinct maps begin in 1996, so this shows counties.')
  })
})

describe('why there are no precincts', () => {
  it.each([
    ['1992-11-03', null, 'Precinct maps begin in 1996'],
    ['2026-11-03', null, 'Precinct results for 2026 aren’t out yet'],
    ['2024-11-05', 'new', 'This contest has no precinct results'],
  ])('depends on the election: %s', (date, vintage, reason) => {
    expect(noPrecincts({ ...open().election, date, vintage })).toBe(reason)
  })
})

describe('district lines', () => {
  it('stops playback when they change', () => {
    const view = open()
    view.play()
    view.setChamber('congress')
    expect([view.playing, view.chamber]).toEqual([false, 'congress'])
  })
})

describe('moving between elections', () => {
  it('keeps the contest when the new election has it, else takes the first', () => {
    const view = open({ c: 'us-senate' })
    view.selectElection('2020-11-03_general')
    expect(view.contest.id).toBe('us-senate')
    view.selectElection('2022-11-08_general')
    expect(view.contest.id).toBe('governor')
  })
  it('returns to the chosen contest after passing an election without it', () => {
    const view = open()
    view.selectElection('1993-05-01_special')
    expect(view.contest.id).toBe('us-senate')
    view.selectElection('2020-11-03_general')
    expect(view.contest.id).toBe('president')
  })
  it('switches to counties before 1996 and says so', () => {
    const view = open({ g: 'precinct' })
    view.selectElection('1992-11-03_general')
    expect(view.geography).toBe('county')
    expect(view.notice).toBe('Precinct maps begin in 1996, so this shows counties.')
  })
  it('keeps a county and drops a precinct whose lines changed', () => {
    const view = open({ u: '48453' })
    view.selectElection('2008-11-04_general')
    expect(view.unit).toBe('48453')
    view.setGeography('precinct')
    view.selectUnit('old:48453-0001')
    view.selectElection('2020-11-03_general')
    expect(view.unit).toBeNull()
    expect(view.notice).toBe(LINES_CHANGED)
  })
  it('steps within one timeline, and specials belong to the general one', () => {
    const view = open({ e: '1994-11-08_general' })
    view.step(-1)
    expect(view.election.id).toBe('1993-05-01_special')
    view.step('first')
    expect(view.election.id).toBe('1992-11-03_general')
    view.step(-1)
    expect(view.election.id).toBe('1992-11-03_general')
    view.step('last')
    expect(view.election.id).toBe('2024-11-05_general')
  })
  it('switches timelines to the nearest election', () => {
    const view = open({ e: '2022-11-08_general' })
    view.setTimeline('primary', 'REP')
    expect(view.election.id).toBe('2020-03-03_primary-rep')
    expect(view.timeline).toHaveLength(1)
    view.setTimeline('general')
    expect(view.election.id).toBe('2020-11-03_general')
  })
  it('has no party runoff timeline when there are no runoffs', () => {
    expect(open().hasTimeline('runoff', 'DEM')).toBe(false)
  })
})

describe('a race for one district', () => {
  it('opens by precinct with its lines on, since whole counties would overstate it', () => {
    const view = open()
    view.selectContest('us-house-7')
    expect([view.geography, view.chamber]).toEqual(['precinct', 'congress'])
    view.selectContest('us-senate')
    expect([view.geography, view.chamber]).toEqual(['county', 'none'])
  })
  it('leaves choices made since then alone', () => {
    const view = open()
    view.selectContest('us-house-7')
    view.setChamber('tx-senate')
    view.selectContest('president')
    expect(view.chamber).toBe('tx-senate')
  })
})

describe('changing between counties and precincts', () => {
  it('keeps the county as the place to look, and returns to it', () => {
    const view = open({ u: '48201' })
    view.setGeography('precinct')
    expect([view.unit, view.within]).toEqual([null, '48201'])
    view.setGeography('county')
    expect([view.unit, view.within]).toEqual(['48201', null])
  })
  it('selects the county a precinct belongs to', () => {
    const view = open({ g: 'precinct', u: 'new:48453-0001' })
    view.setGeography('county')
    expect(view.unit).toBe('48453')
  })
  it('goes back to precincts after passing an election without them', () => {
    const view = open({ g: 'precinct' })
    view.selectElection('1992-11-03_general')
    expect(view.geography).toBe('county')
    view.selectElection('2020-11-03_general')
    expect(view.geography).toBe('precinct')
  })
  it('stays with counties when a contest has no precincts', () => {
    const view = open({ e: '1992-11-03_general' })
    view.setGeography('precinct')
    expect(view.geography).toBe('county')
  })
  it('finds a county from either', () => {
    const view = open()
    view.findCounty('48201')
    expect(view.unit).toBe('48201')
    view.setGeography('precinct')
    view.findCounty('48453')
    expect([view.unit, view.within, view.geography]).toEqual([null, '48453', 'precinct'])
  })
})

describe('an election without the chosen contest', () => {
  it('says what it shows instead, until the contest is back', () => {
    const view = open()
    view.selectElection('2022-11-08_general')
    expect(view.notice).toBe('There was no race for President in 2022. This is Governor.')
    view.selectElection('2020-11-03_general')
    expect(view.notice).toBeNull()
  })
})

describe('playback', () => {
  it('advances through elections that have the contest and stops at the last', () => {
    const view = open({ e: '1992-11-03_general' })
    view.play()
    vi.advanceTimersByTime(1500)
    expect([view.election.id, view.contest.id]).toEqual(['2008-11-04_general', 'president'])
    vi.advanceTimersByTime(1500 * 3)
    expect(view.election.id).toBe('2024-11-05_general')
    expect(view.playing).toBe(false)
  })
  it('waits for a slow result instead of running ahead of it', () => {
    const view = open({ e: '1992-11-03_general' })
    view.play()
    view.busy = true
    vi.advanceTimersByTime(1500 * 3)
    expect(view.election.id).toBe('1992-11-03_general')
    view.busy = false
    vi.advanceTimersByTime(1500)
    expect(view.election.id).toBe('2008-11-04_general')
  })
  it('starts again from the first election when played at the end', () => {
    const view = open()
    view.play()
    expect(view.election.id).toBe('1992-11-03_general')
    expect(view.playing).toBe(true)
  })
  it.each([
    ['an election', (v: ReturnType<typeof open>) => { v.selectElection('2008-11-04_general') }],
    ['a contest', (v: ReturnType<typeof open>) => { v.selectContest('president') }],
    ['a place', (v: ReturnType<typeof open>) => { v.selectUnit('48453') }],
  ])('stops when someone picks %s', (_, act) => {
    const view = open({ e: '1992-11-03_general' })
    view.play()
    act(view)
    expect(view.playing).toBe(false)
    const { id } = view.election
    vi.advanceTimersByTime(5000)
    expect(view.election.id).toBe(id)
  })
})

describe('district plan', () => {
  it('finds the plan in use, or none', () => {
    const view = open({ ch: 'congress' })
    expect(view.plan?.id).toBe('PLANC2')
    view.selectElection('2008-11-04_general')
    expect(view.plan).toBeNull()
    expect(view.chamber).toBe('congress')
  })
})
