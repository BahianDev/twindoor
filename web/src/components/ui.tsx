import {
  useEffect,
  useId,
  useRef,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
} from 'react'
import { ERRORS } from '../copy'
import type { AppError } from '../lib/errors'

export function Button({
  variant = 'primary',
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'quiet' }) {
  return <button type="button" {...props} className={`button button-${variant} ${className}`.trim()} />
}

/**
 * The heading of a step. When a step replaces another one, the focus follows it,
 * so keyboards and screen readers are never left on a button that is gone.
 */
export function StepHeading({ children, level = 2 }: { children: ReactNode; level?: 1 | 2 }) {
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    // Not on arrival: only once the person has done something on the page.
    if (navigator.userActivation?.hasBeenActive) heading.current?.focus()
  }, [])
  const Tag = level === 1 ? 'h1' : 'h2'
  return (
    <Tag ref={heading} tabIndex={-1} className="step-heading">
      {children}
    </Tag>
  )
}

export function Field({
  label,
  hint,
  error,
  prefix,
  ...input
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'prefix'> & {
  label: string
  hint?: ReactNode
  error?: string | null
  prefix?: string
}) {
  const id = useId()
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {hint && (
        <p id={`${id}-hint`} className="hint">
          {hint}
        </p>
      )}
      <div className={prefix ? 'control control-prefix' : 'control'}>
        {prefix && <span aria-hidden="true">{prefix}</span>}
        <input
          id={id}
          autoComplete="off"
          aria-invalid={Boolean(error)}
          aria-describedby={`${hint ? `${id}-hint ` : ''}${id}-error`}
          {...input}
        />
      </div>
      <p id={`${id}-error`} className="field-error">
        {error}
      </p>
    </div>
  )
}

export function MoneyField({
  onChange,
  ...props
}: {
  label: string
  value: string
  onChange: (value: string) => void
  hint?: ReactNode
  error?: string | null
}) {
  return (
    <Field
      {...props}
      prefix="R$"
      inputMode="decimal"
      onChange={(event) => onChange(event.target.value)}
    />
  )
}

/** One question, with its possible answers in full view and none chosen beforehand. */
export function Choices<T extends string>({
  legend,
  options,
  value,
  onChange,
  error,
}: {
  legend: ReactNode
  options: { value: T; label: string; detail?: string }[]
  value: T | null
  onChange: (value: T) => void
  error?: string | null
}) {
  const name = useId()
  return (
    <fieldset className="choices" aria-describedby={`${name}-error`}>
      <legend>{legend}</legend>
      {options.map((option) => (
        <label key={option.value} className="choice">
          <input
            type="radio"
            name={name}
            checked={value === option.value}
            data-invalid={Boolean(error)}
            onChange={() => onChange(option.value)}
          />
          <span>
            {option.label}
            {option.detail && <small>{option.detail}</small>}
          </span>
        </label>
      ))}
      <p id={`${name}-error`} className="field-error">
        {error}
      </p>
    </fieldset>
  )
}

export function ErrorNote({ error, onRetry }: { error: AppError | null; onRetry?: () => void }) {
  if (!error) return null
  return (
    <div className="notice notice-bad" role="alert">
      <p>{ERRORS[error.code]}</p>
      {onRetry && (
        <Button variant="secondary" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  )
}

/** The end of every step: the button, why it is unavailable if it is, and what went wrong. */
export function Submit({
  label,
  busy,
  error,
  blocked,
  wait = 'This takes about 5 seconds.',
}: {
  label: string
  busy: boolean
  wait?: string
  error: AppError | null
  blocked?: string | null
}) {
  const id = useId()
  return (
    <div className="submit">
      <button
        type="submit"
        className="button button-primary"
        disabled={busy || Boolean(blocked)}
        aria-describedby={blocked ? `${id}-why` : undefined}
      >
        {busy ? 'Sending…' : label}
      </button>
      {blocked && (
        <p id={`${id}-why`} className="hint">
          {blocked}
        </p>
      )}
      <p className="hint" role="status">
        {busy ? wait : ''}
      </p>
      <ErrorNote error={error} />
    </div>
  )
}

export function ExternalLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer">
      {children}
      <span className="visually-hidden"> (opens in a new tab)</span>
    </a>
  )
}
