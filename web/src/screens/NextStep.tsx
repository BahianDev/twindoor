import { useEffect, useState, type FormEvent, type JSX } from 'react'
import type { Keypair } from '@stellar/stellar-sdk'
import { useApp } from '../app/context'
import { useEvidence, type useTask } from '../app/hooks'
import { EvidencePicker, ItemEvidence } from '../components/Evidence'
import { Button, Cell, ErrorNote, Legal, MoneyField, Submit } from '../components/ui'
import { Category, Status, type Agreement } from '../contracts/escrow'
import { topUp } from '../lib/accounts'
import { chain, type Sent } from '../lib/chain'
import { DEMO_CLAIMS, DEMO_DEPOSIT, demoAnswer, SAMPLE_NOTES, sampleFile } from '../lib/demo'
import { createEvidence, isEmpty, type Draft, type EvidenceKind } from '../lib/evidence'
import { saveEvidence } from '../lib/evidenceStore'
import { formatAmount, formatMoney, parseMoney, sum } from '../lib/money'
import type { HistoryAction } from '../lib/storage'
import { canEndAlone, isExpired, isLongLease, whoseTurn, type Action, type Role } from '../lib/turn'

type Task = ReturnType<typeof useTask>

interface StepProps {
  id: number
  agreement: Agreement
  now: number
  signer: Keypair
  task: Task & {
    /** True only in the form that was sent; `busy` holds back all of them. */
    sending: boolean
  }
  perform: (action: HistoryAction, send: () => Promise<Sent<unknown>>) => Promise<void>
}

const MAX_ITEMS = 5
const NO_EVIDENCE: Draft = { files: [], note: '' }

async function register(kind: EvidenceKind, draft: Draft): Promise<Uint8Array> {
  return saveEvidence(await createEvidence(kind, draft))
}

const replaceAt = <T,>(list: T[], index: number, value: T) =>
  list.map((old, other) => (other === index ? value : old))

const otherParty = (role: Role): Role => (role === 'landlord' ? 'tenant' : 'landlord')

const FORMS: Record<Action, (props: StepProps) => JSX.Element> = {
  accept: Accept,
  cancel: Cancel,
  requestEnd: RequestEnd,
  recordExit: RecordExit,
  propose: Propose,
  respond: Respond,
  decide: Decide,
}

export function NextStep({
  participates,
  actions,
  task,
  perform,
  ...props
}: Omit<StepProps, 'task'> & { task: Task; participates: boolean; actions: Action[] }) {
  const { t, role } = useApp()
  const [sent, setSent] = useState<HistoryAction | null>(null)
  const { agreement, now } = props
  const askedToEnd =
    participates &&
    agreement.status === Status.Active &&
    role !== 'resolver' &&
    actions.length === 0

  // Forms share one task, so progress and errors show only in the one that was sent.
  const stepProps = (action: HistoryAction): StepProps => {
    const own = sent === null || sent === action
    return {
      ...props,
      task: { ...task, sending: task.busy && own, error: own ? task.error : null },
      perform: (name, send) => {
        setSent(name)
        return perform(name, send)
      },
    }
  }

  return (
    <>
      {isExpired(agreement, now) && <Timeout {...stepProps('executeTimeout')} />}
      {askedToEnd && <p>{t.end.waitingOther(t.rolesLower[otherParty(role)])}</p>}
      {actions.map((action) => {
        const Form = FORMS[action]
        return <Form key={action} {...stepProps(action)} />
      })}
      {isLongLease(agreement, now) && <Renew {...stepProps('keepAlive')} />}
    </>
  )
}

function Timeout({ id, agreement, signer, task, perform }: StepProps) {
  const { t } = useApp()
  const late = whoseTurn(agreement)
  return (
    <form
      className="step step-timeout"
      onSubmit={(event) => {
        event.preventDefault()
        void perform('executeTimeout', () => chain.executeTimeout(signer, id))
      }}
    >
      <h2>{t.timeout.title}</h2>
      {late && <p>{t.timeout.body[late]}</p>}
      <Submit label={t.timeout.submit} effect={t.timeout.late} {...task} />
    </form>
  )
}

function Renew({ id, signer, task, perform }: StepProps) {
  const { t } = useApp()
  return (
    <details>
      <summary>{t.renew.title}</summary>
      <form
        className="step"
        onSubmit={(event) => {
          event.preventDefault()
          void perform('keepAlive', () => chain.keepAlive(signer, id))
        }}
      >
        <p>{t.renew.why}</p>
        <Submit label={t.renew.submit} effect={t.renew.effect} {...task} />
      </form>
    </details>
  )
}

function Accept({ id, agreement, signer, task, perform }: StepProps) {
  const { t, lang } = useApp()
  const [notes, setNotes] = useState<Draft>(NO_EVIDENCE)
  const [balance, setBalance] = useState<bigint | null>(null)
  const { deposit, entry_inspection } = agreement.terms
  const { evidence: entry } = useEvidence(entry_inspection)
  const short = balance !== null && balance < deposit

  useEffect(() => {
    let current = true
    chain
      .balance(signer.publicKey())
      .then((value) => current && setBalance(value))
      // Only informative: the deposit itself reports a network failure.
      .catch(() => {})
    return () => {
      current = false
    }
  }, [signer])

  const refill = () =>
    void task.run(async () => {
      await topUp(signer, deposit)
      setBalance(await chain.balance(signer.publicKey()))
    })

  return (
    <form
      className="step"
      onSubmit={(event) => {
        event.preventDefault()
        void perform('accept', async () =>
          chain.accept(
            signer,
            id,
            entry_inspection,
            isEmpty(notes) ? null : await register('entry-notes', notes),
          ),
        )
      }}
    >
      <h2>{t.review.title}</h2>
      <p>{t.review.intro}</p>
      {entry === null && <p className="field-error">{t.review.unseen}</p>}
      <p className="warning">
        <strong>{t.review.trust}</strong> {t.review.trustWhy}
      </p>
      <details>
        <summary>{t.review.notes}</summary>
        <p className="hint">{t.review.notesHint}</p>
        <EvidencePicker label={t.evidence.kinds['entry-notes']} draft={notes} onChange={setNotes} />
      </details>
      <Legal />
      {balance !== null && <p className="hint">{t.review.balance(formatMoney(balance, lang))}</p>}
      {short && (
        <Button variant="secondary" onClick={refill} disabled={task.busy}>
          {t.review.topUp}
        </Button>
      )}
      <Submit
        label={t.review.submit(formatMoney(deposit, lang))}
        effect={t.review.effect}
        disabled={short}
        {...task}
      />
    </form>
  )
}

function Cancel({ id, signer, task, perform }: StepProps) {
  const { t } = useApp()
  return (
    <div className="step">
      <p>{t.review.waiting}</p>
      <p className="effect">{t.review.cancelEffect}</p>
      <Button
        variant="secondary"
        disabled={task.busy}
        onClick={() => void perform('cancel', () => chain.cancel(signer, id))}
      >
        {t.review.cancel}
      </Button>
      <p className="busy" role="status">
        {task.sending ? t.busy : ''}
      </p>
      <ErrorNote error={task.error} />
    </div>
  )
}

function RequestEnd({ id, agreement, now, signer, task, perform }: StepProps) {
  const { t, role } = useApp()
  const otherAsked = role === 'landlord' ? agreement.tenant_wants_end : agreement.landlord_wants_end
  const endsNow = canEndAlone(agreement, now)
  return (
    <form
      className="step"
      onSubmit={(event) => {
        event.preventDefault()
        void perform('requestEnd', () => chain.requestEnd(signer, id))
      }}
    >
      <h2>{t.end.title}</h2>
      <p>
        {endsNow && t.end.alone}
        {!endsNow && (otherAsked ? t.end.otherAsked(t.rolesLower[otherParty(role)]) : t.end.both)}
      </p>
      <Submit label={t.end.submit} effect={t.end.effect} {...task} />
    </form>
  )
}

function RecordExit({ id, agreement, signer, task, perform }: StepProps) {
  const { t, lang, role } = useApp()
  const mine = role === 'landlord' ? 'landlord-exit' : 'tenant-exit'
  const [draft, setDraft] = useState<Draft>(() => {
    if (agreement.terms.deposit !== DEMO_DEPOSIT) return NO_EVIDENCE
    return role === 'landlord'
      ? {
          files: [sampleFile('wall-out', lang), sampleFile('tap', lang)],
          note: SAMPLE_NOTES.landlordExit[lang],
        }
      : { files: [sampleFile('wall-tenant', lang)], note: SAMPLE_NOTES.tenantExit[lang] }
  })
  const empty = isEmpty(draft)
  return (
    <form
      className="step"
      onSubmit={(event) => {
        event.preventDefault()
        if (empty) return
        void perform('recordExit', async () =>
          chain.recordExit(signer, id, await register(mine, draft)),
        )
      }}
    >
      <h2>{t.exit.title}</h2>
      <p>{t.exit.intro}</p>
      <EvidencePicker label={t.evidence.kinds[mine]} draft={draft} onChange={setDraft} />
      <Submit label={t.exit.submit} effect={t.exit.effect} disabled={empty} {...task} />
    </form>
  )
}

interface ClaimDraft {
  key: number
  category: Category
  amount: string
  evidence: Draft
}

function Propose({ id, agreement, signer, task, perform }: StepProps) {
  const { t, lang } = useApp()
  const { deposit } = agreement.terms
  const [claims, setClaims] = useState<ClaimDraft[]>(() =>
    deposit === DEMO_DEPOSIT
      ? DEMO_CLAIMS.map((claim, key) => ({
          key,
          category: claim.category,
          amount: formatAmount(claim.amount, lang),
          evidence: { files: [sampleFile(claim.sample, lang)], note: '' },
        }))
      : [],
  )
  const amounts = claims.map((claim) => parseMoney(claim.amount))
  const total = sum(amounts.map((amount) => amount ?? 0n))
  const overCap = total > deposit
  const invalid =
    overCap || amounts.some((amount) => !amount) || claims.some((claim) => isEmpty(claim.evidence))

  const update = (key: number, change: Partial<ClaimDraft>) =>
    setClaims((all) => all.map((claim) => (claim.key === key ? { ...claim, ...change } : claim)))

  const add = () =>
    setClaims((all) => [
      ...all,
      {
        key: Math.max(-1, ...all.map((claim) => claim.key)) + 1,
        category: Category.Cleaning,
        amount: '',
        evidence: NO_EVIDENCE,
      },
    ])

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (invalid) return
    void perform('propose', async () =>
      chain.propose(
        signer,
        id,
        await Promise.all(
          claims.map(async (claim, index) => ({
            category: claim.category,
            amount: amounts[index] ?? 0n,
            evidence: await register('claim', claim.evidence),
          })),
        ),
      ),
    )
  }

  return (
    <form className="step" onSubmit={submit} noValidate>
      <h2>{t.propose.title}</h2>
      <p>{t.propose.intro}</p>
      {claims.map((claim, index) => {
        const amount = amounts[index]
        return (
          <fieldset className="claim" key={claim.key}>
            <legend>{t.propose.item(index + 1)}</legend>
            <div className="columns">
              <div className="field">
                <label htmlFor={`category-${claim.key}`}>{t.propose.category}</label>
                <select
                  id={`category-${claim.key}`}
                  value={claim.category}
                  onChange={(event) =>
                    update(claim.key, { category: Number(event.target.value) as Category })
                  }
                >
                  {t.categories.map((name, value) => (
                    <option key={name} value={value}>
                      {name}
                    </option>
                  ))}
                </select>
              </div>
              <MoneyField
                label={t.propose.amount}
                value={claim.amount}
                onChange={(text) => update(claim.key, { amount: text })}
                error={amount ? null : amount === null ? t.invalid.money : t.invalid.positive}
              />
            </div>
            {claim.category === Category.Painting && <p className="warning">{t.propose.wear}</p>}
            <EvidencePicker
              label={t.propose.evidence}
              draft={claim.evidence}
              onChange={(evidence) => update(claim.key, { evidence })}
              error={isEmpty(claim.evidence) ? t.invalid.evidence : null}
            />
            <Button
              variant="quiet"
              aria-label={`${t.propose.remove} ${index + 1}`}
              onClick={() => setClaims((all) => all.filter(({ key }) => key !== claim.key))}
            >
              {t.propose.remove}
            </Button>
          </fieldset>
        )
      })}
      {claims.length < MAX_ITEMS && (
        <Button variant="secondary" onClick={add}>
          {t.propose.add}
        </Button>
      )}
      <dl className="grid grid-2">
        <Cell label={t.propose.total}>{formatMoney(total, lang)}</Cell>
        <Cell label={t.propose.returnsNow}>
          {formatMoney(overCap ? 0n : deposit - total, lang)} <small>{t.propose.plusYield}</small>
        </Cell>
      </dl>
      {overCap && (
        <p className="field-error" role="alert">
          {t.invalid.claims(formatMoney(deposit, lang))}
        </p>
      )}
      <Submit
        label={
          claims.length > 0 ? t.propose.submit(formatMoney(total, lang)) : t.propose.submitNone
        }
        effect={t.create.silence}
        disabled={invalid}
        {...task}
      />
    </form>
  )
}

function Respond({ id, agreement, signer, task, perform }: StepProps) {
  const { t, lang } = useApp()
  const { items } = agreement
  const [accepted, setAccepted] = useState(() =>
    items.map((item) => formatAmount(demoAnswer(item).accepted, lang)),
  )
  const [counters, setCounters] = useState<Draft[]>(() =>
    items.map((item) =>
      demoAnswer(item).counter
        ? { files: [sampleFile('wall-tenant', lang)], note: SAMPLE_NOTES.tenantExit[lang] }
        : NO_EVIDENCE,
    ),
  )
  const values = accepted.map(parseMoney)
  const valid = values.map((value, index) => value !== null && value <= items[index].claimed)
  const incomplete = !valid.every(Boolean)
  const total = sum(values.map((value) => value ?? 0n))
  const claimed = sum(items.map((item) => item.claimed))

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (incomplete) return
    void perform('respond', async () =>
      chain.respond(
        signer,
        id,
        await Promise.all(
          items.map(async (_, index) => ({
            accepted: values[index] ?? 0n,
            counter_evidence: isEmpty(counters[index])
              ? null
              : await register('counter', counters[index]),
          })),
        ),
      ),
    )
  }

  return (
    <form className="step" onSubmit={submit} noValidate>
      <h2>{t.respond.title}</h2>
      <p>{t.respond.intro}</p>
      {items.map((item, index) => {
        const setAmount = (text: string) => setAccepted((all) => replaceAt(all, index, text))
        return (
          <fieldset className="claim" key={index}>
            <legend>
              {t.categories[item.category]}: {formatMoney(item.claimed, lang)}
            </legend>
            <ItemEvidence item={item} answered={false} />
            {item.category === Category.Painting && <p className="warning">{t.propose.wear}</p>}
            <MoneyField
              label={t.respond.accept}
              value={accepted[index]}
              onChange={setAmount}
              error={
                valid[index]
                  ? null
                  : t.invalid.range(formatMoney(0n, lang), formatMoney(item.claimed, lang))
              }
            />
            <div className="quick">
              <Button variant="quiet" onClick={() => setAmount(formatAmount(item.claimed, lang))}>
                {t.respond.all}
              </Button>
              <Button variant="quiet" onClick={() => setAmount(formatAmount(0n, lang))}>
                {t.respond.none}
              </Button>
            </div>
            <EvidencePicker
              label={t.respond.counter}
              draft={counters[index]}
              onChange={(draft) => setCounters((all) => replaceAt(all, index, draft))}
            />
          </fieldset>
        )
      })}
      <dl className="grid grid-2">
        <Cell label={t.respond.accepted}>{formatMoney(total, lang)}</Cell>
        <Cell label={t.respond.contested}>
          {formatMoney(claimed > total ? claimed - total : 0n, lang)}
        </Cell>
      </dl>
      <Submit
        label={t.respond.submit}
        effect={t.respond.silence}
        disabled={incomplete}
        {...task}
      />
    </form>
  )
}

function Decide({ id, agreement, signer, task, perform }: StepProps) {
  const { t, lang } = useApp()
  const { items } = agreement
  const [awards, setAwards] = useState(() => items.map((item) => formatAmount(item.accepted, lang)))
  const [rationale, setRationale] = useState<Draft>(() => ({
    files: [],
    note: agreement.terms.deposit === DEMO_DEPOSIT ? SAMPLE_NOTES.rationale[lang] : '',
  }))
  // An agreed item keeps its exact amount, which may be finer than a cent.
  const values = items.map((item, index) =>
    item.accepted === item.claimed ? item.claimed : parseMoney(awards[index]),
  )
  const valid = items.map((item, index) => {
    const value = values[index]
    return value !== null && value >= item.accepted && value <= item.claimed
  })
  const contested = sum(items.map((item) => item.claimed - item.accepted))
  const toLandlord = sum(
    items.map((item, index) => (valid[index] ? (values[index] ?? 0n) - item.accepted : 0n)),
  )
  const incomplete = !valid.every(Boolean) || isEmpty(rationale)

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (incomplete) return
    void perform('decide', async () =>
      chain.decide(
        signer,
        id,
        values.map((value) => value ?? 0n),
        await register('rationale', rationale),
      ),
    )
  }

  return (
    <form className="step" onSubmit={submit} noValidate>
      <h2>{t.decide.title}</h2>
      <p>{t.decide.intro}</p>
      {items.map((item, index) => {
        const range = [formatMoney(item.accepted, lang), formatMoney(item.claimed, lang)] as const
        return (
          <fieldset className="claim" key={index}>
            <legend>{t.categories[item.category]}</legend>
            <ItemEvidence item={item} answered />
            {item.accepted === item.claimed ? (
              <p>
                {t.decide.agreed} <strong>{range[1]}</strong>
              </p>
            ) : (
              <MoneyField
                label={t.decide.award}
                value={awards[index]}
                onChange={(text) => setAwards((all) => replaceAt(all, index, text))}
                hint={t.decide.range(...range)}
                error={valid[index] ? null : t.invalid.range(...range)}
              />
            )}
          </fieldset>
        )
      })}
      <EvidencePicker
        label={t.decide.rationale}
        draft={rationale}
        onChange={setRationale}
        error={isEmpty(rationale) ? t.invalid.evidence : null}
      />
      <p className="hint">{t.decide.rationaleHint}</p>
      <dl className="grid grid-2">
        <Cell label={t.decide.landlordGets}>{formatMoney(toLandlord, lang)}</Cell>
        <Cell label={t.decide.tenantGets}>{formatMoney(contested - toLandlord, lang)}</Cell>
      </dl>
      <Submit label={t.decide.submit} effect={t.decide.effect} disabled={incomplete} {...task} />
    </form>
  )
}
