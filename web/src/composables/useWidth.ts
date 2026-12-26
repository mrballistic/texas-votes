import { onScopeDispose, readonly, type Ref, ref, watch } from 'vue'

/** An element's width in CSS pixels, so a chart can be drawn at its real size and its labels never shrink. */
export function useWidth(element: Readonly<Ref<HTMLElement | null>>, before: number): Readonly<Ref<number>> {
  const width = ref(before)
  let frame = 0
  // Redrawing changes the height, so it waits a frame: doing it here would make the observer loop.
  const watcher = new ResizeObserver(([entry]) => {
    const now = Math.round(entry?.contentRect.width ?? 0)
    cancelAnimationFrame(frame)
    if (now > 0) frame = requestAnimationFrame(() => { width.value = now })
  })
  watch(element, (now, old) => {
    if (old) watcher.unobserve(old)
    if (!now) return
    if (now.clientWidth > 0) width.value = now.clientWidth
    watcher.observe(now)
  }, { immediate: true, flush: 'post' })
  onScopeDispose(() => { watcher.disconnect(); cancelAnimationFrame(frame) })
  return readonly(width)
}
