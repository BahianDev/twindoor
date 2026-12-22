import type { ReactNode } from 'react'
import { useEvidence } from '../../app/hooks'
import { DepositBar } from '../../components/DepositBar'
import { EvidenceBody } from '../../components/Evidence'
import { Wordmark } from '../../components/Logo'
import { SendAgreement } from '../../components/Share'
import { Button, ExternalLink, StepHeading } from '../../components/ui'
import { Status, type Agreement } from '../../contracts/escrow'
import { CATEGORIES, FAST_CLOCK, ROLE_NAMES } from '../../copy'
import { deployment, explorer } from '../../lib/deployment'
import { checkCode, formatDateTime } from '../../lib/format'
import { formatMoney, sum } from '../../lib/money'
import { start, type Names } from '../../lib/parties'
import { reasonFor, reasonForNone } from '../../lib/receipt'
import { historyOf, type Dates, type Labels } from '../../lib/storage'
import { ROLES, splitPrincipal, type Role } from '../../lib/turn'
import { Totals } from './shared'

function Reasons({ hash, resolver }: { hash: Uint8Array; resolver: string }) {
  const { evidence } = useEvidence(hash)
  return (
    <section>
      <h3>Why {resolver} decided this</h3>
      {evidence === null ? (
        <p className="hint">
          Ask {resolver} for the photo file, then add it under “Photos and notes”.
        </p>
      ) : (
        <EvidenceBody evidence={evidence} />
      )}
    </section>
  )
}

/** The file gets a name that still says something in a folder of downloads. */
function print(id: number) {
  const title = document.title
  document.title = `Twindoor receipt, agreement ${id}`
  window.addEventListener('afterprint', () => (document.title = title), { once: true })
  window.print()
}

function Deductions({ agreement, names, id }: { agreement: Agreement; names: Names; id: number }) {
  const { items } = agreement
  const history = historyOf(id)
  if (items.length === 0) return <p>{reasonForNone(names, history)}</p>
  const amounts = (values: bigint[]) =>
    values.map((value, index) => <td key={index}>{formatMoney(value)}</td>)
  return (
    <table className="deductions">
      <thead>
        <tr>
          <th scope="col">Deduction</th>
          <th scope="col">Requested</th>
          <th scope="col">Accepted</th>
          <th scope="col">Final</th>
        </tr>
      </thead>
      {items.map((item, index) => (
        <tbody key={index}>
          <tr>
            <th scope="row">{CATEGORIES[item.category]}</th>
            {amounts([item.claimed, item.accepted, item.awarded])}
          </tr>
          <tr className="reason">
            <td colSpan={4}>{reasonFor(item, agreement, names, history)}</td>
          </tr>
        </tbody>
      ))}
      {items.length > 1 && (
        <tfoot>
          <tr>
            <th scope="row">Total</th>
            {amounts([
              sum(items.map(({ claimed }) => claimed)),
              sum(items.map(({ accepted }) => accepted)),
              sum(items.map(({ awarded }) => awarded)),
            ])}
          </tr>
        </tfoot>
      )}
    </table>
  )
}

/** The end of an agreement: who received what, when and why. Also what gets printed. */
export function Receipt({
  id,
  agreement,
  labels,
  names,
  dates,
  me,
  allHere,
}: {
  id: number
  agreement: Agreement
  labels: Labels
  names: Names
  dates: Dates
  me: Role | null
  allHere: boolean
}) {
  const { landlord, tenant, resolver } = names
  if (agreement.status === Status.Cancelled) {
    return (
      <>
        <StepHeading>This agreement was cancelled</StepHeading>
        <p>It was cancelled before the deposit was paid. No money moved.</p>
        <a className="button button-primary" href="#/new">
          Start a lease
        </a>
      </>
    )
  }

  const { terms, yield_amount, paid_to_tenant, paid_to_landlord, activated_at, rationale } = agreement
  const split = splitPrincipal(agreement)
  const at = (seconds: number | undefined) => seconds && formatDateTime(seconds)
  const facts: [string, ReactNode][] = [
    ['Home', labels.property],
    ['Agreement', id],
    ['Deposit', formatMoney(terms.deposit)],
    ...ROLES.map((role): [string, ReactNode] => [
      ROLE_NAMES[role],
      labels.names[role] ?? `Account ending in ${checkCode(terms[role])}`,
    ]),
    ['Deposit paid', at(Number(activated_at))],
    ['Lease ended', at(dates.ended)],
    ['Settled', at(dates.settled)],
  ]
  const last = historyOf(id).at(-1)

  return (
    <div className="receipt">
      <p className="print-only receipt-brand">
        <Wordmark />
      </p>
      <header>
        <div>
          <StepHeading>Receipt</StepHeading>
          <p className="hint">
            Test money, with no real value.
          </p>
        </div>
        <Button onClick={() => print(id)}>Save or print</Button>
      </header>
      <dl className="receipt-facts">
        {facts.map(
          ([label, value]) =>
            value && (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ),
        )}
      </dl>

      <section>
        <h3>Where the {formatMoney(terms.deposit)} deposit went</h3>
        <DepositBar split={split} tenant={tenant} landlord={landlord} />
      </section>

      <section>
        <h3>Deductions</h3>
        <Deductions agreement={agreement} names={names} id={id} />
      </section>
      {rationale && <Reasons hash={rationale} resolver={resolver} />}

      <section className="receipt-totals">
        <div>
          <h3>To {tenant}</h3>
          <Totals
            rows={[
              ['Deposit returned', formatMoney(split.tenant)],
              [
                <>
                  Earnings <small>{start(FAST_CLOCK)}</small>
                </>,
                formatMoney(yield_amount),
              ],
              ['Total received', formatMoney(paid_to_tenant)],
            ]}
          />
        </div>
        <div>
          <h3>To {landlord}</h3>
          <Totals
            rows={[
              ['Deductions', formatMoney(split.landlord)],
              ['Total received', formatMoney(paid_to_landlord)],
            ]}
          />
        </div>
      </section>

      {deployment && (
        <p className="hint receipt-record">
          Nothing is held anymore. The amounts are on the public record of the Stellar test network,
          as agreement {id} in{' '}
          <ExternalLink href={explorer.contract(deployment.escrow)}>this program</ExternalLink>
          {last && (
            <>
              . The last step taken in this browser is{' '}
              <ExternalLink href={explorer.tx(last.hash)}>this transaction</ExternalLink>
            </>
          )}
          .
        </p>
      )}
      {rationale && me === 'resolver' && !allHere && (
        <SendAgreement
          variant="secondary"
          id={id}
          agreement={agreement}
          labels={labels}
          to={`${landlord} and ${tenant}`}
        />
      )}
      {labels.sample && (
        <a className="button button-secondary receipt-next" href="#/new">
          Start a lease of your own
        </a>
      )}
    </div>
  )
}
