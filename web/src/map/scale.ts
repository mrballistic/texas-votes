import type { ExpressionSpecification } from 'maplibre-gl'
import type { BlockKind } from '@/lib/types'

/** Fixed across elections, so a county that grows visibly grows. */
export const METERS_PER_VOTE: Record<BlockKind, number> = { county: 0.27, precinct: 11, district: 0.16 }

const FROM = 5
const TO = 14
const BASE = 2 ** -0.72

/** Blocks shrink as you zoom in, or a city's towers would fill the screen. */
export const zoomFactor = (zoom: number): number =>
  BASE ** (Math.min(Math.max(zoom, FROM), TO) - FROM)

/** `zoomFactor` as a style expression over each block's votes. It never changes, because a new one makes MapLibre rebuild every tile. */
export function heightExpression(geography: BlockKind): ExpressionSpecification {
  const votes: ExpressionSpecification = ['coalesce', ['feature-state', 'h'], 0]
  const meters = (factor: number): ExpressionSpecification => [
    '*', votes, METERS_PER_VOTE[geography] * factor,
  ]
  return [
    'interpolate', ['exponential', BASE], ['zoom'],
    FROM, meters(1),
    TO, meters(zoomFactor(TO)),
  ]
}
