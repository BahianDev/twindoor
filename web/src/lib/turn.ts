import type { Keypair } from '@stellar/stellar-sdk'
import { Status, type Agreement } from '../contracts/escrow'

export type Role = 'landlord' | 'tenant' | 'resolver'
export const ROLES: Role[] = ['landlord', 'tenant', 'resolver']

export type Action =
  | 'accept'
  | 'cancel'
  | 'requestEnd'
  | 'recordExit'
  | 'propose'
  | 'respond'
  | 'decide'

/** Who the agreement is waiting for. `null` when nobody has to act. */
export function whoseTurn(agreement: Agreement): Role | null {
  switch (agreement.status) {
    case Status.Created:
    case Status.Proposed:
      return 'tenant'
    case Status.Closing:
      return 'landlord'
    case Status.Disputed:
      return 'resolver'
    case Status.Active:
      if (agreement.landlord_wants_end) return 'tenant'
      if (agreement.tenant_wants_end) return 'landlord'
      return null
    default:
      return null
  }
}

/** What this role may do right now, mirroring the contract's own rules. */
export function actionsFor(agreement: Agreement, role: Role, now: number): Action[] {
  const { status } = agreement
  const alone = canEndAlone(agreement, now)
  if (role === 'resolver') return status === Status.Disputed ? ['decide'] : []

  if (role === 'landlord') {
    if (status === Status.Created) return ['cancel']
    if (status === Status.Active) return agreement.landlord_wants_end && !alone ? [] : ['requestEnd']
    if (status === Status.Closing) {
      return agreement.landlord_exit.hash ? ['propose'] : ['recordExit', 'propose']
    }
    return []
  }

  if (status === Status.Created) return ['accept']
  if (status === Status.Active) return agreement.tenant_wants_end && !alone ? [] : ['requestEnd']
  const canRecord = status === Status.Closing || status === Status.Proposed
  const actions: Action[] = canRecord && !agreement.tenant_exit.hash ? ['recordExit'] : []
  return status === Status.Proposed ? [...actions, 'respond'] : actions
}

/** After the end date either side ends the lease alone, even if one had asked before. */
export function canEndAlone(agreement: Agreement, now: number): boolean {
  return agreement.status === Status.Active && now >= Number(agreement.terms.end_date)
}

export function isExpired(agreement: Agreement, now: number): boolean {
  return agreement.deadline > 0n && now >= Number(agreement.deadline)
}

/** Storage lasts about 30 days, so only leases beyond that ever need renewing. */
const STORAGE_LIFETIME = 30 * 86_400

export function isLongLease({ status, terms }: Agreement, now: number): boolean {
  return status === Status.Active && Number(terms.end_date) - now > STORAGE_LIFETIME
}

/** Where each part of the principal is. The three parts always add up to it. */
export function splitPrincipal(agreement: Agreement): {
  tenant: bigint
  landlord: bigint
  held: bigint
} {
  const { terms, paid_to_landlord: landlord, paid_to_tenant: paid, yield_amount } = agreement
  if (agreement.status < Status.Active || agreement.status === Status.Cancelled) {
    return { tenant: 0n, landlord: 0n, held: 0n }
  }
  const tenant = paid > yield_amount ? paid - yield_amount : 0n
  return { tenant, landlord, held: terms.deposit - tenant - landlord }
}

/**
 * The key in this browser that acts for a role, if there is one. Compared by
 * address, because someone may have been invited with any of their accounts.
 */
export function keyFor(agreement: Agreement, role: Role, keys: Keypair[]): Keypair | null {
  return keys.find((key) => key.publicKey() === agreement.terms[role]) ?? null
}
