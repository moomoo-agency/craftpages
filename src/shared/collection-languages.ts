import type {
  Collection,
  CollectionEntry,
  CollectionField,
  FieldValue,
  ImageValue,
  TranslationState
} from './types'

/**
 * Collections on a site with languages: an entry's values are in the collection's language,
 * its translations sit next to them per language. What isn't translated shows the original,
 * so a list in another language is never missing an entry.
 */

/** Types that are worded, so translated unless the owner says a field is the same everywhere. */
const WORDED = new Set(['text', 'richtext', 'longtext', 'list', 'image'])
/** Types that can be switched to "translated" (a link to a page in that language's own site). */
const SWITCHABLE = new Set([...WORDED, 'link'])

export const canTranslate = (field: CollectionField): boolean => SWITCHABLE.has(field.type)

export const translatable = (field: CollectionField): boolean =>
  canTranslate(field) && (field.translate ?? WORDED.has(field.type))

/** A value as one string, for comparing (an image: its src and alt). */
export const valueKey = (value: FieldValue | undefined): string =>
  value === undefined ? '' : typeof value === 'string' ? value : `${value.src}|${value.alt}`

/** The text a value says: what a translation translates (an image: its alt). */
export const wordsOf = (value: FieldValue | undefined): string =>
  value === undefined ? '' : typeof value === 'string' ? value.trim() : value.alt.trim()

const filled = (value: FieldValue | undefined): boolean =>
  value !== undefined &&
  (typeof value === 'string' ? value.trim() !== '' : value.src !== '' || value.alt.trim() !== '')

/** The slug of an entry's page in a language. */
export const slugIn = (entry: CollectionEntry, code: string): string =>
  entry.translations?.[code]?.slug || entry.slug

/** Whether an entry has anything translated into a language (then it has its own page there). */
export const isTranslated = (entry: CollectionEntry, code: string): boolean => {
  const translation = entry.translations?.[code]
  return Boolean(translation && Object.values(translation.values).some(filled))
}

/**
 * An entry's values in a language: translated fields from its translation, the rest (and
 * whatever isn't translated yet) as in the collection. `localize` rewrites an address to the
 * same page in that language.
 */
export function valuesIn(
  collection: Collection,
  entry: CollectionEntry,
  code: string,
  localize: (href: string) => string = (href) => href
): Record<string, FieldValue> {
  const translation = entry.translations?.[code]
  const values: Record<string, FieldValue> = {}
  for (const field of collection.fields) {
    const own = entry.values[field.key]
    const theirs = translatable(field) ? translation?.values[field.key] : undefined
    let value: FieldValue | undefined = own
    if (field.type === 'image') {
      const base = (own && typeof own === 'object' ? own : { src: '', alt: '' }) as ImageValue
      const other = theirs && typeof theirs === 'object' ? theirs : null
      value = {
        src: other?.src || base.src,
        alt: other?.alt.trim() ? other.alt : base.alt
      }
    } else if (typeof theirs === 'string' && theirs.trim()) {
      value = theirs
    }
    if (field.type === 'link' && typeof value === 'string' && value === own) value = localize(value)
    values[field.key] = value ?? (field.type === 'image' ? { src: '', alt: '' } : '')
  }
  return values
}

/** Where an entry's translation into a language stands. */
export function translationState(
  collection: Collection,
  entry: CollectionEntry,
  code: string
): TranslationState {
  const translation = entry.translations?.[code]
  const missing: string[] = []
  const changed: string[] = []
  for (const field of collection.fields) {
    if (!translatable(field)) continue
    const own = entry.values[field.key]
    // Nothing to translate: an empty value, an image without alt text, a figure ("2025", "96%").
    if (!/\p{L}/u.test(wordsOf(own))) continue
    const theirs = translation?.values[field.key]
    const done = field.type === 'image' ? Boolean(theirs && wordsOf(theirs)) : filled(theirs)
    if (!done) {
      missing.push(field.key)
      continue
    }
    if ((translation?.from[field.key] ?? valueKey(own)) !== valueKey(own)) changed.push(field.key)
  }
  const state: TranslationState['state'] = !isTranslated(entry, code)
    ? 'missing'
    : missing.length
      ? 'partial'
      : changed.length
        ? 'outdated'
        : 'done'
  return { state, missing, changed }
}
