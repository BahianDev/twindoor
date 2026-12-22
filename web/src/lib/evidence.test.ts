import { describe, expect, it } from 'vitest'
import { createEvidence, evidenceMatches, findMatchingFile, hashEvidence, toHex } from './evidence'

const photo = (content: string) => new File([content], 'photo.jpg', { type: 'image/jpeg' })
const draft = (content: string, note = 'Two holes') => ({ files: [photo(content)], note })

describe('evidence', () => {
  it('gives a stable 32-byte hash that verifies', async () => {
    const evidence = await createEvidence('entry', draft('wall'))
    const hash = await hashEvidence(evidence)
    expect(hash).toHaveLength(32)
    expect(await evidenceMatches(evidence, hash)).toBe(true)
  })

  it('is salted, so equal content cannot be recognised on chain', async () => {
    const [one, two] = await Promise.all([
      createEvidence('entry', draft('wall')),
      createEvidence('entry', draft('wall')),
    ])
    expect(toHex(await hashEvidence(one))).not.toBe(toHex(await hashEvidence(two)))
  })

  it('fails when a stored file, the note or the kind changes', async () => {
    const evidence = await createEvidence('claim', draft('wall'))
    const hash = await hashEvidence(evidence)
    const [file] = evidence.files
    // The stored hash is kept as it was: it must not be trusted over the content.
    const swapped = { ...evidence, files: [{ ...file, blob: photo('wall!') }] }
    expect(await evidenceMatches(swapped, hash)).toBe(false)
    expect(await evidenceMatches({ ...evidence, note: 'Ten holes' }, hash)).toBe(false)
    expect(await evidenceMatches({ ...evidence, kind: 'counter' }, hash)).toBe(false)
  })

  it('recognises a registered file by content, not by name', async () => {
    const evidence = await createEvidence('entry', draft('wall'))
    expect(await findMatchingFile(evidence, new Blob(['wall']))).toBe('photo.jpg')
    expect(await findMatchingFile(evidence, photo('wall '))).toBeNull()
  })
})
