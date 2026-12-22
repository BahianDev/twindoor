import { Keypair } from '@stellar/stellar-sdk'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { parseRoute } from '../app/route'
import { agreementLink, joinLink, localRoute, parseInvitation, parseReply, replyLink } from './links'

const page = { origin: 'https://example.test', pathname: '/app/', search: '?draft=private' }
beforeEach(() => vi.stubGlobal('location', page))
afterEach(() => vi.unstubAllGlobals())

it('takes an invitation out and a reply back', () => {
  const link = joinLink('tenant', 'Ana', 'Apartment 4B, Rua São João')
  expect(link.split('#')[0]).toBe('https://example.test/app/')
  expect(parseRoute(new URL(link).hash)).toEqual({
    screen: 'join',
    invitation: { guest: 'tenant', from: 'Ana', home: 'Apartment 4B, Rua São João' },
  })

  const address = Keypair.random().publicKey()
  const reply = replyLink('resolver', address)
  expect(reply).toBe(`https://example.test/app/#/new?resolver=${address}`)
  expect(parseRoute(new URL(reply).hash)).toEqual({ screen: 'new', invite: { resolver: address } })
})

describe('an invitation written by someone else', () => {
  const read = (query: string) => parseInvitation(query)

  it('still works when a name is missing', () => {
    expect(joinLink('resolver')).toBe('https://example.test/app/#/join?as=resolver')
    expect(read('as=resolver')).toEqual({ guest: 'resolver', from: '', home: '' })
    expect(read('as=tenant&from=Ana')).toEqual({ guest: 'tenant', from: 'Ana', home: '' })
  })

  it('is refused without a role it knows', () => {
    expect(read('from=Ana&home=4B')).toBeNull()
    expect(read('as=landlord&from=Ana')).toBeNull()
    expect(read('')).toBeNull()
  })

  it('is cut to length and loses characters that could disguise it', () => {
    const { from, home } = read(`as=tenant&from=${'x'.repeat(5_000)}&home=4B%0A%E2%80%AEevil%00%20%20end`)!
    expect(from).toHaveLength(60)
    expect(home).toBe('4B evil end')
  })

  it('survives broken escapes and keeps markup as text', () => {
    expect(read('as=tenant&from=%E0%A4%A&home=%')!.guest).toBe('tenant')
    expect(read('as=tenant&from=%3Cb%3EAna')!.from).toBe('<b>Ana')
  })
})

it('an agreement link carries only the number', () => {
  expect(agreementLink(12)).toBe('https://example.test/app/#/agreement/12')
  expect(parseRoute('#/agreement/12')).toEqual({ screen: 'agreement', id: 12 })
})

it('reads a pasted reply as a link or as an address, for the right person only', () => {
  const address = Keypair.random().publicKey()
  expect(parseReply('tenant', ` ${replyLink('tenant', address)} `)).toBe(address)
  expect(parseReply('tenant', address)).toBe(address)
  expect(parseReply('tenant', replyLink('resolver', address))).toBe('')
})

it('opens only pages of this app from a pasted link', () => {
  expect(localRoute('https://example.test/app/#/agreement/7')).toBe('#/agreement/7')
  expect(localRoute('https://example.test/app/#/join?as=tenant')).toBe('#/join?as=tenant')
  expect(localRoute(joinLink('tenant', 'Ana', '4B'))).toBe('#/join?as=tenant&from=Ana&home=4B')
  expect(localRoute('https://example.test/app/#/join?as=owner')).toBeNull()
  expect(localRoute('javascript:alert(1)')).toBeNull()
  expect(localRoute('https://elsewhere.test/')).toBeNull()
})

it('cuts what is too long, ignores what does not belong and knows a wrong page', () => {
  expect(parseRoute(`#/new?tenant=${'G'.repeat(5_000)}&landlord=GABC`)).toEqual({
    screen: 'new',
    invite: { tenant: 'G'.repeat(100) },
  })
  expect(parseRoute('#/join?as=landlord')).toEqual({ screen: 'join', invitation: null })
  expect(parseRoute('')).toEqual({ screen: 'home' })
  expect(parseRoute('#/nowhere')).toEqual({ screen: 'notFound' })
  expect(parseRoute('#/toString')).toEqual({ screen: 'notFound' })
})
