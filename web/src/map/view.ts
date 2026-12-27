/** Reading the camera out of its matrix (columns first, as WebGL stores it). */
type Matrix = ArrayLike<number>
type Row = readonly [number, number, number, number]

const row = (m: Matrix, i: number): Row => [m[i] ?? 0, m[i + 4] ?? 0, m[i + 8] ?? 0, m[i + 12] ?? 0]
const minus = (a: Row, b: Row, k: number): Row => [a[0] - k * b[0], a[1] - k * b[1], a[2] - k * b[2], a[3] - k * b[3]]

/** Where a point on screen (each axis from -1 to 1) meets the level plane at height z. */
export function groundUnder(m: Matrix, sx: number, sy: number, z: number): [number, number] {
  const w = row(m, 3)
  const [a, b] = [minus(row(m, 0), w, sx), minus(row(m, 1), w, sy)]
  const [p, q] = [-(a[2] * z + a[3]), -(b[2] * z + b[3])]
  const det = a[0] * b[1] - a[1] * b[0]
  return [(p * b[1] - a[1] * q) / det, (a[0] * q - p * b[0]) / det]
}

/** The camera itself: the one point with no place on screen, where x, y and w are all zero. */
export function eyeOf(m: Matrix): [number, number, number] {
  const [a, b, c] = [row(m, 0), row(m, 1), row(m, 3)]
  const det = (i: number, j: number, k: number): number =>
    (a[i] ?? 0) * ((b[j] ?? 0) * (c[k] ?? 0) - (b[k] ?? 0) * (c[j] ?? 0))
    - (a[j] ?? 0) * ((b[i] ?? 0) * (c[k] ?? 0) - (b[k] ?? 0) * (c[i] ?? 0))
    + (a[k] ?? 0) * ((b[i] ?? 0) * (c[j] ?? 0) - (b[j] ?? 0) * (c[i] ?? 0))
  const all = det(0, 1, 2)
  return [-det(3, 1, 2) / all, -det(0, 3, 2) / all, -det(0, 1, 3) / all]
}
