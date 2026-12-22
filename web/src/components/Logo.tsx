/** Two doors, one on each side, each with its own handle. */
const DOORS =
  'M3 2h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1Zm2 5v2h1V7H5Zm5-5h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1h-3a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1Zm0 5v2h1V7h-1Z'

export function Wordmark() {
  return (
    <span className="wordmark" aria-hidden="true">
      <svg viewBox="0 0 16 16" width="24" height="24">
        <path d={DOORS} fill="currentColor" fillRule="evenodd" />
      </svg>
      Twindoor
    </span>
  )
}
