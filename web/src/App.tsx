import { useEffect, useMemo, useState, type MouseEvent } from 'react'
import { AppContext } from './app/context'
import { useRoute } from './app/hooks'
import { Prepare } from './components/Prepare'
import { Legal } from './components/ui'
import { en } from './i18n/en'
import { initialLang, rememberLang, type Lang } from './i18n/lang'
import { pt } from './i18n/pt'
import { loadAccounts } from './lib/accounts'
import type { Role } from './lib/turn'
import { Agreement } from './screens/Agreement'
import { Create } from './screens/Create'
import { Home } from './screens/Home'

const MESSAGES = { pt, en }

/** The hash belongs to the router, so move the focus instead of following the link. */
function skipToContent(event: MouseEvent) {
  event.preventDefault()
  document.getElementById('content')?.focus()
}

export default function App() {
  const route = useRoute()
  const [lang, setLang] = useState(initialLang)
  const [accounts, setAccounts] = useState(loadAccounts)
  const [role, setRole] = useState<Role>('landlord')
  const t = MESSAGES[lang]

  useEffect(() => {
    document.documentElement.lang = lang === 'pt' ? 'pt-BR' : 'en'
    document.title = `Caução Clara · ${t.tagline}`
    rememberLang(lang)
  }, [lang, t])

  const app = useMemo(
    () => ({ lang, t, setLang, accounts, setAccounts, role, setRole }),
    [lang, t, accounts, role],
  )
  const showRoles = accounts !== null && route.screen === 'agreement'
  let copy: Role | 'none' = 'none'
  if (route.screen === 'create') copy = 'landlord'
  if (showRoles) copy = role

  return (
    <AppContext value={app}>
      <a className="skip" href="#content" onClick={skipToContent}>
        {t.skipToContent}
      </a>
      <p className="demo-strip">{t.demoStrip}</p>
      <div className="desk" data-copy={copy}>
        <header className="top">
          <a className="brand" href="#/" aria-label={t.homeLink}>
            Caução Clara
          </a>
          <div className="langs" role="group" aria-label={t.language}>
            {(['pt', 'en'] satisfies Lang[]).map((option) => (
              <button
                key={option}
                type="button"
                aria-pressed={lang === option}
                aria-label={option === 'pt' ? 'Português' : 'English'}
                onClick={() => setLang(option)}
              >
                {option.toUpperCase()}
              </button>
            ))}
          </div>
        </header>

        <main id="content" tabIndex={-1}>
          {route.screen === 'home' && <Home />}
          {route.screen === 'create' && accounts && (
            // Another invitation link starts the form again.
            <Create key={JSON.stringify(route.invite)} accounts={accounts} invite={route.invite} />
          )}
          {route.screen === 'create' && !accounts && (
            <div className="sheet">
              <p>{t.notReady}</p>
              <Prepare />
              <a href="#/">{t.goHome}</a>
            </div>
          )}
          {route.screen === 'agreement' && <Agreement key={route.id} id={route.id} />}
        </main>

        <footer>
          <Legal />
        </footer>
      </div>
    </AppContext>
  )
}
