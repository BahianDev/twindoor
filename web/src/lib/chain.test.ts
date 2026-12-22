import { Keypair } from '@stellar/stellar-sdk'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Status, type Terms } from '../contracts/escrow'
import { chain } from './chain'
import closing from './fixtures/closing-agreement.json'
import race from './fixtures/end-date-race.json'
import failed from './fixtures/failed-simulations.json'
import renewal from './fixtures/keep-alive.json'

/*
 * The answers below were recorded from the testnet and go through the generated
 * clients, because the SDK reshapes errors in ways that made-up objects hide.
 */
vi.mock('./deployment', async (original) => ({
  ...(await original<typeof import('./deployment')>()),
  deployment: (await import('./fixtures/failed-simulations.json')).default.deployment,
}))

type Reply = { method: string; result: unknown }

/** Answers each RPC method with its recorded results, in order. */
function replay(replies: Reply[]): { sent: () => number; left: () => number } {
  const queue = [...replies]
  let sent = 0
  vi.stubGlobal('fetch', async (_url: unknown, init: RequestInit) => {
    const { id, method } = JSON.parse(String(init.body)) as { id: unknown; method: string }
    if (method === 'sendTransaction') sent++
    const next = queue.findIndex((reply) => reply.method === method)
    if (next < 0) throw new Error(`no recorded answer for ${method}`)
    const [{ result }] = queue.splice(next, 1) as [Reply]
    return new Response(JSON.stringify({ jsonrpc: '2.0', id, result }), {
      headers: { 'content-type': 'application/json' },
    })
  })
  return { sent: () => sent, left: () => queue.length }
}

const simulation = (result: unknown): Reply => ({ method: 'simulateTransaction', result })
const account = race.responses.find(({ method }) => method === 'getLedgerEntries') as Reply
const signer = Keypair.random()
const party = () => Keypair.random().publicKey()
const terms: Terms = {
  landlord: signer.publicKey(),
  tenant: party(),
  resolver: party(),
  monthly_rent: 10n,
  deposit: 31n,
  end_date: 2_000_000_000n,
  windows: { proposal: 180n, response: 180n, decision: 180n },
  entry_inspection: new Uint8Array(32).fill(1),
}

beforeEach(() => vi.unstubAllGlobals())
afterEach(() => vi.unstubAllGlobals())

describe('contract errors', () => {
  const { responses } = failed

  it('are recognised when reading', async () => {
    replay([simulation(responses.missingAgreement)])
    await expect(chain.get(999_999)).rejects.toMatchObject({ code: 'NotFound' })
    replay([simulation(responses.missingValue)])
    await expect(chain.currentValue(999_999)).rejects.toMatchObject({ code: 'NotFound' })
  })

  it('are recognised when acting, before anything is sent', async () => {
    const network = replay([account, simulation(responses.aboveCap)])
    await expect(chain.create(signer, terms)).rejects.toMatchObject({ code: 'DepositAboveCap' })
    expect(network.sent()).toBe(0)
  })

  it('from the token are not read as escrow errors', async () => {
    // Token #2 is a low balance; escrow #2 is WrongStatus.
    replay([account, simulation(responses.tokenBalance)])
    await expect(chain.create(signer, terms)).rejects.toMatchObject({ code: 'lowBalance' })
  })

  it('from the vault are not read as escrow errors', async () => {
    // Vault #3 is PositionNotFound; escrow #3 is RolesNotDistinct.
    replay([simulation(responses.vaultPosition)])
    await expect(chain.currentValue(1)).rejects.toMatchObject({ code: 'unknown' })
  })
})

describe('an action that the end date overtakes', () => {
  const recorded = race.responses as Reply[]
  const firstRead = recorded[0]!
  const failedRun = recorded.slice(1, 5)

  it('is simulated again and sent once more', async () => {
    const network = replay(recorded)
    const { value } = await chain.requestEnd(signer, 15)
    expect(value).toBe(Status.Closing)
    expect(network.sent()).toBe(2)
    expect(network.left()).toBe(0)
  })

  it('is not sent again when the step changed meanwhile', async () => {
    const network = replay([firstRead, ...failedRun, simulation(closing)])
    await expect(chain.requestEnd(signer, 15)).rejects.toMatchObject({ code: 'WrongStatus' })
    expect(network.sent()).toBe(1)
  })

  it('stops after the second failure', async () => {
    const network = replay([firstRead, ...failedRun, firstRead, ...failedRun])
    await expect(chain.requestEnd(signer, 15)).rejects.toMatchObject({ code: 'notExecuted' })
    expect(network.sent()).toBe(2)
  })
})

it('sends a renewal, although it writes no data', async () => {
  const network = replay(renewal.responses)
  await chain.keepAlive(signer, 6)
  expect(network.sent()).toBe(1)
})
