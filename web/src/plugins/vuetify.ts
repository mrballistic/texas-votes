import { createVuetify, type ThemeDefinition } from 'vuetify'
import { aliases, mdi } from 'vuetify/iconsets/mdi-svg'

const dusk: ThemeDefinition = {
  dark: true,
  colors: {
    background: '#150f2c', surface: '#231a42', 'surface-variant': '#30255a', primary: '#ffc65c',
    'on-primary': '#2a1408', 'on-surface': '#f4effb', 'on-surface-variant': '#f4effb', error: '#ff9c93',
  },
}
const day: ThemeDefinition = {
  dark: false,
  colors: {
    background: '#e6e1ef', surface: '#fdfbff', 'surface-variant': '#f1ebf8', primary: '#5a2a9c',
    'on-primary': '#ffffff', 'on-surface': '#22183d', 'on-surface-variant': '#22183d', error: '#a3182f',
  },
}

export const vuetify = createVuetify({
  icons: { defaultSet: 'mdi', aliases, sets: { mdi } },
  theme: { defaultTheme: 'dusk', themes: { dusk, day } },
  defaults: { global: { ripple: false }, VBtn: { variant: 'text' }, VTooltip: { openDelay: 250 } },
})
