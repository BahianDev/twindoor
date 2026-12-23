/** Long side of a recorded photo. Enough to see a scratch, small enough to send many at once. */
const MAX_SIDE = 1600
const QUALITY = 0.8
/** Below this there is little to gain, so the file stays exactly as it was chosen. */
export const KEEP_BELOW = 500 * 1024

/** Documents, drawings and animations would lose more than size. */
const PHOTO = /^image\/(jpeg|png|webp|avif|heic|heif)$/

/** Fits a picture inside the largest side, and never makes it bigger. */
export function fit(width: number, height: number): { width: number; height: number } {
  const scale = Math.min(1, MAX_SIDE / Math.max(width, height))
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) }
}

export const isLargePhoto = ({ type, size }: Pick<File, 'type' | 'size'>) =>
  PHOTO.test(type) && size > KEEP_BELOW

/** Drawn from an <img>, which already turns the picture the way the phone was held. */
async function smallerCopy(file: File): Promise<File> {
  const url = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    const canvas = document.createElement('canvas')
    Object.assign(canvas, fit(image.naturalWidth, image.naturalHeight))
    const context = canvas.getContext('2d')
    if (!context) return file
    // JPEG has no transparency, which would come out black.
    context.fillStyle = '#fff'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', QUALITY),
    )
    if (!blob || blob.size >= file.size) return file
    return new File([blob], `${file.name.replace(/\.[^.]*$/, '')}.jpg`, { type: 'image/jpeg' })
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** One after the other, because a phone cannot hold many full-size photos in memory. */
export async function shrinkPhotos(files: File[]): Promise<File[]> {
  const result: File[] = []
  for (const file of files) {
    // A format this browser cannot open is kept as it is.
    result.push(isLargePhoto(file) ? await smallerCopy(file).catch(() => file) : file)
  }
  return result
}
