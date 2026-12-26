import { describe, expect, it } from 'vitest'
import type { OutlineUnit } from '@/map/outlines'
import { reach } from './reach'

const county = (id: string, w: number): OutlineUnit => ({ id, name: id, center: [w, 30], bbox: [w, 30, w + 1, 31], rings: [] })
const counties = [county('48001', -100), county('48003', -99), county('48005', -98), county('48007', -97), county('48009', -96)]

describe('reach', () => {
  it('is the box around the places that voted in a local contest', () => {
    expect(reach(['48003', '48005'], counties)).toEqual([-99, 30, -97, 31])
  })
  it('finds the counties of precincts', () => {
    expect(reach(['vtd2024pg:48003-0101', 'vtd2024pg:48003-0102'], counties)).toEqual([-99, 30, -98, 31])
  })
  it('is nothing for a contest across most of the state', () => {
    expect(reach(counties.slice(0, 4).map((c) => c.id), counties)).toBeNull()
  })
  it('is nothing before the counties load', () => { expect(reach(['48001'], [])).toBeNull() })
})
