import { useEffect, useId, useRef, useState } from 'react'
import { takeFiles } from '../app/forms'
import { useEvidence, useMissing, useTask } from '../app/hooks'
import type { Agreement } from '../contracts/escrow'
import { MAX_NOTE, type Draft, type Evidence } from '../lib/evidence'
import { importEvidence, onChainHashes, type Imported } from '../lib/evidencePackage'
import { shrinkPhotos } from '../lib/shrink'
import { labelsOf, saveLabels } from '../lib/storage'
import { Button, ErrorNote } from './ui'

/** Only ever inside <img>, where an SVG from someone else cannot run anything. */
function Photo({ blob, name }: { blob: Blob; name: string }) {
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
  if (!url) return <span className="doc">{name}</span>
  // Some browsers cannot show the format, such as HEIC outside Safari.
  return <img src={url} alt={name} onError={() => setUrl(null)} />
}

/**
 * Adds files to a draft, large photos as smaller copies. That takes a moment, so
 * the form around it cannot be sent before they are all in.
 */
function useAddFiles(draft: Draft, onChange: (draft: Draft) => void) {
  const latest = useRef({ draft, onChange })
  useEffect(() => {
    latest.current = { draft, onChange }
  })
  const [preparing, setPreparing] = useState(0)
  const [reduced, setReduced] = useState(false)
  const picker = useRef<HTMLFieldSetElement>(null)

  useEffect(() => {
    const form = picker.current?.closest('form')
    if (!preparing || !form) return
    const hold = (event: Event) => {
      event.preventDefault()
      event.stopPropagation()
    }
    form.addEventListener('submit', hold)
    return () => form.removeEventListener('submit', hold)
  }, [preparing])

  const add = async (files: File[]) => {
    setPreparing((count) => count + files.length)
    const ready = await shrinkPhotos(files)
    // Read again: the note may have changed in the meantime.
    const now = latest.current
    now.onChange({ ...now.draft, files: [...now.draft.files, ...ready] })
    setPreparing((count) => count - files.length)
    if (ready.some((file, index) => file !== files[index])) setReduced(true)
  }
  return { add, preparing, reduced, picker }
}

export function EvidencePicker({
  label,
  hint,
  noteLabel = 'Note (optional)',
  draft,
  onChange,
  error,
  reuse = [],
}: {
  label: string
  hint?: string
  noteLabel?: string
  draft: Draft
  onChange: (draft: Draft) => void
  error?: string | null
  /** Photos this person added elsewhere in the agreement. */
  reuse?: File[]
}) {
  const id = useId()
  const spare = reuse.filter(
    (file) => !draft.files.some(({ name, size }) => name === file.name && size === file.size),
  )
  const { add, preparing, reduced, picker } = useAddFiles(draft, onChange)
  return (
    <fieldset ref={picker} className="picker" aria-describedby={`${id}-error`}>
      <legend>{label}</legend>
      {hint && <p className="hint">{hint}</p>}
      {draft.files.length > 0 && (
        <ul className="thumbs">
          {draft.files.map((file, index) => (
            <li key={`${file.name}-${index}`}>
              <Photo blob={file} name={file.name} />
              <button
                type="button"
                className="remove"
                aria-label={`Remove ${file.name}`}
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
      <label className="button button-secondary file-button">
        <input
          type="file"
          multiple
          accept="image/*,application/pdf"
          className="visually-hidden"
          data-invalid={Boolean(error)}
          disabled={preparing > 0}
          onChange={(event) => void add(takeFiles(event))}
        />
        {draft.files.length > 0 ? 'Add more photos' : 'Add photos'}
      </label>
      <p className="hint" role="status">
        {preparing > 0 && `Preparing ${preparing === 1 ? 'your photo' : `${preparing} photos`}…`}
        {preparing === 0 &&
          reduced &&
          'Large photos are recorded as smaller copies, without the place and date saved in them. Keep your originals.'}
      </p>
      {spare.length > 0 && (
        <Button variant="quiet" onClick={() => void add(spare)}>
          {spare.length === 1 ? 'Use my move-out photo' : `Use my ${spare.length} move-out photos`}
        </Button>
      )}
      <div className="field">
        <label htmlFor={`${id}-note`}>{noteLabel}</label>
        <textarea
          id={`${id}-note`}
          rows={2}
          maxLength={MAX_NOTE}
          value={draft.note}
          onChange={(event) => onChange({ ...draft, note: event.target.value })}
        />
      </div>
      <p id={`${id}-error`} className="field-error">
        {error}
      </p>
    </fieldset>
  )
}

export function EvidenceBody({ evidence }: { evidence: Evidence | null | undefined }) {
  if (evidence === undefined) return null
  if (evidence === null) return <p className="hint">Not on this device yet.</p>
  return (
    <>
      {evidence.files.length > 0 && (
        <ul className="thumbs">
          {evidence.files.map((file, index) => (
            <li key={`${index}-${file.sha256}`}>
              <Photo blob={file.blob} name={file.name} />
            </li>
          ))}
        </ul>
      )}
      {evidence.note && <p className="note">{evidence.note}</p>}
    </>
  )
}

export interface Shot {
  title: string
  /** `null` when that person added nothing. */
  hash: Uint8Array | null
}

/** One photo large, the others one tap away, and the whole note. */
function RecordedShot({ title, hash }: { title: string; hash: Uint8Array }) {
  const { evidence } = useEvidence(hash)
  const [chosen, setChosen] = useState(0)
  const files = evidence?.files ?? []
  const cover = files[chosen] ?? files[0]
  return (
    <figure className="shot">
      {/* Keeps the place of the photo, so nothing below jumps when it arrives. */}
      {evidence === undefined && <span className="shot-loading" />}
      {cover && <Photo key={cover.sha256} blob={cover.blob} name={cover.name} />}
      <figcaption>
        <strong>{title}</strong>
        {evidence === null && <span className="hint">Not on this device yet.</span>}
        {evidence?.note && <span className="note">{evidence.note}</span>}
      </figcaption>
      {files.length > 1 && (
        <ul className="shot-others">
          {files.map((file, index) => (
            <li key={`${index}-${file.sha256}`}>
              <button
                type="button"
                aria-label={`Show photo ${index + 1} of ${files.length}`}
                aria-pressed={file === cover}
                onClick={() => setChosen(index)}
              >
                <Photo blob={file.blob} name={file.name} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </figure>
  )
}

function LargeShot({ title, hash }: { title: string; hash: Uint8Array }) {
  const { evidence } = useEvidence(hash)
  return (
    <section className="shot-large">
      <h2>{title}</h2>
      <EvidenceBody evidence={evidence} />
    </section>
  )
}

/** Before and after, with everything written about them, and one button to see the photos larger. */
export function Compare({ shots }: { shots: Shot[] }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [open, setOpen] = useState(false)
  return (
    <div className="evidence">
      <div className={shots.length === 2 ? 'compare compare-pair' : 'compare'}>
        {shots.map(({ title, hash }, index) =>
          hash ? (
            <RecordedShot key={index} title={title} hash={hash} />
          ) : (
            <figure key={index} className="shot">
              <figcaption>
                <strong>{title}</strong>
                <span className="hint">Nothing added.</span>
              </figcaption>
            </figure>
          ),
        )}
      </div>
      {/* The stylesheet hides it while there are only notes, which are never cut short. */}
      <Button
        variant="quiet"
        className="see-larger"
        onClick={() => {
          setOpen(true)
          dialog.current?.showModal()
        }}
      >
        See photos larger
      </Button>
      <dialog
        ref={dialog}
        className="dialog dialog-wide"
        aria-label="Photos and notes"
        onClose={() => setOpen(false)}
      >
        {open &&
          shots.map(
            ({ title, hash }, index) => hash && <LargeShot key={index} title={title} hash={hash} />,
          )}
        {/* Not a form of its own: this sits inside the form that asks for the answer. */}
        <Button onClick={() => dialog.current?.close()}>Close</Button>
      </dialog>
    </div>
  )
}

function importedText({ added, refused }: Imported): string {
  if (refused > 0 && added === 0) {
    return 'Nothing was added. What is in this file does not match what was agreed, so it was changed or belongs to another agreement.'
  }
  if (refused > 0) {
    return 'Part of this file was refused, because it does not match what was agreed. The rest was added.'
  }
  return added > 0
    ? 'Added. Everything matches what was agreed.'
    : 'This device already had everything in this file.'
}

/** Adds the file that someone else in the agreement sent, after checking it. */
export function AddPhotoFile({
  id,
  agreement,
  onLabels,
  complete = false,
}: {
  id: number
  agreement: Agreement
  onLabels: () => void
  /** Nothing is missing anymore, so only the result is left to read. */
  complete?: boolean
}) {
  const { busy, error, run } = useTask()
  const [imported, setImported] = useState<Imported | null>(null)

  const receive = (file: File) =>
    void run(async () => {
      setImported(null)
      const result = await importEvidence(agreement, file)
      setImported(result)
      const known = labelsOf(id)
      // Names someone sent never replace the ones already here.
      if (result.labels && !known.property && Object.keys(known.names).length === 0) {
        saveLabels(id, result.labels)
        onLabels()
      }
    })

  const bad = imported !== null && imported.refused > 0
  return (
    <div className="add-file">
      <label className="button button-secondary file-button" hidden={complete}>
        <input
          type="file"
          accept=".json,.txt,application/json,text/plain"
          className="visually-hidden"
          disabled={busy}
          onChange={(event) => {
            const [file] = takeFiles(event)
            if (file) receive(file)
          }}
        />
        Add the photo file
      </label>
      <p role="status" className={bad ? 'field-error' : 'hint'}>
        {imported && importedText(imported)}
      </p>
      <ErrorNote error={error} />
    </div>
  )
}

/** Appears only while something recorded in the agreement is missing on this device. */
export function MissingPhotos({
  id,
  agreement,
  from,
  onLabels,
}: {
  id: number
  agreement: Agreement
  from: string
  onLabels: () => void
}) {
  const missing = useMissing(onChainHashes(agreement))
  const [everMissing, setEverMissing] = useState(false)
  if (missing && !everMissing) setEverMissing(true)
  // Stays once shown, so that the result of adding the file can be read.
  if (!missing && !everMissing) return null
  return (
    <div className={missing ? 'notice' : 'notice notice-good'}>
      {missing ? (
        <p>
          <strong>The photos and notes are not on this device yet.</strong> Add the photo file you got
          from {from}.
        </p>
      ) : null}
      <AddPhotoFile
        id={id}
        agreement={agreement}
        onLabels={onLabels}
        complete={missing === 0}
      />
    </div>
  )
}
