import { describe, expect, it } from 'vitest'
import { fit, isLargePhoto, KEEP_BELOW, shrinkPhotos } from './shrink'

describe('fit', () => {
  it('keeps the shape and limits the long side', () => {
    expect(fit(4000, 3000)).toEqual({ width: 1600, height: 1200 })
    expect(fit(3000, 4000)).toEqual({ width: 1200, height: 1600 })
    expect(fit(20_000, 2)).toEqual({ width: 1600, height: 1 })
  })

  it('never enlarges', () => {
    expect(fit(800, 600)).toEqual({ width: 800, height: 600 })
  })
})

describe('shrinkPhotos', () => {
  const large = (type: string) => new File([new Uint8Array(KEEP_BELOW + 1)], 'file', { type })

  it('only touches large photos', () => {
    expect(isLargePhoto(large('image/jpeg'))).toBe(true)
    expect(isLargePhoto(large('application/pdf'))).toBe(false)
    expect(isLargePhoto(large('image/svg+xml'))).toBe(false)
    expect(isLargePhoto(new File(['x'], 'small.jpg', { type: 'image/jpeg' }))).toBe(false)
  })

  it('keeps every file, in order, when a photo cannot be opened', async () => {
    // There is no canvas here, as in a browser that does not know the format.
    const files = [large('image/heic'), large('application/pdf'), new File(['x'], 'small.jpg', { type: 'image/jpeg' })]
    expect(await shrinkPhotos(files)).toEqual(files)
  })
})
