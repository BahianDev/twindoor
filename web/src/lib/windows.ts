import { QUICK_WINDOW_SECONDS } from './sample'
import type { Role } from './turn'

const DAY = 86_400
/** The contract refuses anything longer. */
export const MAX_WINDOW_DAYS = 90

export type WindowChoice = 'standard' | 'custom' | 'quick'

/** Days each person has to reply, as typed. */
export type WindowDays = Record<Role, string>
export const STANDARD_DAYS: WindowDays = { landlord: '10', tenant: '10', resolver: '15' }

/** Whole days within what the contract accepts, or `null`. */
export function parseDays(text: string): number | null {
  if (!/^\d{1,3}$/.test(text.trim())) return null
  const days = Number(text)
  return days >= 1 && days <= MAX_WINDOW_DAYS ? days : null
}

/** In seconds, or `null` while one of the custom numbers is not valid. */
export function windowsOf(choice: WindowChoice, custom: WindowDays): Record<Role, number> | null {
  if (choice === 'quick') {
    return {
      landlord: QUICK_WINDOW_SECONDS,
      tenant: QUICK_WINDOW_SECONDS,
      resolver: QUICK_WINDOW_SECONDS,
    }
  }
  const { landlord, tenant, resolver } = choice === 'custom' ? custom : STANDARD_DAYS
  const [first, second, third] = [landlord, tenant, resolver].map(parseDays)
  if (!first || !second || !third) return null
  return { landlord: first * DAY, tenant: second * DAY, resolver: third * DAY }
}
