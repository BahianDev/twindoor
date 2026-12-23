import type { ChangeEvent } from 'react'
import { NEEDS } from '../copy'
import { createEvidence, tooBig, tooMany, type Draft, type EvidenceKind } from '../lib/evidence'
import { saveEvidence } from '../lib/evidenceStore'
import { scoped } from '../lib/storage'

/** Reads the chosen files and clears the input, so the same file can be chosen again. */
export function takeFiles(event: ChangeEvent<HTMLInputElement>): File[] {
  const files = Array.from(event.target.files ?? [])
  event.target.value = ''
  return files
}

/** After a failed attempt to continue, takes the person to the first thing to fix. */
export function focusFirstError(form: HTMLElement | null) {
  requestAnimationFrame(() =>
    form?.querySelector<HTMLElement>('[aria-invalid="true"], [data-invalid="true"]')?.focus(),
  )
}

export const NO_EVIDENCE: Draft = { files: [], note: '' }

/** Caught here, because once recorded these files could never be sent to anyone. */
export function filesProblem(draft: Draft): string | null {
  if (tooMany(draft)) return NEEDS.tooMany
  return tooBig(draft) ? NEEDS.tooBig : null
}

export const draftKey = (id: number, form: string) => scoped(`${id}:${form}`)

export async function register(kind: EvidenceKind, draft: Draft): Promise<Uint8Array> {
  return saveEvidence(await createEvidence(kind, draft))
}

export const replaceAt = <T,>(list: T[], index: number, value: T) =>
  list.map((old, other) => (other === index ? value : old))
