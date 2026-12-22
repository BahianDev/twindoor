import { cleanLabel } from './storage'

/**
 * Links carry roles, public addresses and the agreement number. Only an
 * invitation also carries two names, the landlord's and the home's, because the
 * landlord sends it to one person who has to know what it is about. All of it
 * sits after the "#", which browsers never send to a server.
 */

export interface Invite {
  tenant?: string
  resolver?: string
}

export const GUESTS = ['tenant', 'resolver'] as const
export type Guest = (typeof GUESTS)[number]

/** What an invitation says. Written by someone else: only ever shown as plain text. */
export interface Invitation {
  guest: Guest
  /** Who invites, or an empty string when the link does not say. */
  from: string
  home: string
}

/** Long enough to show what is wrong with a bad address, short enough to be harmless. */
const MAX_ADDRESS = 100

const page = () => `${location.origin}${location.pathname}`

function joinRoute({ guest, from, home }: Invitation): string {
  const params = new URLSearchParams({ as: guest })
  if (from) params.set('from', from)
  if (home) params.set('home', home)
  return `#/join?${params}`
}

/** What the landlord sends, so that the other person can answer from their own browser. */
export const joinLink = (guest: Guest, from = '', home = '') =>
  page() + joinRoute({ guest, from: cleanLabel(from), home: cleanLabel(home) })

/** What that person sends back. It brings their account into the landlord's form. */
export const replyLink = (guest: Guest, address: string) => `${page()}#/new?${guest}=${address}`

export const agreementLink = (id: number) => `${page()}#/agreement/${id}`

/** Nothing is dropped silently: the form shows a bad address together with its error. */
export function parseInvite(query: string): Invite {
  const params = new URLSearchParams(query)
  const invite: Invite = {}
  for (const guest of GUESTS) {
    const address = params.get(guest)
    if (address) invite[guest] = address.slice(0, MAX_ADDRESS)
  }
  return invite
}

/** `null` when the link does not say what the person is invited as. */
export function parseInvitation(query: string): Invitation | null {
  const params = new URLSearchParams(query)
  const guest = GUESTS.find((known) => known === params.get('as'))
  if (!guest) return null
  return { guest, from: cleanLabel(params.get('from')), home: cleanLabel(params.get('home')) }
}

/** Reads a pasted reply: the whole link, or just the address in it. */
export function parseReply(guest: Guest, text: string): string {
  const clean = text.trim()
  const query = clean.split('?', 2)[1]
  if (query === undefined) return clean.slice(0, MAX_ADDRESS)
  return parseInvite(query)[guest] ?? ''
}

/** The page inside this app that a pasted link opens. Any other site gives `null`. */
export function localRoute(text: string): string | null {
  const agreement = /#\/agreement\/\d{1,10}$/.exec(text.trim())
  if (agreement) return agreement[0]
  const query = /#\/join\?(.*)$/.exec(text.trim())?.[1]
  const invitation = query === undefined ? null : parseInvitation(query)
  return invitation && joinRoute(invitation)
}
