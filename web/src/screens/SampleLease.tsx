import type { Keypair } from '@stellar/stellar-sdk'
import { useEffect, useState } from 'react'
import { useApp } from '../app/context'
import { ErrorNote, StepHeading } from '../components/ui'
import { Status } from '../contracts/escrow'
import { giveTestMoney, openAccounts, type Accounts, type SetupStep } from '../lib/accounts'
import { chain, type Sent } from '../lib/chain'
import { drawingFile } from '../lib/drawings'
import { toAppError, type AppError } from '../lib/errors'
import { createEvidence } from '../lib/evidence'
import { saveEvidence } from '../lib/evidenceStore'
import {
  QUICK_WINDOW_SECONDS,
  SAMPLE_DEPOSIT,
  SAMPLE_ENTRY_DRAWINGS,
  SAMPLE_ENTRY_NOTE,
  SAMPLE_LABELS,
  SAMPLE_LEASE_SECONDS,
  SAMPLE_RENT,
} from '../lib/sample'
import {
  addHistory,
  readJson,
  saveLabels,
  scoped,
  setActingIn,
  writeJson,
  type HistoryAction,
} from '../lib/storage'
import { ROLES, type Role } from '../lib/turn'

type Step = SetupStep | 'publishing' | 'paying' | 'ending'
type Report = (step: Step) => void
interface Made {
  id: number
  accounts: Accounts
}

const SETUP: [Step, string][] = [
  ['checking', 'Connecting to the test network'],
  ['funding', 'Opening accounts for Ana, Bruno and Carla'],
  ['publishing', 'Publishing the agreement'],
]
const AHEAD: [Step, string][] = [
  ...SETUP,
  ['paying', "Paying Bruno's deposit"],
  ['ending', 'Ending the lease, for Bruno and for Ana'],
]

async function publish(onStep: Report): Promise<Made> {
  const accounts = await openAccounts(ROLES, onStep)
  onStep('publishing')
  const entry = await createEvidence('entry', {
    files: SAMPLE_ENTRY_DRAWINGS.map(drawingFile),
    note: SAMPLE_ENTRY_NOTE,
  })
  const [entry_inspection, now] = await Promise.all([saveEvidence(entry), chain.ledgerTime()])
  const reply = BigInt(QUICK_WINDOW_SECONDS)
  // Two different accounts sign these, so neither has to wait for the other.
  const [{ hash, value: id }] = await Promise.all([
    chain.create(accounts.landlord, {
      landlord: accounts.landlord.publicKey(),
      tenant: accounts.tenant.publicKey(),
      resolver: accounts.resolver.publicKey(),
      monthly_rent: SAMPLE_RENT,
      deposit: SAMPLE_DEPOSIT,
      end_date: BigInt(now + SAMPLE_LEASE_SECONDS),
      windows: { proposal: reply, response: reply, decision: reply },
      entry_inspection,
    }),
    giveTestMoney(accounts.tenant),
  ])
  saveLabels(id, SAMPLE_LABELS)
  addHistory(id, { action: 'create', role: 'landlord', hash, at: Date.now() })
  setActingIn(id, 'tenant')
  return { id, accounts }
}

/** The sample on its way to move-out, so that a retry or a reload goes on from there. */
const UNDER_WAY = () => scoped('sample-ahead')

/** Does what is still missing, one step after the other, and never the same step twice. */
async function publishAhead(onStep: Report): Promise<Made> {
  const started = readJson<number | null>(UNDER_WAY(), null)
  const resume = async (id: number): Promise<Made | null> => {
    const { status } = await chain.get(id)
    return status <= Status.Active ? { id, accounts: await openAccounts(ROLES, onStep) } : null
  }
  const made = (started !== null && (await resume(started))) || (await publish(onStep))
  const { id, accounts } = made
  writeJson(UNDER_WAY(), id)

  const act = async (role: Role, action: HistoryAction, send: (signer: Keypair) => Promise<Sent<unknown>>) => {
    const { hash } = await send(accounts[role])
    addHistory(id, { action, role, hash, at: Date.now() })
  }
  let agreement = await chain.get(id)
  onStep('paying')
  if (agreement.status === Status.Created) {
    await giveTestMoney(accounts.tenant)
    const { entry_inspection } = agreement.terms
    await act('tenant', 'accept', (signer) => chain.accept(signer, id, entry_inspection, null))
    agreement = await chain.get(id)
  }
  onStep('ending')
  if (agreement.status === Status.Active) {
    if (!agreement.tenant_wants_end) {
      await act('tenant', 'requestEnd', (signer) => chain.requestEnd(signer, id))
    }
    if (!agreement.landlord_wants_end) {
      await act('landlord', 'requestEnd', (signer) => chain.requestEnd(signer, id))
    }
  }
  saveLabels(id, { ...SAMPLE_LABELS, prepared: true })
  setActingIn(id, 'landlord')
  writeJson(UNDER_WAY(), null)
  return made
}

/** One at a time, even if the page is left and opened again while it is being made. */
const making: Record<'start' | 'ahead', Promise<Made> | null> = { start: null, ahead: null }
let report: Report = () => {}
let reached: Step = 'checking'

export function SampleLease({ ahead }: { ahead: boolean }) {
  const { setAccounts } = useApp()
  const kind = ahead ? 'ahead' : 'start'
  const [step, setStep] = useState<Step>(() => (making[kind] ? reached : 'checking'))
  const [error, setError] = useState<AppError | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let current = true
    report = (next) => {
      reached = next
      if (current) setStep(next)
    }
    making[kind] ??= (ahead ? publishAhead : publish)((next) => report(next)).finally(() => {
      making[kind] = null
    })
    making[kind].then(
      ({ id, accounts }) => {
        if (!current) return
        setAccounts(accounts)
        // Replaced, so that "back" does not make another sample.
        location.replace(`#/agreement/${id}`)
      },
      (cause) => {
        console.error(cause)
        if (current) setError(toAppError(cause))
      },
    )
    return () => {
      current = false
    }
  }, [attempt, ahead, kind, setAccounts])

  const steps = ahead ? AHEAD : SETUP
  const position = steps.findIndex(([name]) => name === step)
  return (
    <div className="page page-form">
      <StepHeading level={1}>
        {ahead ? 'Going straight to move-out' : 'Preparing your sample lease'}
      </StepHeading>
      <p>
        You will play all three people: Ana, the landlord, Bruno, the tenant, and Carla, the third
        party.{' '}
        {ahead
          ? 'We are paying the deposit and ending the lease for you, on the test network. It takes about 30 seconds.'
          : 'It takes about 15 seconds to set up.'}
      </p>
      <ol className="progress" aria-live="polite">
        {steps.map(([name, text], index) => {
          const state = index === position && error ? 'failed' : index === position ? 'now' : ''
          return (
            <li key={name} className={index < position ? 'ready' : state}>
              {text}
              {index < position && <span className="visually-hidden"> (done)</span>}
            </li>
          )
        })}
      </ol>
      {error && position > 0 && <p>The steps marked above are done and will not be repeated.</p>}
      <ErrorNote
        error={error}
        onRetry={() => {
          setError(null)
          setAttempt((count) => count + 1)
        }}
      />
    </div>
  )
}
