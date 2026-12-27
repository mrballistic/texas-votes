import { type Ref, ref, shallowRef, watch } from 'vue'

export interface Async<T> {
  value: Readonly<Ref<T | null>>
  loading: Readonly<Ref<boolean>>
  failed: Readonly<Ref<boolean>>
  retry: () => void
}

/** Load whenever `source` changes. Only the newest request may set the value. */
export function useAsync<T>(source: () => Promise<T> | null): Async<T> {
  const value = shallowRef<T | null>(null)
  const loading = ref(false)
  const failed = ref(false)
  const attempt = ref(0)
  let newest = 0

  watch(
    () => [source(), attempt.value] as const,
    async ([job]) => {
      const mine = ++newest
      failed.value = false
      loading.value = job !== null
      if (!job) {
        value.value = null
        return
      }
      try {
        const found = await job
        if (mine === newest) value.value = found
      } catch {
        if (mine === newest) failed.value = true
      } finally {
        if (mine === newest) loading.value = false
      }
    },
    { immediate: true },
  )
  return { value, loading, failed, retry: () => { attempt.value++ } }
}
