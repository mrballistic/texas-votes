<script setup lang="ts">
import { computed, onMounted, ref, shallowRef, useTemplateRef } from 'vue'
import { useAsync } from '@/composables/useAsync'
import { data, dataUrl } from '@/lib/data'
import { districtLooks, districtResult, planLabel, whyNot } from '@/lib/districts'
import { formatPercent } from '@/lib/format'
import { districtLabels } from '@/lib/labels'
import { bars } from '@/lib/rows'
import type { Plan, PlanContestMetrics, Theme } from '@/lib/types'
import type { Resume } from '@/map/controller'
import type { Camera } from '@/map/frame'
import type { OutlineUnit } from '@/map/outlines'
import BlockMap from './BlockMap.vue'
import FailedNotice from './FailedNotice.vue'
import MapTooltip from './MapTooltip.vue'
import SeatStrip from './SeatStrip.vue'
import SkyScene from './SkyScene.vue'

const props = defineProps<{
  /** “Plan A” or “Plan B” when there are two. */
  title: string
  plan: Plan
  metrics: PlanContestMetrics | null
  theme: Theme
  flat: boolean
  counties: readonly OutlineUnit[]
}>()
const emit = defineEmits<{ moved: [camera: Camera] }>()

const outlines = useAsync(() => data.districts(props.plan.id))
const units = computed(() => outlines.value.value?.units ?? NONE)
const NONE: readonly OutlineUnit[] = []
const blocks = computed(() => ({
  id: `plan_${props.plan.id}`, geography: 'district' as const, tiles: dataUrl(props.plan.pmtiles ?? ''),
}))
const current = computed(() => (props.metrics?.plan_id === props.plan.id ? props.metrics : null))
const labels = computed(() => districtLabels(
  units.value, new Map(current.value?.computable ? current.value.districts.map((d) => [String(d.district), d.winner]) : [])))
const looks = computed(() =>
  current.value && units.value.length ? districtLooks(current.value, units.value.map((u) => u.id), props.theme) : null)
const result = computed(() => (current.value?.computable ? districtResult(current.value) : null))
const reason = computed(() => (current.value ? whyNot(current.value) : null))

const map = useTemplateRef('map')
const camera = ref({ tilt: 0, away: 0 })
const tip = ref<{ id: string; x: number; y: number } | null>(null)
const picked = ref<string | null>(null)
const lost = ref(0)
const resume = shallowRef<Resume | null>(null)
const failed = ref(false)
const missing = ref(false)
function again(): void {
  missing.value = false
  if (outlines.failed.value) outlines.retry()
  lost.value++
}
const start = ref(true)
onMounted(() => { start.value = false })
const padding = { top: 46, right: 16, bottom: 18, left: 16 }
const name = (id: string): string => `District ${id}`
const pickedText = computed(() => {
  if (!picked.value || !result.value) return null
  const votes = result.value.votes[result.value.units.indexOf(picked.value)]
  return votes ? { id: picked.value, x: 0, y: 0 } : null
})

function describe(id: string): string {
  const total = result.value ? bars(result.value, id) : []
  return [name(id), ...total.map((t) => `${t.name} ${formatPercent(t.share)}`)].join(', ')
}

defineExpose({
  follow: (to: Camera) => map.value?.follow(to),
  reset: () => map.value?.reset(),
  zoomBy: (steps: number) => map.value?.zoomBy(steps),
})
</script>

<template>
  <figure class="plan" :style="{ '--away': camera.away }">
    <div class="land">
      <SkyScene :theme="theme" :tilt="camera.tilt" :away="camera.away" />
      <BlockMap
        v-if="!failed" ref="map" :key="lost" :blocks="blocks" :looks="looks" :theme="theme" :flat="flat || start" :selected="picked"
        :counties="counties" :district-units="units" :labels="labels" :districts="NONE" :padding="padding" :describe="describe" :name="`${title ? `${title}, ` : ''}${plan.id} district map. The scores follow in a table.`" page-scrolls
        :resume="resume" @select="picked = $event" @camera="camera = $event" @moved="emit('moved', $event)" @failed="(why) => (why === 'load' ? (missing = true) : (failed = true))" @missing="missing = true" @lost="resume = $event; lost++"
        @hover="(id, x, y) => (tip = id ? { id, x, y } : null)"
      />
      <p v-else class="none">This browser could not draw the map. The numbers below do not need it.</p>
      <MapTooltip v-if="tip && result" :result="result" :unit="tip.id" :name="name(tip.id)" :x="tip.x" :y="tip.y" :theme="theme" />
      <MapTooltip v-else-if="pickedText && result" class="pinned" :result="result" :unit="pickedText.id" :name="name(pickedText.id)" :x="0" :y="0" :theme="theme" />
      <FailedNotice v-if="missing || outlines.failed.value" @act="again">The map failed to load.</FailedNotice>
      <figcaption>
        <b>{{ planLabel(plan) }}</b>
        <span v-if="reason" role="status">{{ reason }}</span>
      </figcaption>
    </div>
    <SeatStrip v-if="current" :metrics="current" :theme="theme" :selected="picked" @select="picked = $event" />
  </figure>
</template>

<style scoped>
.plan { --header: 0px; --sky-min: 0px; --sky-more: 0px; display: flex; flex-direction: column; min-height: 0; height: 100%; }
.land { position: relative; flex: 1; min-height: 0; overflow: hidden; }
figcaption { position: absolute; z-index: 3; left: 14px; bottom: 12px; max-width: min(44ch, calc(100% - 28px)); display: grid; gap: 4px; pointer-events: none; }
figcaption b, figcaption span { justify-self: start; padding: 5px 10px; border-radius: 4px; background: var(--panel); }
figcaption span { font-size: 0.9375rem; }
.none { position: absolute; inset: 0; display: grid; place-content: center; padding: 24px; text-align: center; }
.pinned { transform: none !important; left: auto !important; right: 12px; top: 12px !important; }
</style>
