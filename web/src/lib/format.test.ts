import { describe, expect, it } from 'vitest'
import { formatDate, formatPercent, formatSigned, formatVotes } from './format'

describe('format', () => {
  it('separates thousands', () => {
    expect(formatVotes(1234567)).toBe('1,234,567')
  })
  it('gives percentages one decimal', () => {
    expect(formatPercent(0.683)).toBe('68.3%')
    expect(formatPercent(1)).toBe('100.0%')
  })
  it('gives a percentage of nothing as zero', () => {
    expect(formatPercent(0 / 0)).toBe('0.0%')
  })
  it('signs differences with a true minus', () => {
    expect(formatSigned(0.1309)).toBe('+13.1%')
    expect(formatSigned(-0.02)).toBe('−2.0%')
    expect(formatSigned(0)).toBe('0.0%')
    expect(formatSigned(-0.0001)).toBe('0.0%')
  })
  it('reads dates as local calendar days', () => {
    expect(formatDate('2024-11-05')).toBe('November 5, 2024')
  })
})
