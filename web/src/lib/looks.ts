import type { Look } from '@/map/morph'
import { classifyUnit, type Step } from './classify'
import { candidateColor, partyColor, partyInk } from './colors'
import type { ContestResult, Theme } from './types'

export const NO_DATA: Record<Theme, string> = { dusk: '#4b4460', day: '#c9c2d3' }
export const TIE: Record<Theme, string> = { dusk: '#8d84a6', day: '#847a99' }

/** Between members of one party the party color says nothing, so each candidate gets one. */
const byCandidate = (electionId: string): boolean => /_(primary|runoff)-/.test(electionId)

export function colorOf(result: ContestResult, index: number, step: Step, theme: Theme): string {
  const party = result.candidates[index]?.party ?? 'OTH'
  return byCandidate(result.election_id)
    ? candidateColor(index, step, theme)
    : partyColor(party, step, theme)
}

export const inkOf = (result: ContestResult, index: number, theme: Theme): string =>
  byCandidate(result.election_id)
    ? candidateColor(index, 4, theme)
    : partyInk(result.candidates[index]?.party ?? 'OTH', theme)

export function toLook(hex: string, h: number): Look {
  const at = (i: number): number => Number.parseInt(hex.slice(i, i + 2), 16)
  return { h, r: at(1), g: at(3), b: at(5) }
}

export function looksOf(result: ContestResult, theme: Theme): Map<string, Look> {
  const looks = new Map<string, Look>()
  result.units.forEach((unit, i) => {
    const outcome = classifyUnit(result.votes[i])
    const color =
      outcome.kind === 'win'
        ? colorOf(result, outcome.leader, outcome.step, theme)
        : (outcome.kind === 'tie' ? TIE : NO_DATA)[theme]
    looks.set(unit, toLook(color, outcome.total))
  })
  return looks
}

export interface Place {
  name: string
  county: string
}

export function place(unit: string, counties: ReadonlyMap<string, string>): Place {
  const [, county = '', precinct] = /(\d{5})(?:-(.+))?$/.exec(unit) ?? []
  const name = `${counties.get(county) ?? 'Unknown'} County`
  return { name: precinct ? `Precinct ${precinct}, ${name}` : name, county }
}
