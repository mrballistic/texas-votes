<script setup lang="ts">
import { max } from 'd3-array'
import { scaleLinear, scaleUtc } from 'd3-scale'
import { line } from 'd3-shape'
import { computed, ref, useTemplateRef } from 'vue'
import { useWidth } from '@/composables/useWidth'
import { partyInk } from '@/lib/colors'
import { formatPercent, formatVotes } from '@/lib/format'
import { PARTY_NAMES } from '@/lib/parties'
import type { Trend, TrendPoint } from '@/lib/rows'
import type { PartyCode, Theme } from '@/lib/types'

const props = defineProps<{ trend: Trend; theme: Theme; current: string }>()
const emit = defineEmits<{ select: [election: string] }>()
const asTable = ref(false)
/** Colors of the smaller parties can look alike, so each also has its own dash. */
const DASH: Partial<Record<PartyCode, string>> = { LIB: '7 4', GRN: '1 5', IND: '8 4 1 4', WRI: '3 3', OTH: '3 3' }

const root = useTemplateRef('root')
const W = useWidth(root, 332)
const SHARE_H = 168
const TOTAL_H = 84
const RIGHT = 38

const elections = computed(() => props.trend.totals)
const x = computed(() => {
  const dates = elections.value.map((e) => new Date(e.date))
  return scaleUtc().domain([dates[0] ?? new Date(), dates.at(-1) ?? new Date()]).range([10, W.value - RIGHT - 8])
})
const highest = computed(() =>
  max(props.trend.lines.flatMap((l) => l.points.map((p) => p?.share ?? 0))) ?? 1)
const y = computed(() => scaleLinear().domain([0, Math.min(1, Math.ceil(highest.value * 4) / 4)]).range([SHARE_H - 4, 8]))
const yTotal = computed(() =>
  scaleLinear().domain([0, max(elections.value, (e) => e.total ?? 0) ?? 1]).nice(2).range([TOTAL_H - 20, 8]))
const path = computed(() =>
  line<TrendPoint | null>().defined((p) => p !== null)
    .x((p) => x.value(new Date(p?.date ?? 0))).y((p) => y.value(p?.share ?? 0)))
const at = (date: string): number => x.value(new Date(date))
const here = computed(() => elections.value.find((e) => e.election === props.current))
const step = computed(() => (W.value - RIGHT) / Math.max(1, elections.value.length))
const years = computed(() => {
  const list = elections.value
  const every = Math.ceil(list.length / 5)
  return list.filter((_, i) => (list.length - 1 - i) % every === 0)
})
const summary = (e: { election: string; date: string; total: number | null }): string => {
  const shares = props.trend.lines.flatMap(({ party, points }) => {
    const p = points.find((q) => q?.election === e.election)
    return p ? [`${PARTY_NAMES[party]} ${formatPercent(p.share)}`] : []
  })
  return `${e.date.slice(0, 4)}: ${shares.join(', ')}. ${formatVotes(e.total ?? 0)} votes. Show this election.`
}
</script>

<template>
  <div ref="root" class="charts">
    <p class="key">
      <span v-for="{ party } in trend.lines" :key="party"><svg width="24" height="4" aria-hidden="true"><line class="line" x1="1" x2="23" y1="2" y2="2" :stroke-dasharray="DASH[party]" :style="{ color: partyInk(party, theme) }" /></svg>{{ PARTY_NAMES[party] }}</span>
      <button type="button" class="toggle" :aria-pressed="asTable" @click="asTable = !asTable">
        {{ asTable ? 'View as chart' : 'View as table' }}
      </button>
    </p>
    <table v-if="asTable">
      <thead><tr><th scope="col">Year</th><th v-for="{ party } in trend.lines" :key="party" scope="col">{{ PARTY_NAMES[party] }}</th><th scope="col">Votes</th></tr></thead>
      <tbody>
        <tr v-for="(e, i) in elections" :key="e.election">
          <th scope="row">{{ e.date.slice(0, 4) }}</th>
          <td v-for="{ party, points } in trend.lines" :key="party">{{ points[i] ? formatPercent(points[i].share) : 'None' }}</td>
          <td>{{ e.total ? formatVotes(e.total) : 'None' }}</td>
        </tr>
      </tbody>
    </table>
    <template v-else>
      <svg :viewBox="`0 0 ${W} ${SHARE_H + TOTAL_H + 14}`" role="group" aria-label="Share of votes by party, and votes cast, by election">
        <g class="grid">
          <template v-for="t in y.ticks(4)" :key="t">
            <line x1="0" :x2="W - RIGHT" :y1="y(t)" :y2="y(t)" />
            <text :x="W - RIGHT + 6" :y="y(t) + 4">{{ Math.round(t * 100) }}%</text>
          </template>
        </g>
        <line v-if="here" class="now" :x1="at(here.date)" :x2="at(here.date)" y1="4" :y2="SHARE_H + TOTAL_H - 6" />
        <g v-for="{ party, points } in trend.lines" :key="party" :style="{ color: partyInk(party, theme) }">
          <path :d="path(points) ?? ''" class="line" :stroke-dasharray="DASH[party]" />
          <template v-for="p in points" :key="p?.election">
            <circle v-if="p" :cx="at(p.date)" :cy="y(p.share)" :r="p.election === current ? 5 : 3" />
          </template>
        </g>
        <g :transform="`translate(0 ${SHARE_H + 14})`">
          <template v-for="e in elections" :key="e.election">
            <rect
              v-if="e.total" class="total" :class="{ on: e.election === current }" :x="at(e.date) - 6" width="12"
              :y="yTotal(e.total)" :height="TOTAL_H - 20 - yTotal(e.total)"
            />
          </template>
          <text :x="W - RIGHT + 6" :y="yTotal(yTotal.domain()[1] ?? 0) + 6">{{ yTotal.tickFormat(2, '~s')(yTotal.domain()[1] ?? 0) }}</text>
          <text :x="W - RIGHT + 6" :y="TOTAL_H - 18">votes</text>
          <text v-for="e in years" :key="e.election" :x="at(e.date)" :y="TOTAL_H - 2" text-anchor="middle">{{ e.date.slice(0, 4) }}</text>
        </g>
        <rect
          v-for="e in elections" :key="e.election" class="hit" role="button" tabindex="0" :aria-label="summary(e)"
          :x="at(e.date) - step / 2" y="0" :width="step" :height="SHARE_H + TOTAL_H - 4"
          @click="emit('select', e.election)" @keydown.enter="emit('select', e.election)" @keydown.space.prevent="emit('select', e.election)"
        ><title>{{ summary(e) }}</title></rect>
      </svg>
    </template>
  </div>
</template>

<style scoped>
.key { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 14px; font-size: 0.8125rem; margin-bottom: 6px; }
.key span { display: inline-flex; align-items: center; gap: 6px; }
.key svg { width: 24px; }
.toggle { margin-left: auto; min-height: 32px; color: var(--link); text-decoration: underline; text-underline-offset: 0.2em; }
@media (pointer: coarse) { .toggle { min-height: 44px; } }
svg { display: block; width: 100%; height: auto; overflow: visible; }
text { font-size: 12px; fill: var(--ink-soft); }
.grid line { stroke: var(--line); }
.now { stroke: var(--ink); stroke-dasharray: 2 3; }
.line { fill: none; stroke: currentcolor; stroke-width: 2.5; stroke-linejoin: round; stroke-linecap: round; }
circle { fill: currentcolor; stroke: var(--panel); stroke-width: 1.5; transition: r 200ms; }
.total { fill: var(--ink-soft); opacity: 0.55; }
.total.on { fill: var(--go); opacity: 1; }
.hit { fill: transparent; cursor: pointer; }
@media (hover: hover) { .hit:hover { fill: color-mix(in srgb, var(--ink) 9%, transparent); } }
table { width: 100%; border-collapse: collapse; font-size: 0.875rem; }
th, td { padding: 5px 4px; text-align: right; border-bottom: 1px solid var(--line); font-weight: 400; }
th:first-child { text-align: left; }
thead th { font-weight: 600; }
</style>
