<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, useTemplateRef, watch } from 'vue'
import { useReducedMotion } from '@/composables/useMedia'
import { data } from '@/lib/data'
import { type MapLabel, unitAt } from '@/lib/labels'
import type { BlockKind, Theme } from '@/lib/types'
import type { BlockMapController, BlockSet, Padding } from '@/map/controller'
import type { Camera } from '@/map/frame'
import type { Look } from '@/map/morph'
import type { OutlineUnit } from '@/map/outlines'

const props = defineProps<{
  blocks: BlockSet
  looks: ReadonlyMap<string, Look> | null
  theme: Theme
  flat: boolean
  selected: string | null
  counties: readonly OutlineUnit[]
  /** Outlines of the blocks themselves, when they are districts. */
  districtUnits?: readonly OutlineUnit[]
  labels: readonly MapLabel[]
  districts: readonly OutlineUnit[]
  padding: Padding
  /** Look at this part of the state; null is all of it. */
  focus?: OutlineUnit['bbox'] | null
  describe: (id: string) => string
  /** On a page that scrolls, the wheel moves the page until the visitor clicks the map. */
  pageScrolls?: boolean
}>()
const emit = defineEmits<{
  select: [id: string | null]
  hover: [id: string | null, x: number, y: number]
  camera: [camera: { tilt: number; away: number }]
  moved: [camera: Camera]
  /** The map could not start. */
  failed: []
  /** The browser took the graphics context back. */
  lost: []
}>()

/** Precinct edges appear from this zoom, for the counties in view. */
const DETAIL_ZOOM = 8.2
const MOST_COUNTIES = 14

const box = useTemplateRef<HTMLDivElement>('box')
const labelBox = useTemplateRef<HTMLDivElement>('labels')
const controller = shallowRef<BlockMapController | null>(null)
const reduced = useReducedMotion()
const spoken = ref('')
const loaded = new Map<string, OutlineUnit[]>()
let cursor = -1

onMounted(async () => {
  if (!box.value) return
  try {
    const { BlockMapController: Controller } = await import('@/map/controller')
    const map = new Controller(
      box.value,
      {
        hover: (id, x, y) => { emit('hover', id, x, y) },
        select: (id) => { emit('select', id === props.selected ? null : id) },
        camera: ({ pitch, zoom, home }) => {
          const away = Math.min(1, Math.max(0, (zoom - home - 0.5) / 0.9))
          emit('camera', { tilt: Math.min(1, pitch / 48), away })
        },
        moved: (camera) => { emit('moved', camera) },
        draw: placeLabels,
        error: (message) => { console.warn('Map:', message) },
      },
      { theme: props.theme, padding: props.padding, reduced: () => reduced.value },
    )
    controller.value = map
    if (props.pageScrolls) {
      map.map.scrollZoom.disable()
      box.value.addEventListener('pointerdown', () => { map.map.scrollZoom.enable() })
      box.value.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') map.map.scrollZoom.disable() })
    }
    map.map.on('moveend', () => { void loadDetail() })
    map.map.getCanvas().addEventListener('webglcontextlost', () => { emit('lost') })
    if (import.meta.env.DEV || import.meta.env.VITE_EXPOSE_MAP) Object.assign(window, { atlas: map })
    map.setOutlines('whole', props.blocks.geography, outlinesFor(props.blocks.geography))
    map.setSelected(props.selected)
    if (props.looks) void map.show(props.blocks, props.looks)
    map.setDistricts(props.districts)
    await map.setFlat(props.flat)
    if (props.focus) map.fit(props.focus)
  } catch (error) {
    console.error('The map could not start', error)
    emit('failed')
  }
})
onBeforeUnmount(() => { controller.value?.dispose() })

const outlinesFor = (geography: BlockKind): readonly OutlineUnit[] =>
  geography === 'county' ? props.counties : geography === 'district' ? (props.districtUnits ?? []) : []

watch(() => [props.looks, props.blocks] as const, ([looks, blocks], [, before]) => {
  if (blocks.id !== before.id) {
    for (const key of loaded.keys()) controller.value?.setOutlines(key, 'precinct', [])
    loaded.clear()
    controller.value?.setOutlines('whole', blocks.geography, outlinesFor(blocks.geography))
    void loadDetail()
  }
  if (looks) void controller.value?.show(blocks, looks)
})
watch(() => [props.counties, props.districtUnits], () => {
  controller.value?.setOutlines('whole', props.blocks.geography, outlinesFor(props.blocks.geography))
})
watch(() => props.theme, (theme) => controller.value?.setTheme(theme))
watch(() => props.flat, (flat) => controller.value?.setFlat(flat))
watch(() => props.districts, (units) => controller.value?.setDistricts(units))
watch(() => props.selected, (id) => {
  controller.value?.setSelected(id)
  void loadDetail()
})
watch(() => props.focus, (now, before) => {
  if (now) controller.value?.fit(now)
  else if (before) controller.value?.reset()
})
watch(() => props.padding, (padding) => controller.value?.setPadding(padding))

/** Edges for the precincts in view, plus the selected precinct's county. */
async function loadDetail(): Promise<void> {
  const map = controller.value
  const { blocks } = props
  if (!map || blocks.geography !== 'precinct') return
  const bounds = map.map.getBounds()
  const near = map.map.getZoom() >= DETAIL_ZOOM
  const center = map.map.getCenter()
  const wanted = props.counties
    .filter(({ bbox: [w, s, e, n] }) =>
      near && w < bounds.getEast() && e > bounds.getWest() && s < bounds.getNorth() && n > bounds.getSouth())
    .toSorted((a, b) => Math.hypot(a.center[0] - center.lng, a.center[1] - center.lat) -
      Math.hypot(b.center[0] - center.lng, b.center[1] - center.lat))
    .slice(0, MOST_COUNTIES)
    .map((c) => c.id)
  const chosen = props.selected?.split(':')[1]?.slice(0, 5)
  if (chosen && !wanted.includes(chosen)) wanted.push(chosen)
  for (const key of loaded.keys()) {
    if (wanted.includes(key)) continue
    loaded.delete(key)
    map.setOutlines(key, 'precinct', [])
  }
  await Promise.allSettled(wanted.filter((c) => !loaded.has(c)).map(async (county) => {
    const { units } = await data.precincts(blocks.id, county)
    if (props.blocks.id !== blocks.id) return
    loaded.set(county, units)
    map.setOutlines(county, 'precinct', units)
  }))
}

/** Keep each name on top of its block, hiding names that would overlap. */
function placeLabels(): void {
  const map = controller.value
  if (!map || !labelBox.value) return
  const taken: [number, number, number][] = []
  const zoom = map.map.getZoom()
  const { geography } = props.blocks
  Array.from(labelBox.value.children).forEach((node, i) => {
    const label = props.labels[i]
    if (!label || !(node instanceof HTMLElement)) return
    const under = beneath.value[i]
    const votes = under ? (map.look(under)?.h ?? 0) : 0
    const { x, y, visible } = map.ground.project(label.lon, label.lat, votes, geography)
    const width = label.name.length * 7.5 + 14
    const left = Math.max(x, width / 2 + 4)
    const clear = taken.every(([tx, ty, tw]) => Math.abs(tx - left) > (tw + width) / 2 || Math.abs(ty - y) > 22)
    const show = visible && zoom >= label.from && clear
    if (show) taken.push([left, y, width])
    node.style.opacity = show ? '1' : '0'
    node.style.transform = `translate(${left}px, ${y}px) translate(-50%, ${geography === 'district' ? '-50%' : '-160%'})`
  })
}
/** The block each label stands on. */
const beneath = computed(() => {
  const units = outlinesFor(props.blocks.geography)
  return props.labels.map((l) => unitAt(units, l.lon, l.lat))
})

function onKey(event: KeyboardEvent): void {
  const map = controller.value
  if (!map || event.ctrlKey || event.metaKey || event.altKey) return
  const actions: Record<string, () => void> = {
    ArrowLeft: () => { map.panBy(-90, 0) },
    ArrowRight: () => { map.panBy(90, 0) },
    ArrowUp: () => { map.panBy(0, -90) },
    ArrowDown: () => { map.panBy(0, 90) },
    '+': () => { map.zoomBy(0.7) },
    '=': () => { map.zoomBy(0.7) },
    '-': () => { map.zoomBy(-0.7) },
    ']': () => { focusUnit(1) },
    '[': () => { focusUnit(-1) },
    Enter: () => { emit('select', focused()?.id ?? null) },
    Escape: () => { emit('select', null) },
  }
  const act = actions[event.key]
  if (!act) return
  event.preventDefault()
  act()
}

/** Places in view by name, for moving through the map without a pointer. */
function inView(): OutlineUnit[] {
  const map = controller.value
  if (!map) return []
  const units = props.blocks.geography !== 'precinct' ? outlinesFor(props.blocks.geography) : [...loaded.values()].flat()
  return units.filter(({ id, center: [lon, lat] }) =>
    map.ground.project(lon, lat, map.look(id)?.h ?? 0, props.blocks.geography).visible)
}
const focused = (): OutlineUnit | undefined => inView()[cursor]
function focusUnit(by: 1 | -1): void {
  const map = controller.value
  const units = inView()
  if (!map || !units.length) {
    spoken.value = 'Zoom in to move between precincts.'
    return
  }
  cursor = (cursor + by + units.length) % units.length
  const unit = units[cursor]
  if (!unit) return
  const at = map.ground.project(...unit.center, map.look(unit.id)?.h ?? 0, props.blocks.geography)
  map.hover(unit.id, at.x, at.y)
  spoken.value = props.describe(unit.id)
}

function zoomTo(id: string): void {
  const unit = [...outlinesFor(props.blocks.geography), ...[...loaded.values()].flat()].find((u) => u.id === id)
  if (unit) controller.value?.fit(unit.bbox)
}
defineExpose({
  zoomTo,
  follow: (camera: Camera) => controller.value?.follow(camera),
  reset: () => controller.value?.reset(),
  zoomBy: (steps: number) => controller.value?.zoomBy(steps),
})
</script>

<template>
  <div class="map">
    <div
      ref="box" class="canvas" tabindex="0" role="application"
      aria-label="Election results map. Use the data table button for a text version."
      @keydown="onKey"
    />
    <div ref="labels" class="labels" aria-hidden="true">
      <span v-for="label in labels" :key="label.name">{{ label.name }}</span>
    </div>
    <p class="sr-only" aria-live="polite">{{ spoken }}</p>
  </div>
</template>

<style scoped>
.map { position: absolute; inset: 0; }
/* Two classes, because MapLibre’s stylesheet loads later and sets its own position. */
.map .canvas { position: absolute; inset: 0; }
.canvas { -webkit-touch-callout: none; user-select: none; -webkit-user-select: none; }
.canvas:focus-visible { outline-offset: -4px; }
.canvas :deep(canvas:focus-visible) { outline: none; }
.labels { position: absolute; inset: 0; overflow: hidden; pointer-events: none; }
.labels span {
  position: absolute; left: 0; top: 0; opacity: 0; padding: 1px 7px; border-radius: 3px;
  font-size: 0.8125rem; font-weight: 600; white-space: nowrap;
  color: var(--ink); background: color-mix(in srgb, var(--panel) 82%, transparent);
  transition: opacity 200ms;
}
</style>
