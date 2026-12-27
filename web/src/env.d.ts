/// <reference types="vite/client" />
interface ImportMetaEnv {
  readonly VITE_DATA_BASE?: string
  readonly VITE_EXPOSE_MAP?: string
}
declare module '@fontsource-variable/schibsted-grotesk'
declare module '*.vue' {
  import type { DefineComponent } from 'vue'

  const component: DefineComponent
  export default component
}
declare const __BUILD__: { version: string; number: string; commit: string | null; year: number }
