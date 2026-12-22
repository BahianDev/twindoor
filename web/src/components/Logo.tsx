/** Two painted doors under one arch, with light between them: the mark and its colours. */
export function Mark({ size = 28 }: { size?: number }) {
  return (
    <svg className="mark" viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
      <path className="mark-light" d="M10.5 2h3v20h-3z" />
      <path className="mark-tenant" d="M2 22V11a9 9 0 0 1 9-9v20Z" />
      <path className="mark-landlord" d="M22 22V11a9 9 0 0 0-9-9v20Z" />
      <circle className="mark-handle" cx="8.6" cy="13" r="1.1" />
      <circle className="mark-handle" cx="15.4" cy="13" r="1.1" />
    </svg>
  )
}

export function Wordmark() {
  return (
    <span className="wordmark" aria-hidden="true">
      <Mark />
      Twindoor
    </span>
  )
}
