import { DepositBar } from '../components/DepositBar'
import { UNIT } from '../lib/money'

const reais = (amount: number) => BigInt(amount) * UNIT

const STEPS = [
  {
    title: 'Moving in',
    text: 'Both sides see the same move-in photos and terms. The tenant pays the deposit into the agreement, not to the landlord.',
    split: { tenant: 0n, held: reais(4500), landlord: 0n },
    state: 'held',
    label: 'Held for both',
  },
  {
    title: 'Moving out',
    text: 'The landlord returns everything or lists each deduction with its evidence. Whatever is not requested goes back to the tenant right away.',
    split: { tenant: reais(3000), held: reais(1500), landlord: 0n },
    state: 'open',
    label: 'Requested',
  },
  {
    title: 'Settling',
    text: 'The tenant accepts all, part or none of each deduction. Only what is left goes to the third party both accepted.',
    split: { tenant: reais(3700), held: 0n, landlord: reais(800) },
    state: 'held',
    label: '',
  },
] as const

const SILENCE = [
  ['The landlord', 'the whole deposit can go back to the tenant.'],
  ['The tenant', 'the requested deductions go to the third party. Silence never counts as agreeing.'],
  ['The third party', 'the contested amount can go back to the tenant.'],
]

const QUESTIONS = [
  [
    'Who is the third party?',
    'Someone you both trust, named before the deposit is paid. They only decide the amounts you disagree on, and they cannot touch anything else.',
  ],
  [
    'Can I use it with real money?',
    'Not today. Twindoor runs on a test network: the money has no value and the earnings are simulated.',
  ],
  [
    'Who can see my photos and my name?',
    'Only the people you send them to. Amounts, dates and account addresses are on a public record. Names, photos and notes are not.',
  ],
  [
    'What if I clear my browser?',
    'Your account and your photos are kept in the browser you used. Clearing its data removes both, so keep a copy of the photo file you sent.',
  ],
]

/** Must not import anything that needs the network layer. */
export function Landing() {
  return (
    <div className="landing">
      <section className="hero">
        <div className="hero-text">
          <h1>A rental deposit neither side holds alone</h1>
          <p className="lead">
            It sits in an agreement you both share. At{' '}
            <span className="nowrap">move-out</span> you settle what is owed, only a contested
            amount waits for someone you both trust, and deadlines keep things moving.
          </p>
          <div className="hero-routes">
            <div className="routes">
            <a className="button button-primary" href="#/sample">
              Try a sample lease
            </a>
            <a className="button button-secondary" href="#/new">
              Start a lease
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
        </div>
        <figure className="hero-bar">
          <figcaption>Example: a deposit of R$ 4,500 at move-out</figcaption>
          <DepositBar
            split={{ tenant: reais(3000), held: reais(1000), landlord: reais(500) }}
            tenant="Tenant"
            landlord="Landlord"
            state="open"
            heldLabel="Contested"
          />
        </figure>
      </section>

      <section>
        <h2>How it works</h2>
        <ol className="how">
          {STEPS.map(({ title, text, split, state, label }) => (
            <li key={title}>
              <h3>{title}</h3>
              <DepositBar
                split={split}
                tenant="Tenant"
                landlord="Landlord"
                state={state}
                heldLabel={label}
              />
              <p>{text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="columns">
        <div>
          <h2>If someone stops replying</h2>
          <p>
            Every step at move-out has a deadline. When it passes, anyone in the agreement can move it
            along with one button.
          </p>
        </div>
        <dl className="rows">
          {SILENCE.map(([who, result]) => (
            <div key={who}>
              <dt>{who} is silent</dt>
              <dd>
                {result.charAt(0).toUpperCase()}
                {result.slice(1)}
              </dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="columns">
        <div>
          <h2>How it is held</h2>
        </div>
        <div>
          <p>
            The deposit sits in a program on the Stellar network. Its rules are public, and the terms
            cannot change after you agree to them. Nobody at Twindoor can move your deposit.
          </p>
          <p>
            Each set of photos gets a code on the public record. If a photo is changed later, the code
            no longer matches.
          </p>
          <p>
            Amounts are in Brazilian reais (R$), because the terms follow rentals in Brazil: a deposit
            of at most three months of rent. It has not been audited, and runs on a test network only.{' '}
            <a href="#/legal">Read the legal notice</a>
          </p>
        </div>
      </section>

      <section>
        <h2>Questions</h2>
        <div className="folds">
          {QUESTIONS.map(([question, answer]) => (
            <details key={question}>
              <summary>{question}</summary>
              <p>{answer}</p>
            </details>
          ))}
        </div>
      </section>
    </div>
  )
}
