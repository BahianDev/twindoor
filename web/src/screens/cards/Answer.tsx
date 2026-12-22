import { useState, type FormEvent, type ReactNode } from 'react'
import { draftKey, NO_EVIDENCE, register, replaceAt } from '../../app/forms'
import { useDraft } from '../../app/hooks'
import { useSteps } from '../../app/steps'
import { DepositBar } from '../../components/DepositBar'
import { Compare, EvidencePicker, MissingPhotos } from '../../components/Evidence'
import { Button, Choices, MoneyField, StepHeading, Submit } from '../../components/ui'
import { Category, type Item } from '../../contracts/escrow'
import { CATEGORIES, NEEDS } from '../../copy'
import { chain } from '../../lib/chain'
import { drawingFile } from '../../lib/drawings'
import { isEmpty, tooBig, type Draft } from '../../lib/evidence'
import { formatMoney, parseMoney, sum } from '../../lib/money'
import { start, type Names } from '../../lib/parties'
import { SAMPLE_OBJECTION } from '../../lib/sample'
import { splitPrincipal } from '../../lib/turn'
import { Countdown, type CardProps } from './shared'

type Choice = 'all' | 'part' | 'none'

interface Reply {
  choice: Choice | null
  amount: string
  evidence: Draft
}

interface AnswerDraft {
  /** The deduction on screen; past the last one comes the summary. */
  at: number
  replies: Reply[]
}

const BLANK: Reply = { choice: null, amount: '', evidence: NO_EVIDENCE }
const EMPTY: AnswerDraft = { at: 0, replies: [] }

/** What the tenant agrees to pay, or `null` while the answer is not complete. */
function acceptedBy({ choice, amount }: Reply, { claimed }: Item): bigint | null {
  if (choice === 'all') return claimed
  if (choice === 'none') return 0n
  if (choice !== 'part') return null
  const value = parseMoney(amount)
  return value !== null && value > 0n && value < claimed ? value : null
}

/** One entry in the browser's history for each deduction, and one for the summary. */
const upTo = (at: number) => Array.from({ length: at + 1 }, (_, index) => `${index}`)

const verdict = (accepted: bigint, claimed: bigint) => {
  if (accepted === claimed) return 'Accepted'
  return accepted === 0n ? 'Rejected' : `${formatMoney(accepted)} accepted`
}

export function Answer(props: CardProps) {
  const { id, agreement, now, signer, labels, names, task, perform, onLabels, onStep } = props
  const { items, terms } = agreement
  const { landlord, tenant, resolver } = names
  const [draft, update, discard] = useDraft(draftKey(id, 'answer'), EMPTY)
  const { to } = useSteps(draftKey(id, 'answer'), draft && upTo(draft.at), (step) => {
    onStep()
    update({ at: Number(step) })
  })
  if (!draft) return null
  const { at } = draft
  const countdown = <Countdown agreement={agreement} now={now} />
  const replies = items.map((_, index) => draft.replies[index] ?? BLANK)
  const setReply = (index: number, reply: Reply) => update({ replies: replaceAt(replies, index, reply) })

  if (at < items.length) {
    return (
      <ItemReply
        key={at}
        number={at + 1}
        count={items.length}
        item={items[at]}
        entry={terms.entry_inspection}
        names={names}
        example={labels.sample && at === 0}
        reply={replies[at]}
        onChange={(reply) => setReply(at, reply)}
        onDone={() => {
          const next = replies.findIndex(
            (reply, index) => index > at && acceptedBy(reply, items[index]) === null,
          )
          to(`${next === -1 ? items.length : next}`)
        }}
        onBack={at > 0 ? () => to(`${at - 1}`) : undefined}
        missing={
          <MissingPhotos id={id} agreement={agreement} from={landlord} onLabels={onLabels} />
        }
        countdown={countdown}
      />
    )
  }

  const accepted = replies.map((reply, index) => acceptedBy(reply, items[index]) ?? 0n)
  const total = sum(accepted)
  const contested = sum(items.map(({ claimed }) => claimed)) - total
  const submit = (event: FormEvent) => {
    event.preventDefault()
    void perform('respond', async () => {
      const answers = await Promise.all(
        replies.map(async ({ evidence }, index) => ({
          accepted: accepted[index],
          counter_evidence: isEmpty(evidence) ? null : await register('counter', evidence),
        })),
      )
      const sent = await chain.respond(signer, id, answers)
      discard()
      return sent
    })
  }

  return (
    <form onSubmit={submit}>
      <StepHeading>Check your answer</StepHeading>
      {countdown}
      <ul className="lines">
        {items.map((item, index) => (
          <li key={index}>
            <span>{CATEGORIES[item.category]}</span>
            <strong>{verdict(accepted[index], item.claimed)}</strong>
            <button type="button" className="text-link" onClick={() => to(`${index}`)}>
              Change<span className="visually-hidden"> answer {index + 1}</span>
            </button>
          </li>
        ))}
      </ul>
      <DepositBar
        split={{ tenant: splitPrincipal(agreement).tenant, held: contested, landlord: total }}
        tenant={tenant}
        landlord={`${landlord}, now`}
        state="open"
        heldLabel="Contested"
      />
      <p>
        {contested > 0n
          ? `${start(resolver)} decides the contested ${formatMoney(contested)}.`
          : 'Nothing is contested, so this settles the deposit.'}{' '}
        You can answer only once.
      </p>
      <Submit label="Send my answer" busy={task.busy} error={task.error} />
    </form>
  )
}

function ItemReply({
  number,
  count,
  item,
  entry,
  names,
  example,
  reply,
  onChange,
  onDone,
  onBack,
  missing,
  countdown,
}: {
  number: number
  count: number
  item: Item
  entry: Uint8Array
  names: Names
  /** In the sample, offers something to say. The answer itself is always the person's own. */
  example?: boolean
  reply: Reply
  onChange: (reply: Reply) => void
  onDone: () => void
  onBack?: () => void
  missing: ReactNode
  countdown: ReactNode
}) {
  const [tried, setTried] = useState(false)
  const { landlord, resolver } = names
  const { choice, amount, evidence } = reply
  const claimed = formatMoney(item.claimed)
  const accepted = acceptedBy(reply, item)
  const large = tooBig(evidence) ? NEEDS.tooBig : null

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        if (accepted === null || large) setTried(true)
        else onDone()
      }}
    >
      <p className="step-count">
        {CATEGORIES[item.category]}
        {count > 1 && `, deduction ${number} of ${count}`}
      </p>
      <StepHeading>
        {landlord} requests {claimed}
      </StepHeading>
      {countdown}
      {missing}
      <Compare
        shots={[
          { title: 'Move-in', hash: entry },
          { title: `From ${landlord}`, hash: item.evidence },
        ]}
      />
      <Choices
        legend="Do you agree?"
        options={[
          { value: 'all', label: `Accept all, ${claimed}` },
          {
            value: 'part',
            label: 'Accept part',
            detail: `${start(landlord)} gets that part. ${start(resolver)} decides the rest.`,
          },
          { value: 'none', label: 'Reject', detail: `${start(resolver)} decides all of it.` },
        ]}
        value={choice}
        error={tried && !choice ? 'Choose one.' : null}
        onChange={(value) => onChange({ ...reply, choice: value })}
      />
      {choice === 'part' && (
        <MoneyField
          label="How much do you accept?"
          value={amount}
          error={tried && accepted === null ? `Enter an amount below ${claimed}.` : null}
          onChange={(text) => onChange({ ...reply, amount: text })}
        />
      )}
      {(choice === 'part' || choice === 'none') && (
        <details className="inline-fold">
          <summary>Add your own photos or say why (optional)</summary>
          <EvidencePicker
            label="Your side"
            noteLabel="Why do you disagree?"
            draft={evidence}
            error={large}
            onChange={(next) => onChange({ ...reply, evidence: next })}
          />
          {example && isEmpty(evidence) && (
            <Button
              variant="secondary"
              onClick={() =>
                onChange({
                  ...reply,
                  evidence: {
                    files: [drawingFile(SAMPLE_OBJECTION.drawing)],
                    note: SAMPLE_OBJECTION.note,
                  },
                })
              }
            >
              Fill in an example
            </Button>
          )}
        </details>
      )}
      <div className="buttons">
        <Button type="submit">Continue</Button>
        {onBack && (
          <Button variant="quiet" onClick={onBack}>
            Back
          </Button>
        )}
      </div>
      <p className="hint">
        Not answering does not count as agreeing.
        {item.category === Category.Painting && ' Brazilian law does not let landlords charge for normal wear and tear.'}
      </p>
    </form>
  )
}
