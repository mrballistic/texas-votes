<script setup lang="ts">
import { computed } from 'vue'
import { type Step, STEP_LABELS } from '@/lib/classify'
import { classifyUnit } from '@/lib/classify'
import { colorOf, NO_DATA, TIE } from '@/lib/looks'
import { PARTY_NAMES } from '@/lib/parties'
import type { ContestResult, Theme } from '@/lib/types'

const props = defineProps<{ result: ContestResult; theme: Theme; flat: boolean; /** How many places the map draws. */ places: number }>()
const STEPS: Step[] = [0, 1, 2, 3, 4]

const outcomes = computed(() => props.result.votes.map(classifyUnit))
const leaders = computed(() => {
  const found = new Set(outcomes.value.flatMap((o) => (o.kind === 'win' ? [o.leader] : [])))
  const primary = /_(primary|runoff)-/.test(props.result.election_id)
  const seen = new Set<string>()
  return props.result.candidates.flatMap(({ name, party }, i) => {
    const label = primary ? name : PARTY_NAMES[party]
    if (!found.has(i) || seen.has(label)) return []
    seen.add(label)
    return [{ label, colors: STEPS.map((s) => colorOf(props.result, i, s, props.theme)) }]
  }).slice(0, 5)
})
/** A district’s race leaves the rest of the state gray. */
const empty = computed(() => props.result.contest_id.startsWith('us-house-') || outcomes.value.length < props.places || outcomes.value.some((o) => o.kind === 'none'))
const tied = computed(() => outcomes.value.some((o) => o.kind === 'tie'))
</script>

<template>
  <figure class="legend" aria-label="Legend">
    <ul>
      <li v-for="{ label, colors } in leaders" :key="label">
        <span class="ramp" aria-hidden="true">
          <i v-for="(color, s) in colors" :key="s" :style="{ background: color }" :title="STEP_LABELS[s]" />
        </span>
        {{ label }} lead
      </li>
      <li class="scale"><span class="ramp"><b>0</b><b>5</b><b>15</b><b>30</b><b>50</b></span>points ahead</li>
      <li v-if="tied"><i class="chip" :style="{ background: TIE[theme] }" />Tie</li>
      <li v-if="empty"><i class="chip" :style="{ background: NO_DATA[theme] }" />No votes for this contest</li>
    </ul>
    <p>{{ flat ? 'Switch to 3D to see votes cast' : 'Taller means more votes' }}</p>
  </figure>
</template>

<style scoped>
.legend { font-size: 0.8125rem; }
ul { display: grid; gap: 5px; margin-bottom: 7px; }
li { display: flex; align-items: center; gap: 10px; }
.ramp { display: flex; flex: none; width: var(--ramp, 150px); }
/* The map fades its colors this way too. */
.ramp i, .chip { transition: background-color 900ms cubic-bezier(0.25, 1, 0.5, 1); }
.ramp i { flex: 1; height: 11px; }
.scale { margin-top: -5px; }
.scale b { flex: 1; font-weight: 500; font-size: 0.75rem; }
.chip { width: 30px; height: 11px; }
p { font-weight: 600; }
</style>
