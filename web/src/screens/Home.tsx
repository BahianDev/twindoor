import { useEffect, useState } from 'react'
import { useApp } from '../app/context'
import { Prepare } from '../components/Prepare'
import { JoinFromHere } from '../components/Sharing'
import { accountsExist } from '../lib/accounts'
import { knownAgreements } from '../lib/storage'

export function Home() {
  const { t, accounts, setAccounts, setRole } = useApp()
  const [wasReset, setWasReset] = useState(false)
  const agreements = knownAgreements()

  useEffect(() => {
    if (!accounts) return
    let current = true
    accountsExist(accounts)
      .then((exist) => {
        if (current && !exist) {
          setWasReset(true)
          setAccounts(null)
        }
      })
      // Offline is not a reset: the next action will report the network error.
      .catch(() => {})
    return () => {
      current = false
    }
  }, [accounts, setAccounts])

  return (
    <article className="sheet">
      <h1 className="lead">{t.home.title}</h1>
      <p className="intro">{t.home.intro}</p>

      {accounts ? (
        <div className="start">
          <p>{t.home.ready}</p>
          <a className="button button-primary" href="#/new" onClick={() => setRole('landlord')}>
            {t.home.create}
          </a>
          <JoinFromHere accounts={accounts} />
        </div>
      ) : (
        <>
          {wasReset && <p className="warning">{t.home.resetFound}</p>}
          <Prepare
            onReady={() => {
              setWasReset(false)
              setRole('landlord')
            }}
          />
        </>
      )}

      {agreements.length > 0 && (
        <section>
          <h2>{t.home.yours}</h2>
          <ul className="links">
            {agreements.map((id) => (
              <li key={id}>
                <a href={`#/agreement/${id}`}>{t.home.agreement(id)}</a>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <h2>{t.home.rulesTitle}</h2>
        <ul className="rules">
          {t.home.rules.map((rule) => (
            <li key={rule}>{rule}</li>
          ))}
        </ul>
      </section>
    </article>
  )
}
