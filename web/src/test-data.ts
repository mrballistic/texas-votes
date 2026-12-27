import type { Contest, Election, Geography, Manifest } from '@/lib/types'

const contest = (id: string, name: string, geographies: Geography[]): Contest => ({
  id, name, group: name.split(',')[0] ?? name, district: Number(/-(\d+)$/.exec(id)?.[1]) || null,
  index: ['president', 'governor', 'us-senate'].includes(id), geographies,
})

function election(
  id: string,
  vintage: string | null,
  contests: [string, string][],
  only: Partial<Election> = {},
): Election {
  const geographies: Geography[] = vintage ? ['county', 'precinct'] : ['county']
  return {
    id, date: id.slice(0, 10), type: 'general', primary_party: null, geographies, vintage,
    contests: contests.map(([c, name]) => contest(c, name, geographies)),
    missing_districts: [], ...only,
  }
}

const P: [string, string] = ['president', 'President']
const G: [string, string] = ['governor', 'Governor']
const S: [string, string] = ['us-senate', 'US Senator']

export const manifest: Manifest = {
  build_date: '2026-12-26T20:00:00+00:00',
  schema_version: 1,
  base_vintage: 'new',
  sources: [{ id: 'S1', name: 'Council returns', url: 'https://example.org', years: '1996 to 2024', terms: 'CC BY', retrieved: '2026-12-26' }],
  elections: [
    election('1992-11-03_general', null, [P]),
    election('1993-05-01_special', null, [S], { type: 'special' }),
    election('1994-11-08_general', null, [G, S]),
    election('2008-11-04_general', 'old', [P, S]),
    election('2020-03-03_primary-dem', 'new', [P], { type: 'primary', primary_party: 'DEM' }),
    election('2020-03-03_primary-rep', 'new', [P], { type: 'primary', primary_party: 'REP' }),
    election('2020-11-03_general', 'new', [P, S]),
    election('2022-11-08_general', 'new', [G], { missing_districts: [6, 11] }),
    election('2024-11-05_general', 'new', [P, S, ['us-house-7', 'US Representative, District 7']]),
  ],
  vintages: [
    { id: 'old', pmtiles: 'geo/old.pmtiles', first_election: '2008-11-04_general', last_election: '2008-11-04_general' },
    { id: 'new', pmtiles: 'geo/new.pmtiles', first_election: '2020-03-03_primary-dem', last_election: '2024-11-05_general' },
  ],
  plans: [
    { id: 'PLANC1', chamber: 'congress', districts: 36, first_year: 2012, last_year: 2020, elections: ['2020-11-03_general'], has_geometry: true, pmtiles: 'geo/plan_PLANC1.pmtiles' },
    { id: 'PLANC2', chamber: 'congress', districts: 38, first_year: 2022, last_year: 2024, elections: ['2022-11-08_general', '2024-11-05_general'], has_geometry: true, pmtiles: 'geo/plan_PLANC2.pmtiles' },
    { id: 'PLANS0', chamber: 'tx-senate', districts: 31, first_year: 1992, last_year: 1992, elections: ['1992-11-03_general'], has_geometry: false, pmtiles: null },
  ],
}
