import { nextTick, watch } from 'vue'

/** Safari does not focus a button when it is clicked, so remember the last press, until a key is used. */
let pressed: Element | null = null
document.addEventListener('pointerdown', (e) => {
  pressed = e.target instanceof Element ? e.target.closest('button') : null
}, { capture: true, passive: true })
document.addEventListener('keydown', () => { pressed = null }, { capture: true, passive: true })

/** Dialogs here open from code, so nothing tells them where the keyboard was. Call the result once one has closed. */
export function useReturnFocus(open: () => boolean): (instead?: HTMLElement | null) => void {
  let from: Element | null = null
  watch(open, (now) => { if (now) from = pressed ?? document.activeElement }, { flush: 'sync' })
  return (instead) => {
    void nextTick(() => {
      const to = instead ?? from
      if (to instanceof HTMLElement && to.isConnected) to.focus()
    })
  }
}
