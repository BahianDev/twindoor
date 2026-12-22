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
export const scoped = (name: string) => `twindoor:${deployment?.escrow ?? 'none'}:${name}`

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
  /** The step it was done in, when that tells two outcomes apart. */
  from?: number
  /** `null` when the account is not part of the agreement. */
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

/** What people call the home and each other. Kept here and in shared files, never on the ledger. */
export interface Labels {
  property: string
  names: Partial<Record<Role, string>>
  /** Made by "Try a sample lease". Never set by a file someone sent. */
  sample?: boolean
  /** The sample paid the deposit and ended the lease by itself. */
  prepared?: boolean
}

export const MAX_LABEL = 60

/** Control characters, and marks that are invisible or reverse the text direction. */
const UNSAFE_LABEL =
  // oxlint-disable-next-line no-control-regex
  /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g

/** A name someone else typed, made safe to show as plain text. */
export function cleanLabel(value: unknown): string {
  if (typeof value !== 'string') return ''
  return value.replace(UNSAFE_LABEL, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_LABEL).trim()
}

const NO_LABELS: Labels = { property: '', names: {} }

export const labelsOf = (id: number): Labels => {
  const saved = readJson<Record<string, Partial<Labels>>>(scoped('labels'), {})[id]
  return { ...NO_LABELS, ...saved }
}

export function saveLabels(id: number, labels: Labels): void {
  const all = readJson<Record<string, Labels>>(scoped('labels'), {})
  writeJson(scoped('labels'), { ...all, [id]: labels })
}

/** Lists the agreement at home, for someone who joined through a link. */
export function rememberAgreement(id: number): void {
  const all = readJson<Record<string, Labels>>(scoped('labels'), {})
  if (!all[id]) saveLabels(id, NO_LABELS)
}

export function knownAgreements(): number[] {
  const ids = [scoped('history'), scoped('labels')].flatMap((key) =>
    Object.keys(readJson<Record<string, unknown>>(key, {})),
  )
  return [...new Set(ids.map(Number))].sort((a, b) => b - a)
}

/** Seconds since the epoch, each read from the ledger and never worked out here. */
export interface Dates {
  ended?: number
  settled?: number
}

export const datesOf = (id: number): Dates =>
  readJson<Record<string, Dates>>(scoped('dates'), {})[id] ?? {}

/** The agreement forgets these as it moves on, so they are kept when seen. */
export function saveDates(id: number, dates: Dates): void {
  const all = readJson<Record<string, Dates>>(scoped('dates'), {})
  const known = all[id] ?? {}
  if (Object.entries(dates).every(([name, at]) => known[name as keyof Dates] === at)) return
  writeJson(scoped('dates'), { ...all, [id]: { ...known, ...dates } })
}

/** A lease still being written, so that the home page can offer to go on with it. */
export interface Unfinished {
  home: string
  waitingFor: string[]
}
export const unfinishedLease = () => readJson<Unfinished | null>(scoped('unfinished'), null)
export const saveUnfinished = (lease: Unfinished | null) => writeJson(scoped('unfinished'), lease)

/** How far someone got with each invitation, so that coming back does not start over. */
export type InvitationStep = 'accepted' | 'sent'
export const invitationStep = (invitation: string): InvitationStep | null =>
  readJson<Record<string, InvitationStep>>(scoped('invitations'), {})[invitation] ?? null

export function saveInvitationStep(invitation: string, step: InvitationStep): void {
  const all = readJson<Record<string, InvitationStep>>(scoped('invitations'), {})
  writeJson(scoped('invitations'), { ...all, [invitation]: step })
}

export function forgetAgreements(): void {
  writeJson(scoped('invitations'), {})
  writeJson(scoped('dates'), {})
  writeJson(scoped('history'), {})
  writeJson(scoped('labels'), {})
}

/** Whose side a browser with several accounts last looked at. */
export const actingIn = (id: number): Role | null =>
  readJson<Record<string, Role>>(scoped('acting'), {})[id] ?? null

export function setActingIn(id: number, role: Role): void {
  const all = readJson<Record<string, Role>>(scoped('acting'), {})
  writeJson(scoped('acting'), { ...all, [id]: role })
}
