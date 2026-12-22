import { useEffect, useRef } from 'react'
import { useApp } from '../app/context'
import { useAgreement, useNow, useTask } from '../app/hooks'
import { EvidenceView, ItemEvidence, MissingEvidence } from '../components/Evidence'
import { Prepare } from '../components/Prepare'
import { AgreementLink, EvidenceExchange } from '../components/Sharing'
import { Button, Cell, ErrorNote, ExternalLink } from '../components/ui'
import { Status, type Agreement as AgreementData } from '../contracts/escrow'
import type { Sent } from '../lib/chain'
import { deployment, explorer } from '../lib/deployment'
import { AppError } from '../lib/errors'
import { formatDateTime, formatDuration } from '../lib/format'
import { formatMoney } from '../lib/money'
import { addHistory, historyOf, type HistoryAction } from '../lib/storage'
import { actionsFor, keyFor, ROLES, splitPrincipal, whoseTurn, type Role } from '../lib/turn'
import { displayedYield } from '../lib/yield'
import { NextStep } from './NextStep'

export function Agreement({ id }: { id: number }) {
  const { t, role, setRole, accounts } = useApp()
  const { agreement, onChainValue, clockOffset, error, refresh } = useAgreement(id)
  const now = useNow(clockOffset)
  const task = useTask()
  const turnBox = useRef<HTMLDivElement>(null)

  const keys = accounts ? ROLES.map((own) => accounts[own]) : []
  const mine = agreement ? ROLES.filter((own) => keyFor(agreement, own, keys)) : []
  const myRoles = mine.join()
  // Whoever opens a link lands on their own copy; after that the tabs are theirs to browse.
  useEffect(() => {
    const [first] = myRoles.split(',') as Role[]
    if (first && !myRoles.split(',').includes(role)) setRole(first)
    // oxlint-disable-next-line react/exhaustive-deps
  }, [myRoles, setRole])

  if (!agreement) {
    const problem = deployment ? error : new AppError('notDeployed')
    return (
      <article className="sheet">
        <h1>{t.agreement.title(id)}</h1>
        {problem ? (
          <ErrorNote error={problem} onRetry={() => void refresh()} />
        ) : (
          <p role="status">{t.agreement.loading}</p>
        )}
        <a href="#/">{t.goHome}</a>
      </article>
    )
  }

  const participates = mine.includes(role)
  // Anyone may apply a missed deadline, so another role's tab still acts with an own key.
  const actingAs = participates ? role : (mine[0] ?? null)
  const signer = (actingAs && keyFor(agreement, actingAs, keys)) ?? accounts?.[role]
  const over = agreement.status === Status.Settled || agreement.status === Status.Cancelled
  const shared = mine.length > 0 && mine.length < ROLES.length

  const perform = (action: HistoryAction, send: () => Promise<Sent<unknown>>) =>
    task.run(async () => {
      try {
        const { hash } = await send()
        addHistory(id, { action, role: actingAs, hash, at: Date.now() })
      } finally {
        // Also after a failure: the usual cause is that the step already changed.
        await refresh()
      }
      // The form just sent is gone, so take the person to what comes next.
      turnBox.current?.focus({ preventScroll: true })
      turnBox.current?.scrollIntoView({ block: 'center' })
    })

  // The answer and decision forms already show each item with its evidence.
  const actions = participates ? actionsFor(agreement, role, now) : []
  const answering = actions.includes('respond') || actions.includes('decide')

  return (
    <>
      {accounts && <RoleTabs mine={mine} />}
      <article className="sheet">
        <header className="sheet-head">
          <h1>{t.agreement.title(id)}</h1>
          <p className="status">{t.agreement.status[agreement.status]}</p>
        </header>
        <ErrorNote error={error} onRetry={() => void refresh()} />

        <Money agreement={agreement} onChainValue={onChainValue} now={now} />
        <div ref={turnBox} tabIndex={-1}>
          <Turn agreement={agreement} now={now} mine={mine} />
        </div>
        {!accounts && !over && (
          <section>
            <h2>{t.guest.title}</h2>
            <p>{t.guest.intro}</p>
            <Prepare />
          </section>
        )}
        {accounts && mine.length === 0 && !over && (
          <p className="warning">
            {t.guest.outsider} <a href="#/">{t.guest.sendAddress}</a>
          </p>
        )}
        {shared && !participates && !over && <p className="hint">{t.guest.viewOnly}</p>}
        {signer && (
          <NextStep
            // A new step or another role starts with a clean form.
            key={`${agreement.status}-${role}`}
            id={id}
            agreement={agreement}
            now={now}
            signer={signer}
            participates={participates}
            actions={actions}
            task={task}
            perform={perform}
          />
        )}

        {shared && agreement.status === Status.Created && <AgreementLink id={id} />}
        {shared && agreement.status !== Status.Cancelled && (
          <EvidenceExchange key={agreement.status} id={id} agreement={agreement} />
        )}
        {!answering && <Items agreement={agreement} />}
        <Inspections agreement={agreement} />
        <Terms agreement={agreement} />
        <History id={id} />
      </article>
    </>
  )
}

function RoleTabs({ mine }: { mine: Role[] }) {
  const { t, role, setRole } = useApp()
  return (
    <div className="copies" role="group" aria-label={t.copyOf}>
      {ROLES.map((option) => (
        <button
          key={option}
          type="button"
          data-role={option}
          aria-pressed={role === option}
          onClick={() => setRole(option)}
        >
          {t.roles[option]}
          {!mine.includes(option) && <small>{t.guest.viewOnlyTab}</small>}
        </button>
      ))}
    </div>
  )
}

function Money({
  agreement,
  onChainValue,
  now,
}: {
  agreement: AgreementData
  onChainValue: bigint
  now: number
}) {
  const { t, lang } = useApp()
  const { status, yield_amount } = agreement
  const { deposit, monthly_rent } = agreement.terms
  const money = (value: bigint) => formatMoney(value, lang)

  if (status === Status.Created || status === Status.Cancelled) {
    return (
      <dl className="grid grid-2">
        <Cell label={t.agreement.principal}>
          <span className="amount">{money(deposit)}</span>
        </Cell>
        <Cell label={t.agreement.rent}>
          <span className="amount">{money(monthly_rent)}</span>
        </Cell>
      </dl>
    )
  }

  const split = splitPrincipal(agreement)
  if (status === Status.Settled) {
    return (
      <>
        <dl className="grid grid-2">
          <Cell label={t.agreement.finalTenant}>
            <span className="amount">{money(agreement.paid_to_tenant)}</span>
            <small>{t.agreement.finalYield(money(yield_amount))}</small>
          </Cell>
          <Cell label={t.agreement.finalLandlord}>
            <span className="amount">{money(agreement.paid_to_landlord)}</span>
          </Cell>
        </dl>
        <Split split={split} total={deposit} />
      </>
    )
  }

  const onChainYield = onChainValue > deposit ? onChainValue - deposit : 0n
  const earned =
    status === Status.Active
      ? displayedYield(deposit, now - Number(agreement.activated_at), onChainYield)
      : yield_amount
  // The proposal pays the yield out; until then it sits with the deposit.
  const yieldInside = status === Status.Active || status === Status.Closing
  return (
    <>
      <dl className="grid grid-2">
        <Cell label={t.agreement.held}>
          <span className="amount">{money(split.held + (yieldInside ? earned : 0n))}</span>
        </Cell>
        <Cell label={t.agreement.yield}>
          <span className="amount amount-yield">{money(earned)}</span>
          <small>{yieldInside ? t.agreement.yieldNote : t.agreement.yieldPaid}</small>
        </Cell>
      </dl>
      <Split split={split} total={deposit} />
    </>
  )
}

/** The deposit as one strip, divided by who has each part. */
function Split({
  split,
  total,
}: {
  split: ReturnType<typeof splitPrincipal>
  total: bigint
}) {
  const { t, lang } = useApp()
  const parts = [
    { key: 'tenant', label: t.agreement.toTenant, value: split.tenant },
    { key: 'held', label: t.agreement.inContract, value: split.held },
    { key: 'landlord', label: t.agreement.toLandlord, value: split.landlord },
  ].filter((part) => part.value > 0n)

  return (
    <figure className="split" aria-label={t.agreement.splitLabel}>
      <div className="split-strip" aria-hidden="true">
        {parts.map((part) => (
          <span
            key={part.key}
            className={`part-${part.key}`}
            style={{ flexGrow: Number((part.value * 1000n) / total) }}
          />
        ))}
      </div>
      <ul>
        {parts.map((part) => (
          <li key={part.key}>
            <span className={`swatch part-${part.key}`} aria-hidden="true" />
            {part.label} <strong>{formatMoney(part.value, lang)}</strong>
          </li>
        ))}
      </ul>
    </figure>
  )
}

function Turn({
  agreement,
  now,
  mine,
}: {
  agreement: AgreementData
  now: number
  mine: Role[]
}) {
  const { t, role, setRole } = useApp()
  const { status, deadline, terms } = agreement

  if (status === Status.Settled || status === Status.Cancelled) {
    return (
      <div className="turn">
        <p>{status === Status.Settled ? t.agreement.settled : t.agreement.cancelled}</p>
        <a className="button button-secondary" href="#/new" onClick={() => setRole('landlord')}>
          {t.agreement.newOne}
        </a>
      </div>
    )
  }

  const turn = whoseTurn(agreement)
  const active = status === Status.Active
  const left = Number(active ? terms.end_date : deadline) - now
  const countdown = active ? t.agreement.leaseEnds : t.agreement.timeLeft
  const over = active ? t.agreement.leaseEnded : t.agreement.expired
  const myTurn = turn === role && mine.includes(role)
  return (
    <div className="turn">
      <div>
        <p className="turn-who">
          {turn === null && t.agreement.nobodyTurn}
          {turn !== null && (myTurn ? t.agreement.yourTurn : t.agreement.turnOf(t.rolesLower[turn]))}
        </p>
        {status !== Status.Created && (
          <p className="clock">
            {left > 0 ? (
              <>
                {countdown} <strong>{formatDuration(left, t.day)}</strong>
              </>
            ) : (
              over
            )}
          </p>
        )}
      </div>
      {turn !== null && turn !== role && mine.includes(turn) && (
        <Button variant="secondary" onClick={() => setRole(turn)}>
          {t.switchTo(t.rolesLower[turn])}
        </Button>
      )}
    </div>
  )
}

function Items({ agreement }: { agreement: AgreementData }) {
  const { t, lang } = useApp()
  if (agreement.items.length === 0) return null
  const decided = agreement.status === Status.Settled
  const answered = decided || agreement.status === Status.Disputed

  return (
    <section>
      <h2>{t.items.title}</h2>
      {agreement.items.map((item, index) => (
        <div className="item" key={index}>
          <h3>{t.categories[item.category]}</h3>
          <dl className="grid grid-3">
            <Cell label={t.items.claimed}>{formatMoney(item.claimed, lang)}</Cell>
            <Cell label={t.items.accepted}>
              {answered ? formatMoney(item.accepted, lang) : '–'}
            </Cell>
            <Cell label={t.items.awarded}>{decided ? formatMoney(item.awarded, lang) : '–'}</Cell>
          </dl>
          <ItemEvidence item={item} answered={answered} />
        </div>
      ))}
      {agreement.rationale && (
        <EvidenceView kind="rationale" hash={agreement.rationale} title={t.items.rationale} />
      )}
    </section>
  )
}

function Inspections({ agreement }: { agreement: AgreementData }) {
  const { t, lang } = useApp()
  const { terms, entry_notes, activated_at } = agreement
  const recordedAt = (seconds: bigint) =>
    t.evidence.recordedAt(formatDateTime(Number(seconds), lang))
  const exits = [
    { kind: 'landlord-exit', record: agreement.landlord_exit },
    { kind: 'tenant-exit', record: agreement.tenant_exit },
  ] as const

  return (
    <section>
      <h2>{t.evidence.title}</h2>
      <div className="evidence-row evidence-row-3">
        <EvidenceView
          kind="entry"
          hash={terms.entry_inspection}
          caption={activated_at > 0n ? recordedAt(activated_at) : undefined}
        />
        {activated_at > 0n &&
          exits.map(({ kind, record }) =>
            record.hash ? (
              <EvidenceView
                key={kind}
                kind={kind}
                hash={record.hash}
                caption={recordedAt(record.recorded_at)}
              />
            ) : (
              <MissingEvidence
                key={kind}
                title={t.evidence.kinds[kind]}
                text={t.evidence.notRecorded}
              />
            ),
          )}
      </div>
      {entry_notes && <EvidenceView kind="entry-notes" hash={entry_notes} />}
      <p className="hint">
        {t.evidence.local} {t.evidence.hashLimit}
      </p>
    </section>
  )
}

function Terms({ agreement }: { agreement: AgreementData }) {
  const { t, lang } = useApp()
  const { terms } = agreement
  const { proposal, response, decision } = terms.windows
  return (
    <section>
      <h2>{t.agreement.terms}</h2>
      <dl className="grid grid-2">
        <Cell label={t.agreement.principal}>{formatMoney(terms.deposit, lang)}</Cell>
        <Cell label={t.agreement.rent}>{formatMoney(terms.monthly_rent, lang)}</Cell>
        <Cell label={t.agreement.endDate}>{formatDateTime(Number(terms.end_date), lang)}</Cell>
        <Cell label={t.agreement.windows}>
          {[proposal, response, decision]
            .map((window) => formatDuration(Number(window), t.day))
            .join(' / ')}
        </Cell>
        {ROLES.map((party) => (
          <Cell key={party} label={t.roles[party]} wide>
            <code className="address">{terms[party]}</code>
          </Cell>
        ))}
      </dl>
    </section>
  )
}

function History({ id }: { id: number }) {
  const { t, lang } = useApp()
  const entries = historyOf(id)
  return (
    <section>
      <h2>{t.history.title}</h2>
      <p className="hint">{entries.length > 0 ? t.history.partial : t.history.empty}</p>
      <ol className="history">
        {entries.map((entry) => (
          <li key={entry.hash}>
            <span>
              <strong>{entry.role ? t.roles[entry.role] : t.history.outsider}</strong> {t.history.actions[entry.action]}
              <small>{formatDateTime(entry.at / 1000, lang)}</small>
            </span>
            <ExternalLink href={explorer.tx(entry.hash)}>{t.history.link}</ExternalLink>
          </li>
        ))}
      </ol>
      {deployment && (
        <ExternalLink href={explorer.contract(deployment.escrow)}>{t.history.contract}</ExternalLink>
      )}
    </section>
  )
}
