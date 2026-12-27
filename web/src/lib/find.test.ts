import { expect, it } from 'vitest'
import type { OutlineUnit } from '@/map/outlines'
import { findable } from './find'

const square = (id: string, name: string, w: number): OutlineUnit => ({
  id, name, center: [w + 0.5, 0.5], bbox: [w, 0, w + 1, 1], rings: [[w, 0, w + 1, 0, w + 1, 1, w, 1, w, 0]],
})

it('finds counties by name and cities by the county they are in', () => {
  const found = findable([square('48201', 'Harris', 0), square('48003', 'Andrews', 1)], [
    { name: 'Houston', lon: 0.5, lat: 0.5 }, { name: 'Atlantis', lon: 50, lat: 50 },
  ])
  expect(found).toEqual([
    { key: '48003', title: 'Andrews County', county: '48003' },
    { key: '48201', title: 'Harris County', county: '48201' },
    { key: 'Houston', title: 'Houston, Harris County', county: '48201' },
  ])
})
