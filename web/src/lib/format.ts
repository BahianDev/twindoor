import type { Lang } from '../i18n/lang'

const LOCALE: Record<Lang, string> = { pt: 'pt-BR', en: 'en-GB' }

/** "2:05" under an hour, "3 h 05 min" under a day; days are left to the caller. */
export function formatClock(seconds: number): string {
  const left = Math.max(0, Math.floor(seconds))
  const pad = (value: number) => value.toString().padStart(2, '0')
  if (left < 3600) return `${Math.floor(left / 60)}:${pad(left % 60)}`
  return `${Math.floor(left / 3600)} h ${pad(Math.floor((left % 3600) / 60))} min`
}

export function formatDuration(seconds: number, day: (n: number) => string): string {
  return seconds >= 86_400 ? day(Math.floor(seconds / 86_400)) : formatClock(seconds)
}

export function formatDateTime(seconds: number, lang: Lang): string {
  return new Intl.DateTimeFormat(LOCALE[lang], { dateStyle: 'medium', timeStyle: 'short' }).format(
    seconds * 1000,
  )
}

export function shortAddress(address: string): string {
  return `${address.slice(0, 4)}…${address.slice(-4)}`
}
