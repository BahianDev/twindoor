import { createContext, useContext } from 'react'
import type { Accounts } from '../lib/accounts'

export interface App {
  accounts: Accounts | null
  setAccounts: (accounts: Accounts | null) => void
}

export const AppContext = createContext<App | null>(null)

export function useApp(): App {
  const app = useContext(AppContext)
  if (!app) throw new Error('useApp needs AppContext')
  return app
}
