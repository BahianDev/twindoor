import { useEffect, useId, useState, type ReactNode } from 'react'
import { useApp } from '../app/context'
import { useAgreement, useDates, useNow, useTask } from '../app/hooks'
import { DepositBar } from '../components/DepositBar'
import { StageLine } from '../components/StageLine'
import { ErrorNote, StepHeading } from '../components/ui'
import { Status, type Agreement } from '../contracts/escrow'
import { FAST_CLOCK, ROLE_NAMES } from '../copy'
import type { Sent } from '../lib/chain'
import { deployment } from '../lib/deployment'
import { AppError } from '../lib/errors'
import { formatDate } from '../lib/format'
import { formatMoney } from '../lib/money'
import { outcomeOf, type Outcome } from '../lib/outcome'
import { initialOf, namesIn, titleOf, type Names } from '../lib/parties'
import {
  actingIn,
  addHistory,
  labelsOf,
  rememberAgreement,
  setActingIn,
  type Dates,
  type HistoryAction,
  type Labels,
} from '../lib/storage'
import { actionsFor, isExpired, keyFor, ROLES, splitPrincipal, whoseTurn, type Role } from '../lib/turn'
import { displayedYield } from '../lib/yield'
import { Answer } from './cards/Answer'
import { Deposit, LateNote, Living, MoveOutPhotos, Published, TimedOut, Waiting } from './cards/Basic'
import { Receipt } from './cards/Closed'
import { Decide } from './cards/Decide'
import { MoveOut } from './cards/MoveOut'
import type { CardProps } from './cards/shared'
import { ActivityFold, PhotosFold, TermsFold, VerificationFold } from './Folds'

/** Changes whenever somebody's action moves the agreement on. */
const stepOf = (agreement: Agreement) => `${agreement.status}-${whoseTurn(agreement)}`

const isOver = ({ status }: Agreement) => status === Status.Settled || status === Status.Cancelled

export function AgreementPage({ id }: { id: number }) {
  const { accounts } = useApp()
  const { agreement, onChainValue, clockOffset, error, refresh } = useAgreement(id)
  const now = useNow(clockOffset)
  const dates = useDates(id, agreement)
  const task = useTask()
  const [labels, setLabels] = useState(() => labelsOf(id))
  const [chosen, setChosen] = useState(() => actingIn(id))
  /** What the last action here did, and the step it led to. */
  const [outcome, setOutcome] = useState<(Outcome & { step: string }) | null>(null)

  const keys = accounts ? ROLES.map((role) => accounts[role]) : []
  const mine = agreement ? ROLES.filter((role) => keyFor(agreement, role, keys)) : []
  const joined = mine.length > 0
  useEffect(() => {
    if (joined) rememberAgreement(id)
  }, [joined, id])

  if (!agreement) {
    const problem = deployment ? error : new AppError('notDeployed')
    return (
      <div className="page page-form">
        <h1>{problem?.code === 'NotFound' ? 'Agreement not found' : titleOf(id, labels)}</h1>
        {problem ? (
          <ErrorNote
            error={problem}
            onRetry={problem.code === 'NotFound' ? undefined : () => void refresh()}
          />
        ) : (
          <p className="loading" role="status">
            Loading the agreement…
          </p>
        )}
        <a className="text-link" href="#/">
          Go to the home page
        </a>
      </div>
    )
  }

  const names = namesIn(labels)
  const me = chosen && mine.includes(chosen) ? chosen : (mine[0] ?? null)
  const signer = me && keyFor(agreement, me, keys)

  const perform = (action: HistoryAction, send: () => Promise<Sent<unknown>>) =>
    task.run(async () => {
      setOutcome(null)
      try {
        const { hash } = await send()
        addHistory(id, { action, from: agreement.status, role: me, hash, at: Date.now() })
      } catch (cause) {
        // The usual cause is that the step already changed, so show where it stands.
        await refresh()
        throw cause
      }
      const after = (await refresh()) ?? (await refresh())
      if (after) {
        setOutcome({ ...outcomeOf(action, agreement, after, names, me), step: stepOf(after) })
      }
    })

  const switchTo = (role: Role) => {
    setActingIn(id, role)
    setChosen(role)
    setOutcome(null)
    window.scrollTo(0, 0)
  }

  const card = me && signer && {
    id,
    agreement,
    now,
    me,
    mine,
    signer,
    labels,
    names,
    task,
    perform,
    switchTo,
    onLabels: () => setLabels(labelsOf(id)),
    onStep: () => setOutcome(null),
  }

  const over = isOver(agreement)
  const turn = whoseTurn(agreement)
  // On a phone the summary steps back, so that the task comes into the first screen.
  const hasTask = me !== null && turn === me
  const folds = (
    <div className="folds">
      {card && actionsFor(agreement, card.me, now).includes('recordExit') && (
        <MoveOutPhotos key={card.me} {...card} />
      )}
      <PhotosFold
        id={id}
        agreement={agreement}
        names={names}
        onLabels={() => setLabels(labelsOf(id))}
      />
      <ActivityFold id={id} names={names} prepared={labels.prepared} />
      <TermsFold agreement={agreement} names={names} />
      <VerificationFold
        id={id}
        agreement={agreement}
        names={names}
        now={now}
        me={me ?? undefined}
        signer={signer ?? undefined}
      />
    </div>
  )
  return (
    <article className={hasTask ? 'page agreement agreement-task' : 'page agreement'}>
      <header className="agreement-head">
        <h1>
          {titleOf(id, labels)} {labels.sample && <span className="tag">Sample</span>}
        </h1>
        <Acting me={me} mine={mine} labels={labels} onSwitch={switchTo} />
      </header>
      <StageLine agreement={agreement} />
      {!over && (
        <Money agreement={agreement} onChainValue={onChainValue} now={now} names={names} />
      )}
      <ErrorNote error={error} onRetry={() => void refresh()} />

      <div className="agreement-body">
        <div>
          <section className="card" aria-label={over ? 'Receipt' : 'What to do now'}>
            {/* Out of date as soon as someone else has moved the agreement on. */}
            {outcome?.step === stepOf(agreement) && (
              <div className="done" role="status">
                <StepHeading>{outcome.title}</StepHeading>
                <p>{outcome.body}</p>
              </div>
            )}
            {over && (
              <Receipt
                id={id}
                agreement={agreement}
                labels={labels}
                names={names}
                dates={dates}
                me={me}
                allHere={mine.length === ROLES.length}
              />
            )}
            {!over && !card && <Outsider />}
            {/* A new step or another person starts with a fresh card; drafts are kept. */}
            {!over && card && (
              <NextStep key={`${agreement.status}-${me}-${turn}`} {...card} />
            )}
          </section>
          {!over && folds}
        </div>
        {/* The receipt already names the people and the dates. */}
        {over ? folds : <Facts agreement={agreement} labels={labels} dates={dates} me={me} />}
      </div>
    </article>
  )
}

function NextStep(props: CardProps): ReactNode {
  const { agreement, now, me, names } = props
  const turn = whoseTurn(agreement)
  const late = isExpired(agreement, now)
  if (late && turn !== me) return <TimedOut {...props} />

  const own = () => {
    switch (agreement.status) {
      case Status.Created:
        if (me === 'landlord') return <Published {...props} />
        return me === 'tenant' ? <Deposit {...props} /> : <Waiting {...props} />
      case Status.Active:
        return actionsFor(agreement, me, now).includes('requestEnd') ? (
          <Living {...props} />
        ) : (
          <Waiting {...props} />
        )
      case Status.Closing:
        return me === 'landlord' ? <MoveOut {...props} /> : <Waiting {...props} />
      case Status.Proposed:
        return me === 'tenant' ? <Answer {...props} /> : <Waiting {...props} />
      default:
        return me === 'resolver' ? <Decide {...props} /> : <Waiting {...props} />
    }
  }
  return (
    <>
      {late && <LateNote agreement={agreement} names={names} />}
      {own()}
    </>
  )
}

function Outsider() {
  return (
    <>
      <h2>You are only viewing this agreement</h2>
      <p>
        If you are part of it, open this link in the browser where you accepted the invitation. That
        is where your place in it is kept.
      </p>
      <a className="text-link" href="#/join">
        I have not joined yet
      </a>
    </>
  )
}

/** Who the page speaks to. A choice only where one browser holds several accounts. */
function Acting({
  me,
  mine,
  labels,
  onSwitch,
}: {
  me: Role | null
  mine: Role[]
  labels: Labels
  onSwitch: (role: Role) => void
}) {
  const id = useId()
  if (!me) return null
  const label = (role: Role) => {
    const name = labels.names[role]
    return name ? `${name}, ${ROLE_NAMES[role].toLowerCase()}` : ROLE_NAMES[role]
  }
  if (mine.length === 1) {
    return (
      <p className="acting">
        You are {labels.names[me] ? label(me) : `the ${ROLE_NAMES[me].toLowerCase()}`}
      </p>
    )
  }
  return (
    <div className="acting">
      <label htmlFor={id}>You are</label>
      <select id={id} className={`as-${me}`} value={me} onChange={(event) => onSwitch(event.target.value as Role)}>
        {mine.map((role) => (
          <option key={role} value={role}>
            {label(role)}
          </option>
        ))}
      </select>
    </div>
  )
}

function Money({
  agreement,
  onChainValue,
  now,
  names,
}: {
  agreement: Agreement
  onChainValue: bigint
  now: number
  names: Names
}) {
  const { status, yield_amount, terms, activated_at } = agreement
  const { deposit } = terms
  const { landlord, tenant, resolver } = names
  if (status === Status.Created) {
    return (
      <section className="money money-unpaid" aria-label="The deposit">
        <p className="amount">
          <strong>{formatMoney(deposit)}</strong> to be paid by {tenant}
        </p>
        <DepositBar
          small
          split={{ tenant: 0n, held: deposit, landlord: 0n }}
          tenant={tenant}
          landlord={landlord}
          state="unpaid"
        />
      </section>
    )
  }

  const split = splitPrincipal(agreement)
  const open = status === Status.Proposed || status === Status.Disputed
  const onChainYield = onChainValue > deposit ? onChainValue - deposit : 0n
  const earned =
    status === Status.Active
      ? displayedYield(deposit, now - Number(activated_at), onChainYield)
      : yield_amount
  const heldFor = () => {
    if (status === Status.Proposed) return `held until ${tenant} answers`
    return status === Status.Disputed ? `held until ${resolver} decides` : `held for ${landlord} and ${tenant}`
  }
  return (
    <section className="money" aria-label="The deposit">
      <p className="amount">
        <strong>{formatMoney(split.held)}</strong> {heldFor()}
      </p>
      <DepositBar
        small
        split={split}
        tenant={tenant}
        landlord={landlord}
        state={open ? 'open' : 'held'}
        extra={
          <p className="earnings">
            {/* Below one percent it would be a speck, not a comparison. */}
            {earned * 100n >= deposit && (
              <span
                className="earnings-strip"
                style={{ width: `${Number((earned * 1000n) / deposit) / 10}%` }}
                aria-hidden="true"
              />
            )}
            {open ? (
              <>
                Already paid: {formatMoney(split.tenant)} to {tenant}
                {split.landlord > 0n && `, ${formatMoney(split.landlord)} to ${landlord}`}, and{' '}
                {formatMoney(earned)} earnings ({FAST_CLOCK})
              </>
            ) : (
              `+ ${formatMoney(earned)} earnings for ${tenant} (${FAST_CLOCK})`
            )}
          </p>
        }
      />
    </section>
  )
}

function Facts({
  agreement,
  labels,
  dates,
  me,
}: {
  agreement: Agreement
  labels: Labels
  dates: Dates
  me: Role | null
}) {
  const running = agreement.status <= Status.Active
  const date = running ? Number(agreement.terms.end_date) : dates.ended
  return (
    <aside className="facts" aria-label="People and dates">
      <ul className="people">
        {ROLES.map((role) => {
          const name = labels.names[role]
          return (
            <li key={role} className={`person-${role}`}>
              <span className="initial" aria-hidden="true">
                {initialOf(name ?? ROLE_NAMES[role])}
              </span>
              <span>
                {name ?? ROLE_NAMES[role]}
                {role === me && ' (you)'}
                {name && <small>{ROLE_NAMES[role]}</small>}
              </span>
            </li>
          )
        })}
      </ul>
      {date !== undefined && (
        <p>
          <small>{running ? 'Last day of the lease' : 'Lease ended'}</small>
          {formatDate(date)}
        </p>
      )}
    </aside>
  )
}
