import type { Keypair } from '@stellar/stellar-sdk'
import type { ReactNode } from 'react'
import type { useTask } from '../../app/hooks'
import type { Agreement } from '../../contracts/escrow'
import type { Sent } from '../../lib/chain'
import { formatDateTime, formatDuration } from '../../lib/format'
import type { Names } from '../../lib/parties'
import type { HistoryAction, Labels } from '../../lib/storage'
import type { Role } from '../../lib/turn'

export interface CardProps {
  id: number
  agreement: Agreement
  /** Seconds, on the ledger's clock. */
  now: number
  me: Role
  /** The roles this browser holds the account of. */
  mine: Role[]
  signer: Keypair
  labels: Labels
  names: Names
  task: ReturnType<typeof useTask>
  perform: (action: HistoryAction, send: () => Promise<Sent<unknown>>) => Promise<void>
  switchTo: (role: Role) => void
  /** After a photo file brought in the names of the home and the people. */
  onLabels: () => void
  /** After moving on inside a card, which leaves the last confirmation behind. */
  onStep: () => void
}

/** The time left to reply. Once it has ended, the notice for that says so. */
export function Countdown({ agreement, now }: { agreement: Agreement; now: number }) {
  const deadline = Number(agreement.deadline)
  const left = deadline - now
  if (left <= 0) return null
  return (
    <p className="countdown">
      <strong>{formatDuration(left)} left</strong>, until {formatDateTime(deadline)}
    </p>
  )
}

/** Amounts that must add up, one under the other. */
export function Totals({ rows }: { rows: [label: ReactNode, amount: string][] }) {
  return (
    <dl className="totals">
      {rows.map(([label, amount], index) => (
        <div key={index}>
          <dt>{label}</dt>
          <dd>{amount}</dd>
        </div>
      ))}
    </dl>
  )
}
