/** A block's height in votes and its roof color, 0 to 255 per channel. */
export interface Look {
  h: number
  r: number
  g: number
  b: number
}

export interface Morph {
  /** Move every block to a new look, starting from wherever it is now. A block without one sinks, fading to `empty`. */
  to(targets: ReadonlyMap<string, Look>, empty?: Look): void
  current(id: string): Look | undefined
  /** Apply every resting block's look again. Moving blocks apply theirs each frame anyway. */
  repaint(): void
  dispose(): void
}

interface Options {
  apply: (id: string, look: Look) => void
  /** The block has sunk and has no look of its own any more. */
  release?: (id: string) => void
  onFrame?: () => void
  /** Every block has sunk. */
  onSunk?: () => void
  duration?: number
  reduced?: () => boolean
  now?: () => number
  schedule?: (run: () => void) => () => void
}

interface Block {
  now: Look
  from: Look
  to: Look
  leaving: boolean
}

const onNextFrame = (run: () => void): (() => void) => {
  const id = requestAnimationFrame(run)
  return () => { cancelAnimationFrame(id) }
}

/** Fast at first, then settles, like something heavy coming to rest. */
const settle = (t: number): number => 1 - (1 - t) ** 4

export function createMorph({
  apply,
  release,
  onFrame,
  onSunk,
  duration = 900,
  reduced = () => false,
  now = () => performance.now(),
  schedule = onNextFrame,
}: Options): Morph {
  const blocks = new Map<string, Block>()
  let started = 0
  let cancel: (() => void) | undefined

  function frame(): void {
    cancel = undefined
    const t = reduced() ? 1 : Math.min(1, (now() - started) / duration)
    const k = settle(t)
    for (const [id, { now: look, from, to, leaving }] of blocks) {
      if (t === 1) Object.assign(look, to)
      else {
        look.h = from.h + (to.h - from.h) * k
        look.r = from.r + (to.r - from.r) * k
        look.g = from.g + (to.g - from.g) * k
        look.b = from.b + (to.b - from.b) * k
      }
      apply(id, look)
      if (t === 1 && leaving) {
        blocks.delete(id)
        release?.(id)
      }
    }
    onFrame?.()
    if (t < 1) cancel = schedule(frame)
    else if (!blocks.size) onSunk?.()
  }

  return {
    to(targets, empty) {
      cancel?.()
      cancel = undefined
      for (const [id, to] of targets) {
        const block = blocks.get(id)
        const from = block ? { ...block.now } : { ...to, h: 0 }
        blocks.set(id, { now: block?.now ?? { ...from }, from, to, leaving: false })
      }
      for (const [id, block] of blocks) {
        if (targets.has(id)) continue
        block.from = { ...block.now }
        block.to = { ...block.now, ...empty, h: 0 }
        block.leaving = true
      }
      started = now()
      if (reduced()) frame()
      else cancel = schedule(frame)
    },
    current: (id) => blocks.get(id)?.now,
    repaint() {
      if (!cancel) for (const [id, { now: look }] of blocks) apply(id, look)
    },
    dispose() {
      cancel?.()
      blocks.clear()
    },
  }
}
