import { useRef } from 'react'

/** On every page: what here is not real. */
export function TestNetwork() {
  const dialog = useRef<HTMLDialogElement>(null)
  return (
    <>
      <button type="button" className="badge" onClick={() => dialog.current?.showModal()}>
        Test network
      </button>
      <dialog ref={dialog} className="dialog" aria-labelledby="test-network">
        <h2 id="test-network">No real money here</h2>
        <ul>
          <li>
            <strong>The money is test money.</strong> It has no value and cannot be withdrawn.
          </li>
          <li>
            <strong>Earnings are simulated.</strong> They run at 6% a year on a fast clock, where 1
            second counts as 1 day, for up to 1 year.
          </li>
          <li>
            <strong>Deadlines run in real time.</strong> The rules that move the deposit are the same
            for every agreement.
          </li>
          <li>
            <strong>The test network is reset from time to time.</strong> Agreements on it do not last
            forever.
          </li>
        </ul>
        <form method="dialog">
          <button type="submit" className="button button-primary">
            Got it
          </button>
        </form>
      </dialog>
    </>
  )
}
