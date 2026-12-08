import { readFile } from 'fs/promises'
import { attr, find, parseWithLocations, textContent, type Element } from './html/dom'
import { bodyOf, describe, locatorOf } from './html/locator'
import { numberedElements } from './html/spots'
import { pageForms } from './html/page-forms'
import { hasDraft } from './drafts'
import { resolveInWorkspace } from './workspace'
import { collectionAround, holdsValue, listItemsAround, singleAround } from './collections'
import type { FormPosition, PageSpot } from '../shared/types'

/**
 * A right-click in the page editor: the editor's copy numbers every element in <body>
 * (html/spots.ts), and the same numbering over the file finds the element in the source.
 * Says what the element is, so the menu offers the right actions.
 */
export async function spotAt(
  root: string,
  path: string,
  n: number,
  tag: string
): Promise<PageSpot> {
  if (hasDraft(path)) throw new Error('This page has unsaved edits: save or discard them first.')
  const source = await readFile(resolveInWorkspace(root, path), 'utf8')
  const document = parseWithLocations(source)
  const body = bodyOf(document)
  const element = numberedElements(document)[n - 1]
  if (!body || !element || element.tagName !== tag)
    throw new Error('The page changed since it was opened. Open it again.')

  const ancestors: Element[] = []
  for (
    let node: Element | null = element;
    node && node !== body;
    node = node.parentNode as Element | null
  )
    ancestors.push(node)
  const form = ancestors.find((a) => a.tagName === 'form') ?? null
  const embed = ancestors.find((a) => attr(a, 'data-craftforms-embed') !== undefined) ?? null
  const video = ancestors.find((a) => attr(a, 'data-craftpages-video') !== undefined) ?? null

  // Which of the page's plain forms this is, when it's in one (pageForms counts the same way).
  let formIndex: number | null = null
  if (form) {
    const formLocator = locatorOf(body, form)
    const index = pageForms(source).findIndex(
      (f) => f.locator.path.join('.') === formLocator.path.join('.')
    )
    formIndex = index === -1 ? null : index
  }

  const empty =
    !textContent(element).trim() && !find(element, (e) => e !== element && e.tagName === 'img')
  const voidTag = /^(img|input|br|hr|source|track|wbr|area|col|embed|meta|link)$/.test(
    element.tagName
  )
  const suggested: FormPosition = form ? 'replace' : empty && !voidTag ? 'end' : 'after'

  return {
    n,
    locator: locatorOf(body, element),
    tag: element.tagName,
    hint: describe(element),
    empty,
    canHoldInside: !voidTag,
    formIndex,
    formLocator: form ? locatorOf(body, form) : null,
    inEmbed: Boolean(embed),
    inVideo: Boolean(video),
    suggested,
    listItems: listItemsAround(source, n),
    collection: await collectionAround(root, element),
    single: await singleAround(root, element),
    holdsValue: holdsValue(element)
  }
}
