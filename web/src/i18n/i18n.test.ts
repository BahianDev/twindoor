import { describe, expect, it } from 'vitest'
import { en } from './en'
import { pt } from './pt'

/** Every text of a language, calling the ones that take values. */
function texts(node: unknown): string[] {
  if (typeof node === 'string') return [node]
  if (typeof node === 'function') return [String(node(2, 3))]
  return Object.values(node as object).flatMap(texts)
}

/** Claims the product cannot back up, and roles the law reserves for someone else. */
const FORBIDDEN =
  /mediador|árbitro|mediator|arbitrator|sem briga|conforme a lei|validade jurídica|substitui a poupança|primeir[oa] (do mundo|na stellar)|legally valid|first on stellar/i

describe.each([
  ['pt', pt],
  ['en', en],
])('%s', (_, messages) => {
  it('has no empty text and no forbidden claim', () => {
    for (const text of texts(messages)) {
      expect(text.trim()).not.toBe('')
      expect(text).not.toMatch(FORBIDDEN)
    }
  })
})

it('has the same number of texts in both languages', () => {
  expect(texts(en)).toHaveLength(texts(pt).length)
})
