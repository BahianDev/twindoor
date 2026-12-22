import type { Agreement } from '../contracts/escrow'
import { AppError } from './errors'
import {
  EVIDENCE_KINDS,
  evidenceMatches,
  hashBlob,
  hashEvidence,
  MAX_NOTE,
  toHex,
  type Evidence,
  type EvidenceFile,
  type EvidenceKind,
} from './evidence'
import { loadEvidence, saveEvidence } from './evidenceStore'
import { cleanLabel, type Labels } from './storage'
import { ROLES } from './turn'

/*
 * One file with the photos and notes of an agreement, to hand to the other
 * device. Whoever opens it may have received it from anyone, so nothing in it
 * is believed: sizes and shapes are checked, and only evidence whose hash is
 * already on chain is kept. File names and types are outside the hash, so they
 * are restricted here and never used as a path or to open a document. The names
 * of the home and the people are outside it too: they are only ever shown.
 */
const FORMAT = 'twindoor/photos'
const VERSION = 1
export const MAX_PACKAGE_BYTES = 40 * 1024 * 1024
/** Entry, notes, two exits, five claims, five answers and the rationale make 15. */
const MAX_EVIDENCES = 15
const MAX_FILES = 30
const MAX_NAME = 200
const GENERIC = 'application/octet-stream'
/** Images are only ever shown through <img>, where an SVG cannot run anything. */
const TYPES = [
  GENERIC,
  'application/pdf',
  'image/avif',
  'image/gif',
  'image/heic',
  'image/jpeg',
  'image/png',
  'image/svg+xml',
  'image/webp',
]
/** Path separators, control characters and marks that reverse the text direction. */
// oxlint-disable-next-line no-control-regex
const UNSAFE_NAME = /[/\\\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]/

type Packed = Omit<Evidence, 'files'> & { files: { name: string; type: string; data: string }[] }

export function onChainHashes(agreement: Agreement): Uint8Array[] {
  return [
    agreement.terms.entry_inspection,
    agreement.entry_notes,
    agreement.landlord_exit.hash,
    agreement.tenant_exit.hash,
    ...agreement.items.flatMap((item) => [item.evidence, item.counter_evidence]),
    agreement.rationale,
  ].filter((hash) => hash != null)
}

function toBase64(bytes: Uint8Array): string {
  const chunk = 0x8000
  let binary = ''
  for (let start = 0; start < bytes.length; start += chunk) {
    binary += String.fromCharCode(...bytes.subarray(start, start + chunk))
  }
  return btoa(binary)
}

const fromBase64 = (data: string) => Uint8Array.from(atob(data), (char) => char.charCodeAt(0))

function safeName(name: string): string {
  const clean = name.replace(new RegExp(UNSAFE_NAME, 'g'), '_').slice(-MAX_NAME)
  return clean || '_'
}

export async function packEvidence(evidences: Evidence[], labels: Labels): Promise<Blob> {
  const size = evidences.flatMap(({ files }) => files).reduce((sum, { blob }) => sum + blob.size, 0)
  const tooMany = evidences.some(({ files }) => files.length > MAX_FILES)
  if (tooMany || size > MAX_PACKAGE_BYTES) throw new AppError('packageTooBig')

  const packed: Packed[] = await Promise.all(
    evidences.map(async ({ kind, salt, note, files }) => ({
      kind,
      salt,
      note,
      files: await Promise.all(
        files.map(async ({ name, type, blob }) => ({
          name: safeName(name),
          type: TYPES.includes(type) ? type : GENERIC,
          data: toBase64(new Uint8Array(await blob.arrayBuffer())),
        })),
      ),
    })),
  )
  const { property, names } = labels
  const content = { format: FORMAT, version: VERSION, labels: { property, names }, evidences: packed }
  const file = new Blob([JSON.stringify(content)], { type: 'application/json' })
  if (file.size > MAX_PACKAGE_BYTES) throw new AppError('packageTooBig')
  return file
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isList = (value: unknown, max: number): value is unknown[] =>
  Array.isArray(value) && value.length <= max

function invalid(why: string): never {
  throw new AppError('packageInvalid', why)
}

async function readFile(value: unknown): Promise<EvidenceFile> {
  if (!isRecord(value)) return invalid('file')
  const { name, type, data } = value
  if (typeof name !== 'string' || !name || name.length > MAX_NAME || UNSAFE_NAME.test(name)) {
    return invalid('file name')
  }
  if (typeof type !== 'string' || !TYPES.includes(type)) return invalid('file type')
  if (typeof data !== 'string') return invalid('file data')
  let blob: Blob
  try {
    blob = new Blob([fromBase64(data)], { type })
  } catch {
    return invalid('file data')
  }
  return { name, type, blob, sha256: await hashBlob(blob) }
}

async function readEvidence(value: unknown): Promise<Evidence> {
  if (!isRecord(value)) return invalid('evidence')
  const { kind, salt, note, files } = value
  if (!EVIDENCE_KINDS.includes(kind as EvidenceKind)) return invalid('kind')
  if (typeof salt !== 'string' || !/^[0-9a-f]{64}$/.test(salt)) return invalid('salt')
  if (typeof note !== 'string' || note.length > MAX_NOTE) return invalid('note')
  if (!isList(files, MAX_FILES)) return invalid('files')
  return { kind: kind as EvidenceKind, salt, note, files: await Promise.all(files.map(readFile)) }
}

function readLabels(value: unknown): Labels {
  if (!isRecord(value)) return { property: '', names: {} }
  const names = isRecord(value.names) ? value.names : {}
  return {
    property: cleanLabel(value.property),
    names: Object.fromEntries(
      ROLES.map((role) => [role, cleanLabel(names[role])]).filter(([, name]) => name),
    ),
  }
}

interface Unpacked {
  evidences: Evidence[]
  labels: Labels
}

/** Checks the shape of a package. What it says is only trusted after its hash is compared. */
export async function unpackEvidence(file: Blob): Promise<Unpacked> {
  if (file.size > MAX_PACKAGE_BYTES) throw new AppError('packageTooBig')
  let content: unknown
  try {
    content = JSON.parse(await file.text())
  } catch {
    return invalid('not JSON')
  }
  if (!isRecord(content) || content.format !== FORMAT || content.version !== VERSION) {
    return invalid('format')
  }
  if (!isList(content.evidences, MAX_EVIDENCES)) return invalid('evidences')
  return {
    evidences: await Promise.all(content.evidences.map(readEvidence)),
    labels: readLabels(content.labels),
  }
}

/** Everything this browser has about the agreement, unless it was damaged. */
export async function exportEvidence(agreement: Agreement, labels: Labels): Promise<Blob | null> {
  const found: Evidence[] = []
  for (const hash of onChainHashes(agreement)) {
    const evidence = await loadEvidence(hash)
    if (evidence && (await evidenceMatches(evidence, hash))) found.push(evidence)
  }
  return found.length > 0 ? packEvidence(found, labels) : null
}

export interface Imported {
  added: number
  /** Not registered in this agreement, or changed on the way. */
  refused: number
  /** What the sender calls the home and the people, once something in the file proved genuine. */
  labels: Labels | null
}

export async function importEvidence(agreement: Agreement, file: Blob): Promise<Imported> {
  const registered = new Set(onChainHashes(agreement).map(toHex))
  const result: Imported = { added: 0, refused: 0, labels: null }
  const { evidences, labels } = await unpackEvidence(file)
  for (const evidence of evidences) {
    const hash = await hashEvidence(evidence)
    if (!registered.has(toHex(hash))) {
      result.refused++
      continue
    }
    result.labels = labels
    // A good copy stays: the names in the package are not covered by the hash.
    const known = await loadEvidence(hash)
    if (known && (await evidenceMatches(known, hash))) continue
    await saveEvidence(evidence)
    result.added++
  }
  return result
}
