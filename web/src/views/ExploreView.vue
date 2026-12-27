<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, useTemplateRef, watch } from 'vue'
import { useRoute } from 'vue-router'
import BlockMap from '@/components/BlockMap.vue'
import ContestHeading from '@/components/ContestHeading.vue'
import DataTable from '@/components/DataTable.vue'
import FailedNotice from '@/components/FailedNotice.vue'
import MapControls from '@/components/MapControls.vue'
import MapLegend from '@/components/MapLegend.vue'
import MapTooltip from '@/components/MapTooltip.vue'
import PlacePanel from '@/components/PlacePanel.vue'
import SkyScene from '@/components/SkyScene.vue'
import TimelineStrip from '@/components/TimelineStrip.vue'
import { useAddress } from '@/composables/useAddress'
import { useAsync } from '@/composables/useAsync'
import { useMedia, useReducedMotion, useWide } from '@/composables/useMedia'
import { useAtlasTheme } from '@/composables/useTheme'
import { blocksFor } from '@/lib/blocks'
import { data } from '@/lib/data'
import { formatDate, formatPercent, formatVotes } from '@/lib/format'
import { cityLabels, countyLabels, districtLabels } from '@/lib/labels'
import { looksOf, place } from '@/lib/looks'
import { reach } from '@/lib/reach'
import { createRecent } from '@/lib/recent'
import { bars } from '@/lib/rows'
import type { Resume } from '@/map/controller'
import type { Look } from '@/map/morph'
import type { OutlineUnit } from '@/map/outlines'
import { useView } from '@/stores/view'

const view = useView()
const route = useRoute()
const { theme } = useAtlasTheme()
const wide = useWide()
const calm = useReducedMotion()

const manifest = useAsync(() => data.manifest())
const counties = useAsync(() => data.counties())
const places = useAsync(() => data.places())
const ready = ref(false)
watch(manifest.value, (found) => {
  if (!found) return
  view.open(found, route.query)
  ready.value = true
})
useAddress('explore', () => (ready.value ? view.query : null), () => view.playing)
watch(() => route.query, (query) => {
  // Back, forward or a pasted link: follow it. Our own updates already match.
  if (ready.value && route.name === 'explore' && manifest.value.value &&
    JSON.stringify(query) !== JSON.stringify(view.query)) view.open(manifest.value.value, query)
})
onBeforeUnmount(() => { view.pause() })

const result = useAsync(() =>
  ready.value ? data.result(view.election.id, view.contest.id, view.geography) : null)
/** The latest result to arrive. Once a load fails it no longer matches the heading, so nothing may show it. */
const shown = computed(() => (result.failed.value ? null : result.value.value))
watch(result.loading, (now) => { view.busy = now }, { immediate: true })
/** Still the previous result, while the next one loads. */
const stale = computed(() => result.loading.value && !!shown.value &&
  (shown.value.election_id !== view.election.id || shown.value.contest_id !== view.contest.id))
const blocks = computed(() =>
  manifest.value.value && result.value.value ? blocksFor(manifest.value.value, result.value.value) : null)
const districts = useAsync(() =>
  ready.value && view.plan?.has_geometry ? data.districts(view.plan.id) : null)
const focus = ref<OutlineUnit['bbox'] | null>(null)
// Only a different area moves the map, so stepping through elections of one district does not.
watch(() => {
  if (!shown.value || stale.value || districts.loading.value) return undefined
  const { district } = view.contest
  const own = district && view.chamber === 'congress' ? districts.value.value?.units.find((u) => u.id === String(district)) : null
  const area = own?.bbox ?? reach(shown.value.units, counties.value.value?.units ?? [])
  const inside = view.geography === 'precinct' && !view.unit ? counties.value.value?.units.find((c) => c.id === view.within)?.bbox : null
  return inside ?? area
}, (area) => {
  if (area !== undefined && String(area) !== String(focus.value)) focus.value = area
})
const NOTHING: ReadonlyMap<string, Look> = new Map()
const looks = computed(() => (shown.value ? looksOf(shown.value, theme.value) : result.failed.value ? NOTHING : null))
const names = computed(() => new Map(counties.value.value?.units.map((c) => [c.id, c.name])))
const placeName = (id: string): string => place(id, names.value).name

const map = useTemplateRef('map')
const flat = ref(true)
const camera = ref({ tilt: 0, away: 0 })
const tip = ref<{ id: string; x: number; y: number } | null>(null)
const table = ref(false)
const noMap = ref(false)
/** Shapes that did not load. The numbers in the panel do not need them. */
const missing = ref(false)
onMounted(() => { flat.value = false })
/** Tablets drop the graphics context of a page in the background. Start the map again, unless it keeps failing. */
const starts = ref(0)
const recentLosses = createRecent(60_000)
/** Where the map was, so a restart is not a second opening. */
const resume = shallowRef<Resume | null>(null)
function onLost(at: Resume): void {
  resume.value = at
  if (recentLosses() <= 5) starts.value++
  else noMap.value = true
}
function tryAgain(): void {
  noMap.value = missing.value = false
  starts.value++
}

const labels = computed(() => [
  ...cityLabels(places.value.value ?? []), ...districtLabels(districts.value.value?.units ?? []),
  ...countyLabels(counties.value.value?.units ?? []),
])
const NONE: readonly OutlineUnit[] = []
const roomy = useMedia('(min-width: 80em)')
const phone = useMedia('(max-width: 43.6875em)')
/** A primary’s legend names candidates, so it is wider and has a surface from the start. */
const named = computed(() => view.election.primary_party !== null)
const padding = computed(() => {
  // A single district is framed clear of the heading and controls, which have a surface by then.
  if (roomy.value) return { top: 112, right: 410, bottom: 26, left: focus.value ? 350 : flat.value && named.value ? 330 : 170 }
  // Lying flat, the coast would reach under the legend, so the state moves over.
  if (wide.value) return { top: 120, right: flat.value && !focus.value ? 470 : 350, bottom: 26, left: focus.value ? 330 : 40 }
  return phone.value
    ? { top: 112, right: 14, bottom: view.unit ? 96 : 14, left: 14 }
    : { top: 150, right: 30, bottom: 20, left: 30 }
})

/** Once the map has moved, places can pass under the heading and legend, so both gain a surface. */
const moved = ref(false)
function reset(): void {
  moved.value = false
  map.value?.reset()
}
const heading = useTemplateRef('heading')
const legend = useTemplateRef('legend')
const panel = useTemplateRef('panel')
const over = computed(() => [heading.value?.$el as HTMLElement | null, phone.value ? null : legend.value?.$el as HTMLElement | null, wide.value ? panel.value?.$el as HTMLElement | null : null])
function toPanel(): void {
  (panel.value?.$el as HTMLElement | null)?.scrollIntoView({ behavior: calm.value ? 'auto' : 'smooth', block: 'start' })
}
/** What a screen reader hears after a change, once it settles. */
const news = ref('')
let wait: ReturnType<typeof setTimeout> | undefined
watch([shown, () => view.unit, stale], () => {
  clearTimeout(wait)
  if (shown.value && !stale.value && !view.playing) wait = setTimeout(() => {
    const { unit } = view
    const list = shown.value ? bars(shown.value, unit).slice(0, 2) : []
    news.value = `${view.contest.name}, ${view.election.date.slice(0, 4)}, ${unit ? placeName(unit) : 'all results'}: ` +
      (list.map((b) => `${b.name} ${formatPercent(b.share)}`).join(', ') || 'no votes for this contest')
  }, 600)
})
onBeforeUnmount(() => { clearTimeout(wait) })

const tableTitle = computed(() => `${view.contest.name}, ${formatDate(view.election.date)}`)
function describe(id: string): string {
  if (!shown.value) return placeName(id)
  const list = bars(shown.value, id)
  const total = list.reduce((sum, b) => sum + b.votes, 0)
  if (!total) return `${placeName(id)}. No votes for this contest.`
  return `${placeName(id)}. ${list.slice(0, 3).map((b) => `${b.name} ${formatPercent(b.share)}`).join(', ')}. ${formatVotes(total)} votes.`
}
watch(() => (ready.value ? `${view.contest.name}, ${view.election.date.slice(0, 4)}` : null), (title) => {
  if (title && route.name === 'explore') document.title = `${title} | Texas Votes Atlas`
}, { immediate: true })
/** Kept after the notice closes, so it does not fade out empty. */
const said = ref('')
watch(() => view.notice, (now) => { if (now) said.value = now }, { immediate: true })
const snack = computed({
  get: () => view.notice !== null,
  set: (open) => { if (!open) view.notice = null },
})
</script>

<template>
  <main id="main" class="explore" :style="{ '--away': focus || moved ? 1 : camera.away }">
    <div v-if="manifest.failed.value" class="broken">
      <p>Election data failed to load.</p>
      <v-btn variant="flat" color="primary" @click="manifest.retry">Retry</v-btn>
    </div>
    <v-skeleton-loader v-else-if="!ready" class="waiting" type="image, heading, paragraph" aria-label="Loading election data" />
    <template v-else>
      <div class="stage">
        <SkyScene :theme="theme" :tilt="camera.tilt" :away="camera.away" />
        <div class="sight">
          <BlockMap
            v-if="blocks && !noMap" ref="map" :key="starts" :blocks="blocks" :looks="looks" :theme="theme" :flat="flat"
            :selected="view.unit" :counties="counties.value.value?.units ?? []" :labels="labels"
            :districts="districts.value.value?.units ?? NONE" :padding="padding" :focus="focus" :describe="describe" :resume="resume" :over="over"
            name="Election results map. Use the data table button for a text version." @select="view.selectUnit" @camera="camera = $event" @failed="(why) => (why === 'load' ? (missing = true) : (noMap = true))" @missing="missing = true" @lost="onLost" @moved="moved = true"
            @hover="(id, x, y) => (tip = id ? { id, x, y } : null)"
          />
          <MapTooltip
            v-if="tip && shown" :result="shown" :unit="tip.id" :name="placeName(tip.id)" :x="tip.x" :y="tip.y" :theme="theme"
          />
          <button v-if="phone && view.unit && shown && !stale" type="button" class="card" :aria-label="`See all results for ${placeName(view.unit)}`" @click="toPanel">
            <MapTooltip :result="shown" :unit="view.unit" :name="placeName(view.unit)" :x="0" :y="0" :theme="theme" brief />
          </button>
          <div v-if="noMap" class="broken">
            <p>This browser could not draw the 3D map. The results are all in the data table.</p>
            <div class="choices">
              <v-btn variant="flat" color="primary" @click="table = true">Open data table</v-btn>
              <v-btn variant="text" @click="tryAgain">Try the map again</v-btn>
            </div>
          </div>
        </div>
        <v-progress-linear v-if="result.loading.value" indeterminate height="3" color="primary" class="progress" aria-label="Loading results" />
        <ContestHeading ref="heading" class="title" />
        <FailedNotice v-if="result.failed.value" @act="result.retry">Results for this contest failed to load.</FailedNotice>
        <FailedNotice v-else-if="missing" @act="tryAgain">The map failed to load.</FailedNotice>
      </div>
      <TimelineStrip class="strip" />
      <div class="side" :class="{ named, gulf: named && !flat }">
        <MapLegend
          v-if="shown" ref="legend" class="key" :result="shown" :theme="theme" :flat="flat"
          :places="view.geography === 'county' ? (counties.value.value?.units.length ?? 0) : 0"
        />
        <div class="corner">
          <MapControls v-model:flat="flat" @reset="reset" @zoom="map?.zoomBy($event)" @table="table = true" />
        </div>
      </div>
      <PlacePanel
        v-if="shown" ref="panel" class="place" :class="{ stale }" :aria-busy="stale" :result="shown" :theme="theme" :place-name="placeName"
        @close="view.selectUnit(null); panel?.focus()" @zoom="view.unit && map?.zoomTo(view.unit)"
      />
      <p class="sr-only" aria-live="polite">{{ news }}</p>
      <DataTable v-if="shown" v-model="table" :result="shown" :title="tableTitle" :place-name="placeName" @select="view.selectUnit" @chosen="panel?.focus()" />
      <v-snackbar v-model="snack" :timeout="6000" color="surface-variant" location="top">{{ said }}</v-snackbar>
    </template>
  </main>
</template>

<style scoped>
.explore { position: absolute; inset: 0 0 var(--footer); display: grid; grid-template: minmax(0, 1fr) auto / minmax(0, 1fr) auto; }
.stage { grid-area: 1 / 1 / 2 / 3; position: relative; overflow: hidden; }
.sight { position: absolute; inset: var(--header) 0 0; }
.place {
  grid-area: 1 / 2; z-index: 3; width: var(--panel-width); margin: calc(var(--header) + 12px) 16px 16px 0;
  border-radius: var(--radius); align-self: start; max-height: calc(100% - var(--header) - 28px);
}
.strip { grid-area: 2 / 1 / 3 / 3; }
.title { position: absolute; z-index: 2; left: 28px; top: calc(var(--header) + 104px); pointer-events: none; }
.title :deep(button) { pointer-events: auto; }
/* Bottom left: the legend, then the controls. */
.side { grid-area: 1 / 1; z-index: 2; align-self: end; justify-self: start; margin: 0 0 22px 28px; display: grid; gap: 14px; pointer-events: none; }
.corner :deep(button), .corner :deep(select) { pointer-events: auto; }
.key { justify-self: start; margin-left: -14px; transition: background-color 200ms; }
/* Zoomed in, blocks pass under the heading and legend, so both gain a surface. */
.title, .key {
  padding: 10px 14px; border-radius: var(--radius);
  background: color-mix(in srgb, var(--panel) calc(var(--away) * 94%), transparent);
}
/* A primary’s legend names candidates, which are long enough to reach the map from the start. */
.named .key { --away: 1; }
.title { margin: -10px -14px; }
/* What a tap found, on a phone, where the full results are further down. */
.card { position: absolute; left: 8px; right: 8px; bottom: 8px; z-index: 3; padding: 0; text-align: left; }
.card :deep(.tip) { position: static; transform: none !important; }
.progress { position: absolute; top: var(--header) !important; z-index: 4; }
.broken { position: absolute; inset: var(--header) 0 0; display: grid; place-content: center; justify-items: center; gap: 14px; padding: 24px; text-align: center; }
/* The panel would cover the end of the sentence. */
@media (min-width: 60em) { .sight .broken { padding-right: calc(var(--panel-width) + 40px); } }
.choices { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; }
/* Only a load slow enough to notice dims the old numbers. */
.place { transition: opacity 200ms; }
.stale { opacity: 0.4; transition-delay: 250ms; }
/* The wait is not motion. Without it, every quick load would flash. */
@media (prefers-reduced-motion: reduce) { .stale { transition-delay: 250ms !important; } }
.waiting { position: absolute; inset: 0; padding-top: var(--header); background: var(--panel); }

/* Narrow enough to miss the Panhandle on an upright tablet, and the Valley on its side. */
@media (min-width: 43.75em) {
  .named .key { --ramp: 100px; max-width: 300px; }
}
/* In 3D that surface would hide far west Texas, so it goes out over the Gulf. Lying flat, the state moves over instead. */
@media (min-width: 80em) {
  .side.gulf { display: contents; }
  .gulf .corner, .gulf .key { grid-area: 1 / 1; z-index: 2; align-self: end; pointer-events: none; }
  .gulf .corner { justify-self: start; margin: 0 0 22px 28px; }
  .gulf .key { justify-self: end; margin: 0 14px 16px 0; }
}

/* Tablet on its side: a slimmer panel, and the legend out over the Gulf. */
@media (min-width: 60em) and (max-width: 79.9375em) {
  .place { width: 320px; }
  .side { display: contents; }
  .corner, .key { grid-area: 1 / 1; z-index: 2; align-self: end; pointer-events: none; }
  .corner { justify-self: start; margin: 0 0 14px 28px; }
  .key { justify-self: end; margin: 0 14px 14px 0; }
}
/* Upright tablet: map, timeline, then the place below. The legend takes the empty corner of the sky. */
@media (max-width: 59.9375em) {
  .explore {
    --sky-min: 10px; --sky-more: 18px;
    position: static; grid-template: auto auto auto / minmax(0, 1fr); margin-top: calc(-1 * var(--header));
  }
  .stage { grid-area: 1 / 1; height: max(560px, 66svh); }
  .strip { grid-area: 2 / 1; }
  .place { grid-area: 3 / 1; width: auto; margin: 0; border-radius: 0; max-height: none; }
  .title { top: calc(var(--header) + 48px); }
  .side { display: contents; }
  .corner, .key { grid-area: 1 / 1; z-index: 2; pointer-events: none; }
  .corner { align-self: end; justify-self: start; margin: 0 0 14px 28px; }
  .key { align-self: start; justify-self: end; margin: calc(var(--header) + 34px) 14px 0 0; }
}
/* Phone: controls leave the map, which needs all the width. */
@media (max-width: 43.6875em) {
  .explore { grid-template-rows: auto auto auto auto auto; }
  .stage { height: max(440px, 60svh); }
  .title { left: 14px; top: calc(var(--header) + 38px); margin: -8px; padding: 8px; }
  .key, .corner { width: 100%; margin: 0; padding: 14px; background: var(--panel-raised); border-radius: 0; }
  .corner { grid-area: 3 / 1; }
  .place { grid-area: 4 / 1; padding: 20px 14px; scroll-margin-top: 8px; }
  .key { grid-area: 5 / 1; }
}
</style>
