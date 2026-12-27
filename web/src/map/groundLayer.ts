import type { CustomLayerInterface, CustomRenderMethodInput, Map as MapLibre } from 'maplibre-gl'
import type { BlockKind } from '@/lib/types'
import { mercatorMeter, mercatorX, mercatorY, type OutlineUnit, type Segments, sharedSegments, toSegments } from './outlines'
import { METERS_PER_VOTE, zoomFactor } from './scale'
import { type Sun, SUN } from './sun'
import { eyeOf, groundUnder } from './view'

const HEAD = `#version 300 es
precision highp float;
uniform mat4 u_matrix;
uniform float u_scale;
in vec4 a_edge;
in float a_votes;
`

/** The ground an edge sweeps as its shadow falls, on one level plane. */
const SHADOW = `${HEAD}
uniform vec2 u_cast;
uniform float u_plane;
void main() {
  bool far = gl_VertexID == 1 || gl_VertexID == 3;
  vec2 p = gl_VertexID < 2 ? a_edge.xy : a_edge.zw;
  float height = max(a_votes * u_scale - u_plane, 0.0);
  gl_Position = u_matrix * vec4(p + (far ? u_cast * height : vec2(0)), u_plane, 1);
}`

/** A roof edge with a width in pixels. */
const EDGE = `${HEAD}
uniform vec2 u_pixels;
uniform float u_width;
uniform float u_lift;
void main() {
  float z = a_votes * u_scale + u_lift;
  vec4 a = u_matrix * vec4(a_edge.xy, z, 1);
  vec4 b = u_matrix * vec4(a_edge.zw, z, 1);
  bool end = gl_VertexID > 1;
  float side = (gl_VertexID & 1) == 0 ? -1.0 : 1.0;
  vec2 along = normalize((b.xy / b.w - a.xy / a.w) * u_pixels + vec2(1e-6, 0));
  vec4 p = end ? b : a;
  vec2 out_ = vec2(-along.y, along.x) * side + along * (end ? 1.0 : -1.0);
  p.xy += out_ * u_width / u_pixels * p.w;
  p.z -= 0.00002 * p.w;
  gl_Position = p;
}`

/** A thin wall along a district line. The stencil finds every surface the wall cuts through. */
const DRAPE = `${HEAD}
uniform float u_half;
uniform float u_top;
const int CORNER[36] = int[36](
  0,1,2, 1,3,2, 4,6,5, 5,6,7, 0,4,1, 1,4,5, 2,3,6, 3,7,6, 0,2,4, 2,6,4, 1,5,3, 3,5,7);
void main() {
  int corner = CORNER[gl_VertexID];
  bool end = (corner & 1) == 1;
  vec2 along = normalize(a_edge.zw - a_edge.xy + vec2(1e-12, 0)) * u_half;
  vec2 across = vec2(-along.y, along.x) * ((corner & 2) == 0 ? -1.0 : 1.0);
  vec2 p = end ? a_edge.zw + along : a_edge.xy - along;
  gl_Position = u_matrix * vec4(p + across, (corner & 4) == 0 ? -0.05 * u_top : u_top, 1);
}`

/**
 * The side of a block, nudged toward the viewer so it covers the one MapLibre drew. The two can also differ by part of
 * a pixel sideways, which would leave a streak down a corner, so each is drawn a little to either side too.
 */
const WALL = `${HEAD}
uniform vec2 u_nudge;
uniform float u_side;
void main() {
  vec2 p = gl_VertexID < 2 ? a_edge.xy : a_edge.zw;
  vec2 aside = vec2(-u_nudge.y, u_nudge.x) * u_side;
  gl_Position = u_matrix * vec4(p + u_nudge + aside, (gl_VertexID & 1) == 0 ? 0.0 : a_votes * u_scale, 1);
}`

const COVER = `#version 300 es
void main() { gl_Position = vec4(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0, 0, 1); }`

const COLOR = `#version 300 es
precision mediump float;
uniform vec4 u_color;
out vec4 color;
void main() { color = vec4(u_color.rgb * u_color.a, u_color.a); }`

/** Shadows land on these levels, in votes: open ground, then the roofs of low and middling blocks. */
const ROOFS: Record<BlockKind, readonly number[]> = { county: [4000, 16000, 45000], precinct: [150, 900], district: [60_000, 180_000] }

interface Program {
  program: WebGLProgram
  uniform: (name: string) => WebGLUniformLocation | null
}

interface Group {
  geography: BlockKind
  segments: Segments
  votes: Float32Array
  edges: WebGLBuffer
  heights: WebGLBuffer
  stale: boolean
}

export interface ScreenPoint {
  x: number
  y: number
  visible: boolean
}

/** Roof edges, cast shadows and the selection outline, drawn over MapLibre's blocks. */
export class GroundLayer implements CustomLayerInterface {
  readonly id = 'ground'
  readonly type = 'custom' as const
  readonly renderingMode = '3d' as const

  sun: Sun = SUN.dusk
  selected: string | null = null
  hovered: string | null = null
  /** 0 lies flat, 1 stands at full height. */
  rise = 1
  votesOf: (id: string) => number = () => 0
  onDraw: () => void = () => undefined

  private readonly groups = new Map<string, Group>()
  private map: MapLibre | null = null
  private gl: WebGL2RenderingContext | null = null
  private shadow: Program | null = null
  private edge: Program | null = null
  private drape: Program | null = null
  private wall: Program | null = null
  private cover: Program | null = null
  private lines: Group | null = null
  private matrix: ArrayLike<number> = []

  onAdd(map: MapLibre, gl: WebGL2RenderingContext): void {
    this.map = map
    this.gl = gl
    this.shadow = link(gl, SHADOW)
    this.edge = link(gl, EDGE)
    this.drape = link(gl, DRAPE)
    this.wall = link(gl, WALL)
    this.cover = link(gl, COVER)
    if (this.lines) this.upload(gl, this.lines)
    for (const group of this.groups.values()) this.upload(gl, group)
  }

  onRemove(_: MapLibre, gl: WebGL2RenderingContext): void {
    for (const group of this.groups.values()) {
      gl.deleteBuffer(group.edges)
      gl.deleteBuffer(group.heights)
    }
    for (const made of [this.shadow, this.edge, this.drape, this.wall, this.cover]) gl.deleteProgram(made?.program ?? null)
    this.gl = null
  }

  has(name: string): boolean {
    return this.groups.has(name)
  }

  setGroup(name: string, geography: BlockKind, units: readonly OutlineUnit[]): void {
    this.removeGroup(name)
    const segments = toSegments(units)
    const votes = new Float32Array(segments.points.length / 4)
    const group: Group = { geography, segments, votes, edges: {}, heights: {}, stale: true }
    this.groups.set(name, group)
    if (this.gl) this.upload(this.gl, group)
    this.map?.triggerRepaint()
  }

  /** The lines between districts, draped over whatever stands beneath them. */
  setLines(units: readonly OutlineUnit[]): void {
    if (this.lines) {
      this.gl?.deleteBuffer(this.lines.edges)
      this.gl?.deleteBuffer(this.lines.heights)
    }
    this.lines = null
    if (units.length) {
      const segments = sharedSegments(units)
      const votes = new Float32Array(segments.points.length / 4)
      this.lines = { geography: 'county', segments, votes, edges: {}, heights: {}, stale: true }
      if (this.gl) this.upload(this.gl, this.lines)
    }
    this.map?.triggerRepaint()
  }

  removeGroup(name: string): void {
    const group = this.groups.get(name)
    if (!group) return
    this.gl?.deleteBuffer(group.edges)
    this.gl?.deleteBuffer(group.heights)
    this.groups.delete(name)
  }

  /** Read block heights again before the next draw. */
  refresh(): void {
    for (const group of this.groups.values()) group.stale = true
    this.map?.triggerRepaint()
  }

  /** Where a point above the ground lands on screen. */
  project(lon: number, lat: number, votes: number, geography: BlockKind): ScreenPoint {
    const m = this.matrix
    if (!this.map || m.length < 16) return { x: 0, y: 0, visible: false }
    const [x, y, z] = [mercatorX(lon), mercatorY(lat), votes * this.scale(geography)]
    const row = (i: number): number =>
      (m[i] ?? 0) * x + (m[i + 4] ?? 0) * y + (m[i + 8] ?? 0) * z + (m[i + 12] ?? 0)
    const w = row(3)
    const { clientWidth, clientHeight } = this.map.getContainer()
    const px = ((row(0) / w + 1) / 2) * clientWidth
    const py = ((1 - row(1) / w) / 2) * clientHeight
    return { x: px, y: py, visible: w > 0 && px > 0 && py > 0 && px < clientWidth && py < clientHeight }
  }

  /** Where the viewer is, in the same units as `under` and `height`. */
  eye(): [number, number, number] | null {
    return this.matrix.length < 16 ? null : eyeOf(this.matrix)
  }

  /** The spot at a given height that shows at this pixel. */
  under(px: number, py: number, z: number): [number, number] {
    const { clientWidth, clientHeight } = this.map?.getContainer() ?? { clientWidth: 1, clientHeight: 1 }
    return groundUnder(this.matrix, (2 * px) / clientWidth - 1, 1 - (2 * py) / clientHeight, z)
  }

  render(gl: WebGL2RenderingContext, options: CustomRenderMethodInput): void {
    this.matrix = Array.from(options.defaultProjectionData.mainMatrix)
    const { shadow, edge } = this
    if (!shadow || !edge) return
    const { sun } = this
    for (const group of this.groups.values()) if (group.stale) this.updateVotes(gl, group)

    gl.enable(gl.DEPTH_TEST)
    gl.depthFunc(gl.LEQUAL)
    gl.depthMask(false)
    gl.disable(gl.CULL_FACE)

    if (this.rise > 0.01) {
      // Each pixel darkens once, however many shadows cross it.
      gl.enable(gl.STENCIL_TEST)
      gl.stencilMask(0xff)
      gl.clearStencil(0)
      gl.clear(gl.STENCIL_BUFFER_BIT)
      gl.stencilFunc(gl.EQUAL, 0, 0xff)
      gl.stencilOp(gl.KEEP, gl.KEEP, gl.INCR)
      gl.useProgram(shadow.program)
      gl.uniform4fv(shadow.uniform('u_color'), sun.shadow)
      const away = ((sun.azimuth + 180) * Math.PI) / 180
      gl.uniform2f(shadow.uniform('u_cast'), Math.sin(away) * sun.reach, -Math.cos(away) * sun.reach)
      for (const group of this.groups.values()) {
        this.bind(gl, shadow, group)
        for (const votes of ROOFS[group.geography]) {
          gl.uniform1f(shadow.uniform('u_plane'), votes * this.scale(group.geography))
          gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, group.votes.length)
        }
      }
      gl.disable(gl.STENCIL_TEST)
    }

    gl.useProgram(edge.program)
    gl.uniform2f(edge.uniform('u_pixels'), gl.drawingBufferWidth / 2, gl.drawingBufferHeight / 2)
    const pixel = gl.drawingBufferWidth / (this.map?.getContainer().clientWidth ?? 1)
    gl.uniform4fv(edge.uniform('u_color'), sun.edge)
    gl.uniform1f(edge.uniform('u_width'), 0.4 * pixel)
    for (const group of this.groups.values()) {
      this.bind(gl, edge, group)
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, group.votes.length)
    }
    if (this.lines) this.drawLines(gl, this.lines, sun.line)
    gl.useProgram(edge.program)
    gl.uniform4fv(edge.uniform('u_color'), sun.outline)
    for (const [id, width] of [[this.hovered, 0.9], [this.selected, 1.6]] as const) {
      if (!id) continue
      gl.uniform1f(edge.uniform('u_width'), width * pixel)
      for (const group of this.groups.values()) {
        const range = group.segments.ranges.get(id)
        if (!range) continue
        this.bind(gl, edge, group, range[0])
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, range[1] - range[0])
      }
    }
    gl.bindVertexArray(null)
    gl.depthMask(true)
    this.onDraw()
  }

  private drawLines(gl: WebGL2RenderingContext, group: Group, color: readonly number[]): void {
    const { drape, wall, cover, map } = this
    if (!drape || !wall || !cover || !map) return
    if (group.stale) this.updateVotes(gl, group)
    let top = 0
    for (const { geography, votes } of this.groups.values()) {
      const scale = this.scale(geography)
      for (const v of votes) if (v * scale > top) top = v * scale
    }
    gl.enable(gl.STENCIL_TEST)
    gl.stencilMask(0xff)
    gl.clearStencil(0)
    gl.clear(gl.STENCIL_BUFFER_BIT)
    gl.stencilFunc(gl.ALWAYS, 0, 0xff)
    gl.stencilOpSeparate(gl.FRONT, gl.KEEP, gl.INCR_WRAP, gl.KEEP)
    gl.stencilOpSeparate(gl.BACK, gl.KEEP, gl.DECR_WRAP, gl.KEEP)
    gl.colorMask(false, false, false, false)
    gl.useProgram(drape.program)
    this.bind(gl, drape, group)
    const zoom = map.getZoom()
    gl.uniform1f(drape.uniform('u_half'), Math.min(1.1, 0.5 + (zoom - 5) * 0.12) / (512 * 2 ** zoom))
    gl.uniform1f(drape.uniform('u_top'), Math.max(top * 1.01, 1000 * mercatorMeter(31)))
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, group.votes.length)

    // Lines belong on roofs. Without this, a wall along a line would fill with its color.
    const nudge = 2.5 / (512 * 2 ** zoom)
    const bearing = (map.getBearing() * Math.PI) / 180
    gl.useProgram(wall.program)
    gl.uniform2f(wall.uniform('u_nudge'), -Math.sin(bearing) * nudge, Math.cos(bearing) * nudge)
    gl.stencilOp(gl.KEEP, gl.KEEP, gl.ZERO)
    for (const blocks of this.groups.values()) {
      this.bind(gl, wall, blocks)
      for (const side of [-0.3, 0, 0.3]) {
        gl.uniform1f(wall.uniform('u_side'), side)
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, blocks.votes.length)
      }
    }

    gl.colorMask(true, true, true, true)
    gl.stencilFunc(gl.NOTEQUAL, 0, 0xff)
    gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP)
    gl.disable(gl.DEPTH_TEST)
    gl.useProgram(cover.program)
    gl.uniform4fv(cover.uniform('u_color'), color)
    gl.bindVertexArray(null)
    for (const name of ['a_edge', 'a_votes']) {
      const at = gl.getAttribLocation(drape.program, name)
      if (at >= 0) gl.disableVertexAttribArray(at)
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    gl.enable(gl.DEPTH_TEST)
    gl.disable(gl.STENCIL_TEST)
  }

  /** A block's height in the units the map's ground is measured in. */
  height(votes: number, geography: BlockKind): number {
    return votes * this.scale(geography)
  }

  private scale(geography: BlockKind): number {
    if (!this.map) return 0
    const meters = METERS_PER_VOTE[geography] * zoomFactor(this.map.getZoom()) * this.rise
    return meters * mercatorMeter(this.map.getCenter().lat)
  }

  private upload(gl: WebGL2RenderingContext, group: Group): void {
    group.edges = gl.createBuffer()
    group.heights = gl.createBuffer()
    group.stale = true
    gl.bindBuffer(gl.ARRAY_BUFFER, group.edges)
    gl.bufferData(gl.ARRAY_BUFFER, group.segments.points, gl.STATIC_DRAW)
  }

  private updateVotes(gl: WebGL2RenderingContext, group: Group): void {
    for (const [id, [start, end]] of group.segments.ranges)
      group.votes.fill(this.votesOf(id), start, end)
    gl.bindBuffer(gl.ARRAY_BUFFER, group.heights)
    gl.bufferData(gl.ARRAY_BUFFER, group.votes, gl.DYNAMIC_DRAW)
    group.stale = false
  }

  private bind(gl: WebGL2RenderingContext, { program, uniform }: Program, group: Group, first = 0): void {
    gl.bindVertexArray(null)
    const attribute = (name: string, buffer: WebGLBuffer, size: number): void => {
      const at = gl.getAttribLocation(program, name)
      if (at < 0) return
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
      gl.enableVertexAttribArray(at)
      gl.vertexAttribPointer(at, size, gl.FLOAT, false, 0, first * size * 4)
      gl.vertexAttribDivisor(at, 1)
    }
    attribute('a_edge', group.edges, 4)
    attribute('a_votes', group.heights, 1)
    // Moving the origin into the matrix here, in doubles, keeps edges steady at street zoom.
    gl.uniformMatrix4fv(uniform('u_matrix'), false, translate(this.matrix, group.segments.origin))
    gl.uniform1f(uniform('u_scale'), this.scale(group.geography))
  }
}

function translate(m: ArrayLike<number>, [x, y]: [number, number]): Float32Array {
  const out = Float32Array.from(m)
  for (let i = 0; i < 4; i++) out[12 + i] = (m[i] ?? 0) * x + (m[4 + i] ?? 0) * y + (m[12 + i] ?? 0)
  return out
}

function link(gl: WebGL2RenderingContext, vertex: string): Program {
  const program = gl.createProgram()
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, COLOR]] as const) {
    const shader = gl.createShader(type)
    if (!shader) throw new Error('The graphics context was lost')
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
      throw new Error(gl.getShaderInfoLog(shader) ?? 'A shader did not compile')
    gl.attachShader(program, shader)
    gl.deleteShader(shader)
  }
  gl.linkProgram(program)
  const found = new Map<string, WebGLUniformLocation | null>()
  return {
    program,
    uniform(name) {
      if (!found.has(name)) found.set(name, gl.getUniformLocation(program, name))
      return found.get(name) ?? null
    },
  }
}
