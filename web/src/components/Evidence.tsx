import { useEffect, useId, useState, type ChangeEvent } from 'react'
import { useApp } from '../app/context'
import { useEvidence } from '../app/hooks'
import type { Item } from '../contracts/escrow'
import {
  findMatchingFile,
  MAX_NOTE,
  toHex,
  type Draft,
  type EvidenceKind,
} from '../lib/evidence'

function Thumbnail({ blob, name }: { blob: Blob; name: string }) {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    if (!blob.type.startsWith('image/')) return
    const created = URL.createObjectURL(blob)
    // The URL is a browser resource: it has to be made and released together.
    // oxlint-disable-next-line react/set-state-in-effect
    setUrl(created)
    return () => {
      URL.revokeObjectURL(created)
      setUrl(null)
    }
  }, [blob])
  return url ? <img src={url} alt={name} /> : <span className="doc" />
}

/** Reads the chosen files and clears the input, so the same file can be chosen again. */
function takeFiles(event: ChangeEvent<HTMLInputElement>): File[] {
  const files = Array.from(event.target.files ?? [])
  event.target.value = ''
  return files
}

export function EvidencePicker({
  label,
  draft,
  onChange,
  error,
}: {
  label: string
  draft: Draft
  onChange: (draft: Draft) => void
  error?: string | null
}) {
  const { t } = useApp()
  const id = useId()
  return (
    <fieldset className="evidence-picker" aria-describedby={error ? `${id}-error` : undefined}>
      <legend>{label}</legend>
      {draft.files.length > 0 && (
        <ul className="files">
          {draft.files.map((file, index) => (
            <li key={`${file.name}-${index}`}>
              <Thumbnail blob={file} name={file.name} />
              <span className="file-name">{file.name}</span>
              <button
                type="button"
                className="remove"
                aria-label={t.evidence.removeFile(file.name)}
                onClick={() =>
                  onChange({ ...draft, files: draft.files.filter((_, other) => other !== index) })
                }
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
      <label className="file-button">
        <input
          type="file"
          multiple
          className="visually-hidden"
          onChange={(event) => {
            const added = takeFiles(event)
            onChange({ ...draft, files: [...draft.files, ...added] })
          }}
        />
        {t.evidence.addFiles}
      </label>
      <div className="field">
        <label htmlFor={`${id}-note`}>{t.evidence.note}</label>
        <textarea
          id={`${id}-note`}
          rows={2}
          maxLength={MAX_NOTE}
          value={draft.note}
          onChange={(event) => onChange({ ...draft, note: event.target.value })}
        />
      </div>
      {error && (
        <p id={`${id}-error`} className="field-error">
          {error}
        </p>
      )}
    </fieldset>
  )
}

type Check = { ok: boolean; text: string }

export function EvidenceView({
  kind,
  hash,
  title,
  caption,
}: {
  kind: EvidenceKind
  hash: Uint8Array
  title?: string
  caption?: string
}) {
  const { t } = useApp()
  const { evidence, intact } = useEvidence(hash)
  const [checked, setChecked] = useState<{ name: string | null } | null>(null)
  const hex = toHex(hash)
  const heading = title ?? t.evidence.kinds[kind]

  const check: Check | null = checked && {
    ok: checked.name !== null,
    text: checked.name !== null ? t.evidence.matches(checked.name) : t.evidence.differs,
  }

  return (
    <div className="evidence">
      <h4>{heading}</h4>
      {caption && <p className="hint">{caption}</p>}
      {evidence === null && <p className="hint">{t.evidence.elsewhere}</p>}
      {evidence && (
        <>
          {evidence.files.length > 0 && (
            <ul className="files">
              {evidence.files.map((file) => (
                <li key={file.sha256}>
                  <Thumbnail blob={file.blob} name={file.name} />
                  <span className="file-name">{file.name}</span>
                </li>
              ))}
            </ul>
          )}
          {evidence.note && <p className="note">{evidence.note}</p>}
          <p className={intact === false ? 'verdict verdict-bad' : 'verdict verdict-ok'}>
            {intact === null ? '' : intact ? t.evidence.intact : t.evidence.broken}
          </p>
          {evidence.files.length > 0 && (
            <label className="file-button file-button-small">
              <input
                type="file"
                className="visually-hidden"
                aria-label={t.evidence.verifyAria(heading)}
                onChange={(event) => {
                  const [file] = takeFiles(event)
                  if (file) void findMatchingFile(evidence, file).then((name) => setChecked({ name }))
                }}
              />
              {t.evidence.verify}
            </label>
          )}
          <p role="status" className={check?.ok ? 'verdict verdict-ok' : 'verdict verdict-bad'}>
            {check?.text}
          </p>
        </>
      )}
      <code title={hex}>
        {hex.slice(0, 8)}…{hex.slice(-8)}
      </code>
    </div>
  )
}

export function MissingEvidence({ title, text }: { title: string; text: string }) {
  return (
    <div className="evidence evidence-missing">
      <h4>{title}</h4>
      <p>{text}</p>
    </div>
  )
}

/** Both sides of one deduction, next to each other. */
export function ItemEvidence({ item, answered }: { item: Item; answered: boolean }) {
  const { t } = useApp()
  return (
    <div className="evidence-row">
      <EvidenceView kind="claim" hash={item.evidence} title={t.items.evidence} />
      {item.counter_evidence && (
        <EvidenceView kind="counter" hash={item.counter_evidence} title={t.items.counter} />
      )}
      {!item.counter_evidence && answered && (
        <MissingEvidence title={t.items.counter} text={t.items.noCounter} />
      )}
    </div>
  )
}
