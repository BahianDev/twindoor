import { describe, expect, it } from 'vitest'
import { Category, Status, type Agreement } from '../contracts/escrow'
import { UNIT } from './money'
import { Keypair } from '@stellar/stellar-sdk'
import { actionsFor, isExpired, isLongLease, keyFor, splitPrincipal, whoseTurn } from './turn'

const NOW = 1_000
const hash = new Uint8Array(32).fill(1)

function agreement(change: Partial<Agreement> = {}): Agreement {
  return {
    terms: {
      landlord: 'L',
      tenant: 'T',
      resolver: 'R',
      monthly_rent: 1500n * UNIT,
      deposit: 4500n * UNIT,
      end_date: 2_000n,
      windows: { proposal: 180n, response: 180n, decision: 180n },
      entry_inspection: hash,
    },
    status: Status.Active,
    activated_at: 900n,
    entry_notes: null,
    landlord_wants_end: false,
    tenant_wants_end: false,
    deadline: 0n,
    yield_amount: 0n,
    items: [],
    landlord_exit: { hash: null, recorded_at: 0n },
    tenant_exit: { hash: null, recorded_at: 0n },
    rationale: null,
    paid_to_tenant: 0n,
    paid_to_landlord: 0n,
    ...change,
  }
}

describe('whose turn it is', () => {
  it.each([
    [Status.Created, 'tenant'],
    [Status.Active, null],
    [Status.Closing, 'landlord'],
    [Status.Proposed, 'tenant'],
    [Status.Disputed, 'resolver'],
    [Status.Settled, null],
    [Status.Cancelled, null],
  ])('status %i waits for %s', (status, role) =>
    expect(whoseTurn(agreement({ status }))).toBe(role),
  )

  it('passes to the other side once one asks to end', () => {
    expect(whoseTurn(agreement({ landlord_wants_end: true }))).toBe('tenant')
    expect(whoseTurn(agreement({ tenant_wants_end: true }))).toBe('landlord')
  })
})

describe('what each role may do', () => {
  it('asks to end only once, unless the end date has passed', () => {
    const asked = agreement({ landlord_wants_end: true })
    expect(actionsFor(asked, 'landlord', NOW)).toEqual([])
    expect(actionsFor(asked, 'landlord', 2_000)).toEqual(['requestEnd'])
  })

  it('lets the landlord record the exit only before proposing', () => {
    const closing = agreement({ status: Status.Closing })
    expect(actionsFor(closing, 'landlord', NOW)).toEqual(['recordExit', 'propose'])
    const recorded = { ...closing, landlord_exit: { hash, recorded_at: 950n } }
    expect(actionsFor(recorded, 'landlord', NOW)).toEqual(['propose'])
    expect(actionsFor(agreement({ status: Status.Proposed }), 'landlord', NOW)).toEqual([])
  })

  it('lets the tenant record the exit until answering, also if it arrives undefined', () => {
    const proposed = agreement({ status: Status.Proposed })
    expect(actionsFor(proposed, 'tenant', NOW)).toEqual(['recordExit', 'respond'])
    const missing = { hash: undefined, recorded_at: 0n } as unknown as Agreement['tenant_exit']
    expect(actionsFor({ ...proposed, tenant_exit: missing }, 'tenant', NOW)).toContain('recordExit')
    expect(actionsFor(agreement({ status: Status.Disputed }), 'tenant', NOW)).toEqual([])
  })

  it('gives the third party a say only in a dispute', () => {
    expect(actionsFor(agreement({ status: Status.Disputed }), 'resolver', NOW)).toEqual(['decide'])
    expect(actionsFor(agreement({ status: Status.Proposed }), 'resolver', NOW)).toEqual([])
  })
})

it('expires at the exact deadline, and never without one', () => {
  const closing = agreement({ status: Status.Closing, deadline: 1_180n })
  expect(isExpired(closing, 1_179)).toBe(false)
  expect(isExpired(closing, 1_180)).toBe(true)
  expect(isExpired(agreement(), 9_999)).toBe(false)
})

it('splits the principal into parts that add up, leaving the yield out', () => {
  const disputed = agreement({
    status: Status.Disputed,
    yield_amount: 40n * UNIT,
    paid_to_tenant: 3040n * UNIT,
    paid_to_landlord: 500n * UNIT,
    items: [
      {
        category: Category.Painting,
        claimed: 1200n * UNIT,
        accepted: 200n * UNIT,
        awarded: 200n * UNIT,
        evidence: hash,
        counter_evidence: null,
      },
    ],
  })
  expect(splitPrincipal(disputed)).toEqual({
    tenant: 3000n * UNIT,
    landlord: 500n * UNIT,
    held: 1000n * UNIT,
  })
})

it('finds the key that acts for a role, whichever account was invited', () => {
  const [mine, other] = [Keypair.random(), Keypair.random()]
  const { terms } = agreement()
  const invited = agreement({ terms: { ...terms, tenant: mine.publicKey() } })
  expect(keyFor(invited, 'tenant', [other, mine])).toBe(mine)
  expect(keyFor(invited, 'landlord', [other, mine])).toBeNull()
  expect(keyFor(invited, 'tenant', [])).toBeNull()
})

it('offers renewal only while a lease outlasts the storage', () => {
  const { terms } = agreement()
  const long = agreement({ terms: { ...terms, end_date: BigInt(NOW + 31 * 86_400) } })
  expect(isLongLease(long, NOW)).toBe(true)
  expect(isLongLease(long, NOW + 2 * 86_400)).toBe(false)
  expect(isLongLease({ ...long, status: Status.Closing }, NOW)).toBe(false)
})
