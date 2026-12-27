import { readonly, ref } from 'vue'

/** The same Google Analytics property and saved answer as mrballistic.com and its other sites. Each site asks for itself. */
const GA_ID = 'G-CWEHQPGMV8'
const KEY = 'rc-analytics-consent'
export type Choice = 'granted' | 'denied'

declare global {
  interface Window { dataLayer?: unknown[] }
}

const open = ref(false)
export const asking = readonly(open)
let loaded = false

function saved(): string | null {
  try {
    return localStorage.getItem(KEY)
  } catch {
    return null
  }
}

const gtag: (...args: unknown[]) => void = function () {
  // Google's script reads real Arguments objects and ignores arrays.
  // eslint-disable-next-line prefer-rest-params
  window.dataLayer?.push(arguments)
}

/**
 * Google's script is not requested at all before a yes. It then reports every change of address by itself,
 * so the election and place picked go with it. The privacy page says so; keep them in step.
 */
function load(): void {
  if (loaded) return
  loaded = true
  window.dataLayer ??= []
  gtag('js', new Date())
  gtag('config', GA_ID, { allow_google_signals: false, allow_ad_personalization_signals: false })
  const tag = document.createElement('script')
  tag.async = true
  tag.src = `https://www.googletagmanager.com/gtag/js?id=${GA_ID}`
  document.head.append(tag)
}

export function start(): void {
  const answer = saved()
  if (answer === 'granted') load()
  else if (answer !== 'denied') open.value = true
}

export function choose(choice: Choice): void {
  try {
    localStorage.setItem(KEY, choice)
  } catch {
    // Storage can be blocked; the question then comes back next visit.
  }
  open.value = false
  if (choice === 'granted') load()
  // A script cannot be unloaded, so taking back a yes needs a fresh page.
  else if (loaded) location.reload()
}

export const askAgain = (): void => { open.value = true }
