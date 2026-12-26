<script setup lang="ts">
import { max } from 'd3-array'
import { scaleLinear, scaleUtc } from 'd3-scale'
import { line } from 'd3-shape'
import { computed, ref, useTemplateRef } from 'vue'
import { useWidth } from '@/composables/useWidth'
import { partyInk } from '@/lib/colors'
import type { GapPoint } from '@/lib/districts'
import { formatPercent } from '@/lib/format'
import type { Theme } from '@/lib/types'

const props = defineProps<{ points: readonly GapPoint[]; current: string; theme: Theme }>()
const emit = defineEmits<{ select: [election: string] }>()
const asTable = ref(false)
const root = useTemplateRef('root')
const W = useWidth(root, 640)
const H = 240
const LEFT = 12
const RIGHT = 126

const reach = computed(() => Math.max(0.1, (max(props.points, (p) => Math.abs(p.gap)) ?? 0) * 1.15))
const y = computed(() => scaleLinear().domain([-reach.value, reach.value]).range([H - 26, 10]))
const x = computed(() => {
  const dates = props.points.map((p) => new Date(p.date))
  return scaleUtc().domain([dates[0] ?? new Date(), dates.at(-1) ?? new Date()]).range([LEFT + 12, W.value - RIGHT - 12])
})
const at = (p: GapPoint): number => (props.points.length > 1 ? x.value(new Date(p.date)) : (W.value - RIGHT) / 2)
const path = computed(() => line<GapPoint>().x(at).y((p) => y.value(p.gap))(props.points) ?? '')
const words = (p: GapPoint): string =>
  `${p.date.slice(0, 4)}: ${formatPercent(Math.abs(p.gap))} for ${p.gap >= 0 ? 'Republicans' : 'Democrats'}`
const ink = (p: GapPoint): string => partyInk(p.gap >= 0 ? 'REP' : 'DEM', props.theme)
/** Whether a year has room under its point; the latest always does. */
const labeled = (i: number): boolean => step.value >= 38 || (props.points.length - 1 - i) % 2 === 0
const step = computed(() => (W.value - RIGHT) / Math.max(1, props.points.length))
</script>

<template>
  <div ref="root">
    <button type="button" class="toggle" :aria-pressed="asTable" @click="asTable = !asTable">{{ asTable ? 'View as chart' : 'View as table' }}</button>
    <table v-if="asTable">
      <thead><tr><th scope="col">Year</th><th scope="col">Efficiency gap</th></tr></thead>
      <tbody>
        <tr v-for="p in points" :key="p.election"><th scope="row">{{ p.date.slice(0, 4) }}</th><td>{{ words(p).slice(6) }}</td></tr>
      </tbody>
    </table>
    <svg v-else :viewBox="`0 0 ${W} ${H}`" role="group" aria-label="Efficiency gap by election">
      <line class="zero" x1="0" :x2="W - RIGHT" :y1="y(0)" :y2="y(0)" />
      <text :x="W - RIGHT + 8" :y="y(0) + 4">No gap</text>
      <template v-for="[edge, name] in ([[0.07, '7% for Republicans'], [-0.07, '7% for Democrats']] as const)" :key="edge">
        <line class="edge" x1="0" :x2="W - RIGHT" :y1="y(edge)" :y2="y(edge)" />
        <text :x="W - RIGHT + 8" :y="y(edge) + 4">{{ name }}</text>
      </template>
      <path :d="path" class="line" />
      <g v-for="(p, i) in points" :key="p.election">
        <circle :cx="at(p)" :cy="y(p.gap)" :r="p.election === current ? 7 : 4.5" :fill="ink(p)" />
        <text v-if="labeled(i)" :x="at(p)" :y="H - 4" text-anchor="middle">{{ p.date.slice(0, 4) }}</text>
        <rect
          class="hit" role="button" tabindex="0" :aria-label="`${words(p)}. Show this election.`" :x="at(p) - step / 2" y="0"
          :width="step" :height="H" @click="emit('select', p.election)" @keydown.enter="emit('select', p.election)"
        ><title>{{ words(p) }}</title></rect>
      </g>
    </svg>
  </div>
</template>

<style scoped>
.toggle { display: block; margin-left: auto; min-height: 44px; color: var(--link); font-size: 0.875rem; text-decoration: underline; text-underline-offset: 0.2em; }
svg { display: block; width: 100%; height: auto; }
text { font-size: 12.5px; fill: var(--ink-soft); }
.zero { stroke: var(--ink); }
.edge { stroke: var(--ink-soft); stroke-dasharray: 4 4; }
.line { fill: none; stroke: var(--ink-soft); stroke-width: 2; }
circle { stroke: var(--panel); stroke-width: 1.5; }
.hit { fill: transparent; cursor: pointer; }
.hit:hover { fill: color-mix(in srgb, var(--ink) 8%, transparent); }
table { width: 100%; border-collapse: collapse; }
th, td { padding: 8px 4px; text-align: left; border-bottom: 1px solid var(--line); font-weight: 400; }
thead th { font-weight: 600; }
</style>
