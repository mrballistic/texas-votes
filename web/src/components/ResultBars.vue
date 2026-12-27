<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { formatPercent, formatVotes } from '@/lib/format'
import { inkOf } from '@/lib/looks'
import { PARTY_NAMES } from '@/lib/parties'
import { bars, leading } from '@/lib/rows'
import type { ContestResult, Theme } from '@/lib/types'

const props = defineProps<{ result: ContestResult; unit: string | null; theme: Theme }>()
const all = computed(() => bars(props.result, props.unit))
const every = ref(false)
watch(() => props.result.contest_id, () => { every.value = false })
const list = computed(() => (every.value ? all.value : leading(all.value)))
</script>

<template>
  <ol v-if="list.length" class="bars">
    <li v-for="bar in list" :key="bar.index ?? -1">
      <p class="who">
        <b>{{ bar.name }}</b>
        <strong>{{ formatPercent(bar.share) }}</strong>
      </p>
      <div class="rail">
        <i
          :style="{
            transform: `scaleX(${bar.share})`,
            background: bar.index === null ? 'var(--ink-soft)' : inkOf(result, bar.index, theme),
          }"
        />
      </div>
      <p class="small soft">{{ bar.party ? `${PARTY_NAMES[bar.party]}, ` : '' }}{{ formatVotes(bar.votes) }} votes</p>
    </li>
  </ol>
  <button v-if="leading(all).length < all.length" type="button" class="more" :aria-expanded="every" @click="every = !every">
    {{ every ? 'Show fewer' : `Show all ${all.length}` }}
  </button>
  <p v-if="!all.length" class="soft">No votes for this contest here.</p>
</template>

<style scoped>
.bars { display: grid; gap: 10px; }
.more { padding: 0; min-height: 44px; margin-bottom: -10px; color: var(--link); font-size: 0.875rem; text-decoration: underline; text-underline-offset: 0.2em; }
.who { display: grid; grid-template-columns: 1fr auto; align-items: baseline; gap: 0 8px; }
.who strong { font-size: 1.375rem; font-weight: 700; line-height: 1.2; }
.rail { height: 10px; margin: 4px 0; overflow: hidden; border-radius: 2px; background: var(--line); }
.rail i { display: block; height: 100%; transform-origin: left; transition: transform 700ms var(--arrive), background-color 300ms; }
</style>
