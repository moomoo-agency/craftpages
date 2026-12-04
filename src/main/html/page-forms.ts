import { attr, parseWithLocations, textContent, walk, type Document, type Element } from './dom'
import { bodyOf, locatorOf } from './locator'
import type { PageForm, PageFormField } from '../../shared/types'

/**
 * The page's own <form>s, read well enough to build the same form in CraftForms:
 * fields with their labels, types, required flags and options, the submit label,
 * a title, and where the form sends today ("Make this a working form").
 */

const clean = (text: string): string => text.replace(/\s+/g, ' ').trim()

/** "first_name" / "firstName" → "First name". */
function labelFromName(name: string): string {
  const words = name
    .replace(/\[\]$/, '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[_\-.[\]]+/g, ' ')
    .trim()
    .toLowerCase()
  return words ? words[0].toUpperCase() + words.slice(1) : ''
}

/** Label text without the field's own text (a <select>'s options inside a wrapping label). */
function labelText(label: Element): string {
  let text = ''
  const visit = (node: Element): void => {
    for (const child of node.childNodes) {
      if (child.nodeName === '#text') text += (child as unknown as { value: string }).value
      else if ('tagName' in child) {
        const tag = (child as Element).tagName
        if (tag === 'select' || tag === 'textarea' || tag === 'input' || tag === 'script') continue
        visit(child as Element)
      }
    }
  }
  visit(label)
  // "Name *" → "Name": the star is the required marker, which CraftForms draws itself.
  return clean(text).replace(/\s*[*:]+\s*$/, '')
}

const INPUT_TYPES: Record<string, PageFormField['type']> = {
  text: 'text',
  email: 'email',
  tel: 'tel',
  url: 'url',
  number: 'number',
  range: 'number',
  date: 'date',
  'datetime-local': 'date',
  file: 'file',
  search: 'text',
  password: 'text'
}

const SKIPPED = new Set(['hidden', 'submit', 'button', 'reset', 'image'])

/** Honeypots and bot traps: hidden from people, so not a field to rebuild. */
function isTrap(element: Element, ancestors: Element[]): boolean {
  const name = (attr(element, 'name') ?? '').toLowerCase()
  if (/^(bot-field|_gotcha|honeypot|hp|website_url)$/.test(name)) return true
  return [element, ...ancestors].some(
    (el) =>
      attr(el, 'hidden') !== undefined ||
      attr(el, 'aria-hidden') === 'true' ||
      /display\s*:\s*none|visibility\s*:\s*hidden/i.test(attr(el, 'style') ?? '')
  )
}

function sendsTo(form: Element, siteHost: string): string {
  if (attr(form, 'data-netlify') !== undefined || attr(form, 'netlify') !== undefined)
    return 'Netlify Forms'
  const action = (attr(form, 'action') ?? '').trim()
  if (/^mailto:/i.test(action)) return 'mailto'
  if (!/^(https?:)?\/\//i.test(action)) return '' // '', '#', a page on this site
  try {
    const host = new URL(action, 'https://placeholder.invalid').hostname.replace(/^www\./, '')
    return host && host !== siteHost ? host : ''
  } catch {
    return ''
  }
}

/** A site search box, not a form to collect anything. */
function isSearch(form: Element, fields: PageFormField[]): boolean {
  if (attr(form, 'role') === 'search') return true
  return (
    fields.length === 1 &&
    fields[0].type === 'text' &&
    /^(q|s|query|search|keywords?)$/i.test(fields[0].name)
  )
}

/** The nearest heading before the form in document order, within the same section if any. */
function headingBefore(body: Element, form: Element): string {
  let last = ''
  let found = false
  walk(body, (element) => {
    if (found) return false
    if (element === form) {
      found = true
      return false
    }
    if (/^h[1-4]$/.test(element.tagName)) last = clean(textContent(element))
    return true
  })
  return last.slice(0, 120)
}

function readFields(
  form: Element,
  document: Document
): { fields: PageFormField[]; submit: string } {
  const labelsFor = new Map<string, string>()
  walk(document, (element) => {
    if (element.tagName === 'label') {
      const target = attr(element, 'for')
      if (target) labelsFor.set(target, labelText(element))
    }
  })

  const fields: PageFormField[] = []
  const groups = new Map<string, PageFormField>()
  let submit = ''

  const visit = (node: Element, ancestors: Element[]): void => {
    for (const child of node.childNodes) {
      if (!('tagName' in child)) continue
      const element = child as Element
      const tag = element.tagName
      const type = (attr(element, 'type') ?? (tag === 'input' ? 'text' : '')).toLowerCase()

      if (
        (tag === 'button' && (type === '' || type === 'submit')) ||
        (tag === 'input' && (type === 'submit' || type === 'image'))
      ) {
        if (!submit)
          submit = clean(tag === 'input' ? (attr(element, 'value') ?? '') : textContent(element))
        continue
      }
      if (tag !== 'input' && tag !== 'select' && tag !== 'textarea') {
        visit(element, [element, ...ancestors])
        continue
      }
      if (tag === 'input' && SKIPPED.has(type)) continue
      if (isTrap(element, ancestors)) continue

      const name = attr(element, 'name') ?? ''
      const id = attr(element, 'id')
      const wrapping = ancestors.find((a) => a.tagName === 'label')
      const ownLabel =
        (id && labelsFor.get(id)) ||
        (wrapping && labelText(wrapping)) ||
        clean(attr(element, 'aria-label') ?? '') ||
        ''
      const placeholder = clean(attr(element, 'placeholder') ?? '')
      const required =
        attr(element, 'required') !== undefined || attr(element, 'aria-required') === 'true'

      if (tag === 'input' && (type === 'radio' || type === 'checkbox')) {
        const option = ownLabel || clean(attr(element, 'value') ?? '') || labelFromName(name)
        const key = `${type}:${name || option}`
        const existing = name ? groups.get(key) : undefined
        if (existing) {
          if (existing.type === 'checkbox') {
            // A second box with the same name: a group of choices, labelled by its fieldset.
            existing.type = 'checkboxes'
            existing.options = [existing.label, option]
            existing.label = legendOf(ancestors) || labelFromName(name)
          } else existing.options.push(option)
          existing.required ||= required
          continue
        }
        const field: PageFormField =
          type === 'radio'
            ? {
                label: legendOf(ancestors) || labelFromName(name),
                type: 'radio',
                name,
                required,
                placeholder: '',
                options: [option]
              }
            : { label: option, type: 'checkbox', name, required, placeholder: '', options: [] }
        if (name) groups.set(key, field)
        fields.push(field)
        continue
      }

      const fieldType: PageFormField['type'] =
        tag === 'textarea'
          ? 'textarea'
          : tag === 'select'
            ? 'select'
            : (INPUT_TYPES[type] ?? 'text')
      const options: string[] = []
      if (tag === 'select') {
        walk(element, (option) => {
          if (option.tagName !== 'option') return true
          const text = clean(textContent(option))
          const value = attr(option, 'value')
          // "Choose…" with an empty value is the prompt, not a choice.
          if (text && value !== '' && attr(option, 'disabled') === undefined) options.push(text)
          return false
        })
      }
      fields.push({
        label: ownLabel || placeholder || labelFromName(name) || fieldType,
        type: fieldType,
        name,
        required,
        placeholder: ownLabel ? placeholder : '',
        options
      })
    }
  }
  visit(form, [])
  return { fields, submit }
}

function legendOf(ancestors: Element[]): string {
  const fieldset = ancestors.find((a) => a.tagName === 'fieldset')
  if (!fieldset) return ''
  const legend = fieldset.childNodes.find(
    (c) => 'tagName' in c && (c as Element).tagName === 'legend'
  )
  return legend ? clean(textContent(legend as Element)) : ''
}

/**
 * The page's plain forms in document order. CraftForms embeds are <div>s, so they never
 * show up here; a form inside one (a rendered preview) is skipped all the same.
 */
export function pageForms(source: string, siteHost = ''): PageForm[] {
  const document = parseWithLocations(source)
  const body = bodyOf(document)
  if (!body) return []
  const out: PageForm[] = []
  walk(body, (element) => {
    if (attr(element, 'data-craftforms-embed') !== undefined) return false
    if (element.tagName !== 'form') return true
    const { fields, submit } = readFields(element, document)
    if (fields.length === 0 || isSearch(element, fields)) return false
    out.push({
      index: out.length,
      locator: locatorOf(body, element),
      title: clean(attr(element, 'aria-label') ?? '') || headingBefore(body, element),
      fields,
      submitLabel: submit,
      sendsTo: sendsTo(element, siteHost.replace(/^www\./, ''))
    })
    return false
  })
  return out
}
