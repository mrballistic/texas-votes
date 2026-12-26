<script setup lang="ts">
import { computed } from 'vue'
import { formatPercent, formatVotes } from '@/lib/format'
import { inkOf } from '@/lib/looks'
import { PARTY_NAMES } from '@/lib/parties'
import { bars } from '@/lib/rows'
import type { ContestResult, Theme } from '@/lib/types'

const props = defineProps<{ result: ContestResult; unit: string | null; theme: Theme }>()
const list = computed(() => bars(props.result, props.unit))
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
  <p v-else class="soft">No votes for this contest here.</p>
</template>

<style scoped>
.bars { display: grid; gap: 14px; }
.who { display: grid; grid-template-columns: 1fr auto; align-items: baseline; gap: 0 8px; }
.who strong { font-size: 1.375rem; font-weight: 700; line-height: 1.2; }
.rail { height: 10px; margin: 4px 0; overflow: hidden; border-radius: 2px; background: var(--line); }
.rail i { display: block; height: 100%; transform-origin: left; transition: transform 700ms var(--arrive), background-color 300ms; }
</style>
