<script setup lang="ts">
import { mdiMagnify } from '@mdi/js'
import { computed } from 'vue'
import { useAsync } from '@/composables/useAsync'
import { data } from '@/lib/data'
import { findable } from '@/lib/find'

/** The quickest way to a county: type its name, or a city in it. */
const props = defineProps<{ autofocus?: boolean }>()
const emit = defineEmits<{ found: [county: string] }>()
const counties = useAsync(() => data.counties())
const cities = useAsync(() => data.places())
const items = computed(() => findable(counties.value.value?.units ?? [], cities.value.value ?? []))
function choose(key: unknown): void {
  const found = items.value.find((i) => i.key === key)
  if (found) emit('found', found.county)
}
</script>

<template>
  <v-autocomplete
    :items="items" item-value="key" item-title="title" label="Find a county or city" density="compact" variant="outlined"
    hide-details auto-select-first :menu-icon="mdiMagnify" class="finder" :autofocus="props.autofocus"
    no-data-text="No county or listed city matches." :model-value="null" @update:model-value="choose"
  />
</template>

<style scoped>
.finder { margin-bottom: 14px; }
.finder :deep(.v-autocomplete__menu-icon) { transform: none !important; }
</style>
