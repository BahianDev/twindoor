import { StrKey } from '@stellar/stellar-sdk'
import { useEffect, useState, type FormEvent } from 'react'
import { useApp } from '../app/context'
import { useTask } from '../app/hooks'
import { CodeCheck, SendLink } from '../components/Share'
import { Button, ErrorNote, Field, StepHeading } from '../components/ui'
import { accountExists, prepareAccounts } from '../lib/accounts'
import { localRoute, replyLink, type Guest, type Invitation } from '../lib/links'
import { start } from '../lib/parties'
import { invitationStep, saveInvitationStep, type InvitationStep } from '../lib/storage'

/** What each person takes on, told before they answer. */
const TASKS: Record<Guest, string> = {
  tenant:
    'You would pay the deposit into an agreement you both share, not to the landlord. You read the terms and the move-in photos before you pay anything.',
  resolver:
    'You would decide only the amounts the landlord and the tenant disagree on. You are not paid, and you never hold the money.',
}
const PARTS: Record<Guest, string> = { tenant: 'the tenant', resolver: 'the third party' }
const LAST: Record<Guest, string> = {
  tenant: 'read the terms, then pay the deposit',
  resolver: 'read the terms, and decide only if you are asked',
}

export function Join({ invitation }: { invitation: Invitation | null }) {
  const [link, setLink] = useState('')
  const [error, setError] = useState<string | null>(null)

  if (invitation) return <Reply {...invitation} />

  const open = (event: FormEvent) => {
    event.preventDefault()
    const route = localRoute(link)
    if (route) location.hash = route
    else setError('This is not a Twindoor link. Copy the whole link from the message.')
  }

  return (
    <div className="page page-form">
      <h1>Join an agreement</h1>
      <form onSubmit={open} noValidate>
        <Field
          label="Paste the link you received"
          type="url"
          value={link}
          error={error}
          onChange={(event) => setLink(event.target.value)}
        />
        <Button type="submit">Open</Button>
      </form>
      <section>
        <h2>No link yet?</h2>
        <p>You can also send your reply to the landlord before they invite you.</p>
        <div className="buttons">
          <a className="button button-secondary" href="#/join?as=tenant">
            I am the tenant
          </a>
          <a className="button button-secondary" href="#/join?as=resolver">
            I am the third party
          </a>
        </div>
      </section>
    </div>
  )
}

/** One button gets the reply ready, the next sends it. The names come from the link. */
function Reply({ guest, from, home }: Invitation) {
  const { accounts, setAccounts } = useApp()
  const { busy, error, run } = useTask()
  const address = accounts?.[guest].publicKey() ?? null
  const [open, setOpen] = useState(false)
  const landlord = from || 'the landlord'
  const invitation = JSON.stringify([guest, from, home])
  const [step, setStep] = useState(() => invitationStep(invitation))
  const reach = (next: InvitationStep) => {
    saveInvitationStep(invitation, next)
    setStep(next)
  }
  const sent = step === 'sent'

  useEffect(() => {
    if (!address) return
    let current = true
    accountExists(address).then(
      (exists) => current && setOpen(exists),
      // The button below opens it again and reports a network failure itself.
      () => {},
    )
    return () => {
      current = false
    }
  }, [address])

  const prepare = () =>
    void run(async () => {
      // Someone who joined before already has all they need.
      if (!open) setAccounts(await prepareAccounts([guest]))
      setOpen(true)
      reach('accepted')
    })

  const ready = step !== null && open && address !== null && StrKey.isValidEd25519PublicKey(address)
  const position = ready ? (sent ? 3 : 2) : 1
  return (
    <div className="page page-form">
      <p className="step-count">Step {position} of 3</p>
      <h1>
        {start(landlord)} invites you to be {PARTS[guest]}
        {home && ` ${guest === 'tenant' ? 'of' : 'for'} ${home}`}
      </h1>
      {!ready && (
        <>
          <p>{TASKS[guest]}</p>
          <div className="submit">
            <Button onClick={prepare} disabled={busy}>
              {busy ? 'Getting your reply ready…' : 'Accept the invitation'}
            </Button>
            <p className="hint" role="status">
              {busy ? 'This takes about 10 seconds.' : ''}
            </p>
            <ErrorNote error={error} />
          </div>
          <p className="hint">
            No sign-up, wallet or money needed. Your place in the agreement is kept in this browser,
            so keep using it. Next, you send your reply to {landlord}.
          </p>
        </>
      )}
      {ready && (
        <section>
          <StepHeading key={position}>
            {sent ? `Now wait for ${landlord}` : `Send your reply to ${landlord}`}
          </StepHeading>
          <p>
            {sent
              ? `Next, ${landlord} sends you a link to the agreement. Open it in this browser to ${LAST[guest]}.`
              : `Without it, ${landlord} cannot add you. Nothing is agreed or paid yet.`}
          </p>
          <SendLink
            variant={sent ? 'secondary' : 'primary'}
            label={sent ? 'Send it again' : `Send my reply to ${landlord}`}
            text="Here is my reply to your invitation on Twindoor. Open this link."
            url={replyLink(guest, address)}
            onSent={() => reach('sent')}
          />
          <CodeCheck address={address}>
            {start(landlord)} should see this same code. If theirs is different, your reply was changed
            on the way.
          </CodeCheck>
        </section>
      )}
    </div>
  )
}
