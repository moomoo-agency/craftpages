import { useEffect, useRef, useState } from 'react'
import { Field, Notice, Section } from '../components/Field'
import Modal from '../components/Modal'
import MediaPicker from '../components/MediaPicker'
import { errorMessage } from '../lib/api'
import { useT } from '../i18n'
import { translatable, translationState, wordsOf } from '../../../shared/collection-languages'
import type {
  Collection,
  CollectionEntry,
  CollectionField,
  CollectionLanguages,
  CollectionUpdate,
  FieldValue,
  ImageValue,
  TranslationState
} from '../../../shared/types'

/**
 * A collection in another language of the site: each entry's translation and where it
 * stands, the cards' own text, and the design its entry pages there are made from.
 */

interface Props {
  collection: Collection
  info: CollectionLanguages
  /** The language shown. */
  code: string
  /** Entries come from a file: translated there (read only here). */
  fromFile: boolean
  onUpdate: (change: CollectionUpdate) => Promise<boolean>
  onEditPage: (path: string) => void
  onInfo: () => void
  onError: (text: string) => void
}

const nameOf = (info: CollectionLanguages, code: string): string =>
  info.languages.find((l) => l.code === code)?.name ?? code

const plain = (value: FieldValue | undefined): string =>
  wordsOf(value)
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

/** A value to read as the original: tags out, its lines kept (a list, a long text). */
const shown = (value: FieldValue | undefined): string =>
  wordsOf(value)
    .replace(/<[^>]+>/g, '')
    .replace(/[ \t]+/g, ' ')
    .trim()

const BADGE: Record<TranslationState['state'], string> = {
  missing: 'badge--muted',
  partial: 'badge--warn',
  outdated: 'badge--outdated',
  done: 'badge--ok'
}

export default function CollectionTranslations({
  collection,
  info,
  code,
  fromFile,
  onUpdate,
  onEditPage,
  onInfo,
  onError
}: Props): React.JSX.Element {
  const t = useT()
  const [editing, setEditing] = useState<CollectionEntry | null>(null)
  const language = nameOf(info, code)
  const base = nameOf(info, info.base)
  const titleField =
    collection.fields.find((f) => f.key === collection.titleField) ?? collection.fields[0]
  const states = collection.entries.map((entry) => translationState(collection, entry, code))
  const done = states.filter((s) => s.state === 'done').length

  const stateLabel = (state: TranslationState['state']): string =>
    t(
      state === 'missing'
        ? 'collections.trMissing'
        : state === 'partial'
          ? 'collections.trPartial'
          : state === 'outdated'
            ? 'collections.trOutdated'
            : 'collections.trDone'
    )

  return (
    <div className="collection-translations">
      <p className="muted small">
        {t('collections.trSummary', { done, count: collection.entries.length, language })}{' '}
        {t('collections.trFallback', { language, base })}
        {collection.entryPages && <> {t('collections.trPages', { language })}</>}
      </p>
      {fromFile && (
        <Notice kind="info">
          {t('collections.trFromFile', {
            path: collection.source?.path ?? '',
            column: `${collection.titleField}.${code}`
          })}
        </Notice>
      )}
      <table className="list collection-entries">
        <thead>
          <tr>
            <th scope="col">{titleField.label}</th>
            <th scope="col">{language}</th>
            <th scope="col">{t('collections.status')}</th>
            <th scope="col">
              <span className="visually-hidden">{t('collections.actions')}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {collection.entries.map((entry, i) => {
            const state = states[i]
            const own = entry.translations?.[code]?.values[titleField.key]
            return (
              <tr key={entry.id}>
                <td>{plain(entry.values[titleField.key]) || entry.slug}</td>
                <td className="collection-entries__value small">
                  {plain(own) || <span className="muted">—</span>}
                </td>
                <td>
                  <span className={`badge ${BADGE[state.state]}`}>{stateLabel(state.state)}</span>
                  {entry.status === 'draft' && (
                    <span className="badge badge--muted">{t('collections.statusDraft')}</span>
                  )}
                </td>
                <td className="collection-entries__actions">
                  {!fromFile && (
                    <button className="btn btn--small" onClick={() => setEditing(entry)}>
                      {state.state === 'missing'
                        ? t('collections.trTranslate')
                        : t('collections.trEdit')}
                    </button>
                  )}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>

      <CardTexts
        collection={collection}
        info={info}
        code={code}
        onUpdate={onUpdate}
        onEditPage={onEditPage}
      />

      {collection.entryPages && (
        <DesignNotice
          collection={collection}
          info={info}
          code={code}
          onUpdate={onUpdate}
          onEditPage={onEditPage}
          onInfo={onInfo}
          onError={onError}
        />
      )}

      {editing && (
        <TranslationForm
          collection={collection}
          entry={editing}
          code={code}
          language={language}
          onClose={() => setEditing(null)}
          onSave={async (change) => {
            if (
              await onUpdate({
                translations: {
                  language: code,
                  ...change,
                  basis: Object.fromEntries(collection.entries.map((e) => [e.id, e.modified]))
                }
              })
            )
              setEditing(null)
          }}
        />
      )}
    </div>
  )
}

// ---------- One entry's translation ----------

interface FormProps {
  collection: Collection
  entry: CollectionEntry
  code: string
  language: string
  onClose: () => void
  onSave: (change: {
    entries?: { id: string; values: Record<string, FieldValue>; slug?: string }[]
    upToDate?: string[]
  }) => Promise<void>
}

function TranslationForm({
  collection,
  entry,
  code,
  language,
  onClose,
  onSave
}: FormProps): React.JSX.Element {
  const t = useT()
  const translation = entry.translations?.[code]
  const fields = collection.fields.filter(
    (field) => translatable(field) && (wordsOf(entry.values[field.key]) || field.type === 'image')
  )
  const [values, setValues] = useState<Record<string, FieldValue>>(() =>
    Object.fromEntries(
      fields.map((field) => [
        field.key,
        translation?.values[field.key] ?? (field.type === 'image' ? { src: '', alt: '' } : '')
      ])
    )
  )
  const [slug, setSlug] = useState(translation?.slug ?? '')
  const [picking, setPicking] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const state = translationState(collection, entry, code)
  const title = t('collections.trTitle', {
    name: plain(entry.values[collection.titleField]) || entry.slug,
    language
  })
  const set = (key: string, value: FieldValue): void => setValues((v) => ({ ...v, [key]: value }))
  // The form opens at its top, with the hint and the first original in view.
  const body = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const timer = setTimeout(() => body.current?.scrollTo({ top: 0 }), 0)
    return () => clearTimeout(timer)
  }, [])

  const save = async (upToDate: boolean): Promise<void> => {
    setBusy(true)
    await onSave({
      entries: [{ id: entry.id, values, slug: slug.trim() }],
      ...(upToDate ? { upToDate: [entry.id] } : {})
    })
    setBusy(false)
  }

  const control = (field: CollectionField): React.JSX.Element => {
    const original = entry.values[field.key]
    const changed = state.changed.includes(field.key)
    const was = translation?.from[field.key]
    const head = (
      <>
        <div className="translate-field__original">
          <span className="muted small">{t('collections.trOriginal')}</span>
          <span>{shown(original) || <span className="muted">—</span>}</span>
        </div>
        {changed && was !== undefined && (
          <p className="translate-field__changed small">
            {t('collections.trChangedWas', {
              was: (field.type === 'image' ? was.slice(was.indexOf('|') + 1) : was).replace(
                /<[^>]+>/g,
                ' '
              )
            })}
          </p>
        )}
      </>
    )
    if (field.type === 'image') {
      const image = (values[field.key] ?? { src: '', alt: '' }) as ImageValue
      const own = original && typeof original === 'object' ? original : { src: '', alt: '' }
      return (
        <div key={field.key} className="field translate-field" role="group">
          <span className="field__label">{field.label}</span>
          {head}
          <input
            value={image.alt}
            placeholder={own.alt}
            aria-label={t('collections.altLabel', { field: field.label })}
            onChange={(e) => set(field.key, { ...image, alt: e.target.value })}
          />
          <div className="entry-image">
            {image.src ? (
              <span className="mono small entry-image__src">{image.src}</span>
            ) : (
              <span className="muted small entry-image__src">{t('collections.trSameImage')}</span>
            )}
            <button type="button" className="btn btn--small" onClick={() => setPicking(field.key)}>
              {t('collections.trOtherImage', { language })}
            </button>
            {image.src && (
              <button
                type="button"
                className="btn btn--small btn--ghost"
                onClick={() => set(field.key, { ...image, src: '' })}
              >
                {t('collections.trUseSame')}
              </button>
            )}
          </div>
        </div>
      )
    }
    const text = typeof values[field.key] === 'string' ? (values[field.key] as string) : ''
    const originalText = typeof original === 'string' ? original : ''
    const long =
      field.type === 'longtext' ||
      field.type === 'list' ||
      field.type === 'richtext' ||
      originalText.length > 80
    const lines = Math.max(originalText.split('\n').length, text.split('\n').length)
    return (
      <div key={field.key} className="field translate-field">
        <span className="field__label">{field.label}</span>
        {head}
        {long ? (
          <textarea
            rows={Math.min(14, Math.max(3, lines + 1))}
            value={text}
            placeholder={originalText}
            aria-label={t('collections.trIn', { field: field.label, language })}
            onChange={(e) => set(field.key, e.target.value)}
          />
        ) : (
          <input
            value={text}
            placeholder={originalText}
            aria-label={t('collections.trIn', { field: field.label, language })}
            onChange={(e) => set(field.key, e.target.value)}
          />
        )}
      </div>
    )
  }

  return (
    <Modal label={title} className="modal--translate modal--auto" onClose={onClose}>
      <form
        className="modal__form"
        onSubmit={(e) => {
          e.preventDefault()
          save(false)
        }}
      >
        <header className="modal__head">
          <h2>{title}</h2>
        </header>
        <div className="modal__body entry-form" ref={body}>
          <p className="muted small">{t('collections.trFormHint', { language })}</p>
          {fields.map(control)}
          {collection.entryPages && (
            <div className="entry-form__meta">
              <Field
                label={t('collections.trSlug', { language })}
                hint={t('collections.trSlugHint')}
              >
                <input
                  value={slug}
                  placeholder={entry.slug}
                  onChange={(e) => setSlug(e.target.value)}
                />
              </Field>
            </div>
          )}
        </div>
        <footer className="modal__foot">
          {state.state === 'outdated' && (
            <button
              type="button"
              className="btn btn--ghost"
              disabled={busy}
              onClick={() => save(true)}
              title={t('collections.trUpToDateHint')}
            >
              {t('collections.trUpToDate')}
            </button>
          )}
          <span className="spacer" />
          <button type="button" className="btn btn--ghost" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button type="submit" className="btn btn--primary" disabled={busy}>
            {busy ? t('common.saving') : t('common.save')}
          </button>
        </footer>
      </form>
      {picking && (
        <MediaPicker
          title={t('collections.trOtherImage', { language })}
          current={
            ((values[picking] as ImageValue | undefined)?.src ?? '').replace(/^\//, '') || undefined
          }
          onPick={(image) => {
            const before = values[picking] as ImageValue | undefined
            set(picking, { src: '/' + image.path, alt: before?.alt ?? '' })
            setPicking(null)
          }}
          onClose={() => setPicking(null)}
        />
      )}
    </Modal>
  )
}

// ---------- The cards' own text ----------

function CardTexts({
  collection,
  info,
  code,
  onUpdate,
  onEditPage
}: Pick<
  Props,
  'collection' | 'info' | 'code' | 'onUpdate' | 'onEditPage'
>): React.JSX.Element | null {
  const t = useT()
  const lists = info.lists.filter((list) => list.texts.length && list.pages[code])
  const [texts, setTexts] = useState<Record<string, Record<string, string>>>(() =>
    Object.fromEntries(
      collection.lists.map((list) => [list.id, { ...list.wording?.[code] }] as const)
    )
  )
  const [busy, setBusy] = useState(false)
  if (!lists.length) return null
  const language = nameOf(info, code)
  return (
    <Section
      title={t('collections.trCardTitle')}
      description={t('collections.trCardHint', { language })}
    >
      {lists.map((list) => (
        <div key={list.id} className="collection-list">
          <div className="collection-list__page">
            <button type="button" className="chip" onClick={() => onEditPage(list.pages[code])}>
              {list.pages[code]}
            </button>
          </div>
          <table className="list translate-table">
            <tbody>
              {list.texts.map((text) => (
                <tr key={text.key}>
                  <td className="small">{text.text.replace(/<[^>]+>/g, ' ')}</td>
                  <td>
                    <input
                      value={texts[list.id]?.[text.key] ?? ''}
                      placeholder={text.text.replace(/<[^>]+>/g, ' ')}
                      aria-label={t('collections.trIn', { field: text.text, language })}
                      onChange={(e) =>
                        setTexts((all) => ({
                          ...all,
                          [list.id]: { ...all[list.id], [text.key]: e.target.value }
                        }))
                      }
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
      <div>
        <button
          type="button"
          className="btn btn--primary btn--small"
          disabled={busy}
          onClick={async () => {
            setBusy(true)
            await onUpdate({
              wording: lists.map((list) => ({
                list: list.id,
                language: code,
                texts: texts[list.id] ?? {}
              }))
            })
            setBusy(false)
          }}
        >
          {busy ? t('common.saving') : t('collections.trCardSave')}
        </button>
      </div>
    </Section>
  )
}

// ---------- Entry pages' design ----------

function DesignNotice({
  collection,
  info,
  code,
  onUpdate,
  onEditPage,
  onInfo,
  onError
}: Pick<
  Props,
  'collection' | 'info' | 'code' | 'onUpdate' | 'onEditPage' | 'onInfo' | 'onError'
>): React.JSX.Element | null {
  const t = useT()
  const [busy, setBusy] = useState(false)
  const design = info.designs[code]
  if (!design) return null
  const language = nameOf(info, code)
  const base = nameOf(info, info.base)
  return (
    <Section title={t('collections.trDesignTitle')}>
      <p className="small">
        {design.own
          ? t('collections.trDesignOwn', { language, path: design.path })
          : t('collections.trDesignShared', { language, path: design.path, base })}{' '}
        <span className="muted">
          {t('collections.trAddress', { pattern: info.patterns[code] ?? '' })}
        </span>
      </p>
      {design.own ? (
        <div className="collection-pages__point">
          <button type="button" className="btn btn--small" onClick={() => onEditPage(design.path)}>
            {t('collections.trDesignEdit')}
          </button>
          <button
            type="button"
            className="btn btn--small btn--ghost"
            disabled={busy}
            onClick={async () => {
              setBusy(true)
              await onUpdate({})
              setBusy(false)
            }}
          >
            {t('collections.trDesignRewrite')}
          </button>
        </div>
      ) : (
        <button
          type="button"
          className="btn btn--small"
          disabled={busy}
          onClick={async () => {
            setBusy(true)
            try {
              const path = await window.api.copyEntryDesign(collection.id, code)
              onInfo()
              onEditPage(path)
            } catch (e) {
              onError(errorMessage(e))
            }
            setBusy(false)
          }}
        >
          {t('collections.trDesignCopy', { language })}
        </button>
      )}
    </Section>
  )
}
