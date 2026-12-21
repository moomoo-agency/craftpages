import { cloneElement, isValidElement, useId, useState } from 'react'
import { Icon, info } from '@wordpress/icons'
import { useT } from '../i18n'
import { stampLabel, type SectionState } from '../lib/stamps'

interface FieldProps {
  label: string
  /** Marked "Required": only fields the action can't do without (see kb decision on stamps). */
  required?: boolean
  hint?: React.ReactNode
  children: React.ReactNode
}

type ControlProps = { id?: string; 'aria-describedby'?: string; 'aria-required'?: boolean }

const CONTROLS = new Set(['input', 'select', 'textarea'])

/**
 * A labelled form field. A single input / select / textarea gets the label by `for` and the
 * hint as its description; anything else (an input with buttons…) is wrapped by the label.
 */
export function Field({ label, hint, required, children }: FieldProps): React.JSX.Element {
  const id = useId()
  const t = useT()
  const mark = required && <span className="field__required">{t('common.required')}</span>
  const hintId = hint ? `${id}-hint` : undefined
  const hintNode = hint && (
    <span id={hintId} className="field__hint">
      {hint}
    </span>
  )

  if (
    isValidElement<ControlProps>(children) &&
    typeof children.type === 'string' &&
    CONTROLS.has(children.type)
  ) {
    const controlId = children.props.id ?? id
    return (
      <div className="field">
        <label className="field__label" htmlFor={controlId}>
          {label}
          {mark}
        </label>
        {cloneElement(children, {
          id: controlId,
          ...(required ? { 'aria-required': true } : {}),
          'aria-describedby':
            [children.props['aria-describedby'], hintId].filter(Boolean).join(' ') || undefined
        })}
        {hintNode}
      </div>
    )
  }

  return (
    <div className="field">
      <label className="field__wrap">
        <span className="field__label">
          {label}
          {mark}
        </span>
        {children}
      </label>
      {hintNode}
    </div>
  )
}

interface SectionProps {
  title: string
  description?: React.ReactNode
  actions?: React.ReactNode
  /** Stamped by the title; the section list repeats it. */
  state?: SectionState
  /** The page's status section: opens the page, set larger. */
  lead?: boolean
  children: React.ReactNode
}

/** A state stamp. It presses in when the state changes while the page is open. */
export function Stamp({ state }: { state: SectionState }): React.JSX.Element {
  const t = useT()
  const [shown, setShown] = useState(state)
  const [presses, setPresses] = useState(0)
  if (shown !== state) {
    setShown(state)
    setPresses((n) => n + 1)
  }
  return (
    <span key={presses} className={`stamp stamp--${state}${presses ? ' stamp--pressed' : ''}`}>
      {t(stampLabel(state))}
    </span>
  )
}

export function Section({
  title,
  description,
  actions,
  state,
  lead,
  children
}: SectionProps): React.JSX.Element {
  const id = useId()
  return (
    <section
      className={`panel${lead ? ' panel--lead' : ''}`}
      aria-labelledby={id}
      data-section-title={title}
      data-section-state={state}
    >
      <header className="panel__head">
        <div className="panel__title">
          <div className="panel__heading">
            <h2 id={id}>{title}</h2>
            {state && <Stamp state={state} />}
          </div>
          {description && <p className="muted">{description}</p>}
        </div>
        {actions && <div className="panel__actions">{actions}</div>}
      </header>
      <div className="panel__body">{children}</div>
    </section>
  )
}

export function Notice({
  kind = 'info',
  children
}: {
  kind?: 'info' | 'error' | 'success' | 'warning'
  children: React.ReactNode
}): React.JSX.Element {
  return <div className={`notice notice--${kind}`}>{children}</div>
}

/** Explainers the user folded ("Got it"), by a key from their text: kept between sessions. */
const FOLDED_KEY = 'cp.explainersFolded'
const readFolded = (): Set<string> => {
  try {
    return new Set(JSON.parse(localStorage.getItem(FOLDED_KEY) ?? '[]') as string[])
  } catch {
    return new Set()
  }
}
const saveFolded = (folded: Set<string>): void =>
  localStorage.setItem(FOLDED_KEY, JSON.stringify([...folded].slice(-500)))

/** The plain text of React children, for a stable key. */
function textOf(node: React.ReactNode): string {
  if (node === null || node === undefined || typeof node === 'boolean') return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textOf).join('')
  if (isValidElement<{ children?: React.ReactNode }>(node)) return textOf(node.props.children)
  return ''
}

const keyOf = (text: string): string => {
  let hash = 0
  for (let i = 0; i < text.length; i++) hash = (hash * 31 + text.charCodeAt(i)) | 0
  return `${text.length}:${hash}`
}

/**
 * A broader explanation: what a feature does, what it sets up or what happens next.
 * Field hints describe one field; notices report results; this explains.
 *
 * It helps a newcomer once, then it is noise: shown open the first time, "Got it" folds it to
 * one line (remembered), and the line opens it again. `fixed` keeps it open: for text about the
 * current state or a step in a flow (a confirmation email, a host key), not about the feature.
 */
export function Explainer({
  title,
  fixed,
  id,
  children
}: {
  title?: React.ReactNode
  /** Always open: the text reports a state or a step, not what the feature is. */
  fixed?: boolean
  /** A stable key for the folded state; by default one from the text. */
  id?: string
  children: React.ReactNode
}): React.JSX.Element {
  const t = useT()
  const key = id ?? keyOf(textOf(title) + '\n' + textOf(children))
  const [folded, setFolded] = useState(() => !fixed && readFolded().has(key))
  const fold = (next: boolean): void => {
    const all = readFolded()
    if (next) all.add(key)
    else all.delete(key)
    saveFolded(all)
    setFolded(next)
  }
  if (folded) {
    const summary = textOf(title) || textOf(children)
    return (
      <button type="button" className="explainer explainer--folded" onClick={() => fold(false)}>
        <Icon icon={info} size={18} className="explainer__icon" aria-hidden="true" />
        <span className="explainer__summary">{summary}</span>
        <span className="explainer__more">{t('common.explainerShow')}</span>
      </button>
    )
  }
  return (
    <div className="explainer">
      <Icon icon={info} size={20} className="explainer__icon" aria-hidden="true" />
      <div className="explainer__body">
        {title && <strong className="explainer__title">{title}</strong>}
        {children}
      </div>
      {!fixed && (
        <button type="button" className="btn btn--ghost btn--small explainer__fold" onClick={() => fold(true)}>
          {t('common.explainerFold')}
        </button>
      )}
    </div>
  )
}
