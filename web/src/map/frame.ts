import { mercatorX, mercatorY } from './outlines'

export interface Angle {
  pitch: number
  bearing: number
}
export interface Camera extends Angle {
  center: [number, number]
  zoom: number
}
export interface Viewport {
  width: number
  height: number
  padding: { top: number; right: number; bottom: number; left: number }
}

const TILE = 512
const RAD = Math.PI / 180
/** MapLibre's camera sits this many viewport heights from the center of the map. */
const DISTANCE = 0.5 / Math.tan(0.6435011087932844 / 2)

/** Where a place at ground level lands for a camera. */
export function onScreen([lon, lat]: [number, number], camera: Camera, { width, height }: Viewport): [number, number] {
  const scale = TILE * 2 ** camera.zoom
  const x = (mercatorX(lon) - mercatorX(camera.center[0])) * scale
  const y = (mercatorY(lat) - mercatorY(camera.center[1])) * scale
  const [sin, cos] = [Math.sin(camera.bearing * RAD), Math.cos(camera.bearing * RAD)]
  const across = x * cos + y * sin
  const down = y * cos - x * sin
  const far = DISTANCE * height
  const shrink = far / (far - down * Math.sin(camera.pitch * RAD))
  return [width / 2 + across * shrink, height / 2 + down * Math.cos(camera.pitch * RAD) * shrink]
}

/** The camera that fills the padded view with `points`, tilt included. MapLibre's own fit ignores tilt. */
export function frame(points: readonly [number, number][], view: Viewport, angle: Angle, maxZoom = 22): Camera {
  const { width, height, padding } = view
  const room = [
    Math.max(40, width - padding.left - padding.right), Math.max(40, height - padding.top - padding.bottom),
  ] as const
  const target = [padding.left + room[0] / 2, padding.top + room[1] / 2] as const
  const lons = points.map(([lon]) => lon)
  const lats = points.map(([, lat]) => lat)
  let camera: Camera = {
    ...angle, zoom: 4,
    center: [(Math.min(...lons) + Math.max(...lons)) / 2, (Math.min(...lats) + Math.max(...lats)) / 2],
  }
  for (let i = 0; i < 40; i++) {
    const at = points.map((p) => onScreen(p, camera, view))
    const [x1, x2] = [Math.min(...at.map(([x]) => x)), Math.max(...at.map(([x]) => x))]
    const [y1, y2] = [Math.min(...at.map(([, y]) => y)), Math.max(...at.map(([, y]) => y))]
    const zoom = Math.min(maxZoom, camera.zoom + 0.7 * Math.log2(Math.min(room[0] / (x2 - x1), room[1] / (y2 - y1))))
    const scale = TILE * 2 ** zoom
    const across = ((x1 + x2) / 2 - target[0]) / scale
    const down = ((y1 + y2) / 2 - target[1]) / Math.cos(angle.pitch * RAD) / scale
    const [sin, cos] = [Math.sin(angle.bearing * RAD), Math.cos(angle.bearing * RAD)]
    const x = mercatorX(camera.center[0]) + 0.7 * (across * cos - down * sin)
    const y = mercatorY(camera.center[1]) + 0.7 * (across * sin + down * cos)
    camera = { ...angle, zoom, center: [x * 360 - 180, Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) / RAD] }
  }
  return camera
}
