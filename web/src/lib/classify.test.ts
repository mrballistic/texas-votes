import { describe, expect, it } from 'vitest'
import { classifyUnit, marginStep } from './classify'

describe('marginStep', () => {
  it.each([
    [0, 0], [0.0499, 0], [0.05, 1], [0.1499, 1], [0.15, 2],
    [0.2999, 2], [0.3, 3], [0.4999, 3], [0.5, 4], [1, 4],
  ])('puts a margin of %d in step %d', (margin, step) => {
    expect(marginStep(margin)).toBe(step)
  })
})

describe('classifyUnit', () => {
  it('finds the winner and margin over second place', () => {
    expect(classifyUnit([30, 60, 10])).toEqual({
      kind: 'win', leader: 1, step: 3, margin: 0.3, total: 100,
    })
  })
  it('keeps an exact 15 point margin in the 15 point step', () => {
    expect(classifyUnit([575, 425])).toMatchObject({ kind: 'win', step: 2 })
  })
  it('names every tied leader', () => {
    expect(classifyUnit([5, 2, 5])).toEqual({ kind: 'tie', leaders: [0, 2], total: 12 })
  })
  it('gives a sole candidate the full margin', () => {
    expect(classifyUnit([42])).toMatchObject({ kind: 'win', leader: 0, step: 4, margin: 1 })
  })
  it('treats zero votes and missing rows as no data', () => {
    expect(classifyUnit([0, 0])).toEqual({ kind: 'none', total: 0 })
    expect(classifyUnit([])).toEqual({ kind: 'none', total: 0 })
    expect(classifyUnit(undefined)).toEqual({ kind: 'none', total: 0 })
  })
})
