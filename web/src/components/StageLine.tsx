import { Status, type Agreement } from '../contracts/escrow'

const STAGES = ['Agreed', 'Deposited', 'Living there', 'Moving out', 'Settled']

/** How many stages are behind the agreement. A settled one stays at its last stage. */
const DONE: Record<Status, number> = {
  [Status.Created]: 1,
  [Status.Active]: 2,
  [Status.Closing]: 3,
  [Status.Proposed]: 3,
  [Status.Disputed]: 3,
  [Status.Settled]: 4,
  [Status.Cancelled]: 1,
}

export function StageLine({ agreement }: { agreement: Agreement }) {
  if (agreement.status === Status.Cancelled) return <p className="stage-over">Cancelled</p>
  const done = DONE[agreement.status]
  const state = (index: number) => {
    if (index < done) return 'done'
    return index === done ? 'now' : 'next'
  }
  return (
    <ol className="stages" aria-label="Progress">
      {STAGES.map((stage, index) => (
        <li
          key={stage}
          className={`stage-${state(index)}`}
          aria-current={state(index) === 'now' ? 'step' : undefined}
        >
          <span>{index === 1 && done === 1 ? 'Deposit due' : stage}</span>
        </li>
      ))}
    </ol>
  )
}
