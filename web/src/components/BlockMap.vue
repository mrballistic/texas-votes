<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, shallowRef, useTemplateRef, watch } from 'vue'
import { useReducedMotion } from '@/composables/useMedia'
import { data } from '@/lib/data'
import type { Geography, Place, Theme } from '@/lib/types'
import type { BlockMapController, BlockSet, Padding } from '@/map/controller'
import type { Look } from '@/map/morph'
import type { OutlineUnit } from '@/map/outlines'

const props = defineProps<{
  blocks: BlockSet
  looks: ReadonlyMap<string, Look> | null
  theme: Theme
  flat: boolean
  selected: string | null
  counties: readonly OutlineUnit[]
  places: readonly Place[]
  districts: readonly OutlineUnit[]
  padding: Padding
  describe: (id: string) => string
}>()
const emit = defineEmits<{
  select: [id: string | null]
  hover: [id: string | null, x: number, y: number]
  camera: [camera: { tilt: number; away: number }]
  /** The map could not start. */
  failed: []
  /** The browser took the graphics context back. */
  lost: []
}>()

/** Precinct edges appear from this zoom, for the counties in view. */
const DETAIL_ZOOM = 8.2
const MOST_COUNTIES = 14

const box = useTemplateRef<HTMLDivElement>('box')
const labels = useTemplateRef<HTMLDivElement>('labels')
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
        draw: placeLabels,
        error: (message) => { console.warn('Map:', message) },
      },
      { theme: props.theme, padding: props.padding, reduced: () => reduced.value },
    )
    controller.value = map
    map.map.on('moveend', () => { void loadDetail() })
    map.map.getCanvas().addEventListener('webglcontextlost', () => { emit('lost') })
    if (import.meta.env.DEV || import.meta.env.VITE_EXPOSE_MAP) Object.assign(window, { atlas: map })
    map.setOutlines('counties', 'county', outlinesFor(props.blocks.geography))
    map.setSelected(props.selected)
    if (props.looks) void map.show(props.blocks, props.looks)
    map.setDistricts(props.districts)
    await map.setFlat(props.flat)
  } catch (error) {
    console.error('The map could not start', error)
    emit('failed')
  }
})
onBeforeUnmount(() => { controller.value?.dispose() })

const outlinesFor = (geography: Geography): readonly OutlineUnit[] =>
  geography === 'county' ? props.counties : []

watch(() => [props.looks, props.blocks] as const, ([looks, blocks], [, before]) => {
  if (blocks.id !== before.id) {
    for (const key of loaded.keys()) controller.value?.setOutlines(key, 'precinct', [])
    loaded.clear()
    controller.value?.setOutlines('counties', 'county', outlinesFor(blocks.geography))
    void loadDetail()
  }
  if (looks) void controller.value?.show(blocks, looks)
})
watch(() => props.counties, () => {
  controller.value?.setOutlines('counties', 'county', outlinesFor(props.blocks.geography))
})
watch(() => props.theme, (theme) => controller.value?.setTheme(theme))
watch(() => props.flat, (flat) => controller.value?.setFlat(flat))
watch(() => props.districts, (units) => controller.value?.setDistricts(units))
watch(() => props.selected, (id) => {
  controller.value?.setSelected(id)
  void loadDetail()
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

/** Keep each city's name on top of its block, hiding names that would overlap. */
function placeLabels(): void {
  const map = controller.value
  if (!map || !labels.value) return
  const taken: [number, number, number][] = []
  const zoom = map.map.getZoom()
  const count = zoom < 5.6 ? 7 : zoom < 7 ? 14 : props.places.length
  Array.from(labels.value.children).forEach((node, i) => {
    const place = props.places[i]
    if (!place || !(node instanceof HTMLElement)) return
    const county = props.counties.find((c) => c.id === cityCounty(place))
    const votes = props.blocks.geography === 'county' && county ? (map.look(county.id)?.h ?? 0) : 0
    const { x, y, visible } = map.ground.project(place.lon, place.lat, votes, props.blocks.geography)
    const width = place.name.length * 7.5 + 14
    const left = Math.max(x, width / 2 + 4)
    const clear = taken.every(([tx, ty, tw]) => Math.abs(tx - left) > (tw + width) / 2 || Math.abs(ty - y) > 22)
    const show = visible && i < count && clear
    if (show) taken.push([left, y, width])
    node.style.opacity = show ? '1' : '0'
    node.style.transform = `translate(${left}px, ${y}px) translate(-50%, -160%)`
  })
}

const countyOf = new Map<string, string>()
function cityCounty(place: Place): string {
  const known = countyOf.get(place.name)
  if (known) return known
  const found = props.counties.find((c) => c.rings.some((ring) => inside(ring, place.lon, place.lat)))
  if (found) countyOf.set(place.name, found.id)
  return found?.id ?? ''
}
function inside(ring: readonly number[], x: number, y: number): boolean {
  let hit = false
  for (let i = 0; i + 3 < ring.length; i += 2) {
    const [x1 = 0, y1 = 0, x2 = 0, y2 = 0] = ring.slice(i, i + 4)
    if (y1 > y !== y2 > y && x < ((x2 - x1) * (y - y1)) / (y2 - y1) + x1) hit = !hit
  }
  return hit
}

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
  const units = props.blocks.geography === 'county' ? props.counties : [...loaded.values()].flat()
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
  const unit = [...props.counties, ...[...loaded.values()].flat()].find((u) => u.id === id)
  if (unit) controller.value?.fit(unit.bbox)
}
defineExpose({
  zoomTo,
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
      <span v-for="place in places" :key="place.name">{{ place.name }}</span>
    </div>
    <p class="sr-only" aria-live="polite">{{ spoken }}</p>
  </div>
</template>

<style scoped>
.map, .canvas { position: absolute; inset: 0; }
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
