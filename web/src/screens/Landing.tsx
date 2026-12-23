import type { ReactNode } from 'react'
import { Doors } from '../components/Doors'
import { drawingUrl } from '../lib/drawings'

/** One example all the way through: 4,500 = 3,000 returned + 1,200 + 300 requested = 3,700 + 800. */
const STEPS: { title: string; text: string; scene: ReactNode }[] = [
  {
    title: 'Moving in',
    text: 'Both sides see the same move-in photos and terms. The tenant pays the deposit into the agreement, not to the landlord.',
    scene: (
      <div className="scene scene-in">
        <div className="snapshot">
          <img src={drawingUrl('room-in')} alt="" />
          <span>Move-in photos</span>
        </div>
        <p className="pill pill-ink">
          <strong>R$ 4,500</strong> held for both
        </p>
      </div>
    ),
  },
  {
    title: 'Moving out',
    text: 'The landlord returns everything or lists each deduction with its evidence. Whatever is not requested goes back to the tenant right away.',
    scene: (
      <div className="scene scene-out">
        <ul className="requests">
          <li>
            <img src={drawingUrl('room-out')} alt="" />
            Painting <strong>R$ 1,200</strong>
          </li>
          <li>
            <img src={drawingUrl('tap-out')} alt="" />
            Broken tap <strong>R$ 300</strong>
          </li>
        </ul>
        <p className="pill pill-tenant">
          <strong>R$ 3,000</strong> back to the tenant
        </p>
      </div>
    ),
  },
  {
    title: 'Settling',
    text: 'The tenant accepts all, part or none of each deduction. Only what is left goes to the third party both accepted.',
    scene: (
      <div className="scene scene-settled">
        <p className="share share-tenant" style={{ flexGrow: 3700 }}>
          Tenant <strong>R$ 3,700</strong>
        </p>
        <p className="share share-landlord" style={{ flexGrow: 800 }}>
          Landlord <strong>R$ 800</strong>
        </p>
      </div>
    ),
  },
]

/** Each answer takes the colour of the side the money goes to. */
const SILENCE = [
  ['The landlord', 'tenant', 'The whole deposit can go back to the tenant.'],
  ['The tenant', 'resolver', 'The requested deductions go to the third party. Silence never counts as agreeing.'],
  ['The third party', 'tenant', 'The contested amount can go back to the tenant.'],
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
            It sits in an agreement you both share. At <span className="nowrap">move-out</span> you
            settle what is owed, only a contested amount waits for someone you both trust, and
            deadlines keep things moving.
          </p>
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
        <Doors amount="R$ 4,500" />
      </section>

      <section className="how">
        <h2>How it works</h2>
        <ol>
          {STEPS.map(({ title, text, scene }) => (
            <li key={title}>
              {scene}
              <h3>{title}</h3>
              <p>{text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="silence">
        <div>
          <h2>If someone stops replying</h2>
          <p>
            Every step at move-out has a deadline. When it passes, anyone in the agreement can move it
            along with one button.
          </p>
        </div>
        <dl>
          {SILENCE.map(([who, side, result]) => (
            <div key={who} className={`goes-to-${side}`}>
              <dt>{who} is silent</dt>
              <dd>{result}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="vault">
        <h2>How it is held</h2>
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

      <section className="questions">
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
