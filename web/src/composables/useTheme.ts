import { ref, watchEffect } from 'vue'
import type { Theme } from '@/lib/types'

const KEY = 'txvotes.theme'
const theme = ref<Theme>(document.documentElement.dataset.theme === 'day' ? 'day' : 'dusk')

/** The top of each sky, for the browser's own bar. */
const BAR: Record<Theme, string> = { dusk: '#170f3d', day: '#8b9ff0' }

watchEffect(() => {
  document.documentElement.dataset.theme = theme.value
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', BAR[theme.value])
})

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
