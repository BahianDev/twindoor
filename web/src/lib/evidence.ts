export const EVIDENCE_KINDS = [
  'entry',
  'entry-notes',
  'landlord-exit',
  'tenant-exit',
  'claim',
  'counter',
  'rationale',
] as const
export type EvidenceKind = (typeof EVIDENCE_KINDS)[number]

export const MAX_NOTE = 5_000

export interface EvidenceFile {
  name: string
  type: string
  sha256: string
  blob: Blob
}

/** Everything behind one on-chain hash. It leaves this browser only in a package the person exports. */
export interface Evidence {
  kind: EvidenceKind
  salt: string
  note: string
  files: EvidenceFile[]
}

/** What a person is putting together before it is hashed and stored. */
export interface Draft {
  files: File[]
  note: string
}

export const isEmpty = (draft: Draft) => draft.files.length === 0 && draft.note.trim() === ''

/** As many as the person who receives them can open: a file with more is refused. */
export const MAX_FILES = 30
export const tooMany = ({ files }: { files: unknown[] }) => files.length > MAX_FILES

/** Leaves room for the text encoding inside the 40 MB file people send each other. */
const MAX_FILES_BYTES = 25 * 1024 * 1024
export const tooBig = ({ files }: Draft) =>
  files.reduce((size, file) => size + file.size, 0) > MAX_FILES_BYTES

export function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

async function sha256(data: BufferSource): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', data))
}

export async function hashBlob(blob: Blob): Promise<string> {
  return toHex(await sha256(await blob.arrayBuffer()))
}

export async function createEvidence(
  kind: EvidenceKind,
  { files, note }: Draft,
): Promise<Evidence> {
  return {
    kind,
    // The salt stops anyone from guessing the content from the public hash.
    salt: toHex(crypto.getRandomValues(new Uint8Array(32))),
    note: note.trim(),
    files: await Promise.all(
      files.map(async (file) => ({
        name: file.name,
        type: file.type,
        sha256: await hashBlob(file),
        blob: file,
      })),
    ),
  }
}

/** Fixed field order, so the same evidence always gives the same hash. */
function manifest(evidence: Evidence, fileHashes: string[]): string {
  return JSON.stringify({
    version: 1,
    kind: evidence.kind,
    salt: evidence.salt,
    note: evidence.note,
    files: fileHashes,
  })
}

/** Hashes the actual file contents again instead of trusting stored hashes. */
export async function hashEvidence(evidence: Evidence): Promise<Uint8Array> {
  const fileHashes = await Promise.all(evidence.files.map((file) => hashBlob(file.blob)))
  return sha256(new TextEncoder().encode(manifest(evidence, fileHashes)))
}

export async function evidenceMatches(evidence: Evidence, onChain: Uint8Array): Promise<boolean> {
  return toHex(await hashEvidence(evidence)) === toHex(onChain)
}

/** Name of the registered file with exactly this content, if there is one. */
export async function findMatchingFile(evidence: Evidence, file: Blob): Promise<string | null> {
  const hash = await hashBlob(file)
  return evidence.files.find((known) => known.sha256 === hash)?.name ?? null
}
