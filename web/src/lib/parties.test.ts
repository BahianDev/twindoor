import { expect, it } from 'vitest'
import { initialOf, namesIn, sameName } from './parties'

it('takes names that differ only in case and spaces for the same', () => {
  expect(sameName('Ana Lima', ' ana  LIMA ')).toBe(true)
  expect(sameName('AnaLima', 'Ana Lima')).toBe(true)
  expect(sameName('Ana', 'Anna')).toBe(false)
  expect(sameName('', ' ')).toBe(false)
})

it('tells apart people who share a name in an older agreement', () => {
  const names = namesIn({ names: { landlord: 'Ana', tenant: 'ana', resolver: 'Carla' } })
  expect(names).toEqual({ landlord: 'Ana (landlord)', tenant: 'ana (tenant)', resolver: 'Carla' })
})

it('gives people without a name the letter of their role', () => {
  const { landlord, tenant, resolver } = namesIn({ names: {} })
  expect([landlord, tenant, resolver, 'Third party', 'Ana'].map(initialOf)).toEqual(['L', 'T', '3', '3', 'A'])
})
