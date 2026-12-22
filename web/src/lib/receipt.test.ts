import { describe, expect, it } from 'vitest'
import { Category, Status, type Agreement, type Item } from '../contracts/escrow'
import { UNIT } from './money'
import { datesSeen, reasonFor, reasonForNone } from './receipt'
import type { HistoryEntry } from './storage'

const reais = (amount: number) => BigInt(amount) * UNIT
const names = { landlord: 'Ana', tenant: 'Bruno', resolver: 'Carla' }
const item = (claimed: number, accepted: number, awarded = accepted): Item => ({
  category: Category.Painting,
  claimed: reais(claimed),
  accepted: reais(accepted),
  awarded: reais(awarded),
  evidence: new Uint8Array(32),
  counter_evidence: null,
})
const decided = { rationale: new Uint8Array(32) }
const undecided = { rationale: null }
const timeout = (from: Status): HistoryEntry[] => [
  { action: 'executeTimeout', from, role: 'tenant', hash: 'h', at: 1 },
]
const reason = (...args: Parameters<typeof reasonFor>) => reasonFor(...args).replaceAll('\u00a0', ' ')

describe('why a deduction ended as it did', () => {
  it('accepted in full, whether or not something else was decided', () => {
    expect(reason(item(300, 300), undecided, names, [])).toBe('Bruno accepted it in full.')
    expect(reason(item(300, 300), decided, names, [])).toBe('Bruno accepted it in full.')
  })

  it('decided by the third party, in part or whole', () => {
    expect(reason(item(1200, 200, 500), decided, names, [])).toBe(
      'Bruno accepted R$ 200. Carla decided the rest: R$ 300 to Ana.',
    )
    expect(reason(item(1200, 0, 0), decided, names, [])).toBe('Carla decided it: R$ 1,200 back to Bruno.')
  })

  it('went back because the third party ran out of time', () => {
    expect(reason(item(1200, 200), undecided, names, [])).toBe(
      'Bruno accepted R$ 200. Carla did not decide in time, so R$ 1,000 went back to Bruno.',
    )
  })

  it('says the tenant was silent only where this browser knows it', () => {
    expect(reason(item(1200, 0, 700), decided, names, timeout(Status.Proposed))).toBe(
      'Bruno did not answer in time. Carla decided it: R$ 700 to Ana.',
    )
    expect(reason(item(1200, 0, 700), decided, names, timeout(Status.Disputed))).not.toContain('answer')
  })

  it('without deductions', () => {
    expect(reasonForNone(names, [])).toBe('Ana requested no deductions.')
    expect(reasonForNone(names, timeout(Status.Closing))).toContain('requested nothing in time')
  })
})

it('reads the end of the lease from its deadline, and from nothing else', () => {
  const agreement = (status: Status, deadline: bigint) =>
    ({ status, deadline, terms: { windows: { proposal: 180n } } }) as Agreement
  expect(datesSeen(agreement(Status.Closing, 1_180n))).toEqual({ ended: 1_000 })
  expect(datesSeen(agreement(Status.Proposed, 1_180n))).toEqual({})
  expect(datesSeen(agreement(Status.Settled, 0n))).toEqual({})
})
