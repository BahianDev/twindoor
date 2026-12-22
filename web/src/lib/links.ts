/** Links carry only public addresses and the agreement number: never evidence, never keys. */

export interface Invite {
  tenant?: string
  resolver?: string
}

const GUESTS = ['tenant', 'resolver'] as const
export type Guest = (typeof GUESTS)[number]

/** Long enough to show what is wrong with a bad address, short enough to be harmless. */
const MAX_ADDRESS = 100

const page = () => `${location.origin}${location.pathname}`

export const inviteLink = (guest: Guest, address: string) => `${page()}#/new?${guest}=${address}`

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
