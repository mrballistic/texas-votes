import type { PartyCode } from './types'

export const PARTY_NAMES: Record<PartyCode, string> = {
  DEM: 'Democratic', REP: 'Republican', POP: 'Populist', GBK: 'Greenback', PRO: 'Prohibition',
  SOC: 'Socialist', PRG: 'Progressive', SRD: 'States’ Rights', AIP: 'American Independent',
  LIB: 'Libertarian', GRN: 'Green', IND: 'Independent', WRI: 'Write-in', OTH: 'Other',
}
