import { useState } from 'react'
import { draftKey, NO_EVIDENCE, register } from '../../app/forms'
import { useDraft, useEvidence } from '../../app/hooks'
import { Compare, EvidencePicker, MissingPhotos } from '../../components/Evidence'
import { SendAgreement } from '../../components/Share'
import { Button, ErrorNote, StepHeading, Submit } from '../../components/ui'
import { Status, type Agreement } from '../../contracts/escrow'
import { NEEDS } from '../../copy'
import { topUp } from '../../lib/accounts'
import { chain } from '../../lib/chain'
import { isEmpty, tooBig } from '../../lib/evidence'
import { formatDate, formatDateTime } from '../../lib/format'
import { formatMoney } from '../../lib/money'
import { claimedIn, contestedIn, ifSilent, timeoutResult } from '../../lib/outcome'
import { start, type Names } from '../../lib/parties'
import { canEndAlone, whoseTurn, type Role } from '../../lib/turn'
import { Countdown, type CardProps } from './shared'

/** The contract still takes a deposit after the end date, which nobody would want to pay. */
const isOutdated = ({ status, terms }: Agreement, now: number) =>
  status === Status.Created && now >= Number(terms.end_date)

export function Deposit({ id, agreement, now, signer, names, task, perform, onLabels }: CardProps) {
  const { deposit, entry_inspection, end_date } = agreement.terms
  const { evidence, intact } = useEvidence(entry_inspection)
  const [notes, update, discard] = useDraft(draftKey(id, 'notes'), NO_EVIDENCE)
  const { landlord, resolver } = names

  if (isOutdated(agreement, now)) {
    return (
      <>
        <StepHeading>This lease ended before the deposit was paid</StepHeading>
        <p>
          Its last day was {formatDate(Number(end_date))}, so the deposit can no longer be paid here. No
          money has moved. Ask {landlord} to publish a new agreement with a later date.
        </p>
      </>
    )
  }

  const blocked = () => {
    if (evidence === null) return `Add the move-in photos first. You agree to them by paying.`
    if (intact === false) return `The photos on this device were changed. Ask ${landlord} for the photo file.`
    if (notes && tooBig(notes)) return NEEDS.tooBig
    return evidence && intact && notes ? null : 'Checking the photos…'
  }

  const record = evidence && evidence.files.length === 0 ? 'notes' : 'photos'
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        if (blocked() || !notes) return
        void perform('accept', async () => {
          await topUp(signer, deposit)
          const hash = isEmpty(notes) ? null : await register('entry-notes', notes)
          const sent = await chain.accept(signer, id, entry_inspection, hash)
          discard()
          return sent
        })
      }}
    >
      <StepHeading>Check the {record}, then pay</StepHeading>
      <MissingPhotos id={id} agreement={agreement} from={landlord} onLabels={onLabels} />
      {evidence && <Compare shots={[{ title: 'Move-in', hash: entry_inspection }]} />}
      {notes && evidence && (
        <details className="inline-fold">
          <summary>Is something already damaged?</summary>
          <EvidencePicker
            label={`Your notes on the move-in ${record}`}
            hint="They are recorded together with your payment."
            noteLabel="What should be noted?"
            draft={notes}
            onChange={update}
          />
        </details>
      )}
      <p>
        By paying you agree to these {record} and to {resolver} deciding any amount you and {landlord}{' '}
        disagree on.
      </p>
      <p className="hint">
        Brazilian law requires cash deposits to be kept in a savings account. This is not one.{' '}
        <a href="#/legal">Read the notice</a>
      </p>
      <Submit
        label={`Pay ${formatMoney(deposit)} deposit`}
        busy={task.busy}
        error={task.error}
        blocked={blocked()}
      />
    </form>
  )
}

/** For the landlord, until the tenant pays. */
export function Published(props: CardProps) {
  const { id, agreement, now, mine, labels, names, signer, task, perform, switchTo } = props
  const cancel = (
    <Submit label="Cancel this agreement" busy={task.busy} error={task.error} />
  )
  const onCancel = (event: { preventDefault: () => void }) => {
    event.preventDefault()
    void perform('cancel', () => chain.cancel(signer, id))
  }
  if (isOutdated(agreement, now)) {
    return (
      <form onSubmit={onCancel}>
        <StepHeading>The last day of this lease has passed</StepHeading>
        <p>
          {start(names.tenant)} can no longer pay the deposit, and no money has moved. Cancel this
          agreement, then start a new one with a later date.
        </p>
        {cancel}
      </form>
    )
  }
  return (
    <>
      <StepHeading>
        {mine.includes('tenant') ? 'Published' : `Published. Now send it to ${names.tenant}`}
      </StepHeading>
      {mine.includes('tenant') ? (
        <>
          <p>{start(names.tenant)} now checks the photos and pays the deposit.</p>
          <Button onClick={() => switchTo('tenant')}>Continue as {names.tenant}</Button>
        </>
      ) : (
        <>
          <p>
            {start(names.tenant)} needs the link and the photos to check the terms and pay the deposit.
            The photos go straight from you to them.
          </p>
          <SendAgreement id={id} agreement={agreement} labels={labels} to={names.tenant} />
        </>
      )}
      <details className="inline-fold">
        <summary>Something is wrong with the terms?</summary>
        <form onSubmit={onCancel}>
          <p>You can cancel until the deposit is paid, and start again. No money has moved.</p>
          <Button type="submit" variant="secondary" disabled={task.busy}>
            {task.busy ? 'Sending…' : 'Cancel this agreement'}
          </Button>
          <ErrorNote error={task.error} />
        </form>
      </details>
    </>
  )
}

const other = (me: Role): Role => (me === 'landlord' ? 'tenant' : 'landlord')

/** While the lease runs, for the two people who can end it. */
export function Living({ id, agreement, now, me, signer, labels, names, task, perform }: CardProps) {
  const they = names[other(me)]
  const theyAsked = me === 'landlord' ? agreement.tenant_wants_end : agreement.landlord_wants_end
  const alone = canEndAlone(agreement, now)
  const last = formatDate(Number(agreement.terms.end_date))
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        void perform('requestEnd', () => chain.requestEnd(signer, id))
      }}
    >
      <StepHeading>
        {alone && 'The lease has reached its last day'}
        {!alone && (theyAsked ? `${start(they)} asked to end the lease` : 'The lease is running')}
      </StepHeading>
      <p>
        {alone && `Either of you can now end it. `}
        {!alone && !theyAsked && `Nothing to do until move-out. To end it before ${last}, you both need to ask. `}
        {!alone && theyAsked && `If you agree, the lease ends now. `}
        {(alone || theyAsked) &&
          `The deposit stays held while ${me === 'landlord' ? 'you decide' : `${names.landlord} decides`} whether to request deductions.`}
      </p>
      {labels.sample && !theyAsked && (
        <p className="hint">In this sample you can skip ahead to move-out now.</p>
      )}
      <Submit
        label={alone || theyAsked ? 'End the lease' : 'Ask to end the lease'}
        busy={task.busy}
        error={task.error}
      />
    </form>
  )
}

function waitingFor(agreement: Agreement, names: Names): string {
  const { landlord, tenant, resolver } = names
  switch (agreement.status) {
    case Status.Created:
      return `${start(tenant)} checks the move-in photos and pays the deposit.`
    case Status.Active:
      return `The lease ends when they agree, or when either of you ends it after ${formatDate(Number(agreement.terms.end_date))}.`
    case Status.Closing:
      return `${start(landlord)} returns the deposit or requests deductions.`
    case Status.Proposed:
      return `${start(tenant)} answers the requested deductions, ${formatMoney(claimedIn(agreement))} in total.`
    case Status.Disputed:
      return `${start(resolver)} decides the contested ${formatMoney(contestedIn(agreement))}.`
    default:
      return ''
  }
}

/** Nothing to do here: who has to act, by when, and what happens otherwise. */
export function Waiting({ id, agreement, now, me, mine, labels, names, switchTo }: CardProps) {
  const turn = whoseTurn(agreement)
  if (!turn) {
    return (
      <>
        <StepHeading>The lease is running</StepHeading>
        <p>
          You have nothing to do. You are asked to decide only if {names.landlord} and {names.tenant}{' '}
          disagree on an amount.
        </p>
      </>
    )
  }
  const { status } = agreement
  // Only these two steps rest on photos the next person may not have yet.
  const sendPhotos = status === Status.Proposed || (status === Status.Disputed && me !== 'resolver')
  return (
    <>
      <StepHeading>Waiting for {names[turn]}</StepHeading>
      <p>{waitingFor(agreement, names)}</p>
      <Countdown agreement={agreement} now={now} />
      <p className="hint">{ifSilent(agreement, names)}</p>
      {mine.includes(turn) && (
        <Button onClick={() => switchTo(turn)}>Continue as {names[turn]}</Button>
      )}
      {!mine.includes(turn) && sendPhotos && (
        <>
          <p>
            {names[turn]} needs the photos from this agreement to{' '}
            {status === Status.Disputed ? 'decide' : 'answer'}.
          </p>
          <SendAgreement id={id} agreement={agreement} labels={labels} to={names[turn]} />
        </>
      )}
    </>
  )
}

/** The time ran out on someone else: one button, named after what it does. */
export function TimedOut({ id, agreement, signer, names, task, perform }: CardProps) {
  const late = whoseTurn(agreement)
  const result = timeoutResult(agreement, names)
  if (!late || !result) return null
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        void perform('executeTimeout', () => chain.executeTimeout(signer, id))
      }}
    >
      <StepHeading>{start(names[late])} ran out of time</StepHeading>
      <p>{result.why}</p>
      <Submit label={result.label} busy={task.busy} error={task.error} />
      <p className="hint">Until someone does this, {names[late]} can still reply.</p>
    </form>
  )
}

/** For whoever is late themself, above their own form. */
export function LateNote({ agreement, names }: Pick<CardProps, 'agreement' | 'names'>) {
  const result = timeoutResult(agreement, names)
  return (
    <div className="notice notice-bad">
      <p>
        <strong>Time to reply ended on {formatDateTime(Number(agreement.deadline))}.</strong> You can still
        reply, until someone else in the agreement presses “{result?.label}”.
      </p>
    </div>
  )
}

/** Optional, and only once for each side. */
export function MoveOutPhotos({ id, me, signer, task, perform }: CardProps) {
  const [draft, update, discard] = useDraft(draftKey(id, `exit-${me}`), NO_EVIDENCE)
  // The card above shares the same task, so only the form that was sent says so.
  const [sent, setSent] = useState(false)
  if (!draft) return null
  const blocked = tooBig(draft) ? NEEDS.tooBig : null
  return (
    <details className="fold">
      <summary>Add your move-out photos (optional)</summary>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          if (blocked || isEmpty(draft)) return
          setSent(true)
          void perform('recordExit', async () => {
            const kind = me === 'landlord' ? 'landlord-exit' : 'tenant-exit'
            const result = await chain.recordExit(signer, id, await register(kind, draft))
            discard()
            return result
          })
        }}
      >
        <EvidencePicker
          label="How was the home left?"
          hint="You can do this once. It moves no money, and leaving it out does not count as agreeing."
          draft={draft}
          onChange={update}
          error={blocked}
        />
        <Button type="submit" variant="secondary" disabled={task.busy || isEmpty(draft)}>
          {sent && task.busy ? 'Sending…' : 'Save move-out photos'}
        </Button>
        {isEmpty(draft) && <p className="hint">Add a photo or a note to save.</p>}
        {sent && <ErrorNote error={task.error} />}
      </form>
    </details>
  )
}
