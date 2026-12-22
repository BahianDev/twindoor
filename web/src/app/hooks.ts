import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Status, type Agreement } from '../contracts/escrow'
import { chain } from '../lib/chain'
import { toAppError, type AppError } from '../lib/errors'
import { evidenceMatches, toHex, type Evidence } from '../lib/evidence'
import { evidenceEvents, loadEvidence } from '../lib/evidenceStore'
import { parseInvite, type Invite } from '../lib/links'

const POLL_MS = 4000

export type Route =
  | { screen: 'home' }
  | { screen: 'create'; invite: Invite }
  | { screen: 'agreement'; id: number }

export function parseRoute(hash: string): Route {
  const [path, query = ''] = hash.split('?', 2)
  if (path === '#/new') return { screen: 'create', invite: parseInvite(query) }
  const id = /^#\/agreement\/(\d{1,10})$/.exec(hash)?.[1]
  return id ? { screen: 'agreement', id: Number(id) } : { screen: 'home' }
}

export function useRoute(): Route {
  const [hash, setHash] = useState(() => location.hash)
  useEffect(() => {
    const update = () => {
      setHash(location.hash)
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', update)
    return () => window.removeEventListener('hashchange', update)
  }, [])
  return parseRoute(hash)
}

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
  refresh: () => Promise<void>
}

export function useAgreement(id: number): AgreementView {
  const [state, setState] = useState<Omit<AgreementView, 'refresh'>>({
    agreement: null,
    onChainValue: 0n,
    clockOffset: 0,
    error: null,
  })
  const latest = useRef(0)

  const refresh = useCallback(async () => {
    const ticket = ++latest.current
    try {
      const [agreement, ledgerTime] = await Promise.all([chain.get(id), chain.ledgerTime()])
      const onChainValue = agreement.status === Status.Active ? await chain.currentValue(id) : 0n
      // A slower, older reading must not overwrite a newer one.
      if (ticket !== latest.current) return
      const clockOffset = ledgerTime - Math.floor(Date.now() / 1000)
      setState({
        agreement,
        onChainValue,
        // The last ledger is always a few seconds old; only real skew counts.
        clockOffset: Math.abs(clockOffset) > 15 ? clockOffset : 0,
        error: null,
      })
    } catch (cause) {
      if (ticket === latest.current) {
        setState((previous) => ({ ...previous, error: toAppError(cause) }))
      }
    }
  }, [id])

  useEffect(() => {
    // Reads an external system; state is only set once the network answers.
    // oxlint-disable-next-line react/set-state-in-effect
    void refresh()
    const timer = setInterval(() => {
      if (!document.hidden) void refresh()
    }, POLL_MS)
    return () => clearInterval(timer)
  }, [refresh])

  return { ...state, refresh }
}

/** `evidence` is `undefined` while reading and `null` when this browser does not have it. */
export function useEvidence(hash: Uint8Array) {
  const [state, setState] = useState<{ evidence?: Evidence | null; intact: boolean | null }>({
    intact: null,
  })
  const hex = toHex(hash)

  // Polling hands over a new array each time; only a new hash is a new record.
  const stableHash = useMemo(
    () => Uint8Array.from(hex.match(/../g) ?? [], (byte) => parseInt(byte, 16)),
    [hex],
  )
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
