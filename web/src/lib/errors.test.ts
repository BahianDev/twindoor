import { describe, expect, it } from 'vitest'
import { Error as ContractErrors } from '../contracts/escrow'
import { en } from '../i18n/en'
import { pt } from '../i18n/pt'
import { AppError, CONTRACT_ERROR_CODES, toAppError } from './errors'

describe('toAppError', () => {
  it('knows every error of the deployed contract, in both languages', () => {
    const names = Object.values(ContractErrors).map(({ message }) => message)
    expect([...CONTRACT_ERROR_CODES].sort()).toEqual([...names].sort())
    for (const code of CONTRACT_ERROR_CODES) {
      expect(pt.errors[code]).toBeTruthy()
      expect(en.errors[code]).toBeTruthy()
    }
  })

  it('tells network trouble from the unknown', () => {
    expect(toAppError(new TypeError('Failed to fetch')).code).toBe('network')
    expect(toAppError(new Error('Account not found: GABC')).code).toBe('accountMissing')
    expect(toAppError('???').code).toBe('unknown')
  })

  it('keeps an error that is already ours', () => {
    const error = new AppError('friendbot')
    expect(toAppError(error)).toBe(error)
  })
})
