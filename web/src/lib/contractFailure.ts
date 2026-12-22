import { StrKey, type xdr } from '@stellar/stellar-sdk'
import { Error as EscrowErrors } from '../contracts/escrow'
import { AppError, isContractError } from './errors'
import type { Deployment } from './deployment'

/** `InsufficientBalance` in contracts/test-token. */
const TOKEN_LOW_BALANCE = 2

/**
 * A failure inside the vault or the token reaches the top with its own number,
 * so `Error(Contract, #2)` alone may be any of three contracts. The first error
 * event is written by the contract that raised it, which settles the question.
 */
export function contractFailure(
  events: xdr.DiagnosticEvent[],
  contracts: Pick<Deployment, 'escrow' | 'token'>,
): AppError | null {
  for (const { event } of events) {
    const [name, detail] = event.body.value.topics
    if (name?.type !== 'scvSymbol' || String(name.value) !== 'error') continue
    if (detail?.type !== 'scvError') continue
    // Not a contract's own error: a host failure, such as a missing footprint entry.
    if (detail.value.type !== 'sceContract') return null

    const code = detail.value.contractCode
    const origin = event.contractId && StrKey.encodeContract(event.contractId.value)
    if (origin === contracts.escrow) {
      const known = (EscrowErrors as Record<number, { message: string }>)[code]?.message ?? ''
      return new AppError(isContractError(known) ? known : 'unknown', `escrow #${code}`)
    }
    if (origin === contracts.token && code === TOKEN_LOW_BALANCE) return new AppError('lowBalance')
    return new AppError('unknown', `${origin} #${code}`)
  }
  return null
}
