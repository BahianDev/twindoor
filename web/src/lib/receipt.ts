import { Status, type Agreement, type Item } from '../contracts/escrow'
import { formatMoney } from './money'
import { start, type Names } from './parties'
import type { Dates, HistoryEntry } from './storage'

/**
 * When the lease ended, if this reading can tell. The ledger keeps only the
 * deadline that started then, and only until the next step.
 */
export function datesSeen({ status, deadline, terms }: Agreement): Dates {
  if (status !== Status.Closing || deadline === 0n) return {}
  return { ended: Number(deadline - terms.windows.proposal) }
}

/** Known only to a browser that pressed the button: the ledger shows the same either way. */
const timedOutIn = (history: HistoryEntry[], status: Status) =>
  history.some(({ action, from }) => action === 'executeTimeout' && from === status)

/** Why a deduction ended with the amount it did, in a settled agreement. */
export function reasonFor(
  item: Item,
  { rationale }: Pick<Agreement, 'rationale'>,
  names: Names,
  history: HistoryEntry[],
): string {
  const { landlord, tenant, resolver } = names
  const open = item.claimed - item.accepted
  if (open === 0n) return `${start(tenant)} accepted it in full.`

  const answered = () => {
    if (item.accepted > 0n) return `${start(tenant)} accepted ${formatMoney(item.accepted)}. `
    return timedOutIn(history, Status.Proposed) ? `${start(tenant)} did not answer in time. ` : ''
  }
  if (rationale) {
    const what = item.accepted > 0n ? 'the rest' : 'it'
    const ruled = item.awarded - item.accepted
    const result =
      ruled > 0n ? `${formatMoney(ruled)} to ${landlord}` : `${formatMoney(open)} back to ${tenant}`
    return `${answered()}${start(resolver)} decided ${what}: ${result}.`
  }
  return `${answered()}${start(resolver)} did not decide in time, so ${formatMoney(open)} went back to ${tenant}.`
}

/** For a settled agreement without deductions. */
export function reasonForNone(names: Names, history: HistoryEntry[]): string {
  const { landlord, tenant } = names
  return timedOutIn(history, Status.Closing)
    ? `${start(landlord)} requested nothing in time, so everything went back to ${tenant}.`
    : `${start(landlord)} requested no deductions.`
}
