import type { OutlineFile } from '@/map/outlines'
import { createLoader } from './loader'
import type {
  ContestResult, Geography, IndexOffice, Manifest, Place, PlanContestMetrics, PlanMetricsIndex,
  Reconciliation, Series,
} from './types'

const base = import.meta.env.VITE_DATA_BASE ?? `${import.meta.env.BASE_URL}data/`
const loader = createLoader()

export const dataUrl = (path: string): string => `${base}${path}`
const get = <T>(path: string): Promise<T> => loader.get<T>(dataUrl(path))

export const data = {
  manifest: () => get<Manifest>('manifest.json'),
  result: (election: string, contest: string, geography: Geography) =>
    get<ContestResult>(`results/${election}/${contest}/${geography}.json`),
  series: (geography: Geography, office: IndexOffice, county: string) =>
    get<Series>(`series/${geography}/${office}/${county}.json`),
  counties: () => get<OutlineFile>('geo/outlines/counties.json'),
  precincts: (vintage: string, county: string) =>
    get<OutlineFile>(`geo/outlines/${vintage}/${county}.json`),
  districts: (plan: string) => get<OutlineFile>(`geo/outlines/plan_${plan}.json`),
  places: () => get<Place[]>('geo/places.json'),
  planIndex: (plan: string) => get<PlanMetricsIndex>(`metrics/${plan}/index.json`),
  planMetrics: (plan: string, election: string, contest: string) =>
    get<PlanContestMetrics>(`metrics/${plan}/${election}__${contest}.json`),
  reconciliation: () => get<Reconciliation>('reconciliation.json'),
}
