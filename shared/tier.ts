import type { Tier } from './protocol'

// goat-hq bands, monthly revenue in USD.
export function tierFromRevenue(usd: number | undefined): Tier {
  if (usd === undefined || usd < 10_000) return 'T1'
  if (usd < 100_000) return 'T2'
  return 'T3'
}
