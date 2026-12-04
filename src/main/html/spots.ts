import { attr, walk, type Document, type Element } from './dom'
import { bodyOf, pathFrom } from './locator'

/**
 * Every element in <body> in document order, numbered from 1: the editor's copy carries
 * these numbers (`data-cms-el`), so a right-click on any element maps back to the same
 * element of the file's own parse. Scripts are skipped (the served copy drops them), as
 * in pointing mode.
 */
export function numberedElements(document: Document): Element[] {
  const body = bodyOf(document)
  if (!body) return []
  const out: Element[] = []
  walk(document, (element) => {
    if (element.tagName === 'script') return false
    if (element.tagName === 'template') return false
    if (
      element !== body &&
      element.sourceCodeLocation?.startTag &&
      pathFrom(body, element) &&
      attr(element, 'data-craftpages-languages') === undefined
    )
      out.push(element)
    return true
  })
  return out
}
