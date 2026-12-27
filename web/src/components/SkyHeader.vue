<script setup lang="ts">
import { mdiWeatherSunny, mdiWeatherSunset } from '@mdi/js'
import { lastSeen } from '@/router'
import { useAtlasTheme } from '@/composables/useTheme'

const { theme, toggle } = useAtlasTheme()
const links = [
  { to: '/', name: 'Explore' },
  { to: '/districts', name: 'Districts' },
  { to: '/about', name: 'Sources and methods', short: 'Sources' },
]
</script>

<template>
  <header class="bar">
    <a class="skip" href="#main">Skip to results</a>
    <p class="name">Texas Votes Atlas</p>
    <nav aria-label="Main">
      <router-link v-for="link in links" :key="link.to" :to="lastSeen[link.to] ?? link.to">
        <template v-if="link.short">
          <span class="wide">{{ link.name }}</span><span class="narrow">{{ link.short }}</span>
        </template>
        <template v-else>{{ link.name }}</template>
      </router-link>
    </nav>
    <button
      type="button" class="theme"
      :aria-label="theme === 'dusk' ? 'Dusk, switch to day' : 'Day, switch to dusk'" @click="toggle"
    >
      <v-icon :icon="theme === 'dusk' ? mdiWeatherSunset : mdiWeatherSunny" size="22" />
      <span class="wide">{{ theme === 'dusk' ? 'Dusk' : 'Day' }}</span>
    </button>
  </header>
</template>

<style scoped>
.bar {
  position: relative; z-index: 5; height: var(--header); flex: none; padding: 0 28px;
  display: flex; align-items: center; gap: 28px; color: var(--sky-ink);
}
.name { font-weight: 700; font-size: 1.1875rem; letter-spacing: -0.01em; white-space: nowrap; }
nav { display: flex; gap: 24px; }
nav a {
  color: inherit; text-decoration: none; font-weight: 500; padding: 10px 0; white-space: nowrap;
  background: linear-gradient(currentcolor, currentcolor) 0 calc(100% - 6px) / 0 3px no-repeat;
  transition: background-size 250ms var(--arrive);
}
@media (hover: hover) { nav a:hover { background-size: 40% 3px; } }
nav a.router-link-exact-active { background-size: 100% 3px; }
@media (pointer: coarse) { nav a { padding-block: 12px; } }
.theme {
  margin-left: auto; min-height: 44px; min-width: 44px; padding: 0 10px;
  display: flex; align-items: center; justify-content: center; gap: 8px; font-weight: 500;
  border-radius: var(--radius);
}
@media (hover: hover) { .theme:hover { background: color-mix(in srgb, currentcolor 14%, transparent); } }
.narrow { display: none; }
.skip {
  position: absolute; left: 12px; top: -60px; padding: 10px 14px; z-index: 9;
  background: var(--go); color: var(--go-ink); border-radius: var(--radius);
}
.skip:focus { top: 10px; }
@media (max-width: 47.4375em) {
  .bar { padding: 0 14px; gap: 14px; }
  .name { font-size: 1rem; }
  nav { gap: 14px; }
  nav a { font-size: 0.875rem; }
  .wide { display: none; }
  .narrow { display: inline; }
}
@media (max-width: 28.6875em) { .name { white-space: normal; line-height: 1.05; } }
</style>
