import { useId, useState, type ChangeEvent } from 'react'
import { useApp } from '../app/context'
import { useTask } from '../app/hooks'
import type { Agreement } from '../contracts/escrow'
import type { Accounts } from '../lib/accounts'
import { exportEvidence, importEvidence, type Imported } from '../lib/evidencePackage'
import { agreementLink, inviteLink, type Guest } from '../lib/links'
import { Button, ErrorNote } from './ui'

/** The text stays selectable, for browsers that refuse access to the clipboard. */
function CopyField({ label, value }: { label: string; value: string }) {
  const { t } = useApp()
  const id = useId()
  const [copied, setCopied] = useState<boolean | null>(null)
  const copy = () =>
    navigator.clipboard.writeText(value).then(
      () => setCopied(true),
      () => setCopied(false),
    )
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="copy-field">
        <input id={id} readOnly value={value} onFocus={(event) => event.target.select()} />
        <Button variant="secondary" aria-label={`${t.share.copy}: ${label}`} onClick={() => void copy()}>
          {t.share.copy}
        </Button>
      </div>
      <p className="hint" role="status">
        {copied === null ? '' : copied ? t.share.copied : t.share.copyByHand}
      </p>
    </div>
  )
}

/** For the tenant or the third party who joins from their own device. */
export function JoinFromHere({ accounts }: { accounts: Accounts }) {
  const { t } = useApp()
  const [guest, setGuest] = useState<Guest>('tenant')
  const address = accounts[guest].publicKey()
  return (
    <details>
      <summary>{t.share.title}</summary>
      <div className="details-body">
        <p>{t.share.intro}</p>
        <div className="choices" role="radiogroup" aria-label={t.share.who}>
          {(['tenant', 'resolver'] as const).map((option) => (
            <label key={option} className="choice">
              <input
                type="radio"
                name="guest"
                checked={guest === option}
                onChange={() => setGuest(option)}
              />
              <strong>{t.share.iAm[option]}</strong>
            </label>
          ))}
        </div>
        <CopyField key={`link-${guest}`} label={t.share.invite} value={inviteLink(guest, address)} />
        <CopyField key={`address-${guest}`} label={t.share.address} value={address} />
        <p className="hint">{t.share.publicOnly}</p>
      </div>
    </details>
  )
}

export function AgreementLink({ id }: { id: number }) {
  const { t } = useApp()
  return (
    <section>
      <h2>{t.share.agreementTitle}</h2>
      <CopyField label={t.share.agreementLink} value={agreementLink(id)} />
      <p className="hint">{t.share.publicOnly}</p>
    </section>
  )
}

function download(file: Blob, name: string) {
  const url = URL.createObjectURL(file)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  // The browser reads the file after the click returns.
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

type Outcome = { exported: boolean } | Imported

export function EvidenceExchange({ id, agreement }: { id: number; agreement: Agreement }) {
  const { t } = useApp()
  const { busy, error, run } = useTask()
  const [outcome, setOutcome] = useState<Outcome | null>(null)

  const send = () =>
    void run(async () => {
      setOutcome(null)
      const file = await exportEvidence(agreement)
      if (file) download(file, `caucao-clara-${id}.json`)
      setOutcome({ exported: file !== null })
    })

  const receive = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    void run(async () => {
      setOutcome(null)
      setOutcome(await importEvidence(agreement, file))
    })
  }

  return (
    <section>
      <h2>{t.exchange.title}</h2>
      <p>{t.exchange.intro}</p>
      <p className="warning">{t.exchange.warning}</p>
      <div className="exchange">
        <Button variant="secondary" onClick={send} disabled={busy}>
          {t.exchange.export}
        </Button>
        <label className="file-button">
          <input
            type="file"
            accept=".json,application/json"
            className="visually-hidden"
            disabled={busy}
            onChange={receive}
          />
          {t.exchange.import}
        </label>
      </div>
      <div role="status">
        {outcome && 'exported' in outcome && (
          <p className="verdict">{outcome.exported ? t.exchange.exported : t.exchange.nothing}</p>
        )}
        {outcome && 'added' in outcome && (
          <>
            {outcome.refused > 0 && (
              <p className="verdict verdict-bad">{t.exchange.refused(outcome.refused)}</p>
            )}
            {(outcome.added > 0 || outcome.refused === 0) && (
              <p className="verdict verdict-ok">
                {outcome.added > 0 ? t.exchange.added(outcome.added) : t.exchange.upToDate}
              </p>
            )}
          </>
        )}
      </div>
      <ErrorNote error={error} />
    </section>
  )
}
