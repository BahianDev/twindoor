import { Keypair, rpc, xdr } from '@stellar/stellar-sdk'
import { basicNodeSigner, type AssembledTransaction, type Result } from '@stellar/stellar-sdk/contract'
import {
  Client as EscrowClient,
  type Agreement,
  type Answer,
  type Claim,
  type Terms,
} from '../contracts/escrow'
import { Client as TokenClient } from '../contracts/test_token/client'
import { Client as VaultClient } from '../contracts/vault/client'
import { contractFailure } from './contractFailure'
import { deployment, NETWORK_PASSPHRASE, RPC_URL } from './deployment'
import { AppError, toAppError } from './errors'

export const server = new rpc.Server(RPC_URL)

/** Well above the minimum, so a busy testnet does not leave people waiting. */
const MAX_FEE = '1000000'

const CONFIRM_INTERVAL_MS = 700
const CONFIRM_ATTEMPTS = 60

export interface Sent<T> {
  hash: string
  value: T
}

function options(contractId: string, signer?: Keypair) {
  return {
    contractId,
    rpcUrl: RPC_URL,
    server,
    networkPassphrase: NETWORK_PASSPHRASE,
    ...(signer && {
      publicKey: signer.publicKey(),
      ...basicNodeSigner(signer, NETWORK_PASSPHRASE),
    }),
  }
}

function contracts() {
  if (!deployment) throw new AppError('notDeployed')
  return deployment
}

const escrow = (signer?: Keypair) => new EscrowClient(options(contracts().escrow, signer))
const token = (signer?: Keypair) => new TokenClient(options(contracts().token, signer))
const vault = () => new VaultClient(options(contracts().vault))

/**
 * The value a simulation returned. The generated clients label contract errors
 * with their doc comments, so failures are read here, from the events, first.
 */
function simulated<T>(tx: AssembledTransaction<T>): T {
  const { simulation } = tx
  if (simulation && rpc.Api.isSimulationError(simulation)) {
    throw (
      contractFailure(simulation.events, contracts()) ??
      toAppError(new Error(simulation.error))
    )
  }
  return tx.result
}

async function read<T>(build: () => Promise<AssembledTransaction<T>>): Promise<T> {
  try {
    return simulated(await build())
  } catch (cause) {
    throw toAppError(cause)
  }
}

const readResult = async <T>(build: () => Promise<AssembledTransaction<Result<T>>>): Promise<T> =>
  (await read(build)).unwrap()

/**
 * Sends and waits at a steady pace. The SDK's own `signAndSend` backs off, which
 * with five-second ledgers often adds three idle seconds to every action.
 * Returns `null` when the network included the transaction but it failed.
 */
async function submit<T>(tx: AssembledTransaction<T>): Promise<Sent<T> | null> {
  // Renewing storage writes no data, so the SDK would take it for a mere reading.
  await tx.sign({ force: true })
  if (!tx.signed) throw new AppError('unknown')
  const { hash, status } = await server.sendTransaction(tx.signed)
  if (status !== 'PENDING') throw new AppError('network', status)

  const outcome = await server.pollTransaction(hash, {
    attempts: CONFIRM_ATTEMPTS,
    sleepStrategy: () => CONFIRM_INTERVAL_MS,
  })
  if (outcome.status === rpc.Api.GetTransactionStatus.NOT_FOUND) throw new AppError('stillPending')
  if (outcome.status !== rpc.Api.GetTransactionStatus.SUCCESS || !outcome.returnValue) return null
  return { hash, value: tx.options.parseResultXdr(outcome.returnValue) }
}

/**
 * Simulates, so a rule the contract would refuse never costs a transaction, then
 * sends. Time passes in between: a lease can reach its end date and need the
 * vault, which the simulation did not foresee. That failure changes nothing, so
 * the action is simulated afresh and sent once more, if the step is still the same.
 */
async function send<T>(
  build: () => Promise<AssembledTransaction<T>>,
  id?: number,
): Promise<Sent<T>> {
  const step = async () => (id === undefined ? null : (await chain.get(id)).status)
  const attempt = async () => {
    const tx = await build()
    simulated(tx)
    return submit(tx)
  }
  try {
    const before = await step()
    const first = await attempt()
    if (first) return first
    if ((await step()) !== before) throw new AppError('WrongStatus')
    const second = await attempt()
    if (second) return second
    throw new AppError('notExecuted')
  } catch (cause) {
    throw toAppError(cause)
  }
}

async function call<T>(
  build: () => Promise<AssembledTransaction<Result<T>>>,
  id?: number,
): Promise<Sent<T>> {
  const { hash, value } = await send(build, id)
  return { hash, value: value.unwrap() }
}

const withFee = { fee: MAX_FEE }

export const chain = {
  get: (id: number): Promise<Agreement> => readResult(() => escrow().get({ id })),
  currentValue: (id: number) => readResult(() => escrow().current_value({ id })),
  minWindow: () => read(() => escrow().min_window()),
  balance: (address: string) => read(() => token().balance({ id: address })),
  vaultReserve: () => read(() => vault().reserve()),

  /** Seconds since the epoch according to the ledger, which is what deadlines use. */
  ledgerTime: async (): Promise<number> => {
    try {
      return Number((await server.getLatestLedger()).closeTime)
    } catch (cause) {
      throw toAppError(cause)
    }
  },

  /**
   * When the agreement last changed, in seconds. Read from the ledger that holds
   * the change, so it fails once the network has dropped that ledger, after about
   * a week.
   */
  changedAt: async (id: number): Promise<number> => {
    const key = xdr.ScVal.scvVec([xdr.ScVal.scvSymbol('Agreement'), xdr.ScVal.scvU32(id)])
    const entry = await server.getContractData(contracts().escrow, key, rpc.Durability.Persistent)
    const sequence = entry.lastModifiedLedgerSeq
    if (sequence === undefined) throw new AppError('unknown')
    const { ledgers } = await server.getLedgers({ startLedger: sequence, pagination: { limit: 1 } })
    if (ledgers[0]?.sequence !== sequence) throw new AppError('unknown')
    return Number(ledgers[0].ledgerCloseTime)
  },

  mint: async (signer: Keypair, to: string, amount: bigint): Promise<string> =>
    (await send(() => token(signer).mint({ to, amount }, withFee))).hash,

  create: (signer: Keypair, terms: Terms) =>
    call(() => escrow(signer).create({ terms }, withFee)),
  cancel: (signer: Keypair, id: number) => call(() => escrow(signer).cancel({ id }, withFee), id),
  accept: (signer: Keypair, id: number, inspection: Uint8Array, notes: Uint8Array | null) =>
    call(() => escrow(signer).accept({ id, entry_inspection: inspection, notes }, withFee), id),
  requestEnd: (signer: Keypair, id: number) =>
    call(() => escrow(signer).request_end({ id, caller: signer.publicKey() }, withFee), id),
  recordExit: (signer: Keypair, id: number, hash: Uint8Array) =>
    call(() =>
      escrow(signer).record_exit_inspection({ id, caller: signer.publicKey(), hash }, withFee),
      id,
    ),
  propose: (signer: Keypair, id: number, claims: Claim[]) =>
    call(() => escrow(signer).propose({ id, claims }, withFee), id),
  respond: (signer: Keypair, id: number, answers: Answer[]) =>
    call(() => escrow(signer).respond({ id, answers }, withFee), id),
  decide: (signer: Keypair, id: number, awarded: bigint[], rationale: Uint8Array) =>
    call(() => escrow(signer).decide({ id, awarded, rationale }, withFee), id),
  executeTimeout: (signer: Keypair, id: number) =>
    call(() => escrow(signer).execute_timeout({ id }, withFee), id),
  keepAlive: (signer: Keypair, id: number) =>
    call(() => escrow(signer).keep_alive({ id }, withFee), id),
}
