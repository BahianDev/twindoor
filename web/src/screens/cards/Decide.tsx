import { useState, type FormEvent, type ReactNode } from 'react'
import { draftKey, NO_EVIDENCE, register, replaceAt } from '../../app/forms'
import { useDraft } from '../../app/hooks'
import { useSteps } from '../../app/steps'
import { DepositBar } from '../../components/DepositBar'
import { Compare, EvidencePicker, MissingPhotos } from '../../components/Evidence'
import { Button, Choices, MoneyField, StepHeading, Submit } from '../../components/ui'
import type { Item } from '../../contracts/escrow'
import { CATEGORIES, NEEDS } from '../../copy'
import { chain } from '../../lib/chain'
import { isEmpty, tooBig, type Draft } from '../../lib/evidence'
import { formatMoney, parseMoney, sum } from '../../lib/money'
import { start, type Names } from '../../lib/parties'
import { SAMPLE_REASONS } from '../../lib/sample'
import { splitPrincipal } from '../../lib/turn'
import { Countdown, Totals, type CardProps } from './shared'

type Choice = 'landlord' | 'part' | 'tenant'

interface Ruling {
  choice: Choice | null
  /** How much of the open amount goes to the landlord. */
  amount: string
}

interface DecideDraft {
  at: number
  rulings: Ruling[]
  reasons: Draft
}

const BLANK: Ruling = { choice: null, amount: '' }
const EMPTY: DecideDraft = { at: 0, rulings: [], reasons: NO_EVIDENCE }

const openIn = ({ claimed, accepted }: Item) => claimed - accepted

/** The part of the open amount that goes to the landlord, or `null` while undecided. */
function toLandlord({ choice, amount }: Ruling, item: Item): bigint | null {
  const open = openIn(item)
  if (choice === 'landlord') return open
  if (choice === 'tenant') return 0n
  if (choice !== 'part') return null
  const value = parseMoney(amount)
  return value !== null && value > 0n && value < open ? value : null
}

export function Decide(props: CardProps) {
  const { id, agreement, now, signer, labels, names, task, perform, onLabels, onStep } = props
  const { items, terms } = agreement
  const { landlord, tenant } = names
  const [draft, update, discard] = useDraft(draftKey(id, 'decide'), EMPTY)
  const path = draft && Array.from({ length: draft.at + 1 }, (_, index) => `${index}`)
  const { to } = useSteps(draftKey(id, 'decide'), path, (step) => {
    onStep()
    update({ at: Number(step) })
  })
  if (!draft) return null
  const countdown = <Countdown agreement={agreement} now={now} />

  // What both sides already agree on is paid and needs no decision.
  const contested = items.filter((item) => openIn(item) > 0n)
  const { at, reasons } = draft
  const rulings = contested.map((_, index) => draft.rulings[index] ?? BLANK)

  if (at < contested.length) {
    return (
      <ItemRuling
        key={at}
        number={at + 1}
        count={contested.length}
        item={contested[at]}
        entry={terms.entry_inspection}
        names={names}
        ruling={rulings[at]}
        onChange={(ruling) => update({ rulings: replaceAt(rulings, at, ruling) })}
        onDone={() => {
          const next = rulings.findIndex(
            (ruling, index) => index > at && toLandlord(ruling, contested[index]) === null,
          )
          to(`${next === -1 ? contested.length : next}`)
        }}
        onBack={at > 0 ? () => to(`${at - 1}`) : undefined}
        missing={
          <MissingPhotos
            id={id}
            agreement={agreement}
            from={`${landlord} or ${tenant}`}
            onLabels={onLabels}
          />
        }
        countdown={countdown}
      />
    )
  }

  const shares = contested.map((item, index) => toLandlord(rulings[index], item) ?? 0n)
  const total = sum(shares)
  const rest = sum(contested.map(openIn)) - total
  const paid = splitPrincipal(agreement)
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (isEmpty(reasons)) return
    void perform('decide', async () => {
      const awarded = items.map(
        (item) => item.accepted + (openIn(item) > 0n ? shares[contested.indexOf(item)] : 0n),
      )
      const sent = await chain.decide(signer, id, awarded, await register('rationale', reasons))
      discard()
      return sent
    })
  }
  const blocked = () => {
    if (isEmpty(reasons)) return `Write your reasons first. ${start(landlord)} and ${tenant} will want to read them.`
    return tooBig(reasons) ? NEEDS.tooBig : null
  }

  return (
    <form onSubmit={submit}>
      <StepHeading>Check your decision</StepHeading>
      {countdown}
      <ul className="lines">
        {contested.map((item, index) => (
          <li key={index}>
            <span>{CATEGORIES[item.category]}</span>
            <strong>
              {formatMoney(shares[index])} to {landlord}
            </strong>
            <button type="button" className="text-link" onClick={() => to(`${index}`)}>
              Change<span className="visually-hidden"> decision {index + 1}</span>
            </button>
          </li>
        ))}
      </ul>
      <DepositBar
        split={{ tenant: paid.tenant + rest, held: 0n, landlord: paid.landlord + total }}
        tenant={`${tenant}, in total`}
        landlord={`${landlord}, in total`}
      />
      <EvidencePicker
        label="Your reasons"
        noteLabel="Why did you decide this way?"
        draft={reasons}
        onChange={(next) => update({ reasons: next })}
      />
      {labels.sample && isEmpty(reasons) && (
        <Button
          variant="secondary"
          onClick={() => update({ reasons: { files: [], note: SAMPLE_REASONS } })}
        >
          Fill in an example
        </Button>
      )}
      <p>The money is paid at once and the decision cannot be changed here.</p>
      <Submit
        label={`Pay ${[
          total > 0n && `${formatMoney(total)} to ${landlord}`,
          rest > 0n && `${formatMoney(rest)} to ${tenant}`,
        ]
          .filter(Boolean)
          .join(', ')}`}
        busy={task.busy}
        error={task.error}
        blocked={blocked()}
      />
    </form>
  )
}

function ItemRuling({
  number,
  count,
  item,
  entry,
  names,
  ruling,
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
  ruling: Ruling
  onChange: (ruling: Ruling) => void
  onDone: () => void
  onBack?: () => void
  missing: ReactNode
  countdown: ReactNode
}) {
  const [tried, setTried] = useState(false)
  const { landlord, tenant } = names
  const open = formatMoney(openIn(item))
  const now = toLandlord(ruling, item)

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        if (now === null) setTried(true)
        else onDone()
      }}
    >
      {count > 1 && (
        <p className="step-count">
          Contested amount {number} of {count}
        </p>
      )}
      <StepHeading>
        {CATEGORIES[item.category]}: {open} to decide
      </StepHeading>
      {countdown}
      <p>
        {start(landlord)} asked for {formatMoney(item.claimed)}
        {item.accepted > 0n
          ? ` and already has ${formatMoney(item.accepted)}.`
          : `. ${start(tenant)} accepted none of it.`}
      </p>
      {missing}
      <Compare
        shots={[
          { title: 'Move-in', hash: entry },
          { title: `From ${landlord}`, hash: item.evidence },
          { title: `From ${tenant}`, hash: item.counter_evidence },
        ]}
      />
      <Choices
        legend={`Who gets the ${open}?`}
        options={[
          { value: 'landlord', label: `All to ${landlord}` },
          { value: 'part', label: 'Split it' },
          { value: 'tenant', label: `All back to ${tenant}` },
        ]}
        value={ruling.choice}
        error={tried && !ruling.choice ? 'Choose one.' : null}
        onChange={(choice) => onChange({ ...ruling, choice })}
      />
      {ruling.choice === 'part' && (
        <MoneyField
          label={`How much goes to ${landlord}?`}
          value={ruling.amount}
          error={tried && now === null ? `Enter an amount below ${open}.` : null}
          onChange={(amount) => onChange({ ...ruling, amount })}
        />
      )}
      {now !== null && (
        <Totals
          rows={[
            [`Already paid to ${landlord}`, formatMoney(item.accepted)],
            [`Now to ${landlord}`, formatMoney(now)],
            [`Total for ${landlord}`, formatMoney(item.accepted + now)],
            [`Now back to ${tenant}`, formatMoney(openIn(item) - now)],
          ]}
        />
      )}
      <div className="buttons">
        <Button type="submit">Continue</Button>
        {onBack && (
          <Button variant="quiet" onClick={onBack}>
            Back
          </Button>
        )}
      </div>
    </form>
  )
}
