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

const props = defineProps<{ lines: readonly { plan: string; points: readonly GapPoint[] }[]; current: string; theme: Theme }>()
const emit = defineEmits<{ select: [election: string] }>()
const asTable = ref(false)
const root = useTemplateRef('root')
const W = useWidth(root, 640)
const H = 240
const LEFT = 12
const RIGHT = 126

/** Every election either plan has a score for. */
const points = computed(() => [...new Map(props.lines.flatMap((l) => l.points).map((p) => [p.election, p])).values()]
  .toSorted((a, b) => a.date.localeCompare(b.date)))
const of = (plan: { points: readonly GapPoint[] }, election: string): GapPoint | undefined => plan.points.find((p) => p.election === election)
const reach = computed(() => Math.max(0.1, (max(props.lines.flatMap((l) => l.points), (p) => Math.abs(p.gap)) ?? 0) * 1.15))
const y = computed(() => scaleLinear().domain([-reach.value, reach.value]).range([H - 26, 10]))
const x = computed(() => {
  const dates = points.value.map((p) => new Date(p.date))
  return scaleUtc().domain([dates[0] ?? new Date(), dates.at(-1) ?? new Date()]).range([LEFT + 12, W.value - RIGHT - 12])
})
const at = (p: GapPoint): number => (points.value.length > 1 ? x.value(new Date(p.date)) : (W.value - RIGHT) / 2)
const path = computed(() => line<GapPoint>().x(at).y((p) => y.value(p.gap)))
const score = (p: GapPoint | undefined): string =>
  p ? `${formatPercent(Math.abs(p.gap))} for ${p.gap >= 0 ? 'Republicans' : 'Democrats'}` : 'Not available'
const words = ({ election, date }: GapPoint): string =>
  `${date.slice(0, 4)}: ` + props.lines.map((l) => (props.lines.length > 1 ? `${l.plan} ` : '') + score(of(l, election))).join(', ')
const ink = (p: GapPoint): string => partyInk(p.gap >= 0 ? 'REP' : 'DEM', props.theme)
/** Whether a year has room under its point; the latest always does. */
const labeled = (i: number): boolean => step.value >= 38 || (points.value.length - 1 - i) % 2 === 0
const step = computed(() => (W.value - RIGHT) / Math.max(1, points.value.length))
</script>

<template>
  <div ref="root">
    <p class="key">
      <template v-if="lines.length > 1">
        <span v-for="(l, i) in lines" :key="l.plan"><svg width="30" height="4" aria-hidden="true"><line x1="0" x2="30" y1="2" y2="2" class="line" :class="{ second: i }" /></svg>{{ l.plan }}</span>
      </template>
      <button type="button" class="toggle" :aria-pressed="asTable" @click="asTable = !asTable">{{ asTable ? 'View as chart' : 'View as table' }}</button>
    </p>
    <table v-if="asTable">
      <thead><tr><th scope="col">Year</th><th v-for="l in lines" :key="l.plan" scope="col">{{ l.plan }}</th></tr></thead>
      <tbody>
        <tr v-for="p in points" :key="p.election"><th scope="row">{{ p.date.slice(0, 4) }}</th><td v-for="l in lines" :key="l.plan">{{ score(of(l, p.election)) }}</td></tr>
      </tbody>
    </table>
    <svg v-else :viewBox="`0 0 ${W} ${H}`" role="group" aria-label="Efficiency gap by election">
      <line class="zero" x1="0" :x2="W - RIGHT" :y1="y(0)" :y2="y(0)" />
      <text :x="W - RIGHT + 8" :y="y(0) + 4">No gap</text>
      <template v-for="[edge, name] in ([[0.07, '7% for Republicans'], [-0.07, '7% for Democrats']] as const)" :key="edge">
        <line class="edge" x1="0" :x2="W - RIGHT" :y1="y(edge)" :y2="y(edge)" />
        <text :x="W - RIGHT + 8" :y="y(edge) + 4">{{ name }}</text>
      </template>
      <path v-for="(l, i) in lines" :key="l.plan" :d="path(l.points) ?? ''" class="line" :class="{ second: i }" />
      <template v-for="l in lines" :key="l.plan">
        <circle v-for="p in l.points" :key="p.election" :cx="at(p)" :cy="y(p.gap)" :r="p.election === current ? 7 : 4.5" :fill="ink(p)" />
      </template>
      <g v-for="(p, i) in points" :key="p.election">
        <text v-if="labeled(i)" :x="at(p)" :y="H - 4" text-anchor="middle">{{ p.date.slice(0, 4) }}</text>
        <rect
          class="hit" role="button" tabindex="0" :aria-label="`${words(p)}. Show this election.`" :x="at(p) - step / 2" y="0"
          :width="step" :height="H" @click="emit('select', p.election)" @keydown.enter="emit('select', p.election)" @keydown.space.prevent="emit('select', p.election)"
        ><title>{{ words(p) }}</title></rect>
      </g>
    </svg>
  </div>
</template>

<style scoped>
.key { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 18px; font-size: 0.875rem; }
.key span { display: inline-flex; align-items: center; gap: 8px; }
.key svg { width: 30px; }
.second { stroke-dasharray: 2 5; stroke-linecap: round; }
.toggle { margin-left: auto; min-height: 44px; color: var(--link); font-size: 0.875rem; text-decoration: underline; text-underline-offset: 0.2em; }
svg { display: block; width: 100%; height: auto; }
text { font-size: 13px; fill: var(--ink-soft); }
.zero { stroke: var(--ink); }
.edge { stroke: var(--ink-soft); stroke-dasharray: 4 4; }
.line { fill: none; stroke: var(--ink-soft); stroke-width: 2; }
circle { stroke: var(--panel); stroke-width: 1.5; }
.hit { fill: transparent; cursor: pointer; }
@media (hover: hover) { .hit:hover { fill: color-mix(in srgb, var(--ink) 8%, transparent); } }
table { width: 100%; border-collapse: collapse; }
th, td { padding: 8px 4px; text-align: left; border-bottom: 1px solid var(--line); font-weight: 400; }
thead th { font-weight: 600; }
</style>
