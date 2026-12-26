<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import BlockMap from '@/components/BlockMap.vue'
import ContestHeading from '@/components/ContestHeading.vue'
import DataTable from '@/components/DataTable.vue'
import MapControls from '@/components/MapControls.vue'
import MapLegend from '@/components/MapLegend.vue'
import MapTooltip from '@/components/MapTooltip.vue'
import PlacePanel from '@/components/PlacePanel.vue'
import SkyScene from '@/components/SkyScene.vue'
import TimelineStrip from '@/components/TimelineStrip.vue'
import { useAsync } from '@/composables/useAsync'
import { useMedia, useWide } from '@/composables/useMedia'
import { useAtlasTheme } from '@/composables/useTheme'
import { blocksFor } from '@/lib/blocks'
import { data } from '@/lib/data'
import { formatDate, formatPercent, formatVotes } from '@/lib/format'
import { cityLabels, districtLabels } from '@/lib/labels'
import { looksOf, place } from '@/lib/looks'
import { reach } from '@/lib/reach'
import { createRecent } from '@/lib/recent'
import { bars } from '@/lib/rows'
import type { Look } from '@/map/morph'
import type { OutlineUnit } from '@/map/outlines'
import { useView } from '@/stores/view'

const view = useView()
const route = useRoute()
const router = useRouter()
const { theme } = useAtlasTheme()
const wide = useWide()

const manifest = useAsync(() => data.manifest())
const counties = useAsync(() => data.counties())
const places = useAsync(() => data.places())
const ready = ref(false)
watch(manifest.value, (found) => {
  if (!found) return
  view.open(found, route.query)
  ready.value = true
})
watch(() => (ready.value ? view.query : null), (query) => {
  if (query && route.name === 'explore') void router.replace({ query })
})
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
/** Still the previous result, while the next one loads. */
const stale = computed(() => result.loading.value && !!shown.value &&
  (shown.value.election_id !== view.election.id || shown.value.contest_id !== view.contest.id))
const blocks = computed(() =>
  manifest.value.value && result.value.value ? blocksFor(manifest.value.value, result.value.value) : null)
const focus = ref<OutlineUnit['bbox'] | null>(null)
// Only a different area moves the map, so stepping through elections of one district does not.
watch(() => shown.value && reach(shown.value.units, counties.value.value?.units ?? []), (area) => {
  if (shown.value && String(area) !== String(focus.value)) focus.value = area
})
const NOTHING: ReadonlyMap<string, Look> = new Map()
const looks = computed(() => (shown.value ? looksOf(shown.value, theme.value) : result.failed.value ? NOTHING : null))
const names = computed(() => new Map(counties.value.value?.units.map((c) => [c.id, c.name])))
const placeName = (id: string): string => place(id, names.value).name

const districts = useAsync(() =>
  ready.value && view.plan?.has_geometry ? data.districts(view.plan.id) : null)

const map = useTemplateRef('map')
const flat = ref(true)
const camera = ref({ tilt: 0, away: 0 })
const tip = ref<{ id: string; x: number; y: number } | null>(null)
const table = ref(false)
const noMap = ref(false)
onMounted(() => { flat.value = false })
/** Tablets drop the graphics context of a page in the background. Start the map again, unless it keeps failing. */
const starts = ref(0)
const recentLosses = createRecent(60_000)
function onLost(): void {
  if (recentLosses() <= 5) starts.value++
  else noMap.value = true
}
function tryAgain(): void {
  noMap.value = false
  starts.value++
}

const labels = computed(() => [
  ...cityLabels(places.value.value ?? []), ...districtLabels(districts.value.value?.units ?? []),
])
const NONE: readonly OutlineUnit[] = []
const roomy = useMedia('(min-width: 1280px)')
const phone = useMedia('(max-width: 699px)')
const padding = computed(() => {
  if (roomy.value) return { top: 112, right: 410, bottom: 26, left: 170 }
  if (wide.value) return { top: 120, right: 350, bottom: 26, left: 40 }
  return phone.value
    ? { top: 112, right: 14, bottom: 14, left: 14 }
    : { top: 150, right: 30, bottom: 20, left: 30 }
})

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
const snack = computed({
  get: () => view.notice !== null,
  set: (open) => { if (!open) view.notice = null },
})
</script>

<template>
  <main id="main" class="explore" :style="{ '--away': focus ? 1 : camera.away }">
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
            :districts="districts.value.value?.units ?? NONE" :padding="padding" :focus="focus" :describe="describe"
            @select="view.selectUnit" @camera="camera = $event" @failed="noMap = true" @lost="onLost"
            @hover="(id, x, y) => (tip = id ? { id, x, y } : null)"
          />
          <MapTooltip
            v-if="tip && shown" :result="shown" :unit="tip.id" :name="placeName(tip.id)" :x="tip.x" :y="tip.y" :theme="theme"
          />
          <div v-if="noMap" class="broken">
            <p>This browser could not draw the 3D map. The results are all in the data table.</p>
            <div class="choices">
              <v-btn variant="flat" color="primary" @click="table = true">Open data table</v-btn>
              <v-btn variant="text" @click="tryAgain">Try the map again</v-btn>
            </div>
          </div>
        </div>
        <v-progress-linear v-if="result.loading.value" indeterminate height="3" color="primary" class="progress" aria-label="Loading results" />
        <ContestHeading class="title" />
        <div v-if="result.failed.value" class="failed" role="alert">
          Results for this contest failed to load.
          <button type="button" @click="result.retry">Retry</button>
        </div>
      </div>
      <TimelineStrip class="strip" />
      <MapLegend v-if="shown" class="key" :class="{ flat }" :result="shown" :theme="theme" :flat="flat" />
      <div class="corner">
        <MapControls v-model:flat="flat" @reset="map?.reset()" @zoom="map?.zoomBy($event)" @table="table = true" />
      </div>
      <PlacePanel
        v-if="shown" class="place" :class="{ stale }" :aria-busy="stale" :result="shown" :theme="theme" :place-name="placeName"
        @close="view.selectUnit(null)" @zoom="view.unit && map?.zoomTo(view.unit)"
      />
      <DataTable v-if="shown" v-model="table" :result="shown" :title="tableTitle" :place-name="placeName" @select="view.selectUnit" />
      <v-snackbar v-model="snack" :timeout="6000" color="surface-variant" location="top">{{ view.notice }}</v-snackbar>
    </template>
  </main>
</template>

<style scoped>
.explore { position: absolute; inset: 0; display: grid; grid-template: minmax(0, 1fr) auto / minmax(0, 1fr) auto; }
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
.corner { grid-area: 1 / 1; z-index: 2; align-self: end; justify-self: start; margin: 0 0 22px 28px; pointer-events: none; }
.corner :deep(button), .corner :deep(select) { pointer-events: auto; }
.key { grid-area: 1 / 1; z-index: 2; align-self: end; justify-self: start; margin: 0 0 176px 14px; pointer-events: none; }
/* Zoomed in, blocks pass under the heading and legend, so both gain a surface. */
.title, .key {
  padding: 10px 14px; border-radius: var(--radius);
  background: color-mix(in srgb, var(--panel) calc(var(--away) * 94%), transparent);
}
.title { margin: -10px -14px; }
.progress { position: absolute; top: var(--header) !important; z-index: 4; }
.failed {
  position: absolute; z-index: 4; left: 50%; top: calc(var(--header) + 12px); translate: -50% 0; padding: 10px 16px;
  background: var(--panel); color: var(--alarm); border-radius: var(--radius); font-weight: 600;
}
.failed button { min-height: 44px; text-decoration: underline; color: var(--link); margin-left: 8px; }
.broken { position: absolute; inset: var(--header) 0 0; display: grid; place-content: center; justify-items: center; gap: 14px; padding: 24px; text-align: center; }
.choices { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; }
/* Only a load slow enough to notice dims the old numbers. */
.place { transition: opacity 200ms; }
.stale { opacity: 0.4; transition-delay: 250ms; }
.waiting { position: absolute; inset: 0; padding-top: var(--header); background: var(--panel); }

/* Tablet on its side: a slimmer panel, and the legend out over the Gulf. */
@media (min-width: 960px) and (max-width: 1279px) {
  .place { width: 320px; }
  .corner { margin-bottom: 14px; }
  .key { justify-self: end; margin: 0 14px 14px 0; }
  /* Seen from above, the coast reaches under the legend. */
  .key.flat { background: color-mix(in srgb, var(--panel) 94%, transparent); }
}
/* Upright tablet: map, timeline, then the place below. The legend takes the empty corner of the sky. */
@media (max-width: 959px) {
  .explore {
    --sky-min: 10px; --sky-more: 18px;
    position: static; grid-template: auto auto auto / minmax(0, 1fr); margin-top: calc(-1 * var(--header));
  }
  .stage { grid-area: 1 / 1; height: max(560px, 66dvh); }
  .strip { grid-area: 2 / 1; }
  .place { grid-area: 3 / 1; width: auto; margin: 0; border-radius: 0; max-height: none; }
  .title { top: calc(var(--header) + 48px); }
  .corner { margin: 0 0 14px 28px; }
  .key { align-self: start; justify-self: end; margin: calc(var(--header) + 34px) 14px 0 0; }
}
/* Phone: controls leave the map, which needs all the width. */
@media (max-width: 699px) {
  .explore { grid-template-rows: auto auto auto auto auto; }
  .stage { height: max(440px, 60dvh); }
  .title { left: 14px; top: calc(var(--header) + 38px); margin: -8px; padding: 8px; }
  .key, .corner { width: 100%; margin: 0; padding: 14px; background: var(--panel-raised); border-radius: 0; }
  .key { grid-area: 3 / 1; }
  .corner { grid-area: 4 / 1; padding-top: 0; }
  .place { grid-area: 5 / 1; padding: 20px 14px; }
}
</style>
