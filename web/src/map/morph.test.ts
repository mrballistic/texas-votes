import { describe, expect, it, vi } from 'vitest'
import { createMorph, type Look } from './morph'

const look = (h: number, r = 0): Look => ({ h, r, g: 0, b: 0 })

function setup(reduced = false) {
  let time = 0
  let frame: (() => void) | null = null
  const shown = new Map<string, Look>()
  const onFrame = vi.fn()
  const released: string[] = []
  const onSunk = vi.fn()
  const morph = createMorph({
    duration: 1000,
    reduced: () => reduced,
    now: () => time,
    schedule: (run) => {
      frame = run
      return () => { frame = null }
    },
    apply: (id, l) => shown.set(id, { ...l }),
    release: (id) => { released.push(id) },
    onFrame,
    onSunk,
  })
  const advance = (ms: number) => {
    time += ms
    const run = frame
    frame = null
    run?.()
  }
  return { morph, shown, released, advance, onFrame, onSunk, idle: () => frame === null }
}

describe('morph', () => {
  it('raises new blocks from the ground in their own color', () => {
    const { morph, shown, advance } = setup()
    morph.to(new Map([['a', look(100, 200)]]))
    advance(0)
    expect(shown.get('a')).toEqual(look(0, 200))
    advance(1000)
    expect(shown.get('a')).toEqual(look(100, 200))
  })
  it('moves height and color together and then stops', () => {
    const { morph, shown, advance, idle } = setup()
    morph.to(new Map([['a', look(100, 0)]]))
    advance(1000)
    morph.to(new Map([['a', look(200, 100)]]))
    advance(300)
    const mid = shown.get('a')
    expect(mid?.h).toBeGreaterThan(100)
    expect(mid?.h).toBeLessThan(200)
    expect((mid?.h ?? 0) - 100).toBeCloseTo(mid?.r ?? 0, 5)
    advance(700)
    expect(shown.get('a')).toEqual(look(200, 100))
    expect(idle()).toBe(true)
  })
  it('continues from where it is when interrupted', () => {
    const { morph, shown, advance } = setup()
    morph.to(new Map([['a', look(100)]]))
    advance(300)
    const before = shown.get('a')?.h
    morph.to(new Map([['a', look(0)]]))
    advance(0)
    expect(shown.get('a')?.h).toBeCloseTo(before ?? -1, 5)
  })
  it('sinks blocks the new result does not have', () => {
    const { morph, shown, advance } = setup()
    morph.to(new Map([['a', look(100, 50)], ['b', look(100)]]))
    advance(1000)
    morph.to(new Map([['b', look(100)]]))
    advance(1000)
    expect(shown.get('a')?.h).toBe(0)
    expect(morph.current('a')).toBeUndefined()
  })
  it('says when every block has sunk, unless they rise again first', () => {
    const { morph, advance, onSunk } = setup()
    morph.to(new Map([['a', look(100)]]))
    advance(1000)
    morph.to(new Map())
    advance(500)
    morph.to(new Map([['a', look(50)]]))
    advance(1000)
    expect(onSunk).not.toHaveBeenCalled()
    morph.to(new Map())
    advance(1000)
    expect(onSunk).toHaveBeenCalledOnce()
  })
  it('fades a block that has no votes to the empty color, then lets it go', () => {
    const { morph, shown, advance, released } = setup()
    morph.to(new Map([['a', look(100, 200)]]))
    advance(1000)
    morph.to(new Map(), look(0, 40))
    advance(300)
    expect(shown.get('a')?.r).toBeLessThan(200)
    expect(released).toEqual([])
    advance(700)
    expect(shown.get('a')).toEqual(look(0, 40))
    expect(released).toEqual(['a'])
  })
  it('jumps in one frame when motion is reduced', () => {
    const { morph, shown, onFrame, idle } = setup(true)
    morph.to(new Map([['a', look(100)]]))
    expect(shown.get('a')).toEqual(look(100))
    expect(onFrame).toHaveBeenCalledTimes(1)
    expect(idle()).toBe(true)
  })
  it('stops when disposed', () => {
    const { morph, shown, advance } = setup()
    morph.to(new Map([['a', look(100)]]))
    morph.dispose()
    advance(1000)
    expect(shown.size).toBe(0)
  })

  it('paints resting blocks again on request, and leaves moving ones to their own frame', () => {
    const { morph, shown, advance } = setup()
    morph.to(new Map([['a', look(100)]]))
    shown.clear()
    morph.repaint()
    expect(shown.size).toBe(0)
    advance(1000)
    shown.clear()
    morph.repaint()
    expect(shown.get('a')).toEqual(look(100))
  })
})
