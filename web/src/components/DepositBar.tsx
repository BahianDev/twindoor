import type { ReactNode } from 'react'
import { formatMoney } from '../lib/money'
import { initialOf, start } from '../lib/parties'

export interface Split {
  tenant: bigint
  /** Set aside for nobody yet: hatched once a deduction was requested. */
  held: bigint
  landlord: bigint
}

/**
 * The deposit as one bar with two sides: the tenant's always on the left, the
 * landlord's always on the right. Labels and pattern say what colour says.
 */
export function DepositBar({
  split,
  tenant,
  landlord,
  state = 'held',
  heldLabel = 'Held for both',
  small = false,
  extra,
}: {
  split: Split
  tenant: string
  landlord: string
  state?: 'unpaid' | 'held' | 'open'
  heldLabel?: string
  small?: boolean
  extra?: ReactNode
}) {
  const total = split.tenant + split.held + split.landlord
  const parts = [
    { key: 'tenant', label: start(tenant), mark: initialOf(tenant), value: split.tenant },
    { key: state, label: heldLabel, mark: '', value: split.held },
    { key: 'landlord', label: start(landlord), mark: initialOf(landlord), value: split.landlord },
  ].filter(({ value }) => value > 0n)
  const share = (value: bigint) => (total > 0n ? Number((value * 1000n) / total) : 0)

  return (
    <div className={small ? 'bar bar-small' : 'bar'}>
      <div className="bar-strip" aria-hidden="true">
        {parts.map(({ key, mark, value }) => (
          <span key={key} className={`part part-${key}`} style={{ flexGrow: share(value) }}>
            {!small && <b>{mark}</b>}
          </span>
        ))}
      </div>
      {!small && (
        <ul className="bar-labels">
          {parts.map(({ key, label, value }) => (
            <li key={key} className={`label-${key}`} style={{ flexGrow: share(value) }}>
              {label} <strong>{formatMoney(value)}</strong>
            </li>
          ))}
        </ul>
      )}
      {extra}
    </div>
  )
}
