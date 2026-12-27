<script setup lang="ts">
import { computed } from 'vue'
import type { Theme } from '@/lib/types'

/** The horizon behind the map. It lowers as the map tilts and leaves as you zoom in. */
const props = defineProps<{ theme: Theme; tilt: number; away: number }>()
const style = computed(() => ({ '--tilt': props.tilt, '--away': props.away }))
</script>

<template>
  <div class="scene" :class="theme" :style="style" aria-hidden="true">
    <div class="ground dusk-only" />
    <div class="ground day-only" />
    <div class="sky">
      <div class="air dusk-only" />
      <div class="air day-only" />
      <div class="sun" />
    </div>
    <div class="haze dusk-only" />
    <div class="haze day-only" />
  </div>
</template>

<style scoped>
.scene {
  --horizon: calc(var(--header) + (var(--sky-min, 28px) + var(--sky-more, 62px) * var(--tilt)) * (1 - var(--away)));
  position: absolute; inset: 0; overflow: hidden;
}
.scene > *, .air, .sun { position: absolute; left: 0; right: 0; }
.ground { inset: 0; }
.ground.dusk-only {
  background: linear-gradient(#4b2c55 var(--horizon), #261a40 calc(var(--horizon) + 32%), #150f2c);
}
.ground.day-only {
  background: linear-gradient(#f3d3bd var(--horizon), #efe0de calc(var(--horizon) + 34%), #e6e1ef);
}
.sky { top: 0; height: var(--horizon); overflow: hidden; }
.air { top: 0; height: calc(var(--header) + 90px); }
.air.dusk-only { background: linear-gradient(#170f3d, #46278a 40%, #a4519f 72%, #f59a86); }
.air.day-only { background: linear-gradient(#8b9ff0, #c9c3f5 55%, #ffe3cf); }
.sun {
  left: 34%; right: auto; width: 110vw; height: 420px; margin-left: -55vw; bottom: -210px;
  background: radial-gradient(closest-side, #fff0c2, #ffc37a 14%, #f58f6a99 34%, transparent 72%);
  opacity: calc(1 - var(--away)); transition: transform var(--sunset), opacity var(--sunset);
}
.day .sun { transform: translate(30vw, -190px) scale(0.5); opacity: 0; }
/* On narrow screens the sun rises behind the links. A little night above it keeps them readable. */
@media (max-width: 59.9375em) {
  .sky::after {
    content: ''; position: absolute; inset: 0 0 auto; height: calc(var(--header) + 24px); transition: opacity var(--sunset);
    background: linear-gradient(#170f3dd9 calc(100% - 34px), transparent);
  }
  .day .sky::after { opacity: 0; }
}
.haze { top: var(--horizon); height: 300px; opacity: calc(1 - var(--away)); }
.haze.dusk-only { background: radial-gradient(60% 100% at 34% 0, #ff9f7a77, transparent 75%); }
.haze.day-only { background: linear-gradient(#fff0dc99, transparent); }
.dusk-only, .day-only { transition: opacity var(--sunset); }
.day .dusk-only, .dusk .day-only { opacity: 0; }
</style>
