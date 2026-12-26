import { ref, watchEffect } from 'vue'
import type { Theme } from '@/lib/types'

const KEY = 'txvotes.theme'
const theme = ref<Theme>(document.documentElement.dataset.theme === 'day' ? 'day' : 'dusk')

watchEffect(() => { document.documentElement.dataset.theme = theme.value })

export function useAtlasTheme() {
  return {
    theme,
    toggle: (): void => {
      theme.value = theme.value === 'dusk' ? 'day' : 'dusk'
      try {
        localStorage.setItem(KEY, theme.value)
      } catch {
        // Storage can be blocked; the choice then lasts until the page closes.
      }
    },
  }
}
