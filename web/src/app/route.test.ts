import { describe, expect, it } from 'vitest'
import { parseRoute } from './route'

describe('parseRoute', () => {
  it('opens an agreement by its number', () => {
    expect(parseRoute('#/agreement/40')).toEqual({ screen: 'agreement', id: 40 })
    expect(parseRoute('#/agreement/4294967295')).toEqual({ screen: 'agreement', id: 4294967295 })
  })

  it('does not ask the network for a number no agreement can have', () => {
    expect(parseRoute('#/agreement/4294967296')).toEqual({ screen: 'notFound' })
    expect(parseRoute('#/agreement/abc')).toEqual({ screen: 'notFound' })
  })
})
