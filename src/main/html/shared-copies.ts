import { readFile } from 'fs/promises'
import { join } from 'path'
import { hasDraft } from '../drafts'
import { getWorkspace } from '../state'
import { getSiteSettings } from '../settings'
import { componentLanguage, pageComponents, scanComponents, scopedComponentId } from './components'
import { applyPatches, parseWithLocations, walk, type Element, type Patch } from './dom'

/** An anchor this long is told apart from other markup on the page. */
const MIN_ANCHOR = 200

/** Where a change inside a shared part also went, and the pages it couldn't go to. */
export interface SharedCopies {
  writes: { path: string; content: string }[]
  /** The shared part's name (its selector), when the change was inside one. */
  part: string | null
  skipped: { path: string; reason: 'variant' | 'draft' }[]
}

/**
 * A change made on one page inside a shared part (header, footer…), made on every other page
 * with the same bytes around the change (see the anchor below). `patchFor` gives the change for a page's
 * source with offsets inside the part (a form snippet can differ by page). Pages with another
 * variant of the part, or with unsaved edits, are left out and listed.
 */
export async function sharedCopies(
  root: string,
  path: string,
  source: string,
  patch: Patch,
  textFor: (otherSource: string) => string = () => patch.text
): Promise<SharedCopies> {
  const none: SharedCopies = { writes: [], part: null, skipped: [] }
  const document = parseWithLocations(source)
  let label: string | null = null
  let partElement: Element | null = null
  for (const [signature, element] of pageComponents(document)) {
    const location = element.sourceCodeLocation
    if (location && location.startOffset <= patch.start && patch.end <= location.endOffset) {
      label = signature
      partElement = element
      break
    }
  }
  if (!label || !partElement) return none
  // The anchor: the smallest element around the change (a popup, a column), big enough to be
  // told apart. Other pages need the same bytes there, not the same whole part: WordPress
  // varies small things across copies (an image's loading attribute).
  const around: Element[] = []
  walk(partElement, (element) => {
    const location = element.sourceCodeLocation
    if (!location || location.startOffset > patch.start || patch.end > location.endOffset) return false
    around.push(element)
    return true
  })
  let anchor = around[around.length - 1] ?? partElement
  for (let i = around.length - 1; i >= 0; i--) {
    anchor = around[i]
    const location = anchor.sourceCodeLocation!
    if (location.endOffset - location.startOffset >= MIN_ANCHOR) break
  }
  const start = anchor.sourceCodeLocation!.startOffset
  const part = source.slice(start, anchor.sourceCodeLocation!.endOffset)
  const { languages } = await getSiteSettings(root)
  const id = scopedComponentId(label, componentLanguage(path, languages))
  const pages = getWorkspace()?.pages.map((page) => page.path) ?? []
  const group = new Set((await scanComponents(root, pages)).find((g) => g.id === id)?.pages ?? [])

  // Every page with the same anchor gets the change, also where the part has another wrapper
  // (a home page with its own footer); pages of the part without it are listed as skipped.
  const result: SharedCopies = { writes: [], part: label, skipped: [] }
  const others = pages.filter((other) => other !== path)
  for (let i = 0; i < others.length; i += 16) {
    const read = await Promise.all(
      others.slice(i, i + 16).map(async (other) => ({
        other,
        text: await readFile(join(root, other), 'utf8').catch(() => null)
      }))
    )
    for (const { other, text } of read) {
      if (text === null) continue
      // Found without parsing the page: the anchor's bytes, once.
      const at = text.indexOf(part)
      if (at < 0 || text.indexOf(part, at + 1) >= 0) {
        if (group.has(other)) result.skipped.push({ path: other, reason: 'variant' })
        continue
      }
      if (hasDraft(other)) {
        result.skipped.push({ path: other, reason: 'draft' })
        continue
      }
      const moved: Patch = {
        start: at + (patch.start - start),
        end: at + (patch.end - start),
        text: textFor(text)
      }
      result.writes.push({ path: other, content: applyPatches(text, [moved]) })
    }
  }
  return result
}
