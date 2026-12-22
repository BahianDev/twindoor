import { useId, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { useApp } from '../app/context'
import type { AppError } from '../lib/errors'

export function Button({
  variant = 'primary',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'quiet' }) {
  return <button type="button" {...props} className={`button button-${variant}`} />
}

/** A ruled box of a printed form: small caption, large content. */
export function Cell({
  label,
  children,
  wide = false,
}: {
  label: ReactNode
  children: ReactNode
  wide?: boolean
}) {
  return (
    <div className={wide ? 'cell cell-wide' : 'cell'}>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  )
}

export function MoneyField({
  label,
  value,
  onChange,
  hint,
  error,
  disabled,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  hint?: string
  error?: string | null
  disabled?: boolean
}) {
  const id = useId()
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="money-input">
        <span aria-hidden="true">R$</span>
        <input
          id={id}
          inputMode="decimal"
          autoComplete="off"
          value={value}
          disabled={disabled}
          aria-invalid={Boolean(error)}
          aria-describedby={error || hint ? `${id}-help` : undefined}
          onChange={(event) => onChange(event.target.value)}
        />
      </div>
      {(error || hint) && (
        <p id={`${id}-help`} className={error ? 'field-error' : 'hint'}>
          {error || hint}
        </p>
      )}
    </div>
  )
}

export function ErrorNote({ error, onRetry }: { error: AppError | null; onRetry?: () => void }) {
  const { t } = useApp()
  if (!error) return null
  return (
    <div className="error-note" role="alert">
      <p>{t.errors[error.code]}</p>
      {onRetry && (
        <Button variant="secondary" onClick={onRetry}>
          {t.retry}
        </Button>
      )}
    </div>
  )
}

/** The submit row every step shares: what happens to the money, the button, the outcome. */
export function Submit({
  label,
  effect,
  busy,
  sending = busy,
  error,
  disabled,
}: {
  label: string
  effect: string
  busy: boolean
  /** Whether this form is the one being sent, when several share a task. */
  sending?: boolean
  error: AppError | null
  disabled?: boolean
}) {
  const { t } = useApp()
  return (
    <div className="submit">
      <p className="effect">{effect}</p>
      <Button type="submit" disabled={busy || disabled}>
        {label}
      </Button>
      <p className="busy" role="status">
        {sending ? t.busy : ''}
      </p>
      <ErrorNote error={error} />
    </div>
  )
}

export function Legal() {
  const { t } = useApp()
  return (
    <div className="legal">
      <h2>{t.legalTitle}</h2>
      <p>{t.legal}</p>
    </div>
  )
}

export function ExternalLink({ href, children }: { href: string; children: ReactNode }) {
  const { t } = useApp()
  return (
    <a href={href} target="_blank" rel="noreferrer">
      {children} <span className="visually-hidden">{t.history.newTab}</span>
    </a>
  )
}
