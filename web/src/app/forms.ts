import type { ChangeEvent } from 'react'
import { createEvidence, type Draft, type EvidenceKind } from '../lib/evidence'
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

export const draftKey = (id: number, form: string) => scoped(`${id}:${form}`)

export async function register(kind: EvidenceKind, draft: Draft): Promise<Uint8Array> {
  return saveEvidence(await createEvidence(kind, draft))
}

export const replaceAt = <T,>(list: T[], index: number, value: T) =>
  list.map((old, other) => (other === index ? value : old))
