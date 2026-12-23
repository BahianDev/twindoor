import type { ReactNode } from 'react'
import { formatMoney } from '../lib/money'
import { start } from '../lib/parties'

export interface Split {
  tenant: bigint
  /** Set aside for nobody yet: hatched once a deduction was requested. */
  held: bigint
  landlord: bigint
}

/**
 * The deposit as one bar with two sides: the tenant's always on the left, the
 * landlord's always on the right. Labels and pattern say what colour says. When
 * one person gets all of it there is nothing to compare, so the bar says who.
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
  // Empty parts stay in the strip, so that money visibly moves from one to another.
  const parts = [
    { side: 'tenant', look: 'tenant', label: start(tenant), value: split.tenant },
    { side: 'middle', look: state, label: heldLabel, value: split.held },
    { side: 'landlord', look: 'landlord', label: start(landlord), value: split.landlord },
  ]
  const whole = small ? undefined : parts.find(({ side, value }) => side !== 'middle' && value > 0n && value === total)
  const share = (value: bigint) => (total > 0n ? Number((value * 1000n) / total) : 0)

  return (
    <div className={small ? 'bar bar-small' : 'bar'}>
      <div className={whole ? 'bar-strip bar-whole' : 'bar-strip'} aria-hidden={!whole}>
        {parts.map(({ side, look, label, value }) => (
          <span
            key={side}
            className={`part part-${look}${value > 0n ? '' : ' part-empty'}`}
            style={{ flexGrow: share(value) }}
          >
            {whole?.side === side && (
              <>
                {label} <strong>{formatMoney(value)}</strong>
              </>
            )}
          </span>
        ))}
      </div>
      {!small && !whole && (
        <ul className="bar-labels">
          {parts
            .filter(({ value }) => value > 0n)
            .map(({ side, look, label, value }) => (
              <li key={side} className={`label-${side}`} style={{ flexGrow: share(value) }}>
                <span className={`key part-${look}`} aria-hidden="true" />
                {label} <strong>{formatMoney(value)}</strong>
              </li>
            ))}
        </ul>
      )}
      {extra}
    </div>
  )
}
