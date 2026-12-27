import type { OutlineUnit } from '@/map/outlines'
import { unitAt } from './labels'
import type { Place } from './types'

export interface Findable {
  key: string
  title: string
  county: string
}

/** Everything a visitor can look up by name: counties, then cities by the county their center is in. */
export function findable(counties: readonly OutlineUnit[], cities: readonly Place[]): Findable[] {
  const names = new Map(counties.map((c) => [c.id, `${c.name} County`]))
  return [
    ...counties.map(({ id, name }) => ({ key: id, title: `${name} County`, county: id }))
      .toSorted((a, b) => a.title.localeCompare(b.title)),
    ...cities.flatMap(({ name, lon, lat }) => {
      const county = unitAt(counties, lon, lat)
      return county ? [{ key: name, title: `${name}, ${names.get(county) ?? ''}`, county }] : []
    }),
  ]
}
