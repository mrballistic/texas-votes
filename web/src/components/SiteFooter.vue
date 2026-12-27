<script setup lang="ts">
import { askAgain } from '@/composables/useConsent'

const { version, number, commit, year } = __BUILD__
const REPO = 'https://github.com/mrballistic/texas-votes'
</script>

<template>
  <footer class="foot">
    <p>© {{ year }} Todd Greco</p>
    <p><a :href="commit ? `${REPO}/commit/${commit}` : REPO">Version {{ version }}, build {{ number }}</a></p>
    <p><a href="https://oregonvotes.mrballistic.com/">Oregon Votes Atlas</a></p>
    <nav aria-label="Policies">
      <router-link to="/privacy">Privacy</router-link>
      <router-link to="/terms">Terms</router-link>
      <button type="button" @click="askAgain">Cookie settings</button>
    </nav>
  </footer>
</template>

<style scoped>
.foot {
  flex: none; position: relative; z-index: 4; margin-top: auto; min-height: var(--footer); padding: 0 28px;
  display: flex; flex-wrap: wrap; align-items: center; gap: 0 24px;
  font-size: 0.8125rem; color: var(--ink-soft); background: var(--panel);
}
nav { display: flex; flex-wrap: wrap; gap: 0 20px; margin-left: auto; }
a, button { padding: 0; display: inline-flex; align-items: center; min-height: var(--footer); color: inherit; }
a { text-decoration: none; }
@media (hover: hover) { a:hover, button:hover { color: var(--link); text-decoration: underline; text-underline-offset: 0.2em; } }
@media (max-width: 47.4375em) { .foot { padding: 8px 14px; } nav { margin-left: 0; width: 100%; } }
</style>
