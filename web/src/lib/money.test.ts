import { describe, expect, it } from 'vitest'
import { formatAmount, formatMoney, parseMoney, UNIT } from './money'

describe('parseMoney', () => {
  it.each([
    ['1500', 1500n * UNIT],
    ['1.500,00', 1500n * UNIT],
    ['1,500.00', 1500n * UNIT],
    ['1.500', 1500n * UNIT],
    ['R$ 1.234.567,89', 12_345_678_900_000n],
    ['0,5', UNIT / 2n],
    ['0', 0n],
  ])('reads %s', (text, value) => expect(parseMoney(text)).toBe(value))

  it.each(['', 'abc', '-5', '1.50.00', '1,2345', '12.34,56', '1e3', ','])('refuses "%s"', (text) =>
    expect(parseMoney(text)).toBeNull(),
  )

  it('is exact where a float would not be', () => {
    expect(parseMoney('90071992547409,93')).toBe(900_719_925_474_099_300_000n)
  })
})

describe('formatAmount', () => {
  it('shows cents only when there are any', () => {
    expect(formatAmount(1_234_567n * UNIT)).toBe('1,234,567')
    expect(formatMoney(4500n * UNIT)).toBe('R$\u00a04,500')
    expect(formatAmount(4507n * UNIT + UNIT / 20n)).toBe('4,507.05')
  })

  it('rounds down, never promising more than there is', () => {
    expect(formatAmount(UNIT - 1n)).toBe('0.99')
    expect(formatAmount(4500n * UNIT + 1n)).toBe('4,500')
  })

  it('survives a round trip through the form', () => {
    for (const value of [4500n * UNIT, 1_234_567n * UNIT + UNIT / 4n]) {
      expect(parseMoney(formatAmount(value))).toBe(value)
    }
  })
})
