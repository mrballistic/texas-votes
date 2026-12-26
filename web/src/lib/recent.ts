/** Records an event and says how many happened within the last `window` milliseconds, this one included. */
export function createRecent(window: number, now: () => number = () => performance.now()): () => number {
  let times: number[] = []
  return () => {
    const at = now()
    times = [...times.filter((t) => at - t < window), at]
    return times.length
  }
}
