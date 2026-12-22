import { expect, it } from 'vitest'
import { parseDays, STANDARD_DAYS, windowsOf } from './windows'

it('accepts whole days within the limits of the contract', () => {
  expect(['1', ' 30 ', '90'].map(parseDays)).toEqual([1, 30, 90])
  expect(['0', '91', '-3', '2.5', '1e1', 'ten', ''].map(parseDays)).toEqual(Array(7).fill(null))
})

it('gives each person their own time, and nothing while a number is wrong', () => {
  expect(windowsOf('standard', STANDARD_DAYS)).toEqual({
    landlord: 864_000,
    tenant: 864_000,
    resolver: 1_296_000,
  })
  expect(windowsOf('custom', { landlord: '7', tenant: '5', resolver: '20' })?.tenant).toBe(432_000)
  expect(windowsOf('custom', { landlord: '7', tenant: '', resolver: '20' })).toBeNull()
  expect(windowsOf('quick', { landlord: '', tenant: '', resolver: '' })?.landlord).toBe(180)
})
