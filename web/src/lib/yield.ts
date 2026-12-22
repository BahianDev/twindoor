const RATE_PERCENT = 6n
const DAYS_PER_YEAR = 365n

/** How far ahead of the last on-chain reading the screen may run, in seconds. */
const MAX_LEAD = 15n

/** Same rule as the simulated vault: 6% a year, one second per day, up to a year. */
export function simulatedYield(principal: bigint, elapsedSeconds: number): bigint {
  const days = BigInt(Math.max(0, Math.floor(elapsedSeconds)))
  const counted = days > DAYS_PER_YEAR ? DAYS_PER_YEAR : days
  return (principal * RATE_PERCENT * counted) / (100n * DAYS_PER_YEAR)
}

/**
 * Smooths the counter between readings. The contract is the authority: if its
 * value stops growing (empty reserve), the screen stops right after it.
 */
export function displayedYield(principal: bigint, elapsedSeconds: number, onChain: bigint): bigint {
  const estimate = simulatedYield(principal, elapsedSeconds)
  const ceiling = onChain + simulatedYield(principal, Number(MAX_LEAD))
  if (estimate < onChain) return onChain
  return estimate > ceiling ? ceiling : estimate
}
