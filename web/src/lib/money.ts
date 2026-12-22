import type { Lang } from '../i18n/lang'

/** tBRL has 7 decimal places. Amounts are always bigint, never float. */
export const UNIT = 10_000_000n
const CENT = UNIT / 100n

const WHOLE = /^(\d+|\d{1,3}([.,]\d{3})+)$/

/**
 * Reads what a person typed, in either convention ("1.200,50" or "1,200.50").
 * A final separator followed by one or two digits marks the cents.
 */
export function parseMoney(text: string): bigint | null {
  const clean = text.replace(/R\$|\s/g, '')
  const decimal = /[.,](\d{1,2})$/.exec(clean)
  const whole = decimal ? clean.slice(0, decimal.index) : clean
  if (!WHOLE.test(whole)) return null
  const cents = decimal ? decimal[1].padEnd(2, '0') : '00'
  return BigInt(whole.replace(/[.,]/g, '')) * UNIT + BigInt(cents) * CENT
}

/** Rounds down to the cent, so the screen never promises more than is there. */
export function formatAmount(value: bigint, lang: Lang): string {
  const [group, point] = lang === 'pt' ? ['.', ','] : [',', '.']
  const cents = (value < 0n ? -value : value) / CENT
  const whole = (cents / 100n).toString().replace(/\B(?=(\d{3})+$)/g, group)
  const sign = value < 0n && cents > 0n ? '-' : ''
  return `${sign}${whole}${point}${(cents % 100n).toString().padStart(2, '0')}`
}

export function formatMoney(value: bigint, lang: Lang): string {
  return `R$\u00a0${formatAmount(value, lang)}`
}

export function sum(values: bigint[]): bigint {
  return values.reduce((total, value) => total + value, 0n)
}
