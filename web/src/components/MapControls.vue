<script setup lang="ts">
import { mdiChevronDown, mdiFitToScreenOutline, mdiMinus, mdiPlus, mdiTable } from '@mdi/js'
import { computed } from 'vue'
import { planLabel } from '@/lib/districts'
import type { Geography } from '@/lib/types'
import { type Overlay, useView } from '@/stores/view'

const flat = defineModel<boolean>('flat', { required: true })
const emit = defineEmits<{ reset: []; zoom: [steps: number]; table: [] }>()
const view = useView()

const GEOGRAPHIES: [Geography, string][] = [['county', 'Counties'], ['precinct', 'Precincts']]
const LINES: { value: Overlay; title: string }[] = [
  { value: 'none', title: 'No district lines' },
  { value: 'congress', title: 'US House districts' },
  { value: 'tx-senate', title: 'Texas Senate districts' },
  { value: 'tx-house', title: 'Texas House districts' },
]
const noPrecincts = computed(() => !view.contest.geographies.includes('precinct'))
const why = computed(() =>
  noPrecincts.value ? (view.election.vintage ? 'No precinct results for this contest' : 'Precinct maps begin in 1996') : undefined)
const noShapes = computed(() => view.chamber !== 'none' && !view.plan?.has_geometry)
</script>

<template>
  <div class="controls">
    <div class="row">
      <div class="group" role="group" aria-label="View">
        <button type="button" :aria-pressed="!flat" @click="flat = false">3D</button>
        <button type="button" :aria-pressed="flat" @click="flat = true">Flat</button>
      </div>
      <div class="group" role="group" aria-label="Shapes">
        <button
          v-for="[id, name] in GEOGRAPHIES" :key="id" type="button" :aria-pressed="view.geography === id"
          :disabled="id === 'precinct' && noPrecincts" :title="id === 'precinct' ? why : undefined" @click="view.setGeography(id)"
        >{{ name }}</button>
      </div>
    </div>
    <label class="lines">
      <span class="sr-only">District lines</span>
      <select :value="view.chamber" @change="view.setChamber(($event.target as HTMLSelectElement).value as Overlay)">
        <option v-for="{ value, title } in LINES" :key="value" :value="value">{{ title }}</option>
      </select>
      <v-icon :icon="mdiChevronDown" size="20" />
    </label>
    <p v-if="noShapes" class="small plan">No digital boundaries for this plan.</p>
    <p v-else-if="view.plan" class="small plan">{{ planLabel(view.plan) }}</p>
    <div class="row tools">
      <button type="button" aria-label="Zoom in" title="Zoom in" @click="emit('zoom', 1)"><v-icon :icon="mdiPlus" /></button>
      <button type="button" aria-label="Zoom out" title="Zoom out" @click="emit('zoom', -1)"><v-icon :icon="mdiMinus" /></button>
      <button type="button" aria-label="Reset view" title="Reset view" @click="emit('reset')"><v-icon :icon="mdiFitToScreenOutline" /></button>
      <button type="button" class="table" @click="emit('table')"><v-icon :icon="mdiTable" size="20" />Data table</button>
    </div>
  </div>
</template>

<style scoped>
.controls { display: grid; gap: 8px; justify-items: start; }
.row { display: flex; flex-wrap: wrap; gap: 8px; }
.group, .tools { display: flex; background: var(--panel); border-radius: var(--radius); padding: 3px; }
.tools { gap: 0; }
.group button, .tools button {
  min-height: 38px; min-width: 40px; padding: 0 12px; border-radius: 4px; font-weight: 600; font-size: 0.875rem;
  display: inline-flex; align-items: center; justify-content: center; gap: 6px; transition: background-color 150ms, color 150ms;
}
.tools button:not(.table) { padding: 0; }
.controls button:hover { background: var(--panel-raised); }
.controls button[aria-pressed='true'] { background: var(--go); color: var(--go-ink); }
.controls button:disabled { color: var(--ink-soft); cursor: not-allowed; background: none; text-decoration: line-through; }
.lines { position: relative; }
.lines .v-icon { position: absolute; right: 10px; top: 12px; pointer-events: none; }
.plan { padding: 3px 10px; border-radius: 4px; background: var(--panel); }
select {
  font: inherit; font-size: 0.875rem; font-weight: 600; color: inherit; background: var(--panel);
  appearance: none; border: 0; border-radius: var(--radius); min-height: 44px; padding: 0 38px 0 14px; cursor: pointer;
}
@media (pointer: coarse), (max-width: 959px) { .group button, .tools button { min-height: 44px; min-width: 44px; } }
</style>
