import { StrKey } from '@stellar/stellar-sdk'
import { useEffect, useId, useState, type FormEvent } from 'react'
import { useApp } from '../app/context'
import { useTask } from '../app/hooks'
import { EvidencePicker } from '../components/Evidence'
import { Cell, MoneyField, Submit } from '../components/ui'
import { accountExists, type Accounts } from '../lib/accounts'
import { chain } from '../lib/chain'
import {
  DEMO_DEPOSIT,
  DEMO_LEASE_SECONDS,
  DEMO_RENT,
  DEMO_WINDOW_SECONDS,
  SAMPLE_NOTES,
  sampleFile,
} from '../lib/demo'
import { createEvidence, isEmpty, type Draft } from '../lib/evidence'
import { saveEvidence } from '../lib/evidenceStore'
import { shortAddress } from '../lib/format'
import type { Guest, Invite } from '../lib/links'
import { formatAmount, formatMoney, parseMoney } from '../lib/money'
import { addHistory } from '../lib/storage'
import { ROLES } from '../lib/turn'

const DAY = 86_400
/** Same limits the contract enforces, checked here so the warning comes first. */
const MAX_RENTS = 3n
const MAX_LEASE = 3_650 * DAY

type Preset = 'demo' | 'real'

const GUESTS: Guest[] = ['tenant', 'resolver']

function windowsFor(preset: Preset) {
  const [proposal, response, decision] =
    preset === 'demo'
      ? [DEMO_WINDOW_SECONDS, DEMO_WINDOW_SECONDS, DEMO_WINDOW_SECONDS]
      : [10 * DAY, 10 * DAY, 15 * DAY]
  return { proposal: BigInt(proposal), response: BigInt(response), decision: BigInt(decision) }
}

function nextYear(): string {
  const date = new Date()
  date.setFullYear(date.getFullYear() + 1)
  return date.toISOString().slice(0, 10)
}

/** Whether each valid address is open on the testnet; absent while unknown. */
function useAccountsFound(addresses: string[]): Record<string, boolean> {
  const [found, setFound] = useState<Record<string, boolean>>({})
  const list = addresses.join()
  useEffect(() => {
    let current = true
    for (const address of list.split(',').filter(Boolean)) {
      accountExists(address)
        .then((exists) => current && setFound((known) => ({ ...known, [address]: exists })))
        // Only a warning: publishing reports a network failure by itself.
        .catch(() => {})
    }
    return () => {
      current = false
    }
  }, [list])
  return found
}

function AddressField({
  guest,
  value,
  onChange,
  error,
  hint,
  warning,
}: {
  guest: Guest
  value: string
  onChange: (value: string) => void
  error: string | null
  hint?: string
  warning?: string
}) {
  const { t } = useApp()
  const id = useId()
  return (
    <div className="field">
      <label htmlFor={id}>{t.create.addressOf[guest]}</label>
      <textarea
        id={id}
        className="address"
        rows={3}
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
        value={value}
        aria-invalid={Boolean(error)}
        aria-describedby={`${id}-help`}
        onChange={(event) => onChange(event.target.value.replace(/\s/g, ''))}
      />
      <p id={`${id}-help`} role="status" className={error || warning ? 'field-error' : 'hint'}>
        {error ?? warning ?? hint}
      </p>
    </div>
  )
}

export function Create({ accounts, invite }: { accounts: Accounts; invite: Invite }) {
  const { t, lang, setRole } = useApp()
  const { busy, error, run } = useTask()
  const dateId = useId()
  const [rentText, setRentText] = useState(() => formatAmount(DEMO_RENT, lang))
  const [depositText, setDepositText] = useState(() => formatAmount(DEMO_DEPOSIT, lang))
  const [preset, setPreset] = useState<Preset>('demo')
  const [endDate, setEndDate] = useState(nextYear)
  const [openedAt] = useState(Date.now)
  const [inspection, setInspection] = useState<Draft>(() => ({
    files: [sampleFile('wall-in', lang)],
    note: SAMPLE_NOTES.entry[lang],
  }))

  const [guests, setGuests] = useState<Record<Guest, string>>(() => ({
    tenant: invite.tenant ?? accounts.tenant.publicKey(),
    resolver: invite.resolver ?? accounts.resolver.publicKey(),
  }))
  const invited = Boolean(invite.tenant ?? invite.resolver)
  const parties = { landlord: accounts.landlord.publicKey(), ...guests }
  const isOwn = (guest: Guest) => guests[guest] === accounts[guest].publicKey()
  const found = useAccountsFound(
    GUESTS.filter((guest) => !isOwn(guest) && StrKey.isValidEd25519PublicKey(guests[guest])).map(
      (guest) => guests[guest],
    ),
  )

  const rent = parseMoney(rentText)
  const deposit = parseMoney(depositText)
  const cap = rent && rent * MAX_RENTS
  const endOfLease = Math.floor(new Date(`${endDate}T23:59:59`).getTime() / 1000)

  function addressProblem(guest: Guest): string | null {
    if (!StrKey.isValidEd25519PublicKey(guests[guest])) return t.invalid.address
    const taken = ROLES.some((role) => role !== guest && parties[role] === guests[guest])
    return taken ? t.invalid.sameAddress : null
  }
  function amountProblem(amount: bigint | null): string | null {
    if (amount === null) return t.invalid.money
    return amount === 0n ? t.invalid.positive : null
  }
  function dateProblem(): string | null {
    if (preset === 'demo') return null
    const length = endOfLease - openedAt / 1000
    // An unreadable date gives NaN, which fails this comparison too.
    if (!(length > 0)) return t.invalid.date
    return length > MAX_LEASE ? t.invalid.dateTooFar : null
  }
  const problems = {
    tenant: addressProblem('tenant'),
    resolver: addressProblem('resolver'),
    rent: amountProblem(rent),
    deposit: amountProblem(deposit) ?? (cap && deposit! > cap ? t.invalid.cap : null),
    date: dateProblem(),
    inspection: isEmpty(inspection) ? t.invalid.evidence : null,
  }
  const invalid = Object.values(problems).some(Boolean)

  const publish = (event: FormEvent) => {
    event.preventDefault()
    if (invalid || rent === null || deposit === null) return
    void run(async () => {
      const entry = await saveEvidence(await createEvidence('entry', inspection))
      const end =
        preset === 'demo' ? (await chain.ledgerTime()) + DEMO_LEASE_SECONDS : endOfLease
      const { hash, value: id } = await chain.create(accounts.landlord, {
        ...parties,
        monthly_rent: rent,
        deposit,
        end_date: BigInt(end),
        windows: windowsFor(preset),
        entry_inspection: entry,
      })
      addHistory(id, { action: 'create', role: 'landlord', hash, at: Date.now() })
      // With the tenant on another device, the next step here is sending the link.
      setRole(isOwn('tenant') ? 'tenant' : 'landlord')
      location.hash = `#/agreement/${id}`
    })
  }

  return (
    <form className="sheet" onSubmit={publish} noValidate>
      <h1>{t.create.title}</h1>
      <p className="intro">{t.create.intro}</p>

      <section>
        <h2>{t.create.parties}</h2>
        <dl className="grid grid-3">
          {ROLES.map((role) => (
            <Cell
              key={role}
              label={role === 'landlord' ? `${t.roles[role]} (${t.create.you})` : t.roles[role]}
            >
              <code title={parties[role]}>{shortAddress(parties[role])}</code>
              {role !== 'landlord' && (
                <small>{isOwn(role) ? t.create.thisBrowser : t.create.otherDevice}</small>
              )}
            </Cell>
          ))}
        </dl>
        {invited && <p className="warning">{t.create.invited}</p>}
        <details open={invited || undefined}>
          <summary>{t.create.changeParties}</summary>
          <div className="details-body">
            <p className="hint">{t.create.changePartiesHint}</p>
            {GUESTS.map((guest) => (
              <AddressField
                key={guest}
                guest={guest}
                value={guests[guest]}
                onChange={(value) => setGuests((current) => ({ ...current, [guest]: value }))}
                error={problems[guest]}
                hint={isOwn(guest) ? t.create.thisBrowser : undefined}
                warning={found[guests[guest]] === false ? t.create.accountMissing : undefined}
              />
            ))}
          </div>
        </details>
      </section>

      <section>
        <h2>{t.create.money}</h2>
        <div className="columns">
          <MoneyField
            label={t.create.rent}
            value={rentText}
            onChange={setRentText}
            error={problems.rent}
          />
          <MoneyField
            label={t.create.deposit}
            value={depositText}
            onChange={setDepositText}
            error={problems.deposit}
            hint={cap ? t.create.depositHint(formatMoney(cap, lang)) : undefined}
          />
        </div>
      </section>

      <section>
        <h2 id="timing">{t.create.timing}</h2>
        <div className="choices" role="radiogroup" aria-labelledby="timing">
          {(['demo', 'real'] as const).map((option) => (
            <label key={option} className="choice">
              <input
                type="radio"
                name="preset"
                checked={preset === option}
                onChange={() => setPreset(option)}
              />
              <span>
                <strong>{t.create[option]}</strong>
                {option === 'demo' ? t.create.demoHint : t.create.realHint}
              </span>
            </label>
          ))}
        </div>
        {preset === 'real' && (
          <div className="field">
            <label htmlFor={dateId}>{t.create.endDate}</label>
            <input
              id={dateId}
              type="date"
              value={endDate}
              aria-invalid={Boolean(problems.date)}
              aria-describedby={`${dateId}-help`}
              onChange={(event) => setEndDate(event.target.value)}
            />
            <p id={`${dateId}-help`} className={problems.date ? 'field-error' : 'hint'}>
              {problems.date ?? t.create.noExtension}
            </p>
          </div>
        )}
        <p className="warning">{t.create.silence}</p>
      </section>

      <section>
        <h2>{t.create.inspection}</h2>
        <p>{t.create.inspectionHint}</p>
        <EvidencePicker
          label={t.evidence.kinds.entry}
          draft={inspection}
          onChange={setInspection}
          error={problems.inspection}
        />
        <p className="hint">{t.evidence.local}</p>
      </section>

      <Submit
        label={t.create.submit}
        effect={t.create.effect}
        busy={busy}
        error={error}
        disabled={invalid}
      />
    </form>
  )
}
