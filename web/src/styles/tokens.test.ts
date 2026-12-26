import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { contrast, partyInk } from '@/lib/colors'
import type { PartyCode, Theme } from '@/lib/types'

// Axe cannot judge text over gradients, so the pairs are checked here.
const css = readFileSync('src/styles/tokens.css', 'utf8')
const tokens = (theme: Theme): Record<string, string> => {
  const block = css.split(`[data-theme='${theme}'] {`)[1]?.split('\n}')[0] ?? ''
  return Object.fromEntries<string>([...block.matchAll(/--([\w-]+): ([^;]+);/g)].map(([, name, value]) => [name ?? '', value ?? ''] as const))
}
const stops = (gradient: string | undefined): string[] => gradient?.match(/#[0-9a-f]{6}/g) ?? []

describe.each(['dusk', 'day'] as const)('contrast at %s', (theme) => {
  const t = tokens(theme)
  it.each([
    ['ink', 'panel'], ['ink', 'panel-raised'], ['ink-soft', 'panel'], ['ink-soft', 'panel-raised'],
    ['link', 'panel'], ['link', 'panel-raised'], ['alarm', 'panel'], ['go-ink', 'go'],
  ])('%s on %s reads as text', (ink, ground) => {
    expect(contrast(t[ink] ?? '', t[ground] ?? '')).toBeGreaterThanOrEqual(4.5)
  })
  it('timeline text reads along the whole strip', () => {
    const colors = stops(t['strip-bg'])
    expect(colors).toHaveLength(3)
    for (const color of colors) expect(contrast(t['go-ink'] ?? '', color)).toBeGreaterThanOrEqual(4.5)
  })
  it('navigation reads over the sky behind it', () => {
    for (const color of stops(t['header-bg'])) expect(contrast(t['sky-ink'] ?? '', color)).toBeGreaterThanOrEqual(4.5)
  })
  it.each(['DEM', 'REP', 'LIB', 'GRN', 'IND', 'WRI', 'OTH'] satisfies PartyCode[])('%s lines and bars stand out from the panel', (party) => {
    expect(contrast(partyInk(party, theme), t.panel ?? '')).toBeGreaterThanOrEqual(3)
  })
})
