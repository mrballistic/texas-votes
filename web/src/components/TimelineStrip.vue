<script setup lang="ts">
import { mdiPause, mdiPlay } from '@mdi/js'
import { computed, useTemplateRef } from 'vue'
import { useReducedMotion } from '@/composables/useMedia'
import { useWidth } from '@/composables/useWidth'
import { formatDate } from '@/lib/format'
import { nearest, ticks } from '@/lib/timeline'
import type { Election } from '@/lib/types'
import type { PrimaryParty, Timeline } from '@/stores/view'
import { useView } from '@/stores/view'

const view = useView()
const reduced = useReducedMotion()
const track = useTemplateRef<HTMLDivElement>('track')

const width = useWidth(track, 700)
/** Years this close to the large one would run into it. */
const crowded = (at: number): boolean => Math.abs(at - (here.value?.at ?? 0)) * width.value < 62
const marks = computed(() => ticks(view.timeline))
const here = computed(() => marks.value.find((t) => t.id === view.election.id))
/** Whether an election has the contest on screen. */
const has = (e: Election): boolean => e.contests.some((c) => c.id === view.contest.id)
const kind = computed<Timeline>(() =>
  view.election.type === 'primary' || view.election.type === 'runoff' ? view.election.type : 'general')
const KINDS: [Timeline, string][] = [['general', 'General'], ['primary', 'Primary'], ['runoff', 'Runoff']]
const TYPE_NAMES = {
  general: 'general election', special: 'special election', 'special-runoff': 'special election runoff',
  primary: 'primary', runoff: 'primary runoff',
}
const PARTIES: [PrimaryParty, string][] = [['DEM', 'Democratic'], ['REP', 'Republican']]
const party = computed<PrimaryParty>(() => view.election.primary_party ?? 'DEM')
const spoken = computed(() => `${formatDate(view.election.date)}, ${TYPE_NAMES[view.election.type]}`)

function onKey(event: KeyboardEvent): void {
  const moves: Record<string, 1 | -1 | 'first' | 'last'> = {
    ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, Home: 'first', End: 'last',
  }
  const move = moves[event.key]
  if (move === undefined) return
  event.preventDefault()
  view.step(move)
}
function seek(event: PointerEvent): void {
  if (!track.value) return
  const { left, width } = track.value.getBoundingClientRect()
  const tick = nearest(marks.value, (event.clientX - left) / width)
  if (tick && tick.id !== view.election.id) view.selectElection(tick.id)
}
/** The pointer on the strip. A finger may be on its way to scroll the page, so it moves nothing until it goes sideways or lifts. */
let held: { id: number; x: number; seeking: boolean } | null = null
function grab(event: PointerEvent): void {
  if (held) return
  ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
  held = { id: event.pointerId, x: event.clientX, seeking: event.pointerType !== 'touch' }
  if (held.seeking) seek(event)
}
function drag(event: PointerEvent): void {
  if (held?.id !== event.pointerId) return
  held.seeking ||= Math.abs(event.clientX - held.x) > 8
  if (held.seeking) seek(event)
}
function drop(event: PointerEvent): void {
  if (held?.id !== event.pointerId) return
  if (event.type === 'pointerup') seek(event)
  held = null
}
</script>

<template>
  <section class="strip" aria-label="Elections">
    <button
      v-if="!reduced" type="button" class="play" :aria-label="view.playing ? 'Pause' : 'Play through elections'"
      @click="view.playing ? view.pause() : view.play()"
    >
      <v-icon :icon="view.playing ? mdiPause : mdiPlay" size="28" />
    </button>
    <div class="kinds">
      <div role="group" aria-label="Election type">
        <button
          v-for="[id, name] in KINDS" :key="id" type="button" :aria-pressed="kind === id"
          :disabled="!view.hasTimeline(id, party)" @click="kind === id || view.setTimeline(id, party)"
        >{{ name }}</button>
      </div>
      <div v-if="kind !== 'general'" role="group" aria-label="Party">
        <button
          v-for="[id, name] in PARTIES" :key="id" type="button" :aria-pressed="party === id"
          @click="party === id || view.setTimeline(kind, id)"
        >{{ name }}</button>
      </div>
    </div>
    <div
      class="slider" role="slider" tabindex="0" aria-label="Election date" aria-valuemin="1"
      :aria-valuemax="marks.length" :aria-valuenow="view.timeline.indexOf(view.election) + 1" :aria-valuetext="spoken"
      @keydown="onKey" @pointerdown="grab" @pointermove="drag" @pointerup="drop" @pointercancel="drop"
    >
      <div ref="track" class="track">
        <i
          v-for="tick in marks" :key="tick.id" class="tick"
          :class="{ special: !tick.year, on: tick.id === here?.id, near: crowded(tick.at), without: !has(tick.election), minor: Number(tick.year) % 4 !== 0 }"
          :style="{ left: `${tick.at * 100}%` }"
        ><b v-if="tick.year">{{ tick.year }}</b></i>
        <div class="now" :style="{ transform: `translateX(${(here?.at ?? 0) * 100}%)` }">
          <span>{{ view.election.date.slice(0, 4) }}<small v-if="!here?.year">special</small></span>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.strip {
  position: relative; z-index: 4; overflow: clip; height: var(--strip); padding: 0 28px;
  display: grid; grid-template-columns: auto auto 1fr; align-items: center; gap: 24px;
  background: linear-gradient(90deg, var(--strip-1), var(--strip-2) 45%, var(--go)); color: var(--go-ink);
}
.play {
  width: 56px; height: 56px; border-radius: 50%; background: var(--go-ink); color: var(--go);
  display: grid; place-items: center; transition: transform 200ms var(--arrive);
}
.play:active { transform: scale(0.93); }
/* Named columns: without a play button the slider would slip into a narrow one. */
.kinds { grid-column: 2; display: grid; gap: 4px; }
.kinds > div { display: flex; gap: 2px; }
.kinds button {
  min-height: 32px; padding: 0 10px; border-radius: 4px; font-size: 0.875rem; font-weight: 600;
}
@media (hover: hover) { .kinds button:hover { background: #2a140822; } }
.kinds button[aria-pressed='true'] { background: var(--go-ink); color: #fff4e2; }
.kinds button:disabled { opacity: 0.55; cursor: default; background: none; }
.strip :focus-visible { outline-color: var(--go-ink); }
.slider { grid-column: 3; height: 88px; padding: 0 34px; cursor: grab; touch-action: pan-y; user-select: none; }
.slider:active { cursor: grabbing; }
.slider:active .now { transition-duration: 140ms; }
.track { position: relative; height: 100%; }
.track::before {
  content: ''; position: absolute; inset: 24px -34px auto; height: 3px; background: #2a14084d;
}
.tick { position: absolute; top: 17px; width: 3px; height: 17px; margin-left: -1.5px; background: var(--go-ink); font-style: normal; }
.tick.special { top: 21px; height: 9px; opacity: 0.6; }
.tick b { position: absolute; top: 25px; left: 50%; transform: translateX(-50%); font-weight: 500; font-size: 0.875rem; transition: opacity 200ms; }
.tick.on b, .tick.near b { opacity: 0; }
.tick.without { background: #2a140866; }
.now { position: absolute; inset: 0; pointer-events: none; transition: transform 500ms var(--arrive); }
.now::before {
  content: ''; position: absolute; left: -9px; top: 16px; width: 18px; height: 18px; border-radius: 50%;
  background: var(--go-ink); border: 4px solid #fff4e2;
}
.now span {
  position: absolute; top: 37px; left: 0; transform: translateX(-50%); padding: 0 6px;
  font-size: 1.875rem; font-weight: 750; line-height: 1.1; letter-spacing: -0.02em;
}
.now small { margin-left: 5px; font-size: 0.8125rem; font-weight: 600; letter-spacing: 0; }
.tick b { z-index: 0; }
@media (pointer: coarse) { .kinds button { min-height: 44px; } .kinds > div + div { margin-top: -4px; } }
@media (max-width: 74.9375em) { .tick.minor b { display: none; } }
@media (max-width: 59.9375em) {
  .strip { grid-template-columns: auto 1fr; gap: 0 12px; padding: 6px 14px; align-content: center; height: auto; }
  .play { width: 48px; height: 48px; grid-row: 1; }
  .kinds { grid-column: auto; display: flex; flex-wrap: wrap; }
  .kinds button { min-height: 44px; }
  .slider { grid-column: 1 / -1; height: 72px; padding: 0 30px; }
}
@media (max-width: 34.9375em) { .tick b { display: none; } .tick:nth-child(8n + 1) b { display: block; } }
</style>
