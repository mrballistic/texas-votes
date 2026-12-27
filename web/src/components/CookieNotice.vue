<script setup lang="ts">
import { nextTick, onMounted, useTemplateRef, watch } from 'vue'
import { asking, choose, type Choice, start } from '@/composables/useConsent'
import { useReturnFocus } from '@/composables/useReturnFocus'

const card = useTemplateRef('card')
const giveBack = useReturnFocus(() => asking.value)
let asked = false
onMounted(() => {
  start()
  asked = true
})
// Only when someone asked for it. On a first visit it must not take the keyboard from the map.
watch(asking, (now) => { if (now && asked) void nextTick(() => card.value?.focus()) })
function answer(choice: Choice): void {
  choose(choice)
  giveBack()
}
</script>

<template>
  <Transition name="consent">
    <section v-if="asking" ref="card" class="consent" aria-label="Analytics cookies" tabindex="-1">
      <p>This site can use Google Analytics cookies to count visits. Nothing goes to Google unless you accept. <router-link to="/privacy">Privacy</router-link></p>
      <div class="choices">
        <button type="button" @click="answer('denied')">Decline</button>
        <button type="button" @click="answer('granted')">Accept</button>
      </div>
    </section>
  </Transition>
</template>

<style scoped>
.consent {
  position: fixed; z-index: 20; right: 24px; bottom: 24px; width: min(380px, 100vw - 24px); padding: 16px 18px 18px;
  font-size: 0.9375rem; color: var(--ink); background: var(--panel); border: 1px solid var(--line); border-radius: var(--radius);
}
.consent:focus { outline: none; }
.choices { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-top: 14px; }
.choices button { min-height: 44px; border-radius: 4px; font-weight: 600; background: var(--panel-raised); }
@media (hover: hover) { .choices button:hover { background: var(--line); } }
.consent-enter-active { transition: opacity 250ms, translate 450ms var(--arrive); }
.consent-leave-active { transition: opacity 150ms; }
.consent-enter-from { opacity: 0; translate: 0 16px; }
.consent-leave-to { opacity: 0; }
/* On Explore it stands over the Gulf, clear of the controls, results and timeline. */
@media (min-width: 60em) {
  .on-explore .consent { right: calc(var(--panel-width) + 30px); bottom: calc(var(--strip) + var(--footer) + 14px); }
}
@media (min-width: 60em) and (max-width: 79.9375em) { .on-explore .consent { right: 350px; width: 300px; } }
@media (max-width: 59.9375em) { .consent { right: 12px; bottom: 12px; } }
</style>
<style>
/* Room to scroll the last of the page clear of the notice. */
@media (max-width: 59.9375em) { body:has(.consent) { padding-bottom: 200px; } }
</style>
