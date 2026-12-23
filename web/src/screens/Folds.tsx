import { useState } from 'react'
import { takeFiles } from '../app/forms'
import { useEvidence, useTask } from '../app/hooks'
import { AddPhotoFile, EvidenceBody } from '../components/Evidence'
import { Button, ErrorNote, ExternalLink } from '../components/ui'
import { Status, type Agreement } from '../contracts/escrow'
import { CATEGORIES, FAST_CLOCK, ROLE_NAMES } from '../copy'
import { chain } from '../lib/chain'
import { deployment, explorer } from '../lib/deployment'
import { findMatchingFile, toHex } from '../lib/evidence'
import { formatDate, formatDateTime, formatWindow } from '../lib/format'
import { formatMoney } from '../lib/money'
import { start, type Names } from '../lib/parties'
import { addHistory, historyOf, type HistoryAction } from '../lib/storage'
import { isLongLease, ROLES } from '../lib/turn'
import type { CardProps } from './cards/shared'

interface Shown {
  title: string
  hash: Uint8Array
  /** When it was recorded, in seconds; 0 when the ledger does not say. */
  at: number
}

/** Everything the agreement has a record of, in the order it happened. */
function recordsOf(agreement: Agreement, names: Names): Shown[] {
  const { terms, entry_notes, activated_at, landlord_exit, tenant_exit, items, rationale } = agreement
  const { landlord, tenant, resolver } = names
  const all: [string, Uint8Array | null, bigint][] = [
    ['Move-in', terms.entry_inspection, activated_at],
    [`Move-in notes by ${tenant}`, entry_notes, activated_at],
    [`Move-out, by ${landlord}`, landlord_exit.hash, landlord_exit.recorded_at],
    [`Move-out, by ${tenant}`, tenant_exit.hash, tenant_exit.recorded_at],
    ...items.flatMap((item, index): [string, Uint8Array | null, bigint][] => {
      const name = `${CATEGORIES[item.category]}, deduction ${index + 1}`
      return [
        [`${name}, by ${landlord}`, item.evidence, 0n],
        [`${name}, by ${tenant}`, item.counter_evidence, 0n],
      ]
    }),
    [`Reasons, by ${resolver}`, rationale, 0n],
  ]
  return all.flatMap(([title, hash, at]) => (hash ? [{ title, hash, at: Number(at) }] : []))
}

function Record({ title, hash, at }: Shown) {
  const { evidence } = useEvidence(hash)
  return (
    <section>
      <h3>{title}</h3>
      {at > 0 && <p className="hint">Recorded on {formatDateTime(at)}</p>}
      <EvidenceBody evidence={evidence} />
    </section>
  )
}

export function PhotosFold({
  id,
  agreement,
  names,
  onLabels,
}: Pick<CardProps, 'id' | 'agreement' | 'names' | 'onLabels'>) {
  const records = recordsOf(agreement, names)
  return (
    <details className="fold">
      <summary>Photos and notes</summary>
      {records.map((record, index) => (
        <Record key={index} {...record} />
      ))}
      <section>
        <h3>Did someone send you a photo file?</h3>
        <AddPhotoFile id={id} agreement={agreement} onLabels={onLabels} />
      </section>
    </details>
  )
}

const DID: Record<HistoryAction, string> = {
  create: 'published the agreement',
  cancel: 'cancelled the agreement',
  accept: 'agreed to the move-in photos and paid the deposit',
  requestEnd: 'asked to end the lease',
  recordExit: 'added move-out photos',
  propose: 'settled what to request at move-out',
  respond: 'answered the deductions',
  decide: 'decided the contested amount',
  executeTimeout: 'moved the agreement along after a missed deadline',
  keepAlive: 'renewed the public record',
}

export function ActivityFold({
  id,
  names,
  prepared = false,
}: Pick<CardProps, 'id' | 'names'> & { prepared?: boolean }) {
  const entries = historyOf(id)
  return (
    <details className="fold">
      <summary>Activity</summary>
      {entries.length === 0 && <p>Nothing was done from this browser yet.</p>}
      <ol className="activity">
        {entries.map((entry) => (
          <li key={entry.hash}>
            {entry.role ? start(names[entry.role]) : 'Someone'} {DID[entry.action]}
            <small>{formatDateTime(entry.at / 1000)}</small>
          </li>
        ))}
      </ol>
      {entries.length > 0 && (
        <p className="hint">
          Shows what was done from this browser.
          {prepared && ' Twindoor did the steps up to the end of the lease for you, in this sample.'}
        </p>
      )}
    </details>
  )
}

export function TermsFold({ agreement, names }: Pick<CardProps, 'agreement' | 'names'>) {
  const { terms } = agreement
  const { proposal, response, decision } = terms.windows
  const rows: [string, string][] = [
    ['Deposit', formatMoney(terms.deposit)],
    ['Monthly rent', formatMoney(terms.monthly_rent)],
    ['Agreed last day', formatDate(Number(terms.end_date))],
    [`${start(names.landlord)} has`, `${formatWindow(Number(proposal))} to return or request`],
    [`${start(names.tenant)} has`, `${formatWindow(Number(response))} to answer`],
    [`${start(names.resolver)} has`, `${formatWindow(Number(decision))} to decide`],
    ['Earnings on the deposit', `All to ${names.tenant}, at 6% a year (${FAST_CLOCK}).`],
  ]
  return (
    <details className="fold">
      <summary>Terms</summary>
      <dl className="rows">
        {rows.map(([label, value], index) => (
          <div key={index}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <p className="hint">Terms cannot change once published. This version cannot extend a lease.</p>
    </details>
  )
}

/** The code on the public record next to the files here, and a way to test any other file. */
function Proof({ title, hash }: Shown) {
  const { evidence, intact } = useEvidence(hash)
  const [checked, setChecked] = useState<{ name: string | null } | null>(null)
  return (
    <section>
      <h3>{title}</h3>
      <code>{toHex(hash)}</code>
      {evidence === null && <p className="hint">The files are not on this device.</p>}
      {evidence && intact !== null && (
        <p className={intact ? 'verdict-ok' : 'verdict-bad'}>
          {intact
            ? 'The files on this device match the public record.'
            : 'The files on this device do not match the public record.'}
        </p>
      )}
      {evidence && evidence.files.length > 0 && (
        <label className="text-link file-link">
          <input
            type="file"
            className="visually-hidden"
            onChange={(event) => {
              const [file] = takeFiles(event)
              if (file) void findMatchingFile(evidence, file).then((name) => setChecked({ name }))
            }}
          />
          Check a file<span className="visually-hidden"> against {title}</span>
        </label>
      )}
      <p role="status" className={checked?.name ? 'verdict-ok' : 'verdict-bad'}>
        {checked &&
          (checked.name
            ? `This is the same file that was recorded (${checked.name}).`
            : 'This file is different from the recorded ones. Large photos are recorded as smaller copies, so their originals differ too.')}
      </p>
    </section>
  )
}

function Renew({ id, signer, me }: Pick<CardProps, 'id' | 'signer' | 'me'>) {
  const { busy, error, run } = useTask()
  const [renewed, setRenewed] = useState(false)
  return (
    <section>
      <h3>Keep the record active</h3>
      <p>
        The network archives records left unused for about 30 days. Nothing is lost, and an archived
        record can be restored. Renewing moves no money and changes no terms.
      </p>
      <Button
        variant="secondary"
        disabled={busy}
        onClick={() =>
          void run(async () => {
            const { hash } = await chain.keepAlive(signer, id)
            addHistory(id, { action: 'keepAlive', role: me, hash, at: Date.now() })
            setRenewed(true)
          })
        }
      >
        {busy ? 'Sending…' : 'Renew for 30 days'}
      </Button>
      <p role="status" className="verdict-ok">
        {renewed && 'Renewed for 30 days.'}
      </p>
      <ErrorNote error={error} />
    </section>
  )
}

export function VerificationFold({
  id,
  agreement,
  names,
  now,
  me,
  signer,
}: Pick<CardProps, 'id' | 'agreement' | 'names' | 'now'> &
  Partial<Pick<CardProps, 'me' | 'signer'>>) {
  const { terms, status } = agreement
  return (
    <details className="fold">
      <summary>Verification</summary>
      <p>
        This is agreement {id} on the Stellar test network. Each set of photos has a code there. The
        code shows that nothing was changed, not that a photo is truthful.
      </p>
      {recordsOf(agreement, names).map((record, index) => (
        <Proof key={index} {...record} />
      ))}
      <section>
        <h3>Accounts</h3>
        <dl className="rows">
          {ROLES.map((role) => (
            <div key={role}>
              <dt>{ROLE_NAMES[role]}</dt>
              <dd>
                <code>{terms[role]}</code>
              </dd>
            </div>
          ))}
        </dl>
      </section>
      <section>
        <h3>Public record</h3>
        <ul className="links">
          {deployment && (
            <li>
              <ExternalLink href={explorer.contract(deployment.escrow)}>
                The program that holds the deposit
              </ExternalLink>
            </li>
          )}
          {historyOf(id).map(({ hash, action, role }) => (
            <li key={hash}>
              <ExternalLink href={explorer.tx(hash)}>
                {role ? start(names[role]) : 'Someone'} {DID[action]}
              </ExternalLink>
            </li>
          ))}
        </ul>
      </section>
      {me && signer && status === Status.Active && isLongLease(agreement, now) && (
        <Renew id={id} signer={signer} me={me} />
      )}
    </details>
  )
}
