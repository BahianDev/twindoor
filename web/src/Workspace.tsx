import { useMemo, useState } from 'react'
import { AppContext } from './app/context'
import type { Route } from './app/route'
import { loadAccounts } from './lib/accounts'
import { AgreementPage } from './screens/AgreementPage'
import { Home } from './screens/Home'
import { Join } from './screens/Join'
import { SampleLease } from './screens/SampleLease'
import { StartLease } from './screens/StartLease'

export default function Workspace({ route }: { route: Route }) {
  const [accounts, setAccounts] = useState(loadAccounts)
  const app = useMemo(() => ({ accounts, setAccounts }), [accounts])
  return (
    <AppContext value={app}>
      {route.screen === 'home' && <Home />}
      {route.screen === 'sample' && <SampleLease key={String(route.ahead)} ahead={route.ahead} />}
      {route.screen === 'new' && (
        // Another reply link brings its account into the same draft.
        <StartLease key={JSON.stringify(route.invite)} invite={route.invite} />
      )}
      {route.screen === 'join' && <Join key={JSON.stringify(route.invitation)} invitation={route.invitation} />}
      {route.screen === 'agreement' && <AgreementPage key={route.id} id={route.id} />}
    </AppContext>
  )
}
