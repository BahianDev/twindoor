const LOCALE = 'en-GB'
const DAY = 86_400
const HOUR = 3600

/**
 * "2:05" under an hour, "3 h 05 min" under a day, then days and hours. Rounded
 * to the hour there, so a 10-day wait that has just begun reads "10 days".
 */
export function formatDuration(seconds: number): string {
  const left = Math.max(0, Math.floor(seconds))
  const pad = (value: number) => value.toString().padStart(2, '0')
  if (left >= DAY) {
    const total = Math.round(left / HOUR)
    const days = Math.floor(total / 24)
    const hours = total % 24
    return `${days === 1 ? '1 day' : `${days} days`}${hours > 0 ? ` ${hours} h` : ''}`
  }
  if (left < 3600) return `${Math.floor(left / 60)}:${pad(left % 60)}`
  return `${Math.floor(left / 3600)} h ${pad(Math.floor((left % 3600) / 60))} min`
}

/** The length of a deadline: "10 days" or "3 minutes". */
export function formatWindow(seconds: number): string {
  const text = seconds < 3600 ? `${Math.round(seconds / 60)} minutes` : formatDuration(seconds)
  return text.replaceAll(' ', '\u00a0')
}

export function formatDate(seconds: number): string {
  return new Intl.DateTimeFormat(LOCALE, { dateStyle: 'medium' }).format(seconds * 1000)
}

export function formatDateTime(seconds: number): string {
  return new Intl.DateTimeFormat(LOCALE, { dateStyle: 'medium', timeStyle: 'short' }).format(
    seconds * 1000,
  )
}

/** Enough of an account address to compare over the phone. */
export const checkCode = (address: string) => address.slice(-4)
