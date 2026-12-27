import { onScopeDispose, readonly, type Ref, ref } from 'vue'

export function useMedia(query: string): Readonly<Ref<boolean>> {
  const list = matchMedia(query)
  const matches = ref(list.matches)
  const update = (): void => { matches.value = list.matches }
  list.addEventListener('change', update)
  onScopeDispose(() => { list.removeEventListener('change', update) })
  return readonly(matches)
}

export const useReducedMotion = (): Readonly<Ref<boolean>> => useMedia('(prefers-reduced-motion: reduce)')
/** The results stand beside the map with little height to spare. */
export const useShort = (): Readonly<Ref<boolean>> => useMedia('(min-width: 60em) and (max-height: 60em)')
export const useWide = (): Readonly<Ref<boolean>> => useMedia('(min-width: 60em)')
