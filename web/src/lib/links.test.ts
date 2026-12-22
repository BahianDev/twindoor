import { Keypair } from '@stellar/stellar-sdk'
import { afterEach, expect, it, vi } from 'vitest'
import { parseRoute } from '../app/hooks'
import { agreementLink, inviteLink } from './links'

const page = { origin: 'https://example.test', pathname: '/app/', search: '?draft=private' }
afterEach(() => vi.unstubAllGlobals())

it('an invitation opens the form with that address, and carries nothing else', () => {
  vi.stubGlobal('location', page)
  const address = Keypair.random().publicKey()
  const link = inviteLink('resolver', address)
  expect(link).toBe(`https://example.test/app/#/new?resolver=${address}`)
  expect(parseRoute(new URL(link).hash)).toEqual({
    screen: 'create',
    invite: { resolver: address },
  })
})

it('an agreement link carries only the number', () => {
  vi.stubGlobal('location', page)
  expect(agreementLink(12)).toBe('https://example.test/app/#/agreement/12')
  expect(parseRoute('#/agreement/12')).toEqual({ screen: 'agreement', id: 12 })
})

it('ignores what does not belong and cuts what is too long', () => {
  expect(parseRoute('#/new')).toEqual({ screen: 'create', invite: {} })
  expect(parseRoute(`#/new?tenant=${'G'.repeat(5_000)}&landlord=GABC`)).toEqual({
    screen: 'create',
    invite: { tenant: 'G'.repeat(100) },
  })
  expect(parseRoute('#/agreement/12?x=1')).toEqual({ screen: 'home' })
})
