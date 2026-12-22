import { expect, it } from 'vitest'
import { UNIT } from './money'
import { displayedYield, simulatedYield } from './yield'

const deposit = 4500n * UNIT

it('earns 6% over 365 simulated days and then stops', () => {
  expect(simulatedYield(deposit, 0)).toBe(0n)
  expect(simulatedYield(deposit, 365)).toBe(270n * UNIT)
  expect(simulatedYield(deposit, 9_999)).toBe(270n * UNIT)
})

it('never shows less than the contract, nor runs away from it', () => {
  const onChain = simulatedYield(deposit, 30)
  expect(displayedYield(deposit, 28, onChain)).toBe(onChain)
  expect(displayedYield(deposit, 33, onChain)).toBe(simulatedYield(deposit, 33))
  // An empty vault reserve freezes the on-chain value.
  expect(displayedYield(deposit, 300, onChain)).toBe(onChain + simulatedYield(deposit, 15))
})
