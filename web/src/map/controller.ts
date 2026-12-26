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
import { SUN } from './sun'

setWorkerUrl(workerUrl)
addProtocol('pmtiles', new Protocol().tile)

export const TEXAS: [number, number, number, number] = [-106.65, 25.84, -93.51, 36.5]
/** The state's own corners fit tighter than its bounding box, whose corners are empty. */
const CORNERS: readonly [number, number][] = [
  [-106.65, 31.9], [-103.04, 36.5], [-100, 36.5], [-94.04, 33.55], [-93.51, 31], [-93.84, 29.69],
  [-97.15, 25.84], [-99.1, 26.4], [-103.1, 28.97],
]
const TILTED = { pitch: 48, bearing: -12 }
const FLAT = { pitch: 0, bearing: 0 }
const LIFT_MS = 1100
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
  error: (message: string) => void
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
  private lift: number | undefined
  private touching = false
  private following = false
  /** True once the visitor has moved the map; until then it stays framed as the window changes. */
  private moved = false

  constructor(
    container: HTMLElement,
    private readonly events: MapEvents,
    private readonly options: { theme: Theme; padding: Padding; reduced: () => boolean },
  ) {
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
      renderWorldCopies: false,
    })
    this.ground.theme = options.theme
    this.ground.rise = 0
    this.ground.onDraw = events.draw
    this.ground.votesOf = (id) => this.look(id)?.h ?? 0
    this.map.on('error', ({ error }) => { events.error(error.message) })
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
    const empty = toLook(NO_DATA[this.options.theme], 0)
    for (const [id, morph] of this.morphs) {
      if (id === blocks.id) morph.to(looks, empty)
      else morph.to(new Map())
    }
  }

  setTheme(theme: Theme): void {
    this.options.theme = theme
    this.ground.theme = theme
    this.map.setLight(SUN[theme].light)
    for (const id of this.morphs.keys()) this.map.setPaintProperty(id, 'fill-extrusion-color', this.color())
    this.map.triggerRepaint()
  }

  /** Stand the blocks up and tilt, or lay everything down. */
  async setFlat(flat: boolean): Promise<void> {
    await this.ready
    this.flat = flat
    this.map.easeTo({
      ...(this.moved ? (flat ? FLAT : TILTED) : this.frame(CORNERS)), duration: LIFT_MS,
    })
    const from = this.ground.rise
    const to = flat ? 0 : 1
    const start = performance.now()
    if (this.lift !== undefined) cancelAnimationFrame(this.lift)
    const tick = (): void => {
      const t = this.options.reduced() ? 1 : Math.min(1, (performance.now() - start) / LIFT_MS)
      this.ground.rise = from + (to - from) * (1 - (1 - t) ** 3)
      this.paintHeights()
      this.lift = t < 1 ? requestAnimationFrame(tick) : undefined
    }
    tick()
  }

  camera(): Camera {
    const { lng, lat } = this.map.getCenter()
    return { center: [lng, lat], zoom: this.map.getZoom(), pitch: this.map.getPitch(), bearing: this.map.getBearing() }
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

  setPadding(padding: Padding): void {
    this.options.padding = padding
    this.settle()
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
    if (this.lift !== undefined) cancelAnimationFrame(this.lift)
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
          'fill-extrusion-height': 0,
          'fill-extrusion-vertical-gradient': true,
          'fill-extrusion-opacity': 1,
        },
        metadata: { geography },
      },
      'ground',
    )
    this.paintHeights()
    this.morphs.set(
      id,
      createMorph({
        reduced: this.options.reduced,
        apply: (unit, { h, r, g, b }) => {
          this.map.setFeatureState({ source: id, sourceLayer: id, id: unit }, { h, r, g, b })
        },
        release: (unit) => { this.map.removeFeatureState({ source: id, sourceLayer: id, id: unit }) },
        onFrame: () => { this.ground.refresh() },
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

  private paintHeights(): void {
    const { rise } = this.ground
    for (const layer of this.map.getStyle().layers) {
      if (layer.type !== 'fill-extrusion') continue
      const { geography } = layer.metadata as { geography: BlockKind }
      this.map.setPaintProperty(
        layer.id, 'fill-extrusion-height',
        rise === 0 ? 0 : heightExpression(geography, rise),
        { validate: false },
      )
    }
    this.ground.refresh()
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
