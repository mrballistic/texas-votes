import { watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

type Query = Record<string, string>

/** Steps closer together than this, such as a drag along the timeline, share one entry in the history. */
const TOGETHER = 1000

/**
 * Keep the address in step with a view, so that Back undoes the visitor's last choice.
 * `quiet` changes, such as playback, update the address without adding to the history.
 */
export function useAddress(name: string, query: () => Query | null, quiet: () => boolean = () => false): void {
  const route = useRoute()
  const router = useRouter()
  let before: Query | null = null
  let last = -Infinity
  watch(query, (now) => {
    if (!now || route.name !== name) return
    const opening = before === null
    const same = JSON.stringify(now) === JSON.stringify(route.query)
    const onlyElection = before?.e !== now.e
    const together = onlyElection && performance.now() - last < TOGETHER
    before = now
    if (same) return
    last = onlyElection ? performance.now() : -Infinity
    void (opening || quiet() || together ? router.replace({ query: now }) : router.push({ query: now }))
  }, { immediate: true, deep: true })
}
