import { createHash } from 'crypto'
import { mkdir, readFile, writeFile } from 'fs/promises'
import { join, posix } from 'path'
import sharp, { type Metadata } from 'sharp'
import { log } from '../log'

/**
 * Responsive images, made at publish (Project settings → Speed): each JPEG, PNG or WebP a
 * page shows in an <img> goes up in a few smaller widths, and as AVIF and WebP, so a phone
 * downloads an image the size of its screen in the smallest format it reads. The copies are
 * named by the original's content (`_img/<hash>/<name>-<width>.<ext>`), so they're cached for
 * a year, and kept in `.sitecms/cache/img/` so a publish only encodes images that changed.
 * The site's own files are never touched.
 */

export const IMAGE_DIR = '_img'

/** Widths offered, in pixels; never above the original's. */
const WIDTHS = [480, 800, 1200, 1600, 2400]
const MAX_WIDTH = 2400
/** Below this, a smaller copy saves too little to be worth another file. */
const MIN_STEP = 0.85
/** Larger originals are left alone (and would be slow to encode). */
const MAX_BYTES = 25 * 1024 * 1024

export const RESPONSIVE = /\.(jpe?g|png|webp)$/i

export type ImageFormat = 'avif' | 'webp' | 'jpeg' | 'png'

export interface ImageVariant {
  width: number
  format: ImageFormat
  /** Where it's published, site-relative. */
  path: string
  /** null: the original file itself (its own width). */
  content: Buffer | null
}

export interface ResponsiveImage {
  width: number
  height: number
  /** The original's own format, smallest first; its largest is the original file when it fits. */
  fallback: ImageVariant[]
  /** Modern formats, offered in <source> elements; none for an original already in WebP. */
  modern: { format: 'avif' | 'webp'; variants: ImageVariant[] }[]
}

const formatOf = (path: string): ImageFormat =>
  /\.png$/i.test(path) ? 'png' : /\.webp$/i.test(path) ? 'webp' : 'jpeg'

const extension = (format: ImageFormat): string => (format === 'jpeg' ? 'jpg' : format)

async function encode(bytes: Buffer, width: number, format: ImageFormat): Promise<Buffer> {
  const image = sharp(bytes, { failOn: 'none' })
    .rotate()
    .resize({ width, withoutEnlargement: true })
  switch (format) {
    case 'avif':
      return image.avif({ quality: 55, effort: 4 }).toBuffer()
    case 'webp':
      return image.webp({ quality: 78 }).toBuffer()
    case 'png':
      return image.png({ compressionLevel: 9, palette: false }).toBuffer()
    default:
      return image.jpeg({ quality: 80, mozjpeg: true }).toBuffer()
  }
}

/**
 * The published copies of one image, encoded or read from the cache. null when it isn't worth
 * it or can't be read (an animation, a broken file, a huge one): the <img> stays as it is.
 */
export async function responsiveImage(
  path: string,
  bytes: Buffer,
  cacheDir: string | null
): Promise<ResponsiveImage | null> {
  if (bytes.length > MAX_BYTES) return null
  let meta: Metadata
  try {
    meta = await sharp(bytes, { failOn: 'none' }).metadata()
  } catch {
    return null
  }
  if (!meta.width || !meta.height || (meta.pages ?? 1) > 1) return null
  // EXIF-rotated photos: what the browser shows is the rotated size.
  const turned = (meta.orientation ?? 1) >= 5
  const width = turned ? meta.height : meta.width
  const height = turned ? meta.width : meta.height
  const own = formatOf(path)
  const hash = createHash('sha256').update(bytes).digest('hex').slice(0, 12)
  const name =
    posix
      .basename(path)
      .replace(/\.[^.]+$/, '')
      .replace(/[^\w-]+/g, '-') || 'image'
  const top = Math.min(width, MAX_WIDTH)
  const widths = [...WIDTHS.filter((w) => w < top * MIN_STEP), top]

  const variant = async (w: number, format: ImageFormat): Promise<ImageVariant> => {
    const target = `${IMAGE_DIR}/${hash}/${name}-${w}.${extension(format)}`
    // The original's own size and format: the file itself, as it is.
    if (format === own && w === width) return { width: w, format, path, content: null }
    const cached = cacheDir ? join(cacheDir, `${hash}-${w}.${extension(format)}`) : null
    const stored: Buffer | null = cached ? await readFile(cached).catch(() => null) : null
    if (stored) return { width: w, format, path: target, content: stored }
    const content: Buffer = await encode(bytes, w, format)
    if (cached) {
      await mkdir(cacheDir!, { recursive: true })
      await writeFile(cached, content).catch(() => null)
    }
    return { width: w, format, path: target, content }
  }

  try {
    const fallback: ImageVariant[] = []
    for (const w of widths) fallback.push(await variant(w, own))
    const modern: ResponsiveImage['modern'] = []
    for (const format of own === 'webp' ? (['avif'] as const) : (['avif', 'webp'] as const)) {
      const variants: ImageVariant[] = []
      for (const w of widths) variants.push(await variant(w, format))
      // A modern copy bigger than the original at full size isn't an improvement.
      const largest = variants[variants.length - 1].content
      const original = fallback[fallback.length - 1]
      const originalSize = original.content?.length ?? bytes.length
      if (largest && largest.length < originalSize) modern.push({ format, variants })
    }
    return { width, height, fallback, modern }
  } catch (error) {
    log.warn('publish', `No responsive copies (sent as written): ${path}`, error)
    return null
  }
}

/**
 * Whether the site's CSS picks images by what's around them (`.card > img`, `h2 + img`): then
 * a <picture> around an <img> would break those rules, and only same-format sizes are offered.
 */
export const selectsImagesByParent = (css: string): boolean =>
  /[>+~]\s*img\b/i.test(css.replace(/\/\*[\s\S]*?\*\//g, ''))
