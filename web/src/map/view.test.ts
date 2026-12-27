import { describe, expect, it } from 'vitest'
import { eyeOf, groundUnder } from './view'

// A camera at (3, 4, 10) looking straight down, columns first as WebGL stores it: w is the distance below it.
const DOWN = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, -1, -3, -4, 0, 10]

describe('view', () => {
  it('finds the camera from its matrix', () => {
    expect(eyeOf(DOWN)).toEqual([3, 4, 10])
  })
  it('finds the spot at a given height behind a point on screen', () => {
    expect(groundUnder(DOWN, 0.5, 0, 0)).toEqual([8, 4])
    expect(groundUnder(DOWN, 0.5, 0, 8)).toEqual([4, 4])
  })
})
