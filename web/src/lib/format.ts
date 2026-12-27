const votes = new Intl.NumberFormat('en-US')
const percent = new Intl.NumberFormat('en-US', {
  style: 'percent',
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
})
const date = new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeZone: 'UTC' })

export const formatVotes = (count: number): string => votes.format(count)

export const formatPercent = (share: number): string =>
  percent.format(Number.isFinite(share) ? share : 0)

/** A difference between two shares, in percentage points. */
export const formatPoints = (share: number): string => `${(Math.abs(share) * 100).toFixed(1)} points`

/** A difference or signed score, with a plus or a true minus. */
export function formatSigned(share: number): string {
  const text = formatPercent(Math.abs(share))
  if (text === '0.0%') return text
  return (share > 0 ? '+' : '−') + text
}

export const formatDate = (iso: string): string => date.format(new Date(`${iso}T00:00:00Z`))
