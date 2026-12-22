import { useId, useState, type ReactNode } from 'react'
import { useTask } from '../app/hooks'
import type { Agreement } from '../contracts/escrow'
import { exportEvidence } from '../lib/evidencePackage'
import { checkCode } from '../lib/format'
import { agreementLink } from '../lib/links'
import type { Labels } from '../lib/storage'
import { Button, ErrorNote } from './ui'

/** Closing the share sheet is a choice, not a failure. */
const dismissed = (cause: unknown) => cause instanceof DOMException && cause.name === 'AbortError'

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    return false
  }
}

/** The text stays selectable, for browsers that refuse access to the clipboard. */
export function LinkField({ label, value }: { label: string; value: string }) {
  const id = useId()
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="control">
        <input id={id} readOnly value={value} onFocus={(event) => event.target.select()} />
      </div>
    </div>
  )
}

/** Four characters both sides can compare, because a reply travels through a chat. */
export function CodeCheck({ address, children }: { address: string; children: ReactNode }) {
  return (
    <p className="code-check">
      <strong className="code">{checkCode(address)}</strong>
      <span>{children}</span>
    </p>
  )
}

/** One button for a link: the phone's own share sheet, or the clipboard. */
export function SendLink({
  label,
  text,
  url,
  variant = 'primary',
  onSent,
}: {
  label: string
  text: string
  url: string
  variant?: 'primary' | 'secondary'
  /** After the share sheet took it, or the link was copied. */
  onSent?: () => void
}) {
  const [copied, setCopied] = useState<boolean | null>(null)
  const share = async () => {
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ text, url })
        onSent?.()
        return
      } catch (cause) {
        if (dismissed(cause)) return
      }
    }
    setCopied(await copyText(url))
    onSent?.()
  }
  return (
    <div className="share">
      <Button variant={variant} onClick={() => void share()}>
        {label}
      </Button>
      <p className="hint" role="status">
        {copied === true && 'Link copied. Paste it into a message to them.'}
        {copied === false && 'The browser did not allow copying. Select the link below and copy it.'}
      </p>
      {copied === false && <LinkField label="Link" value={url} />}
    </div>
  )
}

function download(file: File) {
  const url = URL.createObjectURL(file)
  const link = document.createElement('a')
  link.href = url
  link.download = file.name
  link.click()
  // The browser reads the file after the click returns.
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

/** Some share sheets refuse JSON but take the same content as plain text. */
function shareable(content: Blob, name: string): File | null {
  if (typeof navigator.share !== 'function' || typeof navigator.canShare !== 'function') return null
  const candidates = [
    new File([content], `${name}.json`, { type: 'application/json' }),
    new File([content], `${name}.txt`, { type: 'text/plain' }),
  ]
  return candidates.find((file) => navigator.canShare({ files: [file] })) ?? null
}

type Sent = 'shared' | { linkCopied: boolean; fileSaved: boolean }

const sentText = ({ linkCopied, fileSaved }: Exclude<Sent, 'shared'>) => {
  if (linkCopied && fileSaved) return 'Link copied and photo file saved.'
  if (fileSaved) return 'Photo file saved.'
  return linkCopied ? 'Link copied.' : 'The browser did not allow copying the link.'
}

/**
 * Sends the link and the photos together, because one without the other leaves
 * the person stuck. The photos never pass through a server.
 */
export function SendAgreement({
  id,
  agreement,
  labels,
  to,
  variant = 'primary',
}: {
  id: number
  agreement: Agreement
  labels: Labels
  to: string
  variant?: 'primary' | 'secondary'
}) {
  const { busy, error, run } = useTask()
  const [sent, setSent] = useState<Sent | null>(null)
  const url = agreementLink(id)
  const name = `twindoor-agreement-${id}`

  const send = () =>
    void run(async () => {
      setSent(null)
      const content = await exportEvidence(agreement, labels)
      const file = content && shareable(content, name)
      if (file) {
        try {
          const text = 'Open this link, then add the attached photo file on the page.'
          await navigator.share({ files: [file], text: `${text} ${url}` })
          setSent('shared')
          return
        } catch (cause) {
          if (dismissed(cause)) return
        }
      }
      const linkCopied = await copyText(url)
      if (content) download(new File([content], `${name}.json`, { type: 'application/json' }))
      setSent({ linkCopied, fileSaved: content !== null })
    })

  return (
    <div className="share">
      <Button variant={variant} onClick={send} disabled={busy}>
        Send to {to}
      </Button>
      <div role="status">
        {sent === 'shared' && <p className="hint">Shared.</p>}
        {sent !== null && sent !== 'shared' && (
          <div className="notice notice-good">
            <p>
              <strong>{sentText(sent)}</strong>{' '}
              {sent.fileSaved ? (
                <>
                  Send {to} both: the link and the file <em>{name}.json</em> from your downloads.
                </>
              ) : (
                `Send ${to} the link.`
              )}
            </p>
            {!sent.linkCopied && <LinkField label="Link" value={url} />}
          </div>
        )}
      </div>
      <ErrorNote error={error} />
    </div>
  )
}
