import { describe, expect, it } from 'vitest'
import { NEEDS } from '../copy'
import { packEvidence } from '../lib/evidencePackage'
import { createEvidence, MAX_FILES } from '../lib/evidence'
import { filesProblem } from './forms'

const photos = (count: number) => ({
  files: Array.from({ length: count }, (_, index) => new File(['x'], `${index}.png`, { type: 'image/png' })),
  note: '',
})
const labels = { property: '', names: {} }

describe('filesProblem', () => {
  it('refuses exactly what could not be sent afterwards', async () => {
    expect(filesProblem(photos(MAX_FILES))).toBeNull()
    await expect(packEvidence([await createEvidence('entry', photos(MAX_FILES))], labels)).resolves.toBeInstanceOf(Blob)

    expect(filesProblem(photos(MAX_FILES + 1))).toBe(NEEDS.tooMany)
    await expect(packEvidence([await createEvidence('entry', photos(MAX_FILES + 1))], labels)).rejects.toThrow('packageTooBig')
  })

  it('refuses files that are too large together', () => {
    const large = new File([new Uint8Array(26 * 1024 * 1024)], 'large.jpg', { type: 'image/jpeg' })
    expect(filesProblem({ files: [large], note: '' })).toBe(NEEDS.tooBig)
  })
})
