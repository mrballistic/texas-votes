<script setup lang="ts">
import { computed } from 'vue'
import { districtLooks, seatOrder } from '@/lib/districts'
import { PARTY_NAMES } from '@/lib/parties'
import type { PlanContestMetrics, Theme } from '@/lib/types'

/** One equal block for each district, so seats can be counted where a map of land cannot show them. */
const props = defineProps<{ metrics: PlanContestMetrics; theme: Theme; selected: string | null }>()
const emit = defineEmits<{ select: [id: string | null] }>()

const seats = computed(() => {
  const order = seatOrder(props.metrics)
  const looks = districtLooks(props.metrics, [], props.theme)
  const winners = new Map(props.metrics.districts.map((d) => [String(d.district), d.winner]))
  return order.map((id) => {
    const { r, g, b } = looks.get(id) ?? { r: 0, g: 0, b: 0 }
    const winner = winners.get(id)
    return { id, winner, color: `rgb(${r} ${g} ${b})` }
  })
})
const counts = computed(() => {
  const won = Map.groupBy(seats.value, (s) => s.winner ?? 'OTH')
  return [...won].map(([party, list]) => `${list.length} ${PARTY_NAMES[party]}`).join(', ')
})
</script>

<template>
  <div v-if="seats.length" class="seats">
    <p><b>{{ counts }}</b></p>
    <div class="row" role="img" :aria-label="`${seats.length} districts: ${counts}`">
      <i
        v-for="{ id, winner, color } in seats" :key="id" :class="{ on: id === selected }" :style="{ background: color }"
        :title="`District ${id}, ${PARTY_NAMES[winner ?? 'OTH']}`" @click="emit('select', id === selected ? null : id)"
      />
      <span class="half" aria-hidden="true" />
    </div>
  </div>
</template>

<style scoped>
.seats { padding: 8px 14px 12px; background: var(--panel); font-size: 0.875rem; }
.row { position: relative; display: flex; gap: clamp(0px, 0.15vw, 2px); height: 26px; margin-top: 4px; }
.row i { flex: 1; min-width: 0; cursor: pointer; transition: background-color 900ms cubic-bezier(0.25, 1, 0.5, 1), translate 200ms var(--arrive); }
.row i.on { translate: 0 -5px; box-shadow: 0 5px 0 var(--ink); }
/* Half the seats. Whoever's color reaches it carried a majority. */
.half { position: absolute; left: calc(50% - 1px); top: -4px; bottom: -4px; width: 2px; background: var(--ink); pointer-events: none; }
</style>
