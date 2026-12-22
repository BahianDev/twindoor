import { Status, type Agreement } from '../contracts/escrow'
import { FAST_CLOCK } from '../copy'
import { formatDate, formatDateTime } from './format'
import { formatMoney, sum } from './money'
import { start, type Names } from './parties'
import type { HistoryAction } from './storage'
import { splitPrincipal, whoseTurn, type Role } from './turn'

export const claimedIn = ({ items }: Agreement) => sum(items.map((item) => item.claimed))
export const contestedIn = ({ items }: Agreement) =>
  sum(items.map((item) => item.claimed - item.accepted))

/** What one of them can do once the person whose turn it is runs out of time. */
export function timeoutResult(agreement: Agreement, names: Names): { label: string; why: string } | null {
  const { landlord, tenant, resolver } = names
  switch (agreement.status) {
    case Status.Closing:
      return {
        label: `Return ${formatMoney(agreement.terms.deposit)} to ${tenant}`,
        why: `${start(landlord)} requested nothing in time, so the whole deposit and its earnings go back to ${tenant}.`,
      }
    case Status.Proposed:
      return {
        label: `Send to ${resolver}`,
        why: `${start(tenant)} did not answer in time. That does not count as agreeing: ${resolver} now decides ${formatMoney(claimedIn(agreement))}.`,
      }
    case Status.Disputed:
      return {
        label: `Return ${formatMoney(contestedIn(agreement))} to ${tenant}`,
        why: `${start(resolver)} did not decide in time, so the contested amount goes back to ${tenant}.`,
      }
    default:
      return null
  }
}

/** The same rule, told before the time runs out. */
export function ifSilent(agreement: Agreement, names: Names): string {
  const { landlord, tenant, resolver } = names
  switch (agreement.status) {
    case Status.Closing:
      return `If ${landlord} does nothing by then, any of you can return everything to ${tenant}.`
    case Status.Proposed:
      return `If ${tenant} does not answer by then, any of you can send every deduction to ${resolver}.`
    case Status.Disputed:
      return `If ${resolver} does not decide by then, any of you can return the contested amount to ${tenant}.`
    default:
      return ''
  }
}

export interface Outcome {
  title: string
  body: string
}

const withEarnings = (agreement: Agreement) =>
  agreement.yield_amount > 0n
    ? `, including ${formatMoney(agreement.yield_amount)} in earnings (${FAST_CLOCK})`
    : ''

/** What an action did and where the money is now. `me` is whoever did it. */
export function outcomeOf(
  action: HistoryAction,
  before: Agreement,
  after: Agreement,
  names: Names,
  me: Role | null,
): Outcome {
  const { landlord, tenant, resolver } = names
  const deposit = formatMoney(after.terms.deposit)
  const held = formatMoney(splitPrincipal(after).held)
  const settled = after.status === Status.Settled
  const by = formatDateTime(Number(after.deadline))

  switch (action) {
    case 'accept':
      return {
        title: `${deposit} is now held for you both`,
        body: `Neither you nor ${landlord} can move it alone. It stays held until you both end the lease, or until one of you does after ${formatDate(Number(after.terms.end_date))}.`,
      }
    case 'requestEnd': {
      if (after.status === Status.Closing) {
        return {
          title: 'The lease has ended',
          body: `${deposit} is still held. ${me === 'landlord' ? 'You have' : `${start(landlord)} has`} until ${by} to return it or request deductions.`,
        }
      }
      const other = me === 'landlord' ? tenant : landlord
      return {
        title: 'You asked to end the lease',
        body: `${deposit} is still held. The lease ends when ${other} agrees.`,
      }
    }
    case 'recordExit':
      return { title: 'Your move-out photos are saved', body: `No money moved. ${held} is still held.` }
    case 'propose':
      if (settled) {
        return {
          title: 'You returned everything',
          body: `${start(tenant)} received ${formatMoney(after.paid_to_tenant)}${withEarnings(after)}. Nothing is held anymore.`,
        }
      }
      return {
        title: `You requested ${formatMoney(claimedIn(after))}`,
        body: `${start(tenant)} already received ${formatMoney(after.paid_to_tenant)}${withEarnings(after)}. ${held} is held until ${tenant} answers.`,
      }
    case 'respond': {
      const paid = formatMoney(after.paid_to_landlord)
      if (settled) {
        return {
          title: 'You accepted every deduction',
          body: `${start(landlord)} received ${paid}. Nothing is held anymore.`,
        }
      }
      return {
        title: 'Your answer was sent',
        body: `${after.paid_to_landlord > 0n ? `${start(landlord)} received ${paid} now.` : `Nothing was paid to ${landlord}.`} ${held} is held until ${resolver} decides.`,
      }
    }
    case 'decide': {
      const toLandlord = after.paid_to_landlord - before.paid_to_landlord
      const toTenant = after.paid_to_tenant - before.paid_to_tenant
      return {
        title: 'Your decision was paid',
        body: `${start(landlord)} received ${formatMoney(toLandlord)} and ${tenant} received ${formatMoney(toTenant)}. Nothing is held anymore.`,
      }
    }
    case 'executeTimeout':
      if (!settled) {
        return {
          title: `Sent to ${resolver}`,
          body: `Nothing was paid to ${landlord}. ${held} is held until ${resolver} decides.`,
        }
      }
      return {
        title: `Returned to ${tenant}`,
        body: `${start(tenant)} received ${formatMoney(after.paid_to_tenant - before.paid_to_tenant)}${before.status === Status.Closing ? withEarnings(after) : ''}. Nothing is held anymore.`,
      }
    case 'cancel':
      return { title: 'The agreement was cancelled', body: 'No deposit had been paid, so no money moved.' }
    case 'create':
    case 'keepAlive':
      return { title: 'Saved', body: 'No money moved.' }
  }
}

/** One line for a list: the step, and who it waits for. */
export function stageOf(agreement: Agreement): string {
  switch (agreement.status) {
    case Status.Created:
      return 'Waiting for the deposit'
    case Status.Active:
      return whoseTurn(agreement) ? 'Ending the lease' : 'Living there'
    case Status.Closing:
      return 'Moving out'
    case Status.Proposed:
      return 'Deductions requested'
    case Status.Disputed:
      return 'Amount contested'
    case Status.Settled:
      return 'Settled'
    case Status.Cancelled:
      return 'Cancelled'
  }
}
