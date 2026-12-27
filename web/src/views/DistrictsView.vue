<script setup lang="ts">
import { mdiChevronDown, mdiFitToScreenOutline, mdiInformationOutline, mdiMinus, mdiPlus } from '@mdi/js'
import { computed, ref, useTemplateRef, watch } from 'vue'
import { useRoute } from 'vue-router'
import GapChart from '@/components/GapChart.vue'
import MapLegend from '@/components/MapLegend.vue'
import PlanMap from '@/components/PlanMap.vue'
import { useAddress } from '@/composables/useAddress'
import { useAsync } from '@/composables/useAsync'
import { useReturnFocus } from '@/composables/useReturnFocus'
import { useAtlasTheme } from '@/composables/useTheme'
import { data } from '@/lib/data'
import {
  CHAMBERS, districtElections, districtResult, type DistrictsState, explain, gapSeries, indexContests, metricRows, type MetricId,
  openDistricts, planInEffect, planLabel, plansOf, toQuery,
} from '@/lib/districts'
import type { Chamber } from '@/lib/types'
import type { Camera } from '@/map/frame'
import type { OutlineUnit } from '@/map/outlines'
import { BAD_LINK } from '@/stores/view'

const route = useRoute()
const { theme } = useAtlasTheme()

const manifest = useAsync(() => data.manifest())
const counties = useAsync(() => data.counties())
const state = ref<DistrictsState | null>(null)
const notice = ref(false)
watch([manifest.value, () => route.query], ([found, query]) => {
  if (!found || route.name !== 'districts') return
  if (state.value && JSON.stringify(query) === JSON.stringify(toQuery(state.value))) return
  state.value = openDistricts(found, query)
  notice.value = state.value.bad
}, { immediate: true })
useAddress('districts', () => (state.value ? toQuery(state.value) : null))

const elections = computed(() => (manifest.value.value ? districtElections(manifest.value.value) : []))
const election = computed(() => elections.value.find((e) => e.id === state.value?.election))
const contests = computed(() => election.value?.contests.filter((c) => c.index) ?? [])
const plans = computed(() => (manifest.value.value && state.value ? plansOf(manifest.value.value, state.value.chamber) : []))
const plan = (id: string | null) => plans.value.find((p) => p.id === id) ?? null
const planA = computed(() => plan(state.value?.a ?? null))
const planB = computed(() => plan(state.value?.b ?? null))
const inEffect = computed(() => plans.value.find((p) => p.elections.includes(state.value?.election ?? ''))?.id)

const metrics = (id: () => string | null | undefined) => {
  const job = useAsync(() => {
    const plan = id()
    return state.value && plan ? data.planMetrics(plan, state.value.election, state.value.contest) : null
  })
  // After a failure the last numbers belong to another election, so they must not stay.
  return { ...job, value: computed(() => (job.failed.value ? null : job.value.value)) }
}
const a = metrics(() => state.value?.a)
const b = metrics(() => state.value?.b)
const index = useAsync(() => (state.value?.a ? data.planIndex(state.value.a) : null))
const indexB = useAsync(() => (state.value?.b ? data.planIndex(state.value.b) : null))
const rows = computed(() => (a.value.value ? metricRows(a.value.value, b.value.value) : []))
const gaps = computed(() => [index.value.value, indexB.value.value].flatMap((found) => {
  const points = found && state.value ? gapSeries(found, state.value.contest) : []
  return found && points.length ? [{ plan: found.plan_id, points }] : []
}))
const seats = computed(() => {
  const [one, two] = [planA.value?.districts, planB.value?.districts]
  return one && two && one !== two ? `Plan A has ${one} districts and Plan B has ${two}, so both parties’ counts can move the same way.` : null
})
const legend = computed(() => {
  const m = a.value.value?.computable ? a.value.value : b.value.value?.computable ? b.value.value : null
  return m ? districtResult({ ...m, districts: m.districts.map((d) => ({ ...d, other: 0 })) }) : null
})

function pickChamber(chamber: Chamber): void {
  if (!state.value || !manifest.value.value) return
  state.value = { ...state.value, chamber, a: planInEffect(manifest.value.value, chamber, state.value.election), b: null }
}
function pickElection(id: string): void {
  if (!state.value) return
  const has = indexContests(elections.value.find((e) => e.id === id))
  const contest = has.includes(state.value.contest) ? state.value.contest : (has.find((c) => c === 'president') ?? has[0] ?? '')
  state.value = { ...state.value, election: id, contest }
}
const picked = (event: Event): string => (event.target as HTMLSelectElement).value

const flat = ref(false)
const first = useTemplateRef('first')
const second = useTemplateRef('second')
const maps = () => [first.value, second.value]
const follow = (other: { follow: (c: Camera) => void } | null, camera: Camera): void => { other?.follow(camera) }
// The maps change size only when the second appears or goes; both then start from the whole state.
watch(() => planB.value === null, () => { maps().forEach((m) => m?.reset()) })

const asked = ref<MetricId | null>(null)
const open = computed({ get: () => asked.value !== null, set: (on) => { if (!on) asked.value = null } })
const back = useReturnFocus(() => open.value)
const help = computed(() => (asked.value ? explain(asked.value, a.value.value?.p1 ?? 'REP', a.value.value?.p2 ?? 'DEM') : null))
const NONE: readonly OutlineUnit[] = []
</script>

<template>
  <main id="main" class="districts">
    <div v-if="manifest.failed.value" class="broken">
      <p>Election data failed to load.</p>
      <v-btn variant="flat" color="primary" @click="manifest.retry">Retry</v-btn>
    </div>
    <v-skeleton-loader v-else-if="!state" type="heading, image, table" aria-label="Loading election data" />
    <template v-else>
      <section class="ask">
        <h1>One election, different lines</h1>
        <p class="lede">Run a statewide race through any set of districts and see who would have carried each one.</p>
        <div class="fields">
          <div class="chambers" role="group" aria-label="Chamber">
            <button
              v-for="(name, id) in CHAMBERS" :key="id" type="button" :aria-pressed="state.chamber === id" @click="pickChamber(id)"
            >{{ name }}</button>
          </div>
          <label>Election
            <span><select :value="state.election" @change="pickElection(picked($event))">
              <option v-for="e in elections" :key="e.id" :value="e.id">{{ e.date.slice(0, 4) }}</option>
            </select><v-icon :icon="mdiChevronDown" size="20" /></span>
          </label>
          <label>Contest
            <span><select v-model="state.contest">
              <option v-for="c in contests" :key="c.id" :value="c.id">{{ c.name }}</option>
            </select><v-icon :icon="mdiChevronDown" size="20" /></span>
          </label>
          <label class="plan">Plan A
            <span><select v-model="state.a">
              <option v-for="p in plans" :key="p.id" :value="p.id" :disabled="!p.has_geometry">
                {{ planLabel(p) }}{{ p.has_geometry ? (p.id === inEffect ? ', in effect' : '') : ', no digital boundaries' }}
              </option>
            </select><v-icon :icon="mdiChevronDown" size="20" /></span>
          </label>
          <label class="plan">Plan B
            <span><select v-model="state.b">
              <option :value="null">None</option>
              <option v-for="p in plans" :key="p.id" :value="p.id" :disabled="!p.has_geometry || p.id === state.a">
                {{ planLabel(p) }}{{ p.has_geometry ? (p.id === inEffect ? ', in effect' : '') : ', no digital boundaries' }}
              </option>
            </select><v-icon :icon="mdiChevronDown" size="20" /></span>
          </label>
        </div>
      </section>

      <section class="maps" :class="{ two: planB }" aria-label="District maps">
        <PlanMap
          v-if="planA" ref="first" :title="planB ? 'Plan A' : ''" :plan="planA" :metrics="a.value.value" :theme="theme" :flat="flat"
          :counties="counties.value.value?.units ?? NONE" @moved="follow(second, $event)"
        />
        <PlanMap
          v-if="planB" ref="second" title="Plan B" :plan="planB" :metrics="b.value.value" :theme="theme" :flat="flat"
          :counties="counties.value.value?.units ?? NONE" @moved="follow(first, $event)"
        />
      </section>
      <div class="under">
        <div class="tools" role="group" aria-label="Map view">
          <button type="button" :aria-pressed="!flat" @click="flat = false">3D</button>
          <button type="button" :aria-pressed="flat" @click="flat = true">Flat</button>
          <button type="button" aria-label="Zoom in" @click="first?.zoomBy(1)"><v-icon :icon="mdiPlus" /></button>
          <button type="button" aria-label="Zoom out" @click="first?.zoomBy(-1)"><v-icon :icon="mdiMinus" /></button>
          <button type="button" aria-label="Reset view" @click="maps().forEach((m) => m?.reset())"><v-icon :icon="mdiFitToScreenOutline" /></button>
        </div>
        <MapLegend v-if="legend" :result="legend" :theme="theme" :flat="flat" :places="0" />
      </div>

      <div class="facts" :class="{ two: planB }">
        <section>
          <h2>How the plan{{ planB ? 's' : '' }} score{{ planB ? '' : 's' }}</h2>
          <p v-if="a.failed.value || b.failed.value" role="alert" class="failed">
            The scores failed to load. <button type="button" @click="a.retry(); b.retry()">Retry</button>
          </p>
          <div v-else class="scroll" tabindex="0" role="region" aria-label="Plan scores">
            <table role="table">
              <thead>
                <tr>
                  <th scope="col">Measure</th>
                  <th scope="col">{{ planB ? `Plan A, ${planA?.id}` : planA?.id }}</th>
                  <template v-if="planB"><th scope="col">Plan B, {{ planB.id }}</th><th scope="col">Difference (B minus A)</th></template>
                </tr>
              </thead>
              <tbody>
                <tr v-for="row in rows" :key="row.id">
                  <th scope="row">
                    <div class="measure">{{ row.name }}
                      <button type="button" class="info" :aria-label="`About ${row.name}`" @click="asked = row.id"><v-icon :icon="mdiInformationOutline" size="20" /></button></div>
                  </th>
                  <td :data-plan="planB ? `Plan A` : undefined">{{ row.a }}</td>
                  <template v-if="planB"><td data-plan="Plan B">{{ row.b ?? 'Loading' }}</td><td data-plan="B minus A">{{ row.difference ?? 'Loading' }}</td></template>
                </tr>
              </tbody>
            </table>
          </div>
          <p v-if="seats" class="small soft">{{ seats }}</p>
          <p class="small soft">District totals are estimates: precinct votes are divided among districts by land area. Codes such as {{ planA?.id ?? 'PLANC2193' }} are the Legislature’s own plan numbers.</p>
        </section>
        <section>
          <h2>Efficiency gap over time</h2>
          <p class="soft">The same lines, run against every election since 1996 for this office. Dashed rules mark the 7% reference.</p>
          <GapChart v-if="gaps.length" :lines="gaps" :current="state.election" :theme="theme" @select="pickElection" />
          <p v-else-if="!index.loading.value" class="soft">No election can be computed for this plan and office.</p>
        </section>
      </div>
    </template>
    <v-dialog v-model="open" max-width="520" aria-labelledby="help-title" @after-leave="back()">
      <div v-if="help" class="help">
        <h2 id="help-title">{{ help.name }}</h2>
        <p>{{ help.meaning }}</p>
        <p class="formula">{{ help.formula }}</p>
        <p v-if="help.sign">{{ help.sign }}</p>
        <p v-if="help.estimate">District totals are estimates: precinct votes are divided among districts by land area.</p>
        <v-btn variant="flat" color="primary" @click="open = false">Close</v-btn>
      </div>
    </v-dialog>
    <v-snackbar v-model="notice" :timeout="6000" color="surface-variant" location="top">{{ BAD_LINK }}</v-snackbar>
  </main>
</template>

<style scoped>
.districts { padding-bottom: 48px; }
.ask, .under, .facts { padding-inline: 28px; }
/* The heading is the sky; the maps below it are the ground. */
.ask { margin-top: calc(-1 * var(--header)); padding-block: calc(var(--header) + 26px) 34px; color: var(--sky-ink); position: relative; }
.ask::before, .ask::after { content: ''; position: absolute; inset: 0; transition: opacity var(--sunset); }
.ask::before { background: linear-gradient(#170f3d, #35206f 48%, #6d3789 80%, #c0637f 93%, #f59a86); }
.ask::after { background: linear-gradient(#8b9ff0, #c9c3f5 62%, #ffe3cf); }
[data-theme='dusk'] .ask::after, [data-theme='day'] .ask::before { opacity: 0; }
.ask > * { position: relative; z-index: 1; }
.ask .chambers, .ask select { background: var(--panel); color: var(--ink); }
.ask label .v-icon { color: var(--ink); }
h1 { font-size: 2.25rem; font-weight: 750; letter-spacing: -0.025em; }
.lede { margin-top: 8px; max-width: 60ch; }
.fields { display: flex; flex-wrap: wrap; align-items: end; gap: 14px 18px; margin-top: 22px; }
.chambers, .tools { display: flex; padding: 3px; background: var(--panel-raised); border-radius: var(--radius); }
.chambers button, .tools button { min-height: 44px; min-width: 44px; padding: 0 14px; border-radius: 4px; font-weight: 600; font-size: 0.9375rem; }
.tools button { padding: 0 10px; }
@media (hover: hover) { .chambers button:hover, .tools button:hover { background: var(--line); } }
.chambers button[aria-pressed='true'], .tools button[aria-pressed='true'] { background: var(--go); color: var(--go-ink); }
label { display: grid; gap: 4px; font-size: 0.875rem; }
label span { position: relative; display: block; }
label .v-icon { position: absolute; right: 10px; top: 14px; pointer-events: none; }
select { font: inherit; font-size: 1rem; font-weight: 600; color: inherit; appearance: none; background: var(--panel-raised); border: 0; border-radius: var(--radius); min-height: 48px; padding: 0 38px 0 14px; cursor: pointer; width: 100%; text-overflow: ellipsis; }
.maps { display: grid; gap: 3px; height: min(620px, 66svh); }
.maps.two { grid-template-columns: 1fr 1fr; }
.under { display: flex; flex-wrap: wrap; align-items: start; gap: 18px 40px; padding-block: 18px; }
.under :deep(ul) { grid-template-columns: auto auto; column-gap: 32px; }
.under :deep(.scale) { margin-top: 0; }
.facts { display: grid; grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr); gap: 32px 56px; margin-top: 22px; }
.facts.two { grid-template-columns: minmax(0, 1.7fr) minmax(0, 1fr); }
.facts h2 { font-size: 1.5rem; margin-bottom: 10px; }
.scroll { overflow-x: auto; margin-bottom: 10px; }
table { width: 100%; border-collapse: collapse; }
th, td { text-align: left; padding: 7px 16px 7px 0; border-bottom: 1px solid var(--line); vertical-align: middle; }
thead th { font-size: 0.875rem; font-weight: 600; color: var(--ink-soft); }
tbody th { font-weight: 500; }
td { font-weight: 650; }
.measure { display: flex; align-items: center; justify-content: space-between; gap: 6px; line-height: 1.25; }
.info { flex: none; min-width: 44px; min-height: 44px; color: var(--link); border-radius: 50%; vertical-align: middle; }
@media (hover: hover) { .info:hover { background: var(--panel-raised); } }
.failed { color: var(--alarm); }
.failed button { min-height: 44px; color: var(--link); text-decoration: underline; }
.help { background: var(--panel); padding: 26px; border-radius: var(--radius); display: grid; gap: 14px; justify-items: start; }
.formula { justify-self: stretch; padding: 12px 14px; background: var(--panel-raised); border-radius: 4px; font-weight: 600; }
.broken { min-height: 60svh; display: grid; place-content: center; justify-items: center; gap: 14px; }
/* Both plans share a row, so neither is stranded. */
@media (max-width: 79.9375em) { .fields { max-width: 860px; } .fields label { flex: 1 1 auto; } .fields .plan { flex-basis: 40%; } }
@media (max-width: 59.9375em) {
  .ask, .under, .facts { padding-inline: 14px; }
  h1 { font-size: 1.75rem; }
  .maps.two { grid-template-columns: 1fr; grid-auto-rows: 1fr; height: max(720px, 88svh); }
  .facts, .facts.two { grid-template-columns: minmax(0, 1fr); }
}
@media (max-width: 34.9375em) { .under :deep(ul) { grid-template-columns: auto; } .maps { height: 54svh; } }
@media (max-width: 43.6875em) {
  .fields .plan { flex-basis: 100%; }
  /* Three columns of words do not fit a phone: each measure becomes its own block. */
  .two table, .two tbody { display: block; }
  .two thead { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  .two tbody tr { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0 12px; padding-block: 6px 14px; border-bottom: 1px solid var(--line); }
  .two tbody th { grid-column: 1 / -1; padding: 0; border: 0; }
  .two td { padding: 0; border: 0; font-size: 0.9375rem; line-height: 1.35; }
  .two td::before { content: attr(data-plan); display: block; font-size: 0.8125rem; font-weight: 500; color: var(--ink-soft); }
}
</style>
