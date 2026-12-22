import { createContext, useContext } from 'react'
import type { Messages } from '../i18n/pt'
import type { Lang } from '../i18n/lang'
import type { Accounts } from '../lib/accounts'
import type { Role } from '../lib/turn'

export interface App {
  lang: Lang
  t: Messages
  setLang: (lang: Lang) => void
  accounts: Accounts | null
  setAccounts: (accounts: Accounts | null) => void
  role: Role
  setRole: (role: Role) => void
}

export const AppContext = createContext<App | null>(null)

export function useApp(): App {
  const app = useContext(AppContext)
  if (!app) throw new Error('useApp needs AppContext')
  return app
}
