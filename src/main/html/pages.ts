import { parseWithLocations, type Document, type Element } from './dom'

/**
 * Reading every page of a large site (400 pages of 400 KB) parsed at once ran out of memory.
 * Two ways to read all pages without holding all parsed documents:
 */

/** Pages whose documents are parsed now: only the last few stay (see lazyPage). */
const parsed: { drop: () => void }[] = []
const KEEP_PARSED = 6

/**
 * A page whose document is parsed when first used. Only the last few documents are kept, so
 * a loop over a large site doesn't hold them all; a dropped one is parsed again when needed.
 * Hold on to `page.document` in a variable while its elements are in use.
 */
export function lazyPage<T extends object = object>(
  path: string,
  source: string,
  extra?: T
): { path: string; source: string; readonly document: Document } & T {
  let document: Document | null = null
  const entry = { drop: () => (document = null) }
  return Object.defineProperty({ path, source, ...(extra as T) }, 'document', {
    enumerable: true,
    get(): Document {
      if (!document) {
        document = parseWithLocations(source)
        parsed.push(entry)
        if (parsed.length > KEEP_PARSED) parsed.shift()!.drop()
      }
      return document
    }
  }) as { path: string; source: string; readonly document: Document } & T
}

/**
 * Cuts an element kept from a page off its parent, so the rest of the parsed page can go.
 * Only for elements used later by their own attributes, text and source offsets.
 */
export function detach<T extends Element | null>(element: T): T {
  if (element) (element as { parentNode: unknown }).parentNode = null
  return element
}
