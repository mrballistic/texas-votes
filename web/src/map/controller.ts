import {
  addProtocol, type ExpressionSpecification, Map as MapLibre, type MapMouseEvent, setWorkerUrl,
  type StyleSpecification,
} from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import 'maplibre-gl/dist/maplibre-gl.css'
import { Protocol } from 'pmtiles'
import { NO_DATA, toLook } from '@/lib/looks'
import type { BlockKind, Theme } from '@/lib/types'
import { type Camera, frame } from './frame'
import { GroundLayer } from './groundLayer'
import { createMorph, type Look, type Morph } from './morph'
import type { OutlineUnit } from './outlines'
import { heightExpression } from './scale'
import { mixSun, SUN } from './sun'

setWorkerUrl(workerUrl)
const archives = new Protocol()
addProtocol('pmtiles', archives.tile)

export const TEXAS: [number, number, number, number] = [-106.65, 25.84, -93.51, 36.5]
/** The state's own corners fit tighter than its bounding box, whose corners are empty. */
const CORNERS: readonly [number, number][] = [
  [-106.65, 31.9], [-103.04, 36.5], [-100, 36.5], [-94.04, 33.55], [-93.51, 31], [-93.84, 29.69],
  [-97.15, 25.84], [-99.1, 26.4], [-103.1, 28.97],
]
const TILTED = { pitch: 48, bearing: -12 }
const FLAT = { pitch: 0, bearing: 0 }
/** The opening takes its time. Afterwards the switch is a tool, and lying down is quicker than standing up. */
const OPENING_MS = 1100
const RISE_MS = 800
const LAY_MS = 600
const SUNSET_MS = 900
/** Fast at first, then settles. Blocks and camera share it, so they move as one. */
const land = (t: number): number => 1 - (1 - t) ** 3
const turn = (t: number): number => t * t * (3 - 2 * t)
/** The same for everything drawn in one frame, so blocks and their outlines never disagree. */
const frameTime = (): number => Number(document.timeline.currentTime ?? performance.now())
const tilesUrl = (tiles: string): string => `pmtiles://${new URL(tiles, location.href).href}`

/** One set of blocks: counties, or the precincts of one vintage. */
export interface BlockSet {
  id: string
  geography: BlockKind
  tiles: string
}

export interface MapEvents {
  hover: (id: string | null, x: number, y: number) => void
  select: (id: string | null) => void
  camera: (camera: { pitch: number; zoom: number; home: number }) => void
  /** The visitor moved this map. */
  moved: (camera: Camera) => void
  draw: () => void
  /** `shapes` is true when part of the map itself could not load. */
  error: (message: string, shapes: boolean) => void
}

/** Where a map was when it lost its graphics context. */
export interface Resume {
  camera: Camera
  moved: boolean
}

export interface Padding {
  top: number
  right: number
  bottom: number
  left: number
}

/** Owns MapLibre: blocks, light, camera and pointer. Knows nothing about elections. */
export class BlockMapController {
  readonly map: MapLibre
  readonly ground = new GroundLayer()
  private readonly morphs = new Map<string, Morph>()
  private readonly ready: Promise<void>
  private active: BlockSet | null = null
  private hovered: string | null = null
  private home = 5
  private flat = false
  private lift: { from: number; to: number; start: number; duration: number; frame: number } | undefined
  private sunset: number | undefined
  private opened = false
  /** True while a map that lost its graphics comes back: everything returns to its place at once. */
  private resuming: boolean
  private touching = false
  private following = false
  /** True once the visitor has moved the map; until then it stays framed as the window changes. */
  private moved = false

  constructor(
    container: HTMLElement,
    private readonly events: MapEvents,
    private readonly options: { theme: Theme; padding: Padding; reduced: () => boolean; resume?: Resume | null; pageScrolls?: boolean },
  ) {
    this.resuming = !!options.resume
    this.moved = options.resume?.moved ?? false
    const style: StyleSpecification = {
      version: 8,
      sources: {},
      layers: [],
      light: SUN[options.theme].light,
      transition: { duration: options.reduced() ? 0 : 900, delay: 0 },
    }
    this.map = new MapLibre({
      container, style,
      bounds: TEXAS,
      fitBoundsOptions: { padding: options.padding },
      canvasContextAttributes: { antialias: true, stencil: true },
      attributionControl: false,
      pixelRatio: Math.min(window.devicePixelRatio, 2),
      maxPitch: 68,
      minZoom: 3.5,
      // Room to put any corner of Texas anywhere on screen, but not to lose it.
      maxBounds: [-122, 16, -78, 46],
      maxZoom: 15,
      keyboard: false,
      // On a page that scrolls, one finger belongs to the page and two to the map.
      cooperativeGestures: !!options.pageScrolls && matchMedia('(pointer: coarse)').matches,
      renderWorldCopies: false,
    })
    this.ground.sun = SUN[options.theme]
    this.ground.rise = 0
    this.ground.onDraw = events.draw
    this.ground.votesOf = (id) => this.look(id)?.h ?? 0
    this.map.on('error', (e) => {
      // PMTiles keeps a failed request for good. Forgetting it lets a second try reach the server.
      if ('sourceId' in e) archives.tiles.clear()
      events.error(e.error.message, 'sourceId' in e)
    })
    this.map.on('move', () => {
      this.reportCamera()
      if (this.moved && !this.following) events.moved(this.camera())
    })
    // A tap also sends mouse events; only a real pointer that can hover gets a tooltip.
    this.map.getCanvas().addEventListener('pointerdown', (e) => {
      this.touching = e.pointerType === 'touch'
      if (this.touching) this.hover(null, 0, 0)
    })
    this.map.getCanvas().addEventListener('pointermove', (e) => { this.touching = e.pointerType === 'touch' })
    this.map.on('mousemove', (e) => { if (!this.touching) this.point(e) })
    this.map.on('movestart', (e) => { if (e.originalEvent) this.moved = true })
    this.map.on('resize', () => { this.settle() })
    this.map.on('mouseout', () => { this.hover(null, 0, 0) })
    this.map.on('click', (e) => { events.select(this.at(e)) })
    this.ready = new Promise((resolve) => {
      this.map.once('load', () => {
        this.map.addLayer(this.ground)
        this.home = this.map.getZoom()
        if (options.resume) {
          this.frame(CORNERS)
          this.map.jumpTo(options.resume.camera)
        }
        this.reportCamera()
        resolve()
      })
    })
  }

  look(id: string): Look | undefined {
    for (const morph of this.morphs.values()) {
      const look = morph.current(id)
      if (look) return look
    }
    return undefined
  }

  /** Show `blocks`; every other set sinks into the ground. */
  async show(blocks: BlockSet, looks: ReadonlyMap<string, Look>): Promise<void> {
    await this.ready
    this.active = blocks
    if (!this.map.getSource(blocks.id)) this.addBlocks(blocks)
    this.map.setPaintProperty(blocks.id, 'fill-extrusion-opacity', 1)
    const empty = toLook(NO_DATA[this.options.theme], 0)
    for (const [id, morph] of this.morphs) {
      if (id === blocks.id) morph.to(looks, empty)
      else morph.to(new Map())
    }
  }

  setTheme(theme: Theme): void {
    this.options.theme = theme
    const from = this.ground.sun
    const start = performance.now()
    if (this.sunset !== undefined) cancelAnimationFrame(this.sunset)
    const tick = (): void => {
      const t = this.options.reduced() ? 1 : Math.min(1, (performance.now() - start) / SUNSET_MS)
      this.ground.sun = mixSun(from, SUN[theme], turn(t))
      this.map.triggerRepaint()
      this.sunset = t < 1 ? requestAnimationFrame(tick) : undefined
    }
    tick()
    this.map.setLight(SUN[theme].light)
    for (const id of this.morphs.keys()) this.map.setPaintProperty(id, 'fill-extrusion-color', this.color())
  }

  /** Stand the blocks up and tilt, or lay everything down. */
  async setFlat(flat: boolean): Promise<void> {
    await this.ready
    this.flat = flat
    const duration = !this.opened ? OPENING_MS : flat ? LAY_MS : RISE_MS
    this.opened = true
    if (!this.resuming)
      this.map.easeTo({ ...(this.moved ? (flat ? FLAT : TILTED) : this.frame(CORNERS)), duration, easing: land })
    if (this.lift) cancelAnimationFrame(this.lift.frame)
    this.lift = { from: this.ground.rise, to: flat ? 0 : 1, start: frameTime(), duration, frame: 0 }
    const tick = (): void => {
      this.riseNow()
      for (const morph of this.morphs.values()) morph.repaint()
      this.ground.refresh()
      if (this.lift) this.lift.frame = requestAnimationFrame(tick)
    }
    tick()
    this.resuming = false
  }

  private still(): boolean {
    return this.resuming || this.options.reduced()
  }

  /** How far the blocks stand up at this frame. */
  private riseNow(): number {
    if (this.lift) {
      const { from, to, start, duration } = this.lift
      const t = this.still() ? 1 : Math.min(1, Math.max(0, (frameTime() - start) / duration))
      this.ground.rise = from + (to - from) * land(t)
      if (t === 1) this.lift = undefined
    }
    return this.ground.rise
  }

  camera(): Camera {
    const { lng, lat } = this.map.getCenter()
    return { center: [lng, lat], zoom: this.map.getZoom(), pitch: this.map.getPitch(), bearing: this.map.getBearing() }
  }

  where(): Resume {
    return { camera: this.camera(), moved: this.moved }
  }

  /** Match another map's camera without echoing it back. */
  follow(camera: Camera): void {
    this.moved = true
    this.following = true
    this.map.jumpTo(camera)
    this.following = false
  }

  setSelected(id: string | null): void {
    this.ground.selected = id
    this.map.triggerRepaint()
  }

  /** `settle` false leaves the camera for a move that is about to start. */
  setPadding(padding: Padding, settle = true): void {
    this.options.padding = padding
    if (settle && !this.moved && !this.lift) this.map.easeTo({ ...this.frame(CORNERS), duration: 400, easing: land })
  }

  reset(): void {
    this.moved = false
    this.fly(CORNERS)
  }

  /** Fly to a place. MapLibre jumps instead when the visitor prefers reduced motion. */
  fit(bbox: [number, number, number, number]): void {
    this.moved = true
    this.fly([[bbox[0], bbox[1]], [bbox[0], bbox[3]], [bbox[2], bbox[3]], [bbox[2], bbox[1]]])
  }

  private settle(): void {
    if (!this.moved && this.lift === undefined) this.map.jumpTo(this.frame(CORNERS))
  }

  private fly(points: readonly [number, number][]): void {
    this.map.flyTo({ ...this.frame(points), duration: 1400 })
  }

  private frame(points: readonly [number, number][]): Camera {
    const { clientWidth: width, clientHeight: height } = this.map.getContainer()
    const view = { width, height, padding: this.options.padding }
    const camera = frame(points, view, this.flat ? FLAT : TILTED, 13)
    if (points === CORNERS) this.home = camera.zoom
    return camera
  }

  zoomBy(steps: number): void {
    this.moved = true
    this.map.zoomTo(this.map.getZoom() + steps, { duration: 250 })
  }

  panBy(x: number, y: number): void {
    this.moved = true
    this.map.panBy([x, y], { duration: 200 })
  }

  setOutlines(name: string, geography: BlockKind, units: readonly OutlineUnit[]): void {
    this.ground.setGroup(name, geography, units)
    this.ground.refresh()
  }

  setDistricts(units: readonly OutlineUnit[]): void {
    this.ground.setLines(units)
  }

  dispose(): void {
    if (this.lift) cancelAnimationFrame(this.lift.frame)
    if (this.sunset !== undefined) cancelAnimationFrame(this.sunset)
    for (const morph of this.morphs.values()) morph.dispose()
    this.map.remove()
  }

  private addBlocks({ id, geography, tiles }: BlockSet): void {
    this.map.addSource(id, {
      type: 'vector',
      url: tilesUrl(tiles),
      promoteId: { county: 'county_id', precinct: 'unit_id', district: 'district' }[geography],
    })
    this.map.addLayer(
      {
        id, type: 'fill-extrusion', source: id, 'source-layer': id,
        paint: {
          'fill-extrusion-color': this.color(),
          'fill-extrusion-height': heightExpression(geography),
          'fill-extrusion-vertical-gradient': true,
          'fill-extrusion-opacity': 1,
          'fill-extrusion-opacity-transition': { duration: 0, delay: 0 },
        },
        metadata: { geography },
      },
      'ground',
    )
    this.morphs.set(
      id,
      createMorph({
        reduced: () => this.still(),
        apply: (unit, { h, r, g, b }) => {
          this.map.setFeatureState({ source: id, sourceLayer: id, id: unit }, { h: h * this.riseNow(), r, g, b })
        },
        release: (unit) => { this.map.removeFeatureState({ source: id, sourceLayer: id, id: unit }) },
        onFrame: () => { this.ground.refresh() },
        // Left lying there, its gray would flicker through any block with next to no votes. Its tiles stay loaded.
        onSunk: () => { if (this.active?.id !== id) this.map.setPaintProperty(id, 'fill-extrusion-opacity', 0) },
      }),
    )
  }

  /** A block's own color, or gray when it has no votes in this contest. */
  private color(): ExpressionSpecification {
    const channel = (name: string): ExpressionSpecification => ['number', ['feature-state', name], 0]
    return [
      'case', ['==', ['feature-state', 'h'], null], NO_DATA[this.options.theme],
      ['rgb', channel('r'), channel('g'), channel('b')],
    ]
  }

  private reportCamera(): void {
    this.events.camera({ pitch: this.map.getPitch(), zoom: this.map.getZoom(), home: this.home })
  }

  private at(e: MapMouseEvent): string | null {
    const id = this.active?.id
    if (!id || !this.map.getLayer(id)) return null
    const found = this.map.queryRenderedFeatures(e.point, { layers: [id] })[0]?.id
    return found === undefined ? null : String(found)
  }

  private point(e: MapMouseEvent): void {
    this.hover(this.at(e), e.point.x, e.point.y)
  }

  hover(id: string | null, x: number, y: number): void {
    this.map.getCanvas().style.cursor = id ? 'pointer' : ''
    if (id !== this.hovered) {
      this.hovered = id
      this.ground.hovered = id
      this.map.triggerRepaint()
    }
    this.events.hover(id, x, y)
  }
}
