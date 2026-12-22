import { useState, type FormEvent, type ReactNode } from 'react'
import { draftKey, NO_EVIDENCE, register, replaceAt } from '../../app/forms'
import { useDraft, useEvidence } from '../../app/hooks'
import { useSteps } from '../../app/steps'
import { DepositBar } from '../../components/DepositBar'
import { Compare, EvidencePicker } from '../../components/Evidence'
import { Button, Choices, MoneyField, StepHeading, Submit } from '../../components/ui'
import { Category } from '../../contracts/escrow'
import { CATEGORIES, NEEDS } from '../../copy'
import { chain } from '../../lib/chain'
import { drawingFile } from '../../lib/drawings'
import { isEmpty, tooBig, type Draft } from '../../lib/evidence'
import { formatMoney, parseMoney, sum } from '../../lib/money'
import { SAMPLE_DEDUCTIONS } from '../../lib/sample'
import { Countdown, Totals, type CardProps } from './shared'

const MAX_DEDUCTIONS = 5

interface Deduction {
  category: Category | null
  amount: string
  evidence: Draft
}

/** A number is the deduction being written, by its place in the list. */
type Step = 'choice' | 'review' | number

interface MoveOutDraft {
  choice: 'return' | 'deduct' | null
  step: Step
  deductions: Deduction[]
  /** Kept until it is saved, also while another step is on screen. */
  writing: { at: number; deduction: Deduction } | null
}

const BLANK: Deduction = { category: null, amount: '', evidence: NO_EVIDENCE }
const EMPTY: MoveOutDraft = { choice: null, step: 'choice', deductions: [], writing: null }

const readStep = (text: string): Step =>
  text === 'choice' || text === 'review' ? text : Number(text)

/** How a step is reached, for the browser's Back button. */
function pathTo({ step, deductions }: MoveOutDraft): string[] {
  if (step === 'choice') return ['choice']
  const reviewed = deductions.length > 0 ? ['choice', 'review'] : ['choice']
  return step === 'review' ? reviewed : [...reviewed, `${step}`]
}

/** Photos recorded at move-out, ready to be attached to a deduction. */
function useMoveOutFiles(hash: Uint8Array | null): File[] {
  const { evidence } = useEvidence(hash ?? new Uint8Array())
  return (evidence?.files ?? []).map(({ blob, name, type }) => new File([blob], name, { type }))
}

export function MoveOut(props: CardProps) {
  const { id, agreement, now, signer, labels, names, task, perform, onStep } = props
  const { deposit } = agreement.terms
  const [draft, update, discard] = useDraft(draftKey(id, 'move-out'), EMPTY)
  const files = useMoveOutFiles(agreement.landlord_exit.hash)
  const { to } = useSteps(draftKey(id, 'move-out'), draft && pathTo(draft), (step) => {
    onStep()
    update({ step: readStep(step) })
  })
  if (!draft) return null
  const { choice, deductions, step, writing } = draft
  const { landlord, tenant } = names

  const amounts = deductions.map(({ amount }) => parseMoney(amount) ?? 0n)
  const total = sum(amounts)
  const returned = deposit - total

  const countdown = <Countdown agreement={agreement} now={now} />

  if (typeof step === 'number') {
    const at = step
    const spent = sum(amounts.filter((_, index) => index !== at))
    return (
      <DeductionForm
        key={at}
        number={at + 1}
        limit={deposit - spent}
        deduction={writing?.at === at ? writing.deduction : (deductions[at] ?? BLANK)}
        entry={agreement.terms.entry_inspection}
        countdown={countdown}
        reuse={files}
        example={labels.sample ? SAMPLE_DEDUCTIONS[at] : undefined}
        onChange={(deduction) => update({ writing: { at, deduction } })}
        onDone={(deduction) => {
          update({
            writing: null,
            deductions:
              at < deductions.length ? replaceAt(deductions, at, deduction) : [...deductions, deduction],
          })
          to('review')
        }}
        onBack={() => to(deductions.length > 0 ? 'review' : 'choice')}
        onRemove={
          at < deductions.length
            ? () => {
                const rest = deductions.filter((_, index) => index !== at)
                update({ writing: null, deductions: rest })
                to(rest.length > 0 ? 'review' : 'choice')
              }
            : undefined
        }
      />
    )
  }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (!choice) return
    void perform('propose', async () => {
      const claims = await Promise.all(
        (choice === 'deduct' ? deductions : []).map(async ({ category, evidence }, index) => ({
          category: category ?? Category.Other,
          amount: amounts[index],
          evidence: await register('claim', evidence),
        })),
      )
      const sent = await chain.propose(signer, id, claims)
      discard()
      return sent
    })
  }

  if (step === 'review' && deductions.length > 0) {
    return (
      <form onSubmit={submit}>
        <StepHeading>Check your request</StepHeading>
        {countdown}
        <ul className="lines">
          {deductions.map((deduction, index) => (
            <li key={index}>
              <span>
                {CATEGORIES[deduction.category ?? Category.Other]}
                <small>{describe(deduction.evidence)}</small>
              </span>
              <strong>{formatMoney(amounts[index])}</strong>
              <button
                type="button"
                className="text-link"
                onClick={() => to(`${index}`)}
              >
                Change<span className="visually-hidden"> deduction {index + 1}</span>
              </button>
            </li>
          ))}
        </ul>
        <DepositBar
          split={{ tenant: returned > 0n ? returned : 0n, held: total, landlord: 0n }}
          tenant={`${tenant}, now`}
          landlord={landlord}
          state="open"
          heldLabel="You request"
        />
        <p>
          The rest and all earnings go to {tenant} as soon as you send this. You can send it only once.
        </p>
        <Submit
          label={`Request ${formatMoney(total)}`}
          busy={task.busy}
          error={task.error}
          blocked={
            total > deposit
              ? `The deductions add up to more than the deposit of ${formatMoney(deposit)}.`
              : null
          }
        />
        <div className="buttons">
          {deductions.length < MAX_DEDUCTIONS && returned > 0n && (
            <Button
              variant="secondary"
              onClick={() => to(`${deductions.length}`)}
            >
              Add another deduction
            </Button>
          )}
          <Button variant="quiet" onClick={() => to('choice')}>
            Back
          </Button>
        </div>
      </form>
    )
  }

  return (
    <form onSubmit={submit}>
      {labels.prepared && (
        <p className="notice">
          <strong>We paid the deposit and ended the lease for you.</strong> You are now {landlord}, the
          landlord, at move-out.
        </p>
      )}
      <StepHeading>What happens with the deposit?</StepHeading>
      {countdown}
      <Choices
        legend={<span className="visually-hidden">Choose one</span>}
        options={[
          { value: 'return', label: 'Return everything', detail: `${tenant} gets it right away.` },
          {
            value: 'deduct',
            label: 'Request deductions',
            detail: 'Only for amounts with a photo or a note. The rest goes back.',
          },
        ]}
        value={choice}
        onChange={(value) => update({ choice: value })}
      />
      {choice === 'return' && (
        <>
          <Totals rows={[[`To ${tenant}, plus the earnings`, formatMoney(deposit)]]} />
          <Submit
            label={`Return ${formatMoney(deposit)} to ${tenant}`}
            busy={task.busy}
            error={task.error}
          />
        </>
      )}
      {choice === 'deduct' && (
        <Button
          onClick={() => {
            onStep()
            to(deductions.length > 0 ? 'review' : '0')
          }}
        >
          Continue
        </Button>
      )}
      <p className="hint">
        If you do nothing by then, {tenant} can take everything back.
      </p>
    </form>
  )
}

/** What goes with a deduction, for the summary: the whole note and the number of photos. */
function describe({ files, note }: Draft): string {
  const photos = files.length === 1 ? '1 photo' : `${files.length} photos`
  return [note.trim(), files.length > 0 && `(${photos})`].filter(Boolean).join(' ')
}

function DeductionForm({
  number,
  limit,
  deduction,
  entry,
  countdown,
  reuse,
  example,
  onChange,
  onDone,
  onBack,
  onRemove,
}: {
  number: number
  limit: bigint
  deduction: Deduction
  /** What both agreed the home looked like, to compare with. */
  entry: Uint8Array
  countdown: ReactNode
  reuse: File[]
  example?: (typeof SAMPLE_DEDUCTIONS)[number]
  onChange: (deduction: Deduction) => void
  onDone: (deduction: Deduction) => void
  onBack: () => void
  /** Only for a deduction that is already in the list. */
  onRemove?: () => void
}) {
  const [tried, setTried] = useState(false)
  const { category, amount, evidence } = deduction
  const value = parseMoney(amount)
  const amountProblem = () => {
    if (value === null) return NEEDS.money
    if (value === 0n) return NEEDS.positive
    return value > limit ? `At most ${formatMoney(limit)} is left of the deposit.` : null
  }
  const evidenceProblem = () => {
    if (isEmpty(evidence)) return NEEDS.evidence
    return tooBig(evidence) ? NEEDS.tooBig : null
  }
  const problems = {
    category: category === null ? 'Choose a reason.' : null,
    amount: amountProblem(),
    evidence: evidenceProblem(),
  }
  const shown = (problem: string | null) => (tried ? problem : null)

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        if (Object.values(problems).some(Boolean)) setTried(true)
        else onDone(deduction)
      }}
    >
      <StepHeading>Deduction {number}</StepHeading>
      {countdown}
      <Compare shots={[{ title: 'Move-in', hash: entry }]} />
      {example && isEmpty(evidence) && (
        <Button
          variant="secondary"
          onClick={() =>
            onChange({
              category: example.category,
              amount: example.amount,
              evidence: { files: [drawingFile(example.drawing)], note: example.note },
            })
          }
        >
          Fill in an example
        </Button>
      )}
      <div className="field-pair">
        <div className="field">
          <label htmlFor="reason">Reason</label>
          <div className="control">
            <select
              id="reason"
              value={category ?? ''}
              aria-invalid={Boolean(shown(problems.category))}
              aria-describedby="reason-error"
              onChange={(event) =>
                onChange({ ...deduction, category: Number(event.target.value) as Category })
              }
            >
              <option value="" disabled>
                Choose
              </option>
              {CATEGORIES.map((name, index) => (
                <option key={name} value={index}>
                  {name}
                </option>
              ))}
            </select>
          </div>
          <p id="reason-error" className="field-error">
            {shown(problems.category)}
          </p>
        </div>
        <MoneyField
          label="Amount"
          value={amount}
          error={shown(problems.amount)}
          onChange={(text) => onChange({ ...deduction, amount: text })}
        />
      </div>
      {category === Category.Painting && (
        <p className="hint">Brazilian law does not let landlords charge for normal wear and tear.</p>
      )}
      <EvidencePicker
        label="Photos"
        noteLabel="What happened?"
        draft={evidence}
        reuse={reuse}
        error={shown(problems.evidence)}
        onChange={(next) => onChange({ ...deduction, evidence: next })}
      />
      <div className="buttons">
        <Button type="submit">Save this deduction</Button>
        <Button variant="quiet" onClick={onBack}>
          Back
        </Button>
        {onRemove && (
          <Button variant="quiet" onClick={onRemove}>
            Remove it
          </Button>
        )}
      </div>
    </form>
  )
}
