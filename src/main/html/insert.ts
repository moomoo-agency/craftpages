import { applyPatches, parseWithLocations, type Element, type Patch } from './dom'
import { resolveLocator } from './locator'
import type { ElementLocator, FormPosition } from '../../shared/types'

/**
 * Putting a snippet (a form, a video) at a spot picked on the page: before, after, inside
 * at the start or end, or in place of the element. Nothing else in the file moves.
 */

function insertOffset(element: Element, position: FormPosition): number | null {
  const location = element.sourceCodeLocation
  if (!location) return null
  if (position === 'before' || position === 'replace') return location.startOffset
  if (position === 'after') return location.endOffset
  if (!location.endTag || !location.startTag) return null // void element: no inside
  return position === 'start' ? location.startTag.endOffset : location.endTag.startOffset
}

/** The patch that puts `snippet` at the picked element; throws when the spot is gone. */
export function insertPatch(
  source: string,
  locator: ElementLocator,
  position: FormPosition
): (snippet: string) => Patch {
  const target = resolveLocator(parseWithLocations(source), locator)
  if (!target) throw new Error('The picked element is no longer on the page. Pick it again.')
  const at = insertOffset(target, position)
  if (at === null) throw new Error('Can’t put anything inside this element; pick before or after.')
  const end = target.sourceCodeLocation!.endOffset
  const lineStart = source.lastIndexOf('\n', at - 1) + 1
  const indent = source.slice(lineStart, at)
  return (snippet) =>
    position === 'replace'
      ? // The snippet takes the element's bytes, indented like it.
        {
          start: at,
          end,
          text: /^[ \t]*$/.test(indent) ? snippet.replace(/\n/g, `\n${indent}`) : snippet
        }
      : // On lines of its own, so removing it later gives back the page as it was.
        /^[ \t]*$/.test(indent)
        ? { start: lineStart, end: lineStart, text: `${snippet}\n` }
        : { start: at, end: at, text: `\n${snippet}${source[at] === '\n' ? '' : '\n'}` }
}

/** `source` with `snippet` at the picked spot. */
export function insertAt(
  source: string,
  locator: ElementLocator,
  position: FormPosition,
  snippet: string
): string {
  return applyPatches(source, [insertPatch(source, locator, position)(snippet)])
}

/** A tag added at the end of <head> (null when the page has no <head> to put it in). */
export function headPatch(source: string, tag: string): Patch | null {
  const head = /<\/head\s*>/i.exec(source)
  if (!head) return null
  return { start: head.index, end: head.index, text: `  ${tag}\n` }
}
