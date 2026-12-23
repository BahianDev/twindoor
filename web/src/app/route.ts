import { useEffect, useState } from 'react'
import { parseInvitation, parseInvite, type Invitation, type Invite } from '../lib/links'

/** Kept free of the Stellar SDK: the landing page needs it before anything else loads. */
export type Route =
  | { screen: 'home' | 'about' | 'legal' | 'notFound' }
  /** `ahead` starts at move-out, with everything before it already done. */
  | { screen: 'sample'; ahead: boolean }
  | { screen: 'new'; invite: Invite }
  | { screen: 'join'; invitation: Invitation | null }
  | { screen: 'agreement'; id: number }

/** The contract counts agreements in 32 bits, so a larger number is a mistyped link. */
const MAX_ID = 0xffff_ffff

const PLAIN = { '': 'home', '#': 'home', '#/': 'home', '#/about': 'about', '#/legal': 'legal' } as const

export function parseRoute(hash: string): Route {
  const [path, query = ''] = hash.split('?', 2)
  if (path === '#/new') return { screen: 'new', invite: parseInvite(query) }
  if (path === '#/join') return { screen: 'join', invitation: parseInvitation(query) }
  if (path === '#/sample') return { screen: 'sample', ahead: false }
  if (path === '#/sample/move-out') return { screen: 'sample', ahead: true }
  const id = /^#\/agreement\/(\d{1,10})$/.exec(path)?.[1]
  if (id && Number(id) <= MAX_ID) return { screen: 'agreement', id: Number(id) }
  return { screen: path in PLAIN ? PLAIN[path as keyof typeof PLAIN] : 'notFound' }
}

export function useRoute(): Route {
  const [hash, setHash] = useState(() => location.hash)
  useEffect(() => {
    const update = () => {
      setHash(location.hash)
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', update)
    return () => window.removeEventListener('hashchange', update)
  }, [])
  return parseRoute(hash)
}
