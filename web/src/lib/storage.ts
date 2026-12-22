import { deployment } from './deployment'
import type { Role } from './turn'

/** Small JSON records in localStorage. A corrupt or blocked entry reads as empty. */
export function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    return raw === null ? fallback : (JSON.parse(raw) as T)
  } catch {
    return fallback
  }
}

export function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // Private mode or a full disk: the app still works for this visit.
  }
}

/** Agreement ids restart with every deployment, so records are kept per contract. */
const scoped = (name: string) => `caucao-clara:${deployment?.escrow ?? 'none'}:${name}`

export type HistoryAction =
  | 'create'
  | 'cancel'
  | 'accept'
  | 'requestEnd'
  | 'recordExit'
  | 'propose'
  | 'respond'
  | 'decide'
  | 'executeTimeout'
  | 'keepAlive'

export interface HistoryEntry {
  action: HistoryAction
  /** `null` when the demo account is not part of the agreement. */
  role: Role | null
  hash: string
  /** Milliseconds since the epoch. */
  at: number
}

type History = Record<string, HistoryEntry[]>

export const historyOf = (id: number): HistoryEntry[] =>
  readJson<History>(scoped('history'), {})[id] ?? []

export function addHistory(id: number, entry: HistoryEntry): void {
  const all = readJson<History>(scoped('history'), {})
  writeJson(scoped('history'), { ...all, [id]: [...(all[id] ?? []), entry] })
}

export const knownAgreements = (): number[] =>
  Object.keys(readJson<History>(scoped('history'), {}))
    .map(Number)
    .sort((a, b) => b - a)

export function forgetAgreements(): void {
  writeJson(scoped('history'), {})
}
