import { LEGAL_NOTICE } from '../copy'

export function Legal() {
  return (
    <article className="page page-form prose">
      <h1>Legal notice</h1>
      <p>{LEGAL_NOTICE}</p>
      <h2>What stays on your device</h2>
      <p>
        Names, the home, photos and notes are kept in your browser. They leave it only in the file
        you choose to send. An invitation link also carries the landlord's name and the name of the
        home, so the person knows who it is from. The public record holds amounts, dates, account addresses and a code for
        each set of photos, which shows whether anything was changed.
      </p>
      <p>
        Your account is also kept in this browser. If you clear its data, you lose access to that
        account.
      </p>
      <p>
        <a className="text-link" href="#/">Back to the home page</a>
      </p>
    </article>
  )
}
