import { Component, lazy, Suspense, useEffect, useRef, type MouseEvent, type ReactNode } from 'react'
import { useRoute, type Route } from './app/route'
import { Wordmark } from './components/Logo'
import { TestNetwork } from './components/TestNetwork'
import { TAGLINE } from './copy'
import { knownAgreements, unfinishedLease } from './lib/storage'
import { Landing } from './screens/Landing'
import { Legal } from './screens/Legal'
import { NotFound } from './screens/NotFound'

/** Everything that talks to the network, so the landing page never downloads the Stellar SDK. */
const Workspace = lazy(() => import('./Workspace'))

const TITLES: Record<Route['screen'], string> = {
  home: TAGLINE,
  about: 'How it works',
  legal: 'Legal notice',
  sample: 'Sample lease',
  new: 'Start a lease',
  join: 'Join an agreement',
  agreement: 'Agreement',
  notFound: 'Page not found',
}

/** The hash belongs to the router, so move the focus instead of following the link. */
function skipToContent(event: MouseEvent) {
  event.preventDefault()
  document.getElementById('content')?.focus()
}

/** Mostly for the case where the second part of the app could not be downloaded. */
class Boundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  override render() {
    if (!this.state.failed) return this.props.children
    return (
      <div className="page page-form" role="alert">
        <h1>This page could not load</h1>
        <p>Check your connection and try again. Your agreements are not affected.</p>
        <button type="button" className="button button-primary" onClick={() => location.reload()}>
          Reload
        </button>
      </div>
    )
  }
}

export default function App() {
  const route = useRoute()
  const { screen } = route
  const main = useRef<HTMLElement>(null)
  const shown = useRef(screen)

  useEffect(() => {
    document.title = screen === 'home' ? `Twindoor: ${TITLES.home}` : `${TITLES[screen]} | Twindoor`
    // The page the person arrives at keeps the browser's own focus.
    if (shown.current !== screen) main.current?.focus({ preventScroll: true })
    shown.current = screen
  }, [screen])

  const isNew = knownAgreements().length === 0 && !unfinishedLease()
  const landing = screen === 'about' || (screen === 'home' && isNew)
  const needsNetwork = !landing && screen !== 'legal' && screen !== 'notFound'

  return (
    <>
      <a className="skip" href="#content" onClick={skipToContent}>
        Skip to content
      </a>
      <header className="top">
        <a className="brand" href="#/" aria-label="Twindoor, home">
          <Wordmark />
        </a>
        <TestNetwork />
      </header>

      <main id="content" ref={main} tabIndex={-1}>
        {landing && <Landing />}
        {screen === 'legal' && <Legal />}
        {screen === 'notFound' && <NotFound />}
        {needsNetwork && (
          <Boundary key={screen}>
            <Suspense fallback={<p className="page loading" role="status">Loading…</p>}>
              <Workspace route={route} />
            </Suspense>
          </Boundary>
        )}
      </main>

      <footer className="foot">
        {/* The landing page already says it, in its headline. */}
        <p>{landing ? 'Runs on the Stellar test network. No real money.' : TAGLINE}</p>
        <nav aria-label="More">
          <a href="#/about">How it works</a>
          <a href="#/legal">Legal notice</a>
        </nav>
      </footer>
    </>
  )
}
