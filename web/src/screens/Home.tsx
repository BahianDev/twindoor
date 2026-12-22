import { useState } from 'react'
import { useApp } from '../app/context'
import { useAgreement, useNow } from '../app/hooks'
import { DepositBar } from '../components/DepositBar'
import { Status } from '../contracts/escrow'
import { ERRORS } from '../copy'
import { formatDuration } from '../lib/format'
import { formatMoney } from '../lib/money'
import { stageOf } from '../lib/outcome'
import { namesIn, titleOf } from '../lib/parties'
import { knownAgreements, labelsOf, unfinishedLease } from '../lib/storage'
import { isExpired, keyFor, ROLES, splitPrincipal, whoseTurn } from '../lib/turn'

/** Each row reads the network, so a long list opens in parts. */
const PAGE = 8
const POLL_MS = 20_000

export function Home() {
  const [ids] = useState(knownAgreements)
  const [shown, setShown] = useState(PAGE)
  const [unfinished] = useState(unfinishedLease)
  return (
    <div className="page page-form">
      <h1>Your agreements</h1>
      <ul className="agreements">
        {unfinished && (
          <li>
            <a className="agreement-row" href="#/new">
              <span className="row-title">
                <strong>{unfinished.home}</strong>
                <span className="tag">Not published</span>
              </span>
              <span className="row-amount text-link">Continue</span>
              <span className="row-stage">
                {unfinished.waitingFor.length > 0
                  ? `Waiting for the reply from ${unfinished.waitingFor.join(' and ')}`
                  : 'Everything you filled in is saved'}
              </span>
            </a>
          </li>
        )}
        {ids.slice(0, shown).map((id) => (
          <li key={id}>
            <Row id={id} />
          </li>
        ))}
      </ul>
      {ids.length > shown && (
        <button
          type="button"
          className="button button-quiet"
          onClick={() => setShown((count) => count + PAGE)}
        >
          Show older agreements
        </button>
      )}
      <div className="routes">
        <a className="button button-primary" href="#/new">
          Start a lease
        </a>
        <a className="button button-secondary" href="#/sample">
          Try a sample lease
        </a>
      </div>
      <div className="routes routes-quiet">
        <a className="text-link" href="#/sample/move-out">
          Skip to a move-out dispute
        </a>
        <a className="text-link" href="#/join">
          I have an invitation
        </a>
      </div>
    </div>
  )
}

function Row({ id }: { id: number }) {
  const { accounts } = useApp()
  const { agreement, clockOffset, error } = useAgreement(id, POLL_MS)
  const now = useNow(clockOffset)
  const [labels] = useState(() => labelsOf(id))
  const names = namesIn(labels)
  const keys = accounts ? ROLES.map((role) => accounts[role]) : []

  const title = (
    <span className="row-title">
      <strong>{titleOf(id, labels)}</strong>
      {labels.sample && <span className="tag">Sample</span>}
    </span>
  )
  if (!agreement) {
    return (
      <a className="agreement-row" href={`#/agreement/${id}`}>
        {title}
        <span className="hint">{error ? ERRORS[error.code] : 'Loading…'}</span>
      </a>
    )
  }

  const split = splitPrincipal(agreement)
  const turn = whoseTurn(agreement)
  const mine = turn !== null && keyFor(agreement, turn, keys) !== null
  const timed = agreement.deadline > 0n && !isExpired(agreement, now)
  const over = agreement.status === Status.Settled || agreement.status === Status.Cancelled
  const waiting = () => {
    if (over || turn === null) return null
    if (isExpired(agreement, now)) return 'Time to reply ended'
    // With everyone in one browser, "your turn" would always be true and say nothing.
    if (mine && !ROLES.every((role) => keyFor(agreement, role, keys))) return 'Your turn'
    return `Waiting for ${names[turn]}`
  }

  return (
    <a className="agreement-row" href={`#/agreement/${id}`}>
      {title}
      <span className="row-amount">
        {agreement.status === Status.Created && `${formatMoney(agreement.terms.deposit)} to be paid`}
        {agreement.status !== Status.Created &&
          (split.held > 0n ? `${formatMoney(split.held)} held` : 'Nothing held')}
      </span>
      {agreement.status > Status.Created && agreement.status !== Status.Cancelled && (
        <DepositBar
          small
          split={split}
          tenant={names.tenant}
          landlord={names.landlord}
          state={agreement.status === Status.Proposed || agreement.status === Status.Disputed ? 'open' : 'held'}
        />
      )}
      <span className="row-stage">
        {[stageOf(agreement), waiting(), timed && `${formatDuration(Number(agreement.deadline) - now)} left`]
          .filter(Boolean)
          .join(' · ')}
      </span>
    </a>
  )
}
