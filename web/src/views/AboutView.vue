<script setup lang="ts">
import { computed } from 'vue'
import { useAsync } from '@/composables/useAsync'
import { data } from '@/lib/data'
import { formatDate, formatVotes } from '@/lib/format'

const manifest = useAsync(() => data.manifest())
const check = useAsync(() => data.reconciliation())

const contestName = (election: string, contest: string): string => {
  const found = manifest.value.value?.elections.find((e) => e.id === election)
  return `${found?.contests.find((c) => c.id === contest)?.name ?? contest}, ${election.slice(0, 4)}`
}
const rows = computed(() => check.value.value?.rows ?? [])
const within = computed(() => rows.value.filter((r) => Math.abs(r.pct_diff) <= 0.1).length)
const unverified = computed(() =>
  new Intl.ListFormat('en-US').format((check.value.value?.unverified ?? []).map((u) => contestName(u.election_id, u.contest_id))))
const missing = computed(() =>
  (manifest.value.value?.elections ?? []).filter((e) => e.missing_districts.length)
    .map((e) => `districts ${new Intl.ListFormat('en-US').format(e.missing_districts.map(String))} in ${e.date.slice(0, 4)}`))
const difference = (pct: number): string =>
  Math.abs(pct) < 0.0005 ? '0%' : `${pct > 0 ? '+' : '−'}${Math.abs(pct).toFixed(3)}%`
const sourceName = (id: string): string => manifest.value.value?.sources.find((s) => s.id === id)?.name ?? id
const LINKS = [['reading', 'Reading the map'], ['counting', 'Where the votes come from'], ['districts', 'District estimates'], ['checks', 'How the totals check out'], ['sources', 'Sources']] as const
</script>

<template>
  <main id="main" class="about">
    <header>
      <h1>Sources and methods</h1>
      <p class="lede">Unofficial. For official results, see the <a href="https://www.sos.state.tx.us/elections/">Texas Secretary of State</a>.</p>
      <nav aria-label="On this page"><a v-for="[id, name] in LINKS" :key="id" :href="`#${id}`">{{ name }}</a></nav>
    </header>

    <article>
      <section id="reading">
        <h2>Reading the map</h2>
        <p><strong>Height is votes cast.</strong> A county with ten times the votes stands ten times as tall, so the map shows voters as well as land. The scale is the same in every election, which is why the cities rise as you move through the years. Blocks get shorter as you zoom in, all at the same rate, to keep city precincts in view.</p>
        <p><strong>Color is who won, and by how much.</strong> The winner’s color grows stronger at leads of 5, 15, 30 and 50 points over second place. In primaries and runoffs, each candidate gets a color instead, because everyone on the ballot shares a party.</p>
        <p>Gray means no votes for that contest in that place, or a tie. A US House race, for example, covers only its own district.</p>
      </section>

      <section id="counting">
        <h2>Where the votes come from</h2>
        <p>County results for 1992 to 2010 come from the Texas Secretary of State. From 2012 on, they are the sum of the Texas Legislative Council’s precinct returns, with the state’s own county figures for races the council left out.</p>
        <p><strong>Older precinct figures are estimates.</strong> The council reports 1996 to 2010 elections on 2010 precinct lines, and 2012 to 2024 elections on 2024 lines. When precincts changed in between, it moved the votes to the later lines.</p>
        <p><strong>Precinct files before 2008 leave out many minor-party votes:</strong> up to 2.7% for President, Governor and US Senator, and up to 6% in other contests. County results include them. The results panel says so wherever the gap passes half a percent.</p>
        <p>A precinct’s chart over time follows the 2024 precinct. For earlier elections, it uses the older precinct that contained the center of today’s.</p>
        <p v-if="missing.length">No source here has some US House races, usually because nobody ran against the winner: {{ missing.join(', and ') }}.</p>
      </section>

      <section id="districts">
        <h2>District estimates</h2>
        <p>To run an election through a set of districts, each precinct’s votes go to the district that contains it. When a line cuts through a precinct, its votes are split by land area. That assumes voters are spread evenly across the precinct, which is roughly right for small city precincts and less so for large rural ones.</p>
        <p>These are statewide races counted by district. They are not the results of the district’s own elections, where the candidates were different.</p>
        <p>Elections before 1996 have county results only. They can be computed only for a plan that keeps every county whole, and nearly every Texas plan splits some. Texas Senate and Texas House plans used before 2012 have no digital boundaries here.</p>
      </section>

      <section id="checks">
        <h2>How the totals check out</h2>
        <p v-if="check.failed.value" role="alert">The comparison failed to load. <button type="button" class="retry" @click="check.retry">Retry</button></p>
        <template v-else-if="rows.length">
          <p>Statewide totals for President, Governor and US Senator were compared with official figures. Of {{ rows.length }} candidate totals, {{ within }} are within 0.1%. The largest differences are write-in candidates.</p>
          <p v-if="unverified">Not checked yet: {{ unverified }}.</p>
          <details>
            <summary>See all {{ rows.length }} comparisons</summary>
            <div class="scroll" tabindex="0" role="region" aria-label="Comparison with official totals">
              <table>
                <thead><tr><th scope="col">Contest</th><th scope="col">Candidate</th><th scope="col">Published here</th><th scope="col">Official</th><th scope="col">Difference</th><th scope="col">Official source</th></tr></thead>
                <tbody>
                  <tr v-for="r in rows" :key="`${r.election_id}${r.contest_id}${r.candidate}`">
                    <td>{{ contestName(r.election_id, r.contest_id) }}</td><th scope="row">{{ r.candidate }}</th>
                    <td class="n">{{ formatVotes(r.published) }}</td><td class="n">{{ formatVotes(r.comparison) }}</td><td class="n">{{ difference(r.pct_diff) }}</td>
                    <td>{{ sourceName(r.comparison_source) }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </details>
        </template>
      </section>

      <section id="sources">
        <h2>Sources</h2>
        <p v-if="manifest.failed.value" role="alert">The source list failed to load. <button type="button" class="retry" @click="manifest.retry">Retry</button></p>
        <dl v-else>
          <div v-for="s in manifest.value.value?.sources" :key="s.id">
            <dt><a :href="s.url">{{ s.name }}</a></dt>
            <dd>{{ s.years }}</dd>
            <dd class="soft">{{ s.terms }}{{ s.retrieved ? `. Retrieved ${formatDate(s.retrieved)}` : '' }}</dd>
          </div>
        </dl>
        <p class="soft">The code that builds this data is <a href="https://github.com/mrballistic/texas-votes">on GitHub</a>.
          <template v-if="manifest.value.value">Data built {{ formatDate(manifest.value.value.build_date.slice(0, 10)) }}.</template></p>
      </section>
    </article>
  </main>
</template>

<style scoped>
header { position: relative; margin-top: calc(-1 * var(--header)); padding: calc(var(--header) + 40px) 28px 44px; color: var(--sky-ink); }
header::before, header::after { content: ''; position: absolute; inset: 0; transition: opacity var(--sunset); }
header::before { background: linear-gradient(#170f3d, #35206f 50%, #6d3789 82%, #c0637f 94%, #f59a86); }
header::after { background: linear-gradient(#8b9ff0, #c9c3f5 62%, #ffe3cf); }
[data-theme='dusk'] header::after, [data-theme='day'] header::before { opacity: 0; }
header > * { position: relative; z-index: 1; }
header a { color: inherit; }
h1 { font-size: 2.625rem; font-weight: 750; letter-spacing: -0.025em; }
.lede { margin-top: 10px; font-size: 1.125rem; }
nav { display: flex; flex-wrap: wrap; gap: 0 24px; margin-top: 16px; }
nav a { min-height: 44px; display: inline-flex; align-items: center; font-weight: 500; }
article { padding: 12px 28px 72px; }
section { padding-top: 40px; scroll-margin-top: 0; }
h2 { font-size: 1.625rem; font-weight: 720; margin-bottom: 12px; }
article p { max-width: 56ch; margin-bottom: 14px; line-height: 1.6; }
summary { min-height: 44px; display: inline-flex; align-items: center; cursor: pointer; font-weight: 600; color: var(--link); }
.scroll { overflow-x: auto; }
table { border-collapse: collapse; font-size: 0.9375rem; min-width: 760px; }
th, td { padding: 7px 20px 7px 0; border-bottom: 1px solid var(--line); text-align: left; font-weight: 400; }
thead th { font-weight: 600; }
.n { text-align: right; }
dl { display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 24px 40px; margin-bottom: 28px; }
dt { font-weight: 600; }
dd { font-size: 0.9375rem; }
.retry { min-height: 44px; color: var(--link); text-decoration: underline; }
@media (max-width: 47.4375em) { header, article { padding-inline: 14px; } h1 { font-size: 2rem; } }
</style>
