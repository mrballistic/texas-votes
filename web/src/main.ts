import '@fontsource-variable/schibsted-grotesk'
import 'vuetify/styles'
import './styles/tokens.css'
import './styles/base.css'
import { createPinia } from 'pinia'
import { createApp } from 'vue'
import App from './App.vue'
import { vuetify } from './plugins/vuetify'
import { router } from './router'

// Without a touch listener somewhere, Safari on iPad never shows a button as pressed.
document.addEventListener('touchstart', () => undefined, { passive: true })

createApp(App).use(createPinia()).use(router).use(vuetify).mount('#app')
