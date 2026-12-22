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
  it('follows each language', () => {
    expect(formatAmount(1_234_567n * UNIT, 'pt')).toBe('1.234.567,00')
    expect(formatAmount(1_234_567n * UNIT, 'en')).toBe('1,234,567.00')
    expect(formatMoney(300n * UNIT, 'pt')).toBe('R$\u00a0300,00')
  })

  it('rounds down, never promising more than there is', () => {
    expect(formatAmount(UNIT - 1n, 'pt')).toBe('0,99')
  })

  it('survives a round trip through the form in both languages', () => {
    for (const lang of ['pt', 'en'] as const) {
      expect(parseMoney(formatAmount(4500n * UNIT, lang))).toBe(4500n * UNIT)
    }
  })
})
