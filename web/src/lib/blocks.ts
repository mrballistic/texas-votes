import type { BlockSet } from '@/map/controller'
import { dataUrl } from './data'
import type { ContestResult, Manifest } from './types'

/** The shapes a loaded result belongs on. */
export function blocksFor(manifest: Manifest, { election_id, geography }: ContestResult): BlockSet {
  const vintage = manifest.elections.find((e) => e.id === election_id)?.vintage
  const found = geography === 'precinct' && manifest.vintages.find((v) => v.id === vintage)
  return found
    ? { id: found.id, geography, tiles: dataUrl(found.pmtiles) }
    : { id: 'counties', geography: 'county', tiles: dataUrl('geo/counties.pmtiles') }
}
