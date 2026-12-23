import { StrKey } from '@stellar/stellar-sdk'
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { useApp } from '../app/context'
import { filesProblem, focusFirstError } from '../app/forms'
import { useDraft, useTask } from '../app/hooks'
import { useSteps } from '../app/steps'
import { EvidenceBody, EvidencePicker } from '../components/Evidence'
import { CodeCheck, SendLink } from '../components/Share'
import {
  Button,
  Choices,
  Field,
  MoneyField,
  StepHeading,
  Submit,
} from '../components/ui'
import { NEEDS, ROLE_NAMES } from '../copy'
import { loadAccounts, prepareAccounts } from '../lib/accounts'
import { chain } from '../lib/chain'
import { createEvidence, isEmpty, type Draft } from '../lib/evidence'
import { saveEvidence } from '../lib/evidenceStore'
import { formatDate, formatWindow } from '../lib/format'
import { GUESTS, joinLink, parseReply, type Guest, type Invite } from '../lib/links'
import { formatMoney, parseMoney } from '../lib/money'
import { sameName, start } from '../lib/parties'
import {
  addHistory,
  MAX_LABEL,
  saveLabels,
  saveUnfinished,
  scoped,
  setActingIn,
} from '../lib/storage'
import { ROLES, type Role } from '../lib/turn'
import {
  MAX_WINDOW_DAYS,
  parseDays,
  STANDARD_DAYS,
  windowsOf,
  type WindowChoice,
  type WindowDays,
} from '../lib/windows'

const DAY = 86_400
/** Same limits the contract enforces, checked here so the warning comes first. */
const MAX_RENTS = 3n
const MAX_LEASE = 3_650 * DAY

type Where = 'remote' | 'here'
type Step = 'home' | 'people' | 'photos' | 'invites' | 'review'

interface LeaseDraft {
  step: Step
  property: string
  rent: string
  deposit: string
  endDate: string
  names: Record<Role, string>
  where: Record<Guest, Where | null>
  /** What the remote person sent back: a reply link or just an address. */
  replies: Record<Guest, string>
  /** Whether the invitation was handed to the share sheet or copied. */
  invited: Partial<Record<Guest, boolean>>
  photos: Draft
  windows: WindowChoice
  days: WindowDays
}

const EMPTY: LeaseDraft = {
  step: 'home',
  property: '',
  rent: '',
  deposit: '',
  endDate: '',
  names: { landlord: '', tenant: '', resolver: '' },
  where: { tenant: null, resolver: null },
  replies: { tenant: '', resolver: '' },
  invited: {},
  photos: { files: [], note: '' },
  windows: 'standard',
  days: STANDARD_DAYS,
}

const remoteGuests = ({ where }: Pick<LeaseDraft, 'where'>) =>
  GUESTS.filter((guest) => where[guest] === 'remote')

/** Invitations come last, so nobody waits for a reply before filling in the rest. */
const stepsOf = ({ where }: LeaseDraft): Step[] => [
  'home',
  'people',
  'photos',
  // Counted until everyone turns out to share this device, so the total never grows.
  ...(GUESTS.some((guest) => where[guest] !== 'here') ? (['invites'] as const) : []),
  'review',
]

const NOT_A_REPLY = 'This is not their reply. Copy the whole link they sent.'

const GUEST_NAMES: Record<Guest, string> = { tenant: 'the tenant', resolver: 'the third party' }

const endOf = (date: string) => Math.floor(new Date(`${date}T23:59:59`).getTime() / 1000)

type Problems = Partial<Record<string, string | null>>

function homeProblems({ property, rent, deposit, endDate }: LeaseDraft): Problems {
  const amount = (text: string) => {
    const value = parseMoney(text)
    if (value === null) return NEEDS.money
    return value === 0n ? NEEDS.positive : null
  }
  const cap = (parseMoney(rent) ?? 0n) * MAX_RENTS
  const above = cap > 0n && (parseMoney(deposit) ?? 0n) > cap
  const length = endOf(endDate) - Date.now() / 1000
  const date = () => {
    // An unreadable date gives NaN, which fails this comparison too.
    if (!(length > 0)) return 'Choose a date in the future.'
    return length > MAX_LEASE ? 'Choose a date within 10 years.' : null
  }
  return {
    property: property.trim() ? null : 'Give the home a name you will both recognise.',
    rent: amount(rent),
    deposit: amount(deposit) ?? (above ? `At most ${formatMoney(cap)}, which is 3 months of rent.` : null),
    endDate: date(),
  }
}

/** The account each person will use, or an empty string while it is not known. */
function addressesOf(draft: LeaseDraft): Record<Role, string> {
  const own = loadAccounts()
  const guest = (role: Guest) =>
    draft.where[role] === 'here'
      ? (own?.[role].publicKey() ?? '')
      : parseReply(role, draft.replies[role])
  return {
    landlord: own?.landlord.publicKey() ?? '',
    tenant: guest('tenant'),
    resolver: guest('resolver'),
  }
}

function peopleProblems(draft: LeaseDraft): Problems {
  const problems: Problems = {}
  for (const role of ROLES) {
    const twin = ROLES.slice(0, ROLES.indexOf(role)).find((earlier) =>
      sameName(draft.names[earlier], draft.names[role]),
    )
    const taken = twin && `${twin === 'landlord' ? 'You have' : 'The tenant has'} the same name. Add a last name or a nickname, so nobody is mixed up.`
    problems[`name-${role}`] = draft.names[role].trim() ? taken : 'Enter a name.'
  }
  for (const guest of GUESTS) {
    problems[`where-${guest}`] = draft.where[guest] ? null : 'Choose one.'
  }
  return problems
}

function inviteProblems(draft: LeaseDraft): Problems {
  const problems: Problems = {}
  const addresses = addressesOf(draft)
  for (const guest of remoteGuests(draft)) {
    const address = addresses[guest]
    const taken = ROLES.some((role) => role !== guest && addresses[role] === address)
    if (!StrKey.isValidEd25519PublicKey(address)) {
      problems[`reply-${guest}`] = draft.replies[guest]
        ? NOT_A_REPLY
        : 'Their reply is needed before you can go on.'
    } else if (taken) {
      problems[`reply-${guest}`] = 'This account already belongs to someone else in this agreement.'
    }
  }
  return problems
}

const photoProblems = ({ photos }: LeaseDraft): Problems => {
  if (isEmpty(photos)) return { photos: NEEDS.evidence }
  return { photos: filesProblem(photos) }
}

const PROBLEMS: Record<Step, (draft: LeaseDraft) => Problems> = {
  home: homeProblems,
  people: peopleProblems,
  photos: photoProblems,
  invites: inviteProblems,
  review: ({ windows, days }) => ({ days: windowsOf(windows, days) ? null : 'Complete the deadlines.' }),
}
const isReady = (step: Step, draft: LeaseDraft) => !Object.values(PROBLEMS[step](draft)).some(Boolean)

/** A reply link that was opened, and whether it still holds a complete account. */
interface Arrival {
  guest: Guest
  whole: boolean
}

export function StartLease({ invite }: { invite: Invite }) {
  const [draft, update, discard] = useDraft<LeaseDraft>(scoped('new-lease'), EMPTY)
  const [arrived, setArrived] = useState<Arrival | null>(null)
  const loaded = draft !== null

  // A reply link opens the same form again, with that person's account filled in.
  useEffect(() => {
    if (!draft) return
    const guest = GUESTS.find((role) => invite[role])
    if (!guest || arrived) return
    // Runs once per link, when the saved form is there to receive it.
    const reply = invite[guest] ?? ''
    const whole = StrKey.isValidEd25519PublicKey(reply)
    // oxlint-disable-next-line react/set-state-in-effect
    setArrived({ guest, whole })
    // A link cut short in a chat must not replace a good reply.
    if (!whole) return
    const replied: LeaseDraft = {
      ...draft,
      where: { ...draft.where, [guest]: 'remote' },
      replies: { ...draft.replies, [guest]: reply },
    }
    const missing = stepsOf(replied).find((step) => !isReady(step, replied))
    update({ ...replied, step: missing ?? 'invites' })
    // oxlint-disable-next-line react/exhaustive-deps
  }, [loaded])

  const expected = GUESTS.some((role) => invite[role])
  if (!draft || (expected && !arrived)) {
    return <p className="page loading" role="status">Loading…</p>
  }
  return <Wizard draft={draft} update={update} discard={discard} arrived={arrived} />
}

interface StepProps {
  draft: LeaseDraft
  update: (change: Partial<LeaseDraft>) => void
  problems: Problems
}

function Wizard({
  draft,
  update,
  discard,
  arrived,
}: Omit<StepProps, 'problems'> & { discard: () => void; arrived: Arrival | null }) {
  const form = useRef<HTMLFormElement>(null)
  const [tried, setTried] = useState(false)
  const steps = stepsOf(draft)
  const step = steps.includes(draft.step) ? draft.step : 'people'
  const position = steps.indexOf(step)

  const { to, leave } = useSteps('new-lease', steps.slice(0, position + 1), (next) => {
    setTried(false)
    update({ step: next as Step })
  })
  const go = (next: Step) => to(next)

  // Listed on the home page, so that waiting for a reply does not mean keeping this open.
  const home = draft.property.trim()
  const pending = remoteGuests(draft)
    .filter((guest) => draft.invited[guest] && !draft.replies[guest])
    .map((guest) => draft.names[guest].trim() || GUEST_NAMES[guest])
    .join('\n')
  useEffect(() => {
    if (home) saveUnfinished({ home, waitingFor: pending ? pending.split('\n') : [] })
  }, [home, pending])

  const forward = (event: FormEvent) => {
    event.preventDefault()
    if (!isReady(step, draft)) {
      setTried(true)
      focusFirstError(form.current)
      return
    }
    // Back to the summary when only one part was being changed.
    const next = steps.slice(position + 1).find((name) => name === 'review' || !isReady(name, draft))
    go(next ?? 'review')
  }

  const props = { draft, update, problems: tried ? PROBLEMS[step](draft) : {} }
  return (
    <div className="page page-form">
      <p className="step-count">
        Step {position + 1} of {steps.length}
      </p>
      {arrived && !arrived.whole && (
        <p className="notice notice-bad">
          <strong>This reply link is incomplete.</strong> Ask{' '}
          {draft.names[arrived.guest] || GUEST_NAMES[arrived.guest]} to send it again. Nothing was changed.
        </p>
      )}
      {arrived?.whole && step !== 'review' && (
        <p className="notice notice-good">
          <strong>{start(draft.names[arrived.guest] || GUEST_NAMES[arrived.guest])} replied.</strong>{' '}
          {step === 'invites' ? 'Their reply is filled in below.' : 'Their reply is saved. Now complete the lease.'}
        </p>
      )}
      {step === 'review' ? (
        <Review
          draft={draft}
          update={update}
          go={go}
          onPublished={(id) => {
            discard()
            saveUnfinished(null)
            leave(`#/agreement/${id}`)
          }}
        />
      ) : (
        <form ref={form} key={step} onSubmit={forward} noValidate>
          {step === 'home' && <HomeStep {...props} />}
          {step === 'people' && <PeopleStep {...props} />}
          {step === 'photos' && <PhotosStep {...props} />}
          {step === 'invites' && <InvitesStep {...props} />}
          <div className="buttons">
            <Button type="submit">Continue</Button>
            {position > 0 && (
              <Button variant="quiet" onClick={() => go(steps[position - 1])}>
                Back
              </Button>
            )}
          </div>
        </form>
      )}
    </div>
  )
}

function tomorrow(): string {
  const date = new Date(Date.now() + DAY * 1000)
  const pad = (value: number) => value.toString().padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

function HomeStep({ draft, update, problems }: StepProps) {
  const rent = parseMoney(draft.rent)
  return (
    <>
      <StepHeading level={1}>The home and the rent</StepHeading>
      <Field
        label="Name of the home"
        hint="For example, Apartment 4B. Only the people you send it to will see it."
        maxLength={MAX_LABEL}
        value={draft.property}
        error={problems.property}
        onChange={(event) => update({ property: event.target.value })}
      />
      <div className="field-pair">
        <MoneyField
          label="Monthly rent"
          value={draft.rent}
          error={problems.rent}
          onChange={(value) => update({ rent: value })}
        />
        <MoneyField
          label="Deposit"
          value={draft.deposit}
          error={problems.deposit}
          onChange={(value) => update({ deposit: value })}
        />
      </div>
      <p className="hint" role="status">
        {rent && !problems.deposit ? `The deposit can be up to ${formatMoney(rent * MAX_RENTS)}, which is 3 months of rent.` : ''}
      </p>
      <Field
        label="Last day of the lease"
        type="date"
        min={tomorrow()}
        value={draft.endDate}
        error={problems.endDate}
        onChange={(event) => update({ endDate: event.target.value })}
      />
    </>
  )
}

function PeopleStep({ draft, update, problems }: StepProps) {
  const setName = (role: Role, name: string) => update({ names: { ...draft.names, [role]: name } })
  return (
    <>
      <StepHeading level={1}>The people</StepHeading>
      <Field
        label="Your name"
        hint="You are the landlord."
        maxLength={MAX_LABEL}
        value={draft.names.landlord}
        error={problems['name-landlord']}
        onChange={(event) => setName('landlord', event.target.value)}
      />
      {GUESTS.map((guest) => (
        <section key={guest} className="person">
          <Field
            label={guest === 'tenant' ? "Tenant's name" : "Third party's name"}
            hint={
              guest === 'resolver'
                ? 'Someone you both trust. They only decide amounts you disagree on.'
                : undefined
            }
            maxLength={MAX_LABEL}
            value={draft.names[guest]}
            error={problems[`name-${guest}`]}
            onChange={(event) => setName(guest, event.target.value)}
          />
          <Choices<Where>
            legend={`Where will ${draft.names[guest].trim() || GUEST_NAMES[guest]} use Twindoor?`}
            options={[
              { value: 'remote', label: 'On their own device' },
              { value: 'here', label: 'On this device', detail: 'We share it, or I am trying things out.' },
            ]}
            value={draft.where[guest]}
            error={problems[`where-${guest}`]}
            onChange={(where) => update({ where: { ...draft.where, [guest]: where } })}
          />
        </section>
      ))}
    </>
  )
}

/** Their account has to exist before the terms can name it: one link out, one link back. */
function InvitesStep({ draft, update, problems }: StepProps) {
  const guests = remoteGuests(draft)
  const names = guests.map((guest) => draft.names[guest].trim() || GUEST_NAMES[guest])
  const waiting = guests.some((guest) => draft.invited[guest] && !draft.replies[guest])
  return (
    <>
      <StepHeading level={1}>Invite {names.join(' and ')}</StepHeading>
      <p>
        They open your link, accept, and send you a link back. Open that link, or paste it here.
      </p>
      {guests.map((guest, index) => (
        <Invitation
          key={guest}
          guest={guest}
          name={names[index]}
          url={joinLink(guest, draft.names.landlord, draft.property)}
          invited={Boolean(draft.invited[guest])}
          onInvited={() => update({ invited: { ...draft.invited, [guest]: true } })}
          reply={draft.replies[guest]}
          error={problems[`reply-${guest}`]}
          onReply={(reply) => update({ replies: { ...draft.replies, [guest]: reply } })}
        />
      ))}
      <p className="hint" role="status">
        {waiting ? 'You can close this page. Your lease is saved, and listed on the home page.' : ''}
      </p>
    </>
  )
}

function Invitation({
  guest,
  name,
  url,
  invited,
  onInvited,
  reply,
  error,
  onReply,
}: {
  guest: Guest
  name: string
  url: string
  invited: boolean
  onInvited: () => void
  reply: string
  error?: string | null
  onReply: (reply: string) => void
}) {
  const address = parseReply(guest, reply)
  const valid = StrKey.isValidEd25519PublicKey(address)
  const received = valid && !error
  const heading = (
    <h2 className="invitation-head">
      {start(name)}
      <span className={received ? 'tag tag-good' : 'tag'}>
        {received && 'Reply received'}
        {!received && (invited ? 'Invited, no reply yet' : 'Not invited yet')}
      </span>
    </h2>
  )
  if (received) {
    return (
      <section className="invitation">
        {heading}
        <CodeCheck address={address}>
          Ask {name} which code they see. If it is different, the reply was changed on the way.
        </CodeCheck>
        <Button variant="quiet" onClick={() => onReply('')}>
          Use a different reply
        </Button>
      </section>
    )
  }
  return (
    <section className="invitation">
      {heading}
      <SendLink
        variant="secondary"
        label={invited ? `Send the invitation again` : `Invite ${name}`}
        text="Join our deposit agreement on Twindoor. Open this link, then send me the link it gives you."
        url={url}
        onSent={onInvited}
      />
      <Field
        label={`Reply from ${name}`}
        value={reply}
        placeholder="Paste their link here"
        error={error ?? (reply && !valid ? NOT_A_REPLY : null)}
        onChange={(event) => onReply(event.target.value)}
      />
    </section>
  )
}

function PhotosStep({ draft, update, problems }: StepProps) {
  return (
    <>
      <StepHeading level={1}>Move-in photos</StepHeading>
      <EvidencePicker
        label="How does the home look today?"
        hint={`${draft.names.tenant.trim() || 'The tenant'} agrees to these photos when paying the deposit. They cannot be changed later.`}
        noteLabel="What the photos do not show (optional)"
        draft={draft.photos}
        error={problems.photos}
        onChange={(photos) => update({ photos })}
      />
    </>
  )
}

function Row({
  label,
  children,
  onChange,
}: {
  label: string
  children: ReactNode
  onChange?: () => void
}) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{children}</dd>
      {onChange && (
        <button type="button" className="text-link" onClick={onChange}>
          Change <span className="visually-hidden">{label.toLowerCase()}</span>
        </button>
      )}
    </div>
  )
}

function Review({
  draft,
  update,
  go,
  onPublished,
}: Omit<StepProps, 'problems'> & { go: (step: Step) => void; onPublished: (id: number) => void }) {
  const { setAccounts } = useApp()
  const { busy, error, run } = useTask()
  const [opening, setOpening] = useState(false)
  const windows = windowsOf(draft.windows, draft.days)
  const steps = stepsOf(draft)
  const incomplete = steps.find((step) => !isReady(step, draft))
  const rent = parseMoney(draft.rent) ?? 0n
  const deposit = parseMoney(draft.deposit) ?? 0n
  const names = Object.fromEntries(
    ROLES.map((role) => [role, draft.names[role].trim()]),
  ) as Record<Role, string>
  const place = (guest: Guest) => (draft.where[guest] === 'here' ? 'this device' : 'their own device')

  const publish = (event: FormEvent) => {
    event.preventDefault()
    if (incomplete || !windows) return
    void run(async () => {
      setOpening(true)
      const here = ROLES.filter((role) => role === 'landlord' || draft.where[role] === 'here')
      const accounts = await prepareAccounts(here)
      setAccounts(accounts)
      setOpening(false)
      const entry_inspection = await saveEvidence(await createEvidence('entry', draft.photos))
      const { hash, value: id } = await chain.create(accounts.landlord, {
        ...addressesOf(draft),
        monthly_rent: rent,
        deposit,
        end_date: BigInt(endOf(draft.endDate)),
        windows: {
          proposal: BigInt(windows.landlord),
          response: BigInt(windows.tenant),
          decision: BigInt(windows.resolver),
        },
        entry_inspection,
      })
      saveLabels(id, { property: draft.property.trim(), names })
      addHistory(id, { action: 'create', role: 'landlord', hash, at: Date.now() })
      setActingIn(id, 'landlord')
      onPublished(id)
    })
  }

  return (
    <form onSubmit={publish}>
      <StepHeading level={1}>Check and publish</StepHeading>
      <dl className="rows rows-change">
        <Row label="Home and rent" onChange={() => go('home')}>
          {draft.property}
          <br />
          Deposit of {formatMoney(deposit)}, rent of {formatMoney(rent)}
          <br />
          {draft.endDate && `Until ${formatDate(endOf(draft.endDate))}`}
        </Row>
        <Row label="People" onChange={() => go('people')}>
          {names.landlord}, landlord
          <br />
          {names.tenant}, tenant, on {place('tenant')}
          <br />
          {names.resolver}, third party, on {place('resolver')}
        </Row>
        <Row label="Move-in photos" onChange={() => go('photos')}>
          <EvidenceBody
            evidence={{
              kind: 'entry',
              salt: '',
              note: draft.photos.note,
              files: draft.photos.files.map((file, index) => ({
                name: file.name,
                type: file.type,
                sha256: `${index}`,
                blob: file,
              })),
            }}
          />
        </Row>
        <Row label="Time to reply at move-out">
          {draft.windows === 'quick' && windows
            ? `${formatWindow(windows.landlord)} for each person`
            : ROLES.map(
                (role) => `${names[role]}: ${windows ? formatWindow(windows[role]) : 'not set'}`,
              ).join('. ')}
          <details className="inline-fold">
            <summary>Change deadlines</summary>
            <Choices
              legend="How long does each person get?"
              options={[
                { value: 'standard', label: '10, 10 and 15 days' },
                { value: 'custom', label: 'Choose the days' },
                { value: 'quick', label: '3 minutes each', detail: 'To see the whole process quickly.' },
              ]}
              value={draft.windows}
              onChange={(value) => update({ windows: value })}
            />
            {draft.windows === 'custom' && (
              <fieldset className="field-row">
                <legend className="hint">Days for each person, from 1 to {MAX_WINDOW_DAYS}</legend>
                {ROLES.map((role) => (
                  <Field
                    key={role}
                    label={names[role] || ROLE_NAMES[role]}
                    inputMode="numeric"
                    maxLength={2}
                    value={draft.days[role]}
                    error={parseDays(draft.days[role]) ? null : `1 to ${MAX_WINDOW_DAYS}`}
                    onChange={(event) =>
                      update({ days: { ...draft.days, [role]: event.target.value } })
                    }
                  />
                ))}
              </fieldset>
            )}
          </details>
        </Row>
      </dl>
      <p>
        Terms cannot change once published. No money moves until {names.tenant || 'the tenant'} pays
        the deposit.
      </p>
      <Submit
        label="Publish agreement"
        wait={opening ? 'Getting things ready. This takes about 10 seconds.' : undefined}
        busy={busy}
        error={error}
        blocked={
          incomplete === 'review'
            ? `Set each deadline from 1 to ${MAX_WINDOW_DAYS} days.`
            : incomplete && 'Something is missing. Use Change to complete it.'
        }
      />
      <Button variant="quiet" onClick={() => go(steps[steps.length - 2])}>
        Back
      </Button>
    </form>
  )
}
