import { expect, it } from 'vitest'
import { LEGAL_NOTICE } from './copy'

/** Every source file a person's words can come from, and the page itself. */
const sources = import.meta.glob<string>(
  ['./**/*.{ts,tsx}', '../index.html', '!./contracts/**', '!./**/*.test.ts'],
  { eager: true, query: '?raw', import: 'default' },
)

/** Claims the product cannot back up, and roles the law reserves for someone else. */
const FORBIDDEN =
  /\bmediator|\barbitrator|\bjudges?\b|guarantee|secure and compliant|fully compliant|legally valid|\b(first|only) (app|product|platform|service)\b|\b(first|only) (on stellar|in brazil)/i

/** The product speaks English only, except for the name of the account the law asks for. */
const PORTUGUESE = /[ãõç]|caucao|inquilin|locador|\bproprietári/i

it('makes no forbidden claim and has no leftover Portuguese', () => {
  expect(Object.keys(sources).length).toBeGreaterThan(30)
  for (const [file, text] of Object.entries(sources)) {
    const own = text.replace('caderneta de poupança', '')
    expect(own.match(FORBIDDEN)?.[0], file).toBeUndefined()
    expect(own.match(PORTUGUESE)?.[0], file).toBeUndefined()
    expect(own.includes('\u2014'), `${file} has an em dash`).toBe(false)
  }
})

it('keeps the legal notice word for word', () => {
  expect(LEGAL_NOTICE).toBe(
    "Demo on the Stellar test network. tBRL is a test token with no value, and the yield is simulated. Brazilian Law 8.245/91 (art. 38, § 2) requires cash rental deposits to be held in a savings account (caderneta de poupança). This app is not such an account, and we do not claim it meets that requirement. The appointed third party's decision only sets how the smart contract splits the funds: it is not a court ruling or arbitration, and it does not stop anyone from going to court. This is not legal advice.",
  )
})
