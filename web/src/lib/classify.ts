export type Step = 0 | 1 | 2 | 3 | 4

/** Lower edge of each margin step after the first, in share of votes. */
export const STEP_EDGES = [0.05, 0.15, 0.3, 0.5] as const
export const STEP_LABELS = [
  'Under 5 points',
  '5 to 15 points',
  '15 to 30 points',
  '30 to 50 points',
  '50 points or more',
] as const

export type Outcome =
  | { kind: 'none'; total: 0 }
  | { kind: 'tie'; leaders: number[]; total: number }
  | { kind: 'win'; leader: number; step: Step; margin: number; total: number }

export function marginStep(margin: number): Step {
  // The small allowance keeps an exact 15 point margin out of the step below.
  return STEP_EDGES.filter((edge) => margin >= edge - 1e-9).length as Step
}

/** Who won a place, given its votes per candidate. */
export function classifyUnit(votes: readonly number[] | undefined): Outcome {
  const total = votes?.reduce((sum, v) => sum + v, 0) ?? 0
  if (!votes || total === 0) return { kind: 'none', total: 0 }
  const best = Math.max(...votes)
  const leaders = votes.flatMap((v, i) => (v === best ? [i] : []))
  const leader = leaders[0]
  if (leader === undefined || leaders.length > 1) return { kind: 'tie', leaders, total }
  const second = Math.max(0, ...votes.filter((_, i) => i !== leader))
  const margin = (best - second) / total
  return { kind: 'win', leader, step: marginStep(margin), margin, total }
}
