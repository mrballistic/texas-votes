<script setup lang="ts">
import { computed, useTemplateRef } from 'vue'
import { formatPercent, formatVotes } from '@/lib/format'
import { inkOf } from '@/lib/looks'
import { bars } from '@/lib/rows'
import type { ContestResult, Theme } from '@/lib/types'

const props = defineProps<{ result: ContestResult; unit: string; name: string; x: number; y: number; theme: Theme; /** Two leaders and nothing else, where room is short. */ brief?: boolean }>()
const box = useTemplateRef<HTMLDivElement>('box')
const all = computed(() => bars(props.result, props.unit))
const top = computed(() => all.value.filter((b) => b.index !== null).slice(0, props.brief ? 2 : 3))
const total = computed(() => all.value.reduce((sum, b) => sum + b.votes, 0))
const flip = computed(() => {
  const room = box.value?.parentElement
  return { left: props.x > (room?.clientWidth ?? 1200) * 0.55, up: props.y > (room?.clientHeight ?? 700) * 0.5 }
})
const style = computed(() => ({
  transform: `translate(${props.x + (flip.value.left ? -16 : 16)}px, ${props.y + (flip.value.up ? -14 : 18)}px) ` +
    `translate(${flip.value.left ? '-100%' : '0'}, ${flip.value.up ? '-100%' : '0'})`,
}))
</script>

<template>
  <div ref="box" class="tip" :style="style" aria-hidden="true">
    <p class="name">{{ name }}</p>
    <ul v-if="top.length">
      <li v-for="bar in top" :key="bar.name">
        <i :style="{ background: inkOf(result, bar.index ?? 0, theme) }" />
        <span>{{ bar.name }} <small>({{ bar.party }})</small></span>
        <b>{{ formatPercent(bar.share) }}</b>
        <span class="soft">{{ formatVotes(bar.votes) }}</span>
      </li>
    </ul>
    <p v-if="!brief || !top.length" class="small soft">{{ top.length ? `${formatVotes(total)} votes cast` : 'No votes for this contest.' }}</p>
  </div>
</template>

<style scoped>
.tip {
  position: absolute; left: 0; top: 0; z-index: 6; pointer-events: none; padding: 10px 12px; min-width: 210px;
  background: var(--panel); border: 1px solid var(--line); border-radius: var(--radius); font-size: 0.875rem;
}
.name { font-weight: 700; margin-bottom: 4px; }
ul { display: grid; gap: 2px; margin-bottom: 4px; }
li { display: grid; grid-template-columns: 9px 1fr auto auto; align-items: center; gap: 8px; }
li i { width: 9px; height: 9px; }
</style>
