import { expect, it } from 'vitest'
import { formatDuration, formatWindow } from './format'

const DAY = 86_400

it('shows a wait that has just begun at its full length', () => {
  expect(formatDuration(10 * DAY)).toBe('10 days')
  expect(formatDuration(10 * DAY - 40)).toBe('10 days')
  expect(formatDuration(DAY)).toBe('1 day')
})

it('then counts down in days and hours, hours and minutes, and seconds', () => {
  expect(formatDuration(9 * DAY + 5 * 3600)).toBe('9 days 5 h')
  expect(formatDuration(DAY + 3600)).toBe('1 day 1 h')
  expect(formatDuration(DAY - 1)).toBe('23 h 59 min')
  expect(formatDuration(3 * 3600 + 5 * 60)).toBe('3 h 05 min')
  expect(formatDuration(125)).toBe('2:05')
  expect(formatDuration(-5)).toBe('0:00')
})

it('names the length of a deadline', () => {
  expect(formatWindow(15 * DAY)).toBe('15\u00a0days')
  expect(formatWindow(180)).toBe('3\u00a0minutes')
})
