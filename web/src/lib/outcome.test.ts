import { describe, expect, it } from 'vitest'
import { Category, Status, type Agreement, type Item } from '../contracts/escrow'
import { UNIT } from './money'
import { ifSilent, outcomeOf, stageOf, timeoutResult } from './outcome'
import { namesIn } from './parties'

const reais = (amount: number) => BigInt(amount) * UNIT
const names = namesIn({ property: '', names: { landlord: 'Ana', tenant: 'Bruno', resolver: 'Carla' } })
const item = (claimed: number, accepted: number, awarded = 0): Item => ({
  category: Category.Painting,
  claimed: reais(claimed),
  accepted: reais(accepted),
  awarded: reais(awarded),
  evidence: new Uint8Array(32),
  counter_evidence: null,
})

function agreement(change: Partial<Agreement>): Agreement {
  return {
    terms: {
      landlord: 'L',
      tenant: 'T',
      resolver: 'R',
      monthly_rent: reais(1500),
      deposit: reais(4500),
      end_date: 2_000n,
      windows: { proposal: 180n, response: 180n, decision: 180n },
      entry_inspection: new Uint8Array(32),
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
/** Amounts use a space that does not break; the tests read better without it. */
const plain = (text: string) => text.replaceAll('\u00a0', ' ')

const closing = agreement({ status: Status.Closing, yield_amount: reais(7) })
const proposed = agreement({
  status: Status.Proposed,
  yield_amount: reais(7),
  paid_to_tenant: reais(3007),
  items: [item(1200, 0), item(300, 0)],
})
const disputed = agreement({
  ...proposed,
  status: Status.Disputed,
  paid_to_landlord: reais(500),
  items: [item(1200, 200), item(300, 300)],
})

describe('a missed deadline', () => {
  it('is one button that names its result', () => {
    expect(plain(timeoutResult(closing, names)!.label)).toBe('Return R$ 4,500 to Bruno')
    expect(plain(timeoutResult(proposed, names)!.label)).toBe('Send to Carla')
    expect(plain(timeoutResult(disputed, names)!.label)).toBe('Return R$ 1,000 to Bruno')
    expect(timeoutResult(agreement({}), names)).toBeNull()
  })

  it('never presents silence as agreement', () => {
    expect(timeoutResult(proposed, names)!.why).toContain('does not count as agreeing')
    expect(ifSilent(proposed, names)).toContain('send every deduction to Carla')
  })
})

describe('what was done, and where the money is now', () => {
  it('after returning everything', () => {
    const after = agreement({ status: Status.Settled, yield_amount: reais(7), paid_to_tenant: reais(4507) })
    expect(plain(outcomeOf('propose', closing, after, names, 'landlord').body)).toBe(
      'Bruno received R$ 4,507, including R$ 7 in earnings (simulated, 1 second counts as 1 day). Nothing is held anymore.',
    )
  })

  it('after requesting deductions', () => {
    const { title, body } = outcomeOf('propose', closing, proposed, names, 'landlord')
    expect(plain(title)).toBe('You requested R$ 1,500')
    expect(plain(body)).toContain('Bruno already received R$ 3,007')
    expect(plain(body)).toContain('R$ 1,500 is held until Bruno answers')
  })

  it('after answering: what is paid and what still waits add up', () => {
    expect(plain(outcomeOf('respond', proposed, disputed, names, 'tenant').body)).toBe(
      'Ana received R$ 500 now. R$ 1,000 is held until Carla decides.',
    )
  })

  it('after a decision: only what this decision moved', () => {
    const after = agreement({
      ...disputed,
      status: Status.Settled,
      paid_to_landlord: reais(800),
      paid_to_tenant: reais(3707),
    })
    expect(plain(outcomeOf('decide', disputed, after, names, 'resolver').body)).toBe(
      'Ana received R$ 300 and Bruno received R$ 700. Nothing is held anymore.',
    )
    expect(plain(outcomeOf('executeTimeout', disputed, { ...after, paid_to_tenant: reais(4007) }, names, 'tenant').body)).toBe(
      'Bruno received R$ 1,000. Nothing is held anymore.',
    )
  })

  it('tells one request to end from both', () => {
    expect(outcomeOf('requestEnd', agreement({}), agreement({ tenant_wants_end: true }), names, 'tenant').body).toContain(
      'when Ana agrees',
    )
    expect(outcomeOf('requestEnd', agreement({}), closing, names, 'landlord').title).toBe('The lease has ended')
  })
})

it('falls back to roles when nobody gave names', () => {
  const unnamed = namesIn({ property: '', names: { tenant: '' } })
  expect(plain(timeoutResult(closing, unnamed)!.label)).toBe('Return R$ 4,500 to the tenant')
})

it('describes every step in a list', () => {
  for (const status of [0, 1, 2, 3, 4, 5, 6] as Status[]) {
    expect(stageOf(agreement({ status }))).toBeTruthy()
  }
})
