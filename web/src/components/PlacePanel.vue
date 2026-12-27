<script setup lang="ts">
import { mdiClose, mdiMagnify, mdiMagnifyPlusOutline } from '@mdi/js'
import { computed, ref, useTemplateRef, watch } from 'vue'
import { useAsync } from '@/composables/useAsync'
import { data } from '@/lib/data'
import { formatDate, formatPercent, formatVotes } from '@/lib/format'
import { trend } from '@/lib/rows'
import type { ContestResult, IndexOffice, Theme } from '@/lib/types'
import { useView } from '@/stores/view'
import FindPlace from './FindPlace.vue'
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

const heading = useTemplateRef('heading')
defineExpose({ focus: () => heading.value?.focus({ preventScroll: true }) })

const unit = computed(() =>
  props.result.geography === view.geography ? view.unit : null)
const district = computed(() => /^us-house-(\d+)/.exec(props.result.contest_id)?.[1])
const title = computed(() => (unit.value ? props.placeName(unit.value) : district.value ? `District ${district.value}` : 'Statewide'))
/** The search shows when nothing is picked, or when asked for. */
const finding = ref(false)
const asTable = ref(false)
watch(() => view.unit, () => { finding.value = false })
const hint = computed(() => {
  if (view.geography === 'county') return 'Find your county, or pick it on the map, to see how it has voted since 1992.'
  if (district.value) return 'Pick a precinct on the map to see how it voted.'
  return view.within ? `Pick a precinct in ${props.placeName(view.within)} to see how it voted.` : 'Zoom in to a city, then pick a precinct to see how it voted.'
})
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
      <h2 ref="heading" tabindex="-1">{{ title }}</h2>
      <div v-if="unit" class="tools">
        <button type="button" aria-label="Find another place" title="Find another place" :aria-expanded="finding" @click="finding = !finding"><v-icon :icon="mdiMagnify" /></button>
        <button type="button" aria-label="Zoom to this place" title="Zoom to this place" @click="emit('zoom')"><v-icon :icon="mdiMagnifyPlusOutline" /></button>
        <button type="button" aria-label="Clear selection" title="Clear selection" @click="emit('close')"><v-icon :icon="mdiClose" /></button>
      </div>
    </header>
    <template v-if="!unit || finding">
      <p v-if="!unit" class="soft hint">{{ hint }}</p>
      <FindPlace :autofocus="finding" @found="view.findCounty" />
    </template>
    <p class="total">{{ formatVotes(total) }} votes cast</p>
    <p v-if="unit && district && view.geography === 'county'" class="note">Only District {{ district }}’s votes in this county are counted here.</p>
    <p v-if="leftOut" class="note">Precinct figures leave out some minor-party votes: {{ formatPercent(leftOut) }} of this contest statewide.</p>
    <p v-if="unverified" class="note">Not yet checked against an official statewide total.</p>
    <ResultBars :result="result" :unit="unit" :theme="theme" />

    <template v-if="unit">
      <div class="over">
        <h3>Over time</h3>
        <button v-if="history" type="button" class="toggle" :aria-pressed="asTable" @click="asTable = !asTable">{{ asTable ? 'View as chart' : 'View as table' }}</button>
      </div>
      <div class="tabs" role="group" aria-label="Office">
        <button
          v-for="[id, name] in OFFICES" :key="id" type="button" :aria-pressed="office === id"
          @click="office = id"
        >{{ name }}</button>
      </div>
      <div class="history" :aria-busy="series.loading.value">
        <p v-if="oldLines" class="soft">Trends follow today’s precincts. Choose a 2012 or later election, then pick a precinct.</p>
        <p v-else-if="series.failed.value" class="soft">
          This chart failed to load. <button type="button" class="retry" @click="series.retry">Retry</button>
        </p>
        <TrendCharts v-else-if="history" :trend="history" :theme="theme" :current="view.election.id" :as-table="asTable" @select="showElection" />
        <p v-else-if="!series.loading.value" class="soft">No results on file for this place and office.</p>
      </div>
      <p v-if="view.geography === 'precinct' && history" class="small soft">
        Each point is the precinct that contained this precinct’s center at that election. Precinct lines change between elections.
      </p>
    </template>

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
h2:focus { outline: none; }
h2 { flex: 1; font-size: 1.75rem; font-weight: 750; }
.over { display: flex; align-items: center; justify-content: space-between; min-height: 44px; margin: 18px 0 2px; }
h3 { font-size: 1.125rem; }
.toggle { min-height: 44px; font-size: 0.8125rem; color: var(--link); text-decoration: underline; text-underline-offset: 0.2em; }
.tools { display: flex; margin: -7px -10px 0 0; }
.tools button { width: 44px; height: 44px; border-radius: var(--radius); }
@media (hover: hover) { .tools button:hover { background: var(--panel-raised); } }
.total { margin: 4px 0 14px; }
.note { margin: -8px 0 16px; padding: 8px 10px; font-size: 0.875rem; background: var(--panel-raised); border-radius: 4px; }
.tabs { display: flex; gap: 4px; margin-bottom: 10px; }
.tabs button { min-height: 36px; padding: 0 10px; white-space: nowrap; border-radius: 4px; font-weight: 600; font-size: 0.875rem; background: var(--panel-raised); }
.tabs button[aria-pressed='true'] { background: var(--go); color: var(--go-ink); }
.history { min-height: 290px; }
.history[aria-busy='true'] { opacity: 0.5; }
.retry { color: var(--link); text-decoration: underline; }
.hint { margin: 6px 0 12px; font-size: 0.9375rem; }
@media (max-width: 79.9375em) and (min-width: 60em) { .panel { padding: 16px 20px; } h2 { font-size: 1.375rem; } .over { margin-top: 4px; } }
/* Little height to spare: tighter rows, so the whole history fits. */
@media (min-width: 60em) and (max-height: 60em) {
  .panel { padding-block: 14px; }
  .total { margin: 0 0 8px; }
  .over { margin: 2px 0 0; }
  .tabs { margin-bottom: 8px; }
  .history { min-height: 210px; }
  .panel :deep(.bars) { gap: 6px; }
  .panel :deep(.rail) { margin: 2px 0; height: 8px; }
}
@media (pointer: coarse) { .tabs button { min-height: 44px; } }
footer { margin-top: 24px; display: grid; gap: 6px; }
</style>
