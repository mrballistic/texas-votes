<script setup lang="ts">
import { mdiChevronDown, mdiMagnify } from '@mdi/js'
import { computed, ref, watch } from 'vue'
import { useMedia } from '@/composables/useMedia'
import { formatDate } from '@/lib/format'
import { useView } from '@/stores/view'

const view = useView()
const open = ref(false)
/** On a tablet, focusing the search would raise the keyboard over the list. */
const canHover = useMedia('(hover: hover)')
const search = ref('')
watch(open, () => { search.value = '' })

const groups = computed(() => {
  const words = search.value.trim().toLowerCase()
  const found = view.election.contests.filter((c) => c.name.toLowerCase().includes(words))
  return [...Map.groupBy(found, (c) => (c.index ? '' : c.group))]
})
const KIND = { general: '', special: ' special', 'special-runoff': ' special runoff', primary: ' primary', runoff: ' runoff' }
const party = computed(() => ({ DEM: ' Democratic', REP: ' Republican' })[view.election.primary_party ?? 'DEM'])
const when = computed(() =>
  formatDate(view.election.date) +
  (view.election.primary_party ? party.value : '') + KIND[view.election.type] +
  `, by ${view.geography}`)

function choose(id: string): void {
  view.selectContest(id)
  open.value = false
  search.value = ''
}
</script>

<template>
  <div class="heading">
    <h1>
      <v-menu v-model="open" :close-on-content-click="false" max-height="min(520px, 70vh)">
        <template #activator="{ props: menu }">
          <button v-bind="menu" type="button" class="contest" title="Choose a contest">
            {{ view.contest.name }}<v-icon :icon="mdiChevronDown" size="30" class="chevron" :class="{ open }" />
          </button>
        </template>
        <div class="list">
          <v-text-field
            v-if="view.election.contests.length > 8" v-model="search" label="Find a contest" density="compact"
            variant="outlined" hide-details :prepend-inner-icon="mdiMagnify" class="find" :autofocus="canHover"
          />
          <section v-for="[group, contests] in groups" :key="group">
            <h2 v-if="group">{{ group }}</h2>
            <ul>
              <li v-for="contest in contests" :key="contest.id">
                <button type="button" :aria-current="contest.id === view.contest.id" @click="choose(contest.id)">
                  {{ contest.district ? `District ${contest.district}` : contest.name }}
                </button>
              </li>
            </ul>
          </section>
          <p v-if="!groups.length" class="soft none">No contest matches “{{ search }}”.</p>
          <p v-if="view.election.missing_districts.length" class="soft small none">
            No source has results for US House {{ view.election.missing_districts.length > 1 ? 'districts' : 'district' }}
            {{ new Intl.ListFormat('en-US').format(view.election.missing_districts.map(String)) }}.
          </p>
        </div>
      </v-menu>
    </h1>
    <p class="when">{{ when }}</p>
  </div>
</template>

<style scoped>
.heading { color: var(--ink); }
h1 { font-size: 2.625rem; font-weight: 750; letter-spacing: -0.025em; }
.contest {
  display: inline-block; min-height: 44px; padding: 0; text-align: left; font-weight: inherit; letter-spacing: inherit; line-height: 1.02;
  text-wrap: balance; border-radius: var(--radius); max-width: 9.5em;
}
.chevron { margin-left: 4px; vertical-align: -0.06em; color: var(--link); transition: rotate 250ms var(--arrive); }
.chevron.open { rotate: 180deg; }
.when { margin-top: 8px; font-size: 1.0625rem; }
@media (min-width: 60em) and (max-width: 79.9375em) { .when { max-width: 13em; } }
.list { background: var(--panel); border: 1px solid var(--line); border-radius: var(--radius); padding: 8px; min-width: 280px; overflow-y: auto; }
.find { margin: 4px 4px 8px; }
.list h2 { font-size: 0.8125rem; font-weight: 600; letter-spacing: 0; color: var(--ink-soft); padding: 14px 10px 4px; }
.list button { width: 100%; min-height: 40px; padding: 6px 10px; text-align: left; border-radius: 4px; }
@media (hover: hover) { .list button:hover { background: var(--panel-raised); } }
.list button[aria-current='true'] { background: var(--go); color: var(--go-ink); font-weight: 600; }
@media (pointer: coarse) { .list button { min-height: 44px; } }
.none { padding: 10px; max-width: 34ch; }
@media (max-width: 47.4375em) { h1 { font-size: 1.875rem; } .when { margin-top: 4px; font-size: 0.9375rem; } }
</style>
