<script setup lang="ts">
import { mdiClose, mdiMagnifyPlusOutline } from '@mdi/js'
import { computed, ref, watch } from 'vue'
import { useAsync } from '@/composables/useAsync'
import { data } from '@/lib/data'
import { formatDate, formatPercent, formatVotes } from '@/lib/format'
import { trend } from '@/lib/rows'
import type { ContestResult, IndexOffice, Theme } from '@/lib/types'
import { useView } from '@/stores/view'
import ResultBars from './ResultBars.vue'
import TrendCharts from './TrendCharts.vue'

const props = defineProps<{
  result: ContestResult
  theme: Theme
  placeName: (id: string) => string
}>()
const emit = defineEmits<{ close: []; zoom: [] }>()
const view = useView()

const OFFICES: [IndexOffice, string][] = [['president', 'President'], ['governor', 'Governor'], ['us-senate', 'US Senate']]
const office = ref<IndexOffice>('president')
watch(() => view.contest.id, (id) => {
  const match = OFFICES.find(([o]) => o === id)
  if (match) office.value = match[0]
}, { immediate: true })

const unit = computed(() =>
  props.result.geography === view.geography ? view.unit : null)
const title = computed(() => (unit.value ? props.placeName(unit.value) : /-\d+$/.test(props.result.contest_id) ? 'Whole district' : 'Statewide'))
const total = computed(() => {
  const votes = unit.value ? props.result.votes[props.result.units.indexOf(unit.value)] : props.result.statewide
  return votes?.reduce((sum, v) => sum + v, 0) ?? 0
})

/** Precinct trends exist for the newest precinct lines only. */
const oldLines = computed(() =>
  view.geography === 'precinct' && view.election.vintage !== view.manifest?.base_vintage)
const series = useAsync(() => {
  const county = view.unit?.match(/\d{5}/)?.[0]
  return county && !oldLines.value ? data.series(view.geography, office.value, county) : null
})
const history = computed(() =>
  series.value.value && view.unit ? trend(series.value.value, view.unit) : null)

const leftOut = computed(() => {
  const missing = props.result.omitted_votes ?? 0
  const share = missing / (missing + props.result.statewide.reduce((sum, v) => sum + v, 0))
  return share > 0.005 ? share : 0
})
const unverified = computed(() =>
  props.result.omitted_votes === null && view.contest.index && view.election.type === 'general')
const sources = computed(() =>
  props.result.sources.map((id) => view.manifest?.sources.find((s) => s.id === id)?.name ?? id).join('; '))

function showElection(id: string): void {
  view.selectElection(id, office.value)
}
</script>

<template>
  <section class="panel" :aria-label="`Results: ${title}`">
    <header>
      <h2>{{ title }}</h2>
      <div v-if="unit" class="tools">
        <button type="button" aria-label="Zoom to this place" title="Zoom to this place" @click="emit('zoom')"><v-icon :icon="mdiMagnifyPlusOutline" /></button>
        <button type="button" aria-label="Clear selection" title="Clear selection" @click="emit('close')"><v-icon :icon="mdiClose" /></button>
      </div>
    </header>
    <p class="total">{{ formatVotes(total) }} votes cast</p>
    <p v-if="leftOut" class="note">Precinct figures leave out some minor-party votes: {{ formatPercent(leftOut) }} of this contest statewide.</p>
    <p v-if="unverified" class="note">Not yet checked against an official statewide total.</p>
    <ResultBars :result="result" :unit="unit" :theme="theme" />

    <template v-if="unit">
      <h3>Over time</h3>
      <div class="tabs" role="tablist" aria-label="Office">
        <button
          v-for="[id, name] in OFFICES" :key="id" type="button" role="tab" :aria-selected="office === id"
          @click="office = id"
        >{{ name }}</button>
      </div>
      <div class="history" :aria-busy="series.loading.value">
        <p v-if="oldLines" class="soft">Trends follow today’s precincts. Choose a 2012 or later election, then pick a precinct.</p>
        <p v-else-if="series.failed.value" class="soft">
          This chart failed to load. <button type="button" class="retry" @click="series.retry">Retry</button>
        </p>
        <TrendCharts v-else-if="history" :trend="history" :theme="theme" :current="view.election.id" @select="showElection" />
        <p v-else-if="!series.loading.value" class="soft">No results on file for this place and office.</p>
      </div>
      <p v-if="view.geography === 'precinct' && history" class="small soft">
        Each point is the precinct that contained this precinct’s center at that election. Precinct lines change between elections.
      </p>
    </template>
    <p v-else class="soft hint">Pick a {{ view.geography }} on the map to see how it voted over time.</p>

    <footer class="small soft">
      <p v-if="view.geography === 'precinct'">Votes from each election are shown on later precinct lines, so older figures are estimates.</p>
      <p>Source: {{ sources }}.</p>
      <p>
        Unofficial. For official results, see the Texas Secretary of State.
        <template v-if="view.manifest">Data built {{ formatDate(view.manifest.build_date.slice(0, 10)) }}.</template>
      </p>
    </footer>
  </section>
</template>

<style scoped>
.panel { background: var(--panel); padding: 22px 24px; overflow-y: auto; overscroll-behavior: contain; scrollbar-width: thin; }
header { display: flex; align-items: start; gap: 8px; }
h2 { flex: 1; font-size: 1.75rem; font-weight: 750; }
h3 { font-size: 1.125rem; margin: 28px 0 8px; }
.tools { display: flex; margin: -7px -10px 0 0; }
.tools button { width: 44px; height: 44px; border-radius: var(--radius); }
.tools button:hover { background: var(--panel-raised); }
.total { margin: 4px 0 18px; }
.note { margin: -8px 0 16px; padding: 8px 10px; font-size: 0.875rem; background: var(--panel-raised); border-radius: 4px; }
.tabs { display: flex; gap: 4px; margin-bottom: 10px; }
.tabs button { min-height: 36px; padding: 0 10px; white-space: nowrap; border-radius: 4px; font-weight: 600; font-size: 0.875rem; background: var(--panel-raised); }
.tabs button[aria-selected='true'] { background: var(--go); color: var(--go-ink); }
.history { min-height: 290px; }
.history[aria-busy='true'] { opacity: 0.5; }
.retry { color: var(--link); text-decoration: underline; }
.hint { margin-top: 24px; }
@media (pointer: coarse) { .tabs button { min-height: 44px; } }
footer { margin-top: 24px; display: grid; gap: 6px; }
</style>
