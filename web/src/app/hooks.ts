import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Status, type Agreement } from '../contracts/escrow'
import { chain } from '../lib/chain'
import { toAppError, type AppError } from '../lib/errors'
import { evidenceMatches, toHex, type Evidence } from '../lib/evidence'
import { drafts, evidenceEvents, loadEvidence } from '../lib/evidenceStore'
import { datesSeen } from '../lib/receipt'
import { datesOf, saveDates, type Dates } from '../lib/storage'

const POLL_MS = 4000

/** Seconds since the epoch, corrected to the ledger's clock and ticking every second. */
export function useNow(offset: number): number {
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000))
  useEffect(() => {
    const timer = setInterval(() => setNow(Math.floor(Date.now() / 1000)), 1000)
    return () => clearInterval(timer)
  }, [])
  return now + offset
}

/** One action at a time, with its failure kept until the next attempt. */
export function useTask() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<AppError | null>(null)
  const running = useRef(false)

  const run = useCallback(async (task: () => Promise<void>) => {
    if (running.current) return
    running.current = true
    setBusy(true)
    setError(null)
    try {
      await task()
    } catch (cause) {
      console.error(cause)
      setError(toAppError(cause))
    } finally {
      running.current = false
      setBusy(false)
    }
  }, [])

  return { busy, error, run }
}

export interface AgreementView {
  agreement: Agreement | null
  /** Principal plus yield as the contract sees it, while the lease is active. */
  onChainValue: bigint
  /** Ledger clock minus this device's clock, in seconds. */
  clockOffset: number
  error: AppError | null
  /** Resolves to what was read, or `null` when the network did not answer. */
  refresh: () => Promise<Agreement | null>
}

export function useAgreement(id: number, pollMs = POLL_MS): AgreementView {
  const [state, setState] = useState<Omit<AgreementView, 'refresh'>>({
    agreement: null,
    onChainValue: 0n,
    clockOffset: 0,
    error: null,
  })
  const asked = useRef(0)
  const shown = useRef(0)

  const refresh = useCallback(async () => {
    const ticket = ++asked.current
    try {
      const [agreement, ledgerTime] = await Promise.all([chain.get(id), chain.ledgerTime()])
      const onChainValue = agreement.status === Status.Active ? await chain.currentValue(id) : 0n
      // A slower, older reading must not overwrite a newer one.
      if (ticket < shown.current) return agreement
      shown.current = ticket
      const clockOffset = ledgerTime - Math.floor(Date.now() / 1000)
      setState({
        agreement,
        onChainValue,
        // The last ledger is always a few seconds old; only real skew counts.
        clockOffset: Math.abs(clockOffset) > 15 ? clockOffset : 0,
        error: null,
      })
      return agreement
    } catch (cause) {
      if (ticket === asked.current) {
        setState((previous) => ({ ...previous, error: toAppError(cause) }))
      }
      return null
    }
  }, [id])

  useEffect(() => {
    // Reads an external system; state is only set once the network answers.
    // oxlint-disable-next-line react/set-state-in-effect
    void refresh()
    const timer = setInterval(() => {
      if (!document.hidden) void refresh()
    }, pollMs)
    return () => clearInterval(timer)
  }, [refresh, pollMs])

  return { ...state, refresh }
}

/** When the lease ended and the deposit was settled, as far as this browser could read it. */
export function useDates(id: number, agreement: Agreement | null): Dates {
  const [dates, setDates] = useState(() => datesOf(id))
  const ended = agreement ? datesSeen(agreement).ended : undefined
  const settled = agreement?.status === Status.Settled
  useEffect(() => {
    let current = true
    const keep = (seen: Dates) => {
      saveDates(id, seen)
      if (current) setDates(datesOf(id))
    }
    // Both come from the ledger and are only kept here.
    // oxlint-disable-next-line react/set-state-in-effect
    if (ended !== undefined && datesOf(id).ended !== ended) keep({ ended })
    if (settled && datesOf(id).settled === undefined) {
      // Without an answer the date is left out: a guess would be worse.
      chain.changedAt(id).then((at) => keep({ settled: at }), () => {})
    }
    return () => {
      current = false
    }
  }, [id, ended, settled])
  return dates
}

const fromHex = (hex: string) =>
  Uint8Array.from(hex.match(/../g) ?? [], (byte) => parseInt(byte, 16))

/** `evidence` is `undefined` while reading and `null` when this browser does not have it. */
export function useEvidence(hash: Uint8Array) {
  const [state, setState] = useState<{ evidence?: Evidence | null; intact: boolean | null }>({
    intact: null,
  })
  const hex = toHex(hash)

  // Polling hands over a new array each time; only a new hash is a new record.
  const stableHash = useMemo(() => fromHex(hex), [hex])
  useEffect(() => {
    let current = true
    const read = async () => {
      const evidence = await loadEvidence(stableHash).catch(() => null)
      const intact = evidence && (await evidenceMatches(evidence, stableHash).catch(() => false))
      if (current) setState({ evidence, intact })
    }
    const reread = () => void read()
    reread()
    evidenceEvents.addEventListener('saved', reread)
    return () => {
      current = false
      evidenceEvents.removeEventListener('saved', reread)
    }
  }, [stableHash])

  return state
}

/** Forms opened in this visit, so switching between people never waits for the database. */
const openDrafts = new Map<string, object>()

/**
 * A form that survives switching person and reloading the page. The value is
 * `null` until the saved draft has been looked up.
 */
export function useDraft<T extends object>(key: string, empty: T) {
  const [value, setValue] = useState<T | null>(() => (openDrafts.get(key) as T | undefined) ?? null)
  const loaded = value !== null

  useEffect(() => {
    if (loaded) return
    let current = true
    const show = (saved: unknown) => {
      if (!current) return
      const next = { ...empty, ...(saved as Partial<T> | undefined) }
      openDrafts.set(key, next)
      setValue(next)
    }
    // Without the database the form still works, for as long as the page is open.
    drafts.load(key).then(show, () => show(undefined))
    return () => {
      current = false
    }
    // `empty` only matters the first time.
    // oxlint-disable-next-line react/exhaustive-deps
  }, [key, loaded])

  const update = useCallback(
    (change: Partial<T>) => {
      const next = { ...(openDrafts.get(key) as T), ...change }
      openDrafts.set(key, next)
      setValue(next)
      drafts.save(key, next).catch(() => {})
    },
    [key],
  )

  /** Call it once the form was sent. */
  const discard = useCallback(() => {
    openDrafts.delete(key)
    drafts.remove(key).catch(() => {})
  }, [key])

  return [value, update, discard] as const
}

/** How many of these records this browser does not have; `null` while looking. */
export function useMissing(hashes: Uint8Array[]): number | null {
  const [missing, setMissing] = useState<number | null>(null)
  const list = hashes.map(toHex).join()
  useEffect(() => {
    let current = true
    const count = async () => {
      const found = await Promise.all(
        list
          .split(',')
          .filter(Boolean)
          .map((hex) => loadEvidence(fromHex(hex)).catch(() => null)),
      )
      if (current) setMissing(found.filter((evidence) => !evidence).length)
    }
    const recount = () => void count()
    recount()
    evidenceEvents.addEventListener('saved', recount)
    return () => {
      current = false
      evidenceEvents.removeEventListener('saved', recount)
    }
  }, [list])
  return missing
}
