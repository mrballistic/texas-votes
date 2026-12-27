<script setup lang="ts">
import { mdiClose, mdiDownload } from '@mdi/js'
import { computed, ref } from 'vue'
import { useReturnFocus } from '@/composables/useReturnFocus'
import { formatPercent, formatVotes } from '@/lib/format'
import { csv, tableRows } from '@/lib/rows'
import type { ContestResult } from '@/lib/types'

const props = defineProps<{ result: ContestResult; title: string; placeName: (id: string) => string }>()
const emit = defineEmits<{ select: [id: string]; /** Closed after a choice. */ chosen: [] }>()
const open = defineModel<boolean>({ required: true })
const search = ref('')
const back = useReturnFocus(() => open.value)
let picked = false
function closed(): void {
  search.value = ''
  if (picked) emit('chosen')
  else back()
  picked = false
}

const rows = computed(() => (open.value ? tableRows(props.result, props.placeName) : []))
const headers = computed(() => [
  { title: 'Place', key: 'place', width: 220 },
  { title: 'Leader', key: 'leader', width: 180 },
  { title: 'Lead', key: 'margin', align: 'end' as const },
  { title: 'Votes cast', key: 'total', align: 'end' as const },
  ...props.result.candidates.map((c, i) => ({
    title: `${c.name} (${c.party})`, key: `v${i}`, align: 'end' as const,
    value: (row: { votes: number[] }) => row.votes[i] ?? 0,
  })),
])

function download(): void {
  const url = URL.createObjectURL(new Blob(['\uFEFF', csv(props.result, props.placeName)], { type: 'text/csv;charset=utf-8' }))
  const link = Object.assign(document.createElement('a'), {
    href: url, download: `${props.result.election_id}_${props.result.contest_id}_${props.result.geography}.csv`,
  })
  link.click()
  URL.revokeObjectURL(url)
}
function choose(id: string): void {
  picked = true
  emit('select', id)
  open.value = false
}
</script>

<template>
  <v-dialog v-model="open" max-width="1100" scrollable aria-labelledby="table-title" @after-leave="closed">
    <div class="sheet">
      <header>
        <h2 id="table-title">{{ title }}</h2>
        <button type="button" class="act" @click="download"><v-icon :icon="mdiDownload" size="20" />Download CSV</button>
        <button type="button" class="act" aria-label="Close" @click="open = false"><v-icon :icon="mdiClose" /></button>
      </header>
      <v-text-field v-model="search" label="Find a place" density="compact" variant="outlined" hide-details class="find" />
      <v-data-table-virtual
        :headers="headers" :items="rows" :search="search" height="min(560px, 60vh)" fixed-header density="compact"
      >
        <template #item.place="{ item }">
          <button type="button" class="pick" @click="choose(item.id)">{{ item.place }}</button>
        </template>
        <template #item.leader="{ value }"><span class="leader">{{ value }}</span></template>
        <template #item.margin="{ item }">{{ item.margin ? formatPercent(item.margin) : '' }}</template>
        <template #item.total="{ item }">{{ formatVotes(item.total) }}</template>
        <template v-for="(_, i) in result.candidates" :key="i" #[`item.v${i}`]="{ value }">{{ formatVotes(value) }}</template>
      </v-data-table-virtual>
    </div>
  </v-dialog>
</template>

<style scoped>
.sheet { background: var(--panel); border-radius: var(--radius); padding: 20px 22px; }
header { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-bottom: 14px; }
h2 { flex: 1 1 260px; font-size: 1.375rem; }
.act { display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-height: 44px; min-width: 44px; padding: 0 12px; border-radius: var(--radius); font-weight: 600; }
@media (hover: hover) { .act:hover { background: var(--panel-raised); } }
.find { max-width: 320px; margin-bottom: 10px; }
@media (pointer: coarse) { .pick { min-height: 44px; } }
.pick { padding: 0; white-space: nowrap; color: var(--link); text-align: left; text-decoration: underline; text-underline-offset: 0.2em; }
.leader { white-space: nowrap; }
.sheet :deep(.v-table) { background: transparent; }
.sheet :deep(th) { background: var(--panel) !important; white-space: nowrap; font-weight: 600 !important; }
</style>
