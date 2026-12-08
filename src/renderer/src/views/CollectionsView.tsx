import { useEffect, useState } from 'react'
import { Explainer, Field, Notice, Section } from '../components/Field'
import Modal from '../components/Modal'
import MediaPicker from '../components/MediaPicker'
import { FIELD_TYPE_LABELS, SCHEMA_KIND_LABELS } from '../lib/collections'
import { SCHEMA_PROPS } from '../../../shared/collection-schema'
import EntryPointer from './EntryPointer'
import CollectionTranslations from './CollectionTranslations'
import { canTranslate, translatable } from '../../../shared/collection-languages'
import { errorMessage } from '../lib/api'
import { useT } from '../i18n'
import type {
  Collection,
  CollectionEntry,
  CollectionField,
  CollectionFieldType,
  CollectionGenerate,
  CollectionLanguages,
  CollectionList,
  CollectionSummary,
  CollectionUpdate,
  EntryPages,
  FieldValue,
  ImageValue,
  SchemaKind,
  Workspace
} from '../../../shared/types'

interface Props {
  workspace: Workspace | null
  /** Open this collection (from the page editor's right-click). */
  focusId?: string | null
  onEditPage: (path: string) => void
}

/** Types of a field added in Settings (the others are read from a list's cards). */
const ADDABLE: CollectionFieldType[] = [
  'longtext',
  'text',
  'richtext',
  'image',
  'link',
  'list',
  'date',
  'number'
]

/** Types a field can switch to, like the main process allows. */
const SWAPPABLE: Record<CollectionFieldType, CollectionFieldType[]> = {
  text: ['text', 'richtext', 'number', 'date'],
  richtext: ['richtext', 'text'],
  number: ['number', 'text'],
  date: ['date', 'text'],
  image: ['image'],
  link: ['link'],
  list: ['list'],
  longtext: ['longtext']
}

type EntryDraft = Omit<CollectionEntry, 'modified' | 'id'> & { id?: string }

const plainText = (value: FieldValue | undefined): string =>
  typeof value === 'string'
    ? value
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
    : (value?.src.split('/').pop() ?? '')

const blankValues = (fields: CollectionField[]): Record<string, FieldValue> =>
  Object.fromEntries(
    fields.map((f) => [f.key, f.type === 'image' ? { src: '', alt: '' } : ''] as const)
  )

export default function CollectionsView({
  workspace,
  focusId,
  onEditPage
}: Props): React.JSX.Element {
  const t = useT()
  const [list, setList] = useState<CollectionSummary[] | null>(null)
  const [open, setOpen] = useState<Collection | null>(null)
  const [tab, setTab] = useState<'entries' | 'settings'>('entries')
  const [message, setMessage] = useState<{ kind: 'error' | 'success'; text: string } | null>(null)

  const load = (): Promise<void> =>
    window.api
      .listCollections()
      .then(setList, (e) => setMessage({ kind: 'error', text: errorMessage(e) }))

  useEffect(() => {
    if (!workspace) return
    load()
    if (focusId)
      window.api
        .getCollection(focusId)
        .then(setOpen, (e) => setMessage({ kind: 'error', text: errorMessage(e) }))
  }, [workspace, focusId])

  /** What a save wrote, in a sentence. */
  const report = (generated: CollectionGenerate): string => {
    const files = generated.written.length + generated.removed.length
    const parts = [
      files ? t('collections.savedFiles', { count: files }) : t('collections.savedNone')
    ]
    if (generated.kept.length)
      parts.push(t('collections.keptPages', { pages: generated.kept.join(', ') }))
    return parts.join(' ')
  }

  const update = async (change: CollectionUpdate): Promise<boolean> => {
    if (!open) return false
    try {
      const { collection, generated } = await window.api.updateCollection(open.id, change)
      setOpen(collection)
      setMessage({ kind: 'success', text: report(generated) })
      load()
      return true
    } catch (e) {
      setMessage({ kind: 'error', text: errorMessage(e) })
      // Show what is saved now: changed meanwhile, the next save builds on it.
      window.api.getCollection(open.id).then(setOpen, () => {})
      return false
    }
  }

  if (!workspace) {
    return (
      <div className="empty">
        <h2>{t('collections.title')}</h2>
        <p>{t('collections.noProject')}</p>
      </div>
    )
  }

  const notice = message && (
    <div role={message.kind === 'error' ? 'alert' : 'status'}>
      <Notice kind={message.kind}>{message.text}</Notice>
    </div>
  )

  if (open) {
    return (
      <CollectionDetail
        key={open.id}
        collection={open}
        workspace={workspace}
        tab={tab}
        onTab={setTab}
        notice={notice}
        onBack={() => {
          setOpen(null)
          setMessage(null)
        }}
        onUpdate={update}
        onEditPage={onEditPage}
        onDeleted={(generated) => {
          setOpen(null)
          setMessage({ kind: 'success', text: report(generated) })
          load()
        }}
        onError={(text) => setMessage({ kind: 'error', text })}
        onChanged={(collection, text) => {
          setOpen(collection)
          setMessage({ kind: 'success', text })
          load()
        }}
      />
    )
  }

  return (
    <div className="collections">
      <Explainer title={t('collections.introTitle')}>
        <p>{t('collections.intro')}</p>
        <p>{t('collections.howTo')}</p>
      </Explainer>
      {notice}
      {list && list.length === 0 && <p className="muted">{t('collections.none')}</p>}
      {list && list.length > 0 && (
        <table className="list list--clickable">
          <thead>
            <tr>
              <th scope="col">{t('collections.name')}</th>
              <th scope="col">{t('collections.entriesColumn')}</th>
              <th scope="col">{t('collections.shownOn')}</th>
            </tr>
          </thead>
          <tbody>
            {list.map((item) => (
              <tr key={item.id}>
                <td>
                  <button
                    className="link"
                    onClick={() =>
                      window.api.getCollection(item.id).then(
                        (collection) => {
                          setTab('entries')
                          setMessage(null)
                          setOpen(collection)
                        },
                        (e) => setMessage({ kind: 'error', text: errorMessage(e) })
                      )
                    }
                  >
                    {item.name}
                  </button>
                  {item.entryPages && (
                    <span className="badge badge--muted">{t('collections.hasPages')}</span>
                  )}
                </td>
                <td>
                  {t('collections.entriesCount', { count: item.entries })}
                  {item.published < item.entries && (
                    <span className="muted small">
                      {' '}
                      · {t('collections.draftsCount', { count: item.entries - item.published })}
                    </span>
                  )}
                </td>
                <td>
                  {item.pages.map((page) => (
                    <button key={page} className="chip" onClick={() => onEditPage(page)}>
                      {page}
                    </button>
                  ))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}

// ---------- One collection ----------

interface DetailProps {
  collection: Collection
  workspace: Workspace
  tab: 'entries' | 'settings'
  onTab: (tab: 'entries' | 'settings') => void
  notice: React.ReactNode
  onBack: () => void
  onUpdate: (change: CollectionUpdate) => Promise<boolean>
  onEditPage: (path: string) => void
  onDeleted: (generated: CollectionGenerate) => void
  onError: (text: string) => void
  /** Changed outside onUpdate (read from its file again, saved to a file). */
  onChanged: (collection: Collection, text: string) => void
}

function CollectionDetail({
  collection,
  workspace,
  tab,
  onTab,
  notice,
  onBack,
  onUpdate,
  onEditPage,
  onDeleted,
  onError,
  onChanged
}: DetailProps): React.JSX.Element {
  const t = useT()
  const [editing, setEditing] = useState<{ index: number | null; draft: EntryDraft } | null>(null)
  const [pointing, setPointing] = useState<EntryPages | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const fromFile = collection.source?.path ?? null
  // On a site with languages: the collection's languages, and the one shown in Entries.
  const [languages, setLanguages] = useState<CollectionLanguages | null>(null)
  const [language, setLanguage] = useState<string | null>(null)
  const loadLanguages = (): void => {
    window.api.collectionLanguages(collection.id).then(setLanguages, () => setLanguages(null))
  }
  const listKey = collection.lists.map((l) => l.page).join(',')
  const pagesKey = JSON.stringify(collection.entryPages ?? null)
  useEffect(loadLanguages, [collection.id, listKey, pagesKey])
  const multi = Boolean(languages && languages.languages.length > 1)
  const shown = multi ? (language ?? languages!.base) : null

  const refresh = async (): Promise<void> => {
    setRefreshing(true)
    try {
      const {
        collection: next,
        read,
        generated
      } = await window.api.refreshCollection(collection.id)
      const parts = [t('collections.readEntries', { count: read.entries })]
      if (read.ignored.length)
        parts.push(t('collections.readIgnored', { columns: read.ignored.join(', ') }))
      if (read.missing.length)
        parts.push(t('collections.readMissing', { fields: read.missing.join(', ') }))
      const files = generated.written.length + generated.removed.length
      parts.push(files ? t('collections.savedFiles', { count: files }) : t('collections.savedNone'))
      onChanged(next, parts.join(' '))
    } catch (e) {
      onError(errorMessage(e))
    }
    setRefreshing(false)
  }

  const entries = collection.entries
  const fields = collection.fields
  const titleField = fields.find((f) => f.key === collection.titleField) ?? fields[0]
  const columns = fields
    .filter((f) => f.key !== titleField.key && !['link', 'image', 'longtext'].includes(f.type))
    .slice(0, 2)

  const saveEntries = (next: EntryDraft[]): Promise<boolean> =>
    onUpdate({
      entries: next,
      basis: Object.fromEntries(collection.entries.map((entry) => [entry.id, entry.modified]))
    })
  const move = (from: number, to: number): void => {
    const next = [...entries]
    const [entry] = next.splice(from, 1)
    next.splice(to, 0, entry)
    saveEntries(next)
  }

  if (pointing) {
    return (
      <EntryPointer
        page={pointing.template}
        fields={fields}
        bindings={pointing.bindings}
        onCancel={() => setPointing(null)}
        onSave={async (bindings) => {
          if (await onUpdate({ entryPages: { ...pointing, bindings } })) setPointing(null)
        }}
      />
    )
  }

  return (
    <div className="collections">
      <div className="collection__head">
        <button className="btn btn--small btn--ghost" onClick={onBack}>
          ← {t('collections.back')}
        </button>
        <h2>{collection.name}</h2>
        <div className="segmented" role="tablist" aria-label={collection.name}>
          {(['entries', 'settings'] as const).map((option) => (
            <button
              key={option}
              role="tab"
              aria-selected={tab === option}
              className={tab === option ? 'is-active' : ''}
              onClick={() => onTab(option)}
            >
              {t(option === 'entries' ? 'collections.tabEntries' : 'collections.tabSettings')}
            </button>
          ))}
        </div>
      </div>
      {notice}

      {tab === 'entries' && multi && (
        <div
          className="segmented segmented--fit"
          role="tablist"
          aria-label={t('collections.trLanguage')}
        >
          {languages!.languages.map((l) => (
            <button
              key={l.code}
              role="tab"
              aria-selected={shown === l.code}
              className={shown === l.code ? 'is-active' : ''}
              onClick={() => setLanguage(l.code)}
            >
              {l.name}
            </button>
          ))}
        </div>
      )}

      {tab === 'entries' && multi && shown !== languages!.base && (
        <CollectionTranslations
          key={shown}
          collection={collection}
          info={languages!}
          code={shown!}
          fromFile={Boolean(fromFile)}
          onUpdate={onUpdate}
          onEditPage={onEditPage}
          onInfo={loadLanguages}
          onError={onError}
        />
      )}

      {tab === 'entries' && (!multi || shown === languages!.base) && (
        <>
          <div className="collection__bar">
            <span className="muted">
              {t('collections.entriesCount', { count: entries.length })}
            </span>
            {fromFile ? (
              <button
                className="btn btn--primary btn--small"
                disabled={refreshing}
                onClick={refresh}
              >
                {refreshing ? t('collections.refreshing') : t('collections.refresh')}
              </button>
            ) : (
              <button
                className="btn btn--primary btn--small"
                onClick={() =>
                  setEditing({
                    index: null,
                    draft: { slug: '', status: 'published', values: blankValues(fields) }
                  })
                }
              >
                {t('collections.addEntry')}
              </button>
            )}
          </div>
          {fromFile && <Notice kind="info">{t('collections.fromFile', { path: fromFile })}</Notice>}
          {entries.length === 0 ? (
            <p className="muted">{t('collections.noEntries')}</p>
          ) : (
            <table className="list collection-entries">
              <thead>
                <tr>
                  <th scope="col">{titleField.label}</th>
                  {columns.map((f) => (
                    <th key={f.key} scope="col">
                      {f.label}
                    </th>
                  ))}
                  <th scope="col">{t('collections.status')}</th>
                  <th scope="col">
                    <span className="visually-hidden">{t('collections.actions')}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {entries.map((entry, i) => {
                  const name = plainText(entry.values[titleField.key]) || entry.slug
                  return (
                    <tr key={entry.id}>
                      <td>
                        {fromFile ? (
                          name
                        ) : (
                          <button
                            className="link"
                            onClick={() => setEditing({ index: i, draft: structuredClone(entry) })}
                          >
                            {name}
                          </button>
                        )}
                      </td>
                      {columns.map((f) => (
                        <td key={f.key} className="collection-entries__value small">
                          {plainText(entry.values[f.key])}
                        </td>
                      ))}
                      <td>
                        <span
                          className={`badge ${entry.status === 'published' ? 'badge--ok' : 'badge--muted'}`}
                        >
                          {t(
                            entry.status === 'published'
                              ? 'collections.statusPublished'
                              : 'collections.statusDraft'
                          )}
                        </span>
                      </td>
                      <td className="collection-entries__actions">
                        {!fromFile && (
                          <>
                            <button
                              className="btn btn--small btn--ghost"
                              disabled={i === 0}
                              aria-label={t('collections.moveUp', { name })}
                              title={t('collections.moveUp', { name })}
                              onClick={() => move(i, i - 1)}
                            >
                              ↑
                            </button>
                            <button
                              className="btn btn--small btn--ghost"
                              disabled={i === entries.length - 1}
                              aria-label={t('collections.moveDown', { name })}
                              title={t('collections.moveDown', { name })}
                              onClick={() => move(i, i + 1)}
                            >
                              ↓
                            </button>
                            <button
                              className="btn btn--small btn--ghost"
                              onClick={() =>
                                setEditing({
                                  index: null,
                                  draft: {
                                    slug: '',
                                    status: 'draft',
                                    values: structuredClone(entry.values)
                                  }
                                })
                              }
                            >
                              {t('collections.duplicate')}
                            </button>
                          </>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
        </>
      )}

      {tab === 'settings' && (
        <CollectionSettings
          collection={collection}
          languages={multi ? languages : null}
          workspace={workspace}
          onUpdate={onUpdate}
          onEditPage={onEditPage}
          onPoint={setPointing}
          onDelete={() => setDeleting(true)}
          onChanged={onChanged}
          onError={onError}
        />
      )}

      {editing && (
        <EntryForm
          collection={collection}
          draft={editing.draft}
          isNew={editing.index === null}
          onClose={() => setEditing(null)}
          onDelete={
            editing.index === null
              ? undefined
              : async () => {
                  // By id: the list may have been shown again since the form opened.
                  const id = editing.draft.id
                  const next = id
                    ? entries.filter((entry) => entry.id !== id)
                    : entries.filter((_, i) => i !== editing.index)
                  if (await saveEntries(next)) setEditing(null)
                }
          }
          onSave={async (draft) => {
            const next: EntryDraft[] = [...entries]
            const at = draft.id ? next.findIndex((entry) => entry.id === draft.id) : -1
            if (at >= 0) next[at] = draft
            else if (editing.index === null || draft.id) next.push(draft)
            else next[editing.index] = draft
            if (await saveEntries(next)) setEditing(null)
          }}
        />
      )}

      {deleting && (
        <Modal
          label={t('collections.deleteTitle')}
          className="modal--narrow modal--auto"
          onClose={() => setDeleting(false)}
        >
          <header className="modal__head">
            <h2>{t('collections.deleteTitle')}</h2>
          </header>
          <div className="modal__body">
            <p>{t('collections.deleteText', { name: collection.name })}</p>
          </div>
          <footer className="modal__foot">
            <button className="btn btn--ghost" onClick={() => setDeleting(false)}>
              {t('common.cancel')}
            </button>
            <button
              className="btn btn--danger"
              onClick={() =>
                window.api.deleteCollection(collection.id).then(onDeleted, (e) => {
                  setDeleting(false)
                  onError(errorMessage(e))
                })
              }
            >
              {t('collections.deleteButton')}
            </button>
          </footer>
        </Modal>
      )}
    </div>
  )
}

// ---------- An entry ----------

interface EntryProps {
  collection: Collection
  draft: EntryDraft
  isNew: boolean
  onClose: () => void
  onSave: (draft: EntryDraft) => Promise<void>
  onDelete?: () => Promise<void>
}

function EntryForm({
  collection,
  draft: initial,
  isNew,
  onClose,
  onSave,
  onDelete
}: EntryProps): React.JSX.Element {
  const t = useT()
  const [draft, setDraft] = useState(initial)
  const [picking, setPicking] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const title = isNew ? t('collections.newEntry') : t('collections.editEntry')

  const set = (key: string, value: FieldValue): void =>
    setDraft((d) => ({ ...d, values: { ...d.values, [key]: value } }))

  const control = (field: CollectionField): React.JSX.Element => {
    const value = draft.values[field.key]
    if (field.type === 'image') {
      const image = (
        value && typeof value === 'object' ? value : { src: '', alt: '' }
      ) as ImageValue
      const labelId = `entry-image-${field.key}`
      return (
        <div key={field.key} className="field" role="group" aria-labelledby={labelId}>
          <span id={labelId} className="field__label">
            {field.label}
          </span>
          <div className="entry-image">
            <span className="mono small entry-image__src">
              {image.src || <span className="muted">{t('collections.noImage')}</span>}
            </span>
            <button type="button" className="btn btn--small" onClick={() => setPicking(field.key)}>
              {t('collections.chooseImage')}
            </button>
            {image.src && (
              <button
                type="button"
                className="btn btn--small btn--ghost"
                onClick={() => set(field.key, { src: '', alt: '' })}
              >
                {t('common.remove')}
              </button>
            )}
            <input
              value={image.alt}
              placeholder={t('collections.altPlaceholder')}
              aria-label={t('collections.altLabel', { field: field.label })}
              onChange={(e) => set(field.key, { ...image, alt: e.target.value })}
            />
          </div>
        </div>
      )
    }
    const text = typeof value === 'string' ? value : ''
    if (field.type === 'longtext') {
      return (
        <Field key={field.key} label={field.label} hint={t('collections.longtextHint')}>
          <textarea
            rows={Math.min(16, Math.max(6, text.split('\n').length + 2))}
            value={text}
            onChange={(e) => set(field.key, e.target.value)}
          />
        </Field>
      )
    }
    if (field.type === 'list') {
      return (
        <Field key={field.key} label={field.label} hint={t('collections.listHint')}>
          <textarea
            rows={Math.min(8, Math.max(3, text.split('\n').length + 1))}
            value={text}
            onChange={(e) => set(field.key, e.target.value)}
          />
        </Field>
      )
    }
    if (field.type === 'richtext' || (field.type === 'text' && text.length > 80)) {
      return (
        <Field
          key={field.key}
          label={field.label}
          hint={field.type === 'richtext' ? t('collections.richHint') : undefined}
        >
          <textarea rows={3} value={text} onChange={(e) => set(field.key, e.target.value)} />
        </Field>
      )
    }
    return (
      <Field
        key={field.key}
        label={field.label}
        hint={field.type === 'link' ? t('collections.linkHint') : undefined}
      >
        <input
          type={field.type === 'date' ? 'date' : 'text'}
          inputMode={field.type === 'number' ? 'decimal' : undefined}
          value={text}
          onChange={(e) => set(field.key, e.target.value)}
        />
      </Field>
    )
  }

  return (
    <Modal label={title} className="modal--narrow modal--auto" onClose={onClose}>
      <form
        className="modal__form"
        onSubmit={async (e) => {
          e.preventDefault()
          setBusy(true)
          await onSave(draft)
          setBusy(false)
        }}
      >
        <header className="modal__head">
          <h2>{title}</h2>
        </header>
        <div className="modal__body entry-form">
          {collection.fields.map(control)}
          <div className="entry-form__meta">
            <Field label={t('collections.status')}>
              <select
                value={draft.status}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, status: e.target.value as EntryDraft['status'] }))
                }
              >
                <option value="published">{t('collections.statusPublished')}</option>
                <option value="draft">{t('collections.statusDraft')}</option>
              </select>
            </Field>
            {collection.entryPages && (
              <Field label={t('collections.slug')} hint={t('collections.slugHint')}>
                <input
                  value={draft.slug}
                  placeholder={t('collections.slugAuto')}
                  onChange={(e) => setDraft((d) => ({ ...d, slug: e.target.value }))}
                />
              </Field>
            )}
          </div>
        </div>
        <footer className="modal__foot">
          {onDelete &&
            (confirmDelete ? (
              <button type="button" className="btn btn--danger" onClick={onDelete}>
                {t('collections.deleteEntryConfirm')}
              </button>
            ) : (
              <button
                type="button"
                className="btn btn--danger-outline"
                onClick={() => setConfirmDelete(true)}
              >
                {t('collections.deleteEntry')}
              </button>
            ))}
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
          title={t('collections.chooseImage')}
          current={
            ((draft.values[picking] as ImageValue | undefined)?.src ?? '').replace(/^\//, '') ||
            undefined
          }
          onPick={(image) => {
            const before = draft.values[picking] as ImageValue | undefined
            set(picking, { src: '/' + image.path, alt: before?.alt ?? '' })
            setPicking(null)
          }}
          onClose={() => setPicking(null)}
        />
      )}
    </Modal>
  )
}

// ---------- Settings ----------

interface SettingsProps {
  collection: Collection
  /** On a site with languages. */
  languages: CollectionLanguages | null
  workspace: Workspace
  onUpdate: (change: CollectionUpdate) => Promise<boolean>
  onEditPage: (path: string) => void
  onPoint: (pages: EntryPages) => void
  onDelete: () => void
  onChanged: (collection: Collection, text: string) => void
  onError: (text: string) => void
}

function CollectionSettings({
  collection,
  languages,
  workspace,
  onUpdate,
  onEditPage,
  onPoint,
  onDelete,
  onChanged,
  onError
}: SettingsProps): React.JSX.Element {
  const t = useT()
  const [name, setName] = useState(collection.name)
  const [titleField, setTitleField] = useState(collection.titleField)
  const [fields, setFields] = useState(collection.fields)
  const [lists, setLists] = useState<CollectionList[]>(collection.lists)
  const [pagesOn, setPagesOn] = useState(Boolean(collection.entryPages))
  const [pages, setPages] = useState<EntryPages>(
    collection.entryPages ?? {
      template: '',
      pattern: `/${collection.id}/{slug}/`,
      bindings: {},
      cardLink: collection.fields.find((f) => f.type === 'link')?.key ?? null
    }
  )
  const [busy, setBusy] = useState(false)
  // Pages the app writes (blog posts, other entry pages) can't be a design.
  const [generated, setGenerated] = useState<Set<string>>(new Set())
  useEffect(() => {
    Promise.all([window.api.generatedPages(), window.api.entryPageFiles()]).then(
      ([blog, entries]) => setGenerated(new Set([...blog, ...entries])),
      () => {}
    )
  }, [])
  const [schemaKind, setSchemaKind] = useState<SchemaKind | ''>(collection.schema?.type ?? '')
  const [props, setProps] = useState<Record<string, string>>(collection.schema?.props ?? {})
  const [sourceOn, setSourceOn] = useState(Boolean(collection.source))
  const [sourcePath, setSourcePath] = useState(collection.source?.path ?? '')
  const [dataFiles, setDataFiles] = useState<string[]>([])
  const [exportPath, setExportPath] = useState(`data/${collection.id}.csv`)
  const [removing, setRemoving] = useState<string | null>(null)

  useEffect(() => {
    window.api.dataFiles().then(setDataFiles, () => setDataFiles([]))
  }, [collection.source?.path])

  const textFields = fields.filter((f) => !['image', 'link', 'list', 'longtext'].includes(f.type))
  const linkFields = fields.filter((f) => f.type === 'link')
  const placed = Object.keys(pages.bindings).filter((key) => fields.some((f) => f.key === key))

  const setList = (id: string, change: Partial<CollectionList>): void =>
    setLists((all) => all.map((l) => (l.id === id ? { ...l, ...change } : l)))

  const save = async (): Promise<void> => {
    setBusy(true)
    await onUpdate({
      name,
      titleField,
      fields,
      lists: lists.map(({ id, sort, limit, filter }) => ({ id, sort, limit, filter })),
      entryPages: pagesOn ? pages : null,
      schema: schemaKind
        ? { type: schemaKind, props: schemaKind === collection.schema?.type ? props : {} }
        : null,
      ...(sourceOn !== Boolean(collection.source) || sourcePath !== (collection.source?.path ?? '')
        ? { source: sourceOn && sourcePath ? { path: sourcePath } : null }
        : {})
    })
    setBusy(false)
  }

  const [newField, setNewField] = useState('')
  const [newType, setNewType] = useState<CollectionFieldType>('longtext')
  const addField = async (): Promise<void> => {
    setBusy(true)
    try {
      const { collection: next } = await window.api.updateCollection(collection.id, {
        addFields: [{ label: newField, type: newType }]
      })
      setFields(next.fields)
      setNewField('')
      onChanged(next, t('collections.fieldAdded', { field: newField.trim() }))
    } catch (e) {
      onError(errorMessage(e))
    }
    setBusy(false)
  }

  const saveToFile = async (): Promise<void> => {
    setBusy(true)
    try {
      const next = await window.api.exportCollection(collection.id, exportPath)
      onChanged(next, t('collections.exported', { path: next.source?.path ?? exportPath }))
    } catch (e) {
      onError(errorMessage(e))
    }
    setBusy(false)
  }

  const entryName = (id: string): string => {
    const entry = collection.entries.find((e) => e.id === id)
    const value = entry?.values[collection.titleField]
    return (typeof value === 'string' ? value.replace(/<[^>]+>/g, '') : '') || entry?.slug || '?'
  }

  return (
    <form
      className="collection-settings"
      onSubmit={(e) => {
        e.preventDefault()
        save()
      }}
    >
      <Section title={t('collections.sectionGeneral')}>
        <Field label={t('collections.name')}>
          <input value={name} onChange={(e) => setName(e.target.value)} required />
        </Field>
        <Field label={t('collections.titleField')} hint={t('collections.titleFieldHint')}>
          <select value={titleField} onChange={(e) => setTitleField(e.target.value)}>
            {textFields.map((f) => (
              <option key={f.key} value={f.key}>
                {f.label}
              </option>
            ))}
          </select>
        </Field>
      </Section>

      <Section title={t('collections.sectionFields')} description={t('collections.fieldsHint')}>
        <table className="list">
          <thead>
            <tr>
              <th scope="col">{t('collections.fieldName')}</th>
              <th scope="col">{t('collections.fieldType')}</th>
              {languages && <th scope="col">{t('collections.trColumn')}</th>}
            </tr>
          </thead>
          <tbody>
            {fields.map((field, i) => (
              <tr key={field.key}>
                <td>
                  <input
                    value={field.label}
                    aria-label={t('collections.fieldName')}
                    onChange={(e) =>
                      setFields((all) =>
                        all.map((f, j) => (j === i ? { ...f, label: e.target.value } : f))
                      )
                    }
                  />
                </td>
                <td>
                  {SWAPPABLE[collection.fields[i].type].length > 1 ? (
                    <select
                      value={field.type}
                      aria-label={t('collections.fieldTypeOf', { field: field.label })}
                      onChange={(e) =>
                        setFields((all) =>
                          all.map((f, j) =>
                            j === i ? { ...f, type: e.target.value as CollectionFieldType } : f
                          )
                        )
                      }
                    >
                      {SWAPPABLE[collection.fields[i].type].map((type) => (
                        <option key={type} value={type}>
                          {t(FIELD_TYPE_LABELS[type])}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span className="muted">{t(FIELD_TYPE_LABELS[field.type])}</span>
                  )}
                </td>
                {languages && (
                  <td>
                    <label className="check">
                      <input
                        type="checkbox"
                        checked={translatable(field)}
                        disabled={!canTranslate(field)}
                        onChange={(e) =>
                          setFields((all) =>
                            all.map((f, j) => (j === i ? { ...f, translate: e.target.checked } : f))
                          )
                        }
                      />
                      <span className="visually-hidden">
                        {t('collections.trColumnOf', { field: field.label })}
                      </span>
                    </label>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
        <div className="collection-add-field">
          <input
            value={newField}
            onChange={(e) => setNewField(e.target.value)}
            placeholder={t('collections.addFieldPlaceholder')}
            aria-label={t('collections.addFieldName')}
          />
          <select
            value={newType}
            onChange={(e) => setNewType(e.target.value as CollectionFieldType)}
            aria-label={t('collections.addFieldType')}
          >
            {ADDABLE.map((type) => (
              <option key={type} value={type}>
                {t(FIELD_TYPE_LABELS[type])}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="btn"
            disabled={busy || !newField.trim()}
            onClick={addField}
          >
            {t('collections.addField')}
          </button>
        </div>
        <p className="muted small">{t('collections.addFieldHint')}</p>
        {languages && <p className="muted small">{t('collections.trColumnHint')}</p>}
      </Section>

      <Section title={t('collections.sectionLists')} description={t('collections.listsHint')}>
        {lists.map((list) => (
          <div key={list.id} className="collection-list">
            <div className="collection-list__page">
              <button type="button" className="chip" onClick={() => onEditPage(list.page)}>
                {list.page}
              </button>
              {lists.length > 1 &&
                (removing === list.id ? (
                  <>
                    <span className="small">{t('collections.removeListConfirm')}</span>
                    <button
                      type="button"
                      className="btn btn--small btn--danger"
                      onClick={() => onUpdate({ removeLists: [list.id] })}
                    >
                      {t('collections.removeList')}
                    </button>
                    <button
                      type="button"
                      className="btn btn--small btn--ghost"
                      onClick={() => setRemoving(null)}
                    >
                      {t('common.cancel')}
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className="btn btn--small btn--ghost"
                    onClick={() => setRemoving(list.id)}
                  >
                    {t('collections.removeList')}
                  </button>
                ))}
            </div>
            <div className="collection-list__controls">
              <Field label={t('collections.order')}>
                <select
                  value={list.sort ? `${list.sort.field}:${list.sort.dir}` : ''}
                  onChange={(e) => {
                    const [field, dir] = e.target.value.split(':')
                    setList(list.id, {
                      sort: field ? { field, dir: dir === 'desc' ? 'desc' : 'asc' } : null
                    })
                  }}
                >
                  <option value="">{t('collections.orderOwn')}</option>
                  {textFields.flatMap((f) => [
                    <option key={`${f.key}:asc`} value={`${f.key}:asc`}>
                      {t('collections.orderAsc', { field: f.label })}
                    </option>,
                    <option key={`${f.key}:desc`} value={`${f.key}:desc`}>
                      {t('collections.orderDesc', { field: f.label })}
                    </option>
                  ])}
                </select>
              </Field>
              <Field label={t('collections.limit')} hint={t('collections.limitHint')}>
                <input
                  type="number"
                  min={0}
                  value={list.limit ?? ''}
                  onChange={(e) =>
                    setList(list.id, { limit: e.target.value ? Number(e.target.value) : null })
                  }
                />
              </Field>
              <Field label={t('collections.filter')} hint={t('collections.filterHint')}>
                <span className="collection-list__filter">
                  <select
                    value={list.filter?.field ?? ''}
                    aria-label={t('collections.filterField')}
                    onChange={(e) =>
                      setList(list.id, {
                        filter: e.target.value
                          ? { field: e.target.value, value: list.filter?.value ?? '' }
                          : null
                      })
                    }
                  >
                    <option value="">{t('collections.filterNone')}</option>
                    {textFields.map((f) => (
                      <option key={f.key} value={f.key}>
                        {f.label}
                      </option>
                    ))}
                  </select>
                  {list.filter && (
                    <input
                      value={list.filter.value}
                      aria-label={t('collections.filterValue')}
                      placeholder={t('collections.filterValue')}
                      onChange={(e) =>
                        setList(list.id, {
                          filter: { field: list.filter!.field, value: e.target.value }
                        })
                      }
                    />
                  )}
                </span>
              </Field>
            </div>
          </div>
        ))}
      </Section>

      {(collection.singles ?? []).length > 0 && (
        <Section title={t('collections.sectionValues')} description={t('collections.valuesHint')}>
          <table className="list">
            <tbody>
              {(collection.singles ?? []).map((single) => (
                <tr key={single.id}>
                  <td>
                    <button type="button" className="chip" onClick={() => onEditPage(single.page)}>
                      {single.page}
                    </button>
                  </td>
                  <td>
                    {entryName(single.entryId)} ·{' '}
                    {fields.find((f) => f.key === single.field)?.label ?? single.field}
                  </td>
                  <td className="collection-entries__actions">
                    <button
                      type="button"
                      className="btn btn--small btn--ghost"
                      onClick={() => onUpdate({ removeSingles: [single.id] })}
                    >
                      {t('collections.removeValue')}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Section>
      )}

      <Section title={t('collections.sectionSource')} description={t('collections.sourceHint')}>
        <label className="check">
          <input
            type="radio"
            name="source"
            checked={!sourceOn}
            onChange={() => setSourceOn(false)}
          />
          <span>{t('collections.sourceApp')}</span>
        </label>
        <label className="check">
          <input type="radio" name="source" checked={sourceOn} onChange={() => setSourceOn(true)} />
          <span>{t('collections.sourceFile')}</span>
        </label>
        {sourceOn && (
          <Field label={t('collections.sourcePath')} hint={t('collections.sourcePathHint')}>
            <select value={sourcePath} onChange={(e) => setSourcePath(e.target.value)}>
              <option value="">{t('collections.sourceChoose')}</option>
              {dataFiles.map((file) => (
                <option key={file} value={file}>
                  {file}
                </option>
              ))}
            </select>
          </Field>
        )}
        {!collection.source && (
          <div className="collection-source__export">
            <Field label={t('collections.exportPath')} hint={t('collections.exportHint')}>
              <input
                className="mono"
                value={exportPath}
                onChange={(e) => setExportPath(e.target.value)}
              />
            </Field>
            <button
              type="button"
              className="btn btn--small"
              disabled={busy || !/\.(csv|json)$/i.test(exportPath.trim())}
              onClick={saveToFile}
            >
              {t('collections.exportButton')}
            </button>
          </div>
        )}
      </Section>

      <Section title={t('collections.sectionSchema')} description={t('collections.schemaHint')}>
        <Field label={t('collections.schemaKind')}>
          <select
            value={schemaKind}
            onChange={(e) => {
              setSchemaKind(e.target.value as SchemaKind | '')
              setProps({})
            }}
          >
            <option value="">{t('collections.schemaNone')}</option>
            {(Object.keys(SCHEMA_PROPS) as SchemaKind[]).map((kind) => (
              <option key={kind} value={kind}>
                {t(SCHEMA_KIND_LABELS[kind])}
              </option>
            ))}
          </select>
        </Field>
        {schemaKind && schemaKind === collection.schema?.type && (
          <table className="list collection-schema">
            <thead>
              <tr>
                <th scope="col">{t('collections.schemaProp')}</th>
                <th scope="col">{t('collections.schemaField')}</th>
              </tr>
            </thead>
            <tbody>
              {SCHEMA_PROPS[schemaKind].map((spec) => (
                <tr key={spec.prop}>
                  <td className="mono small">{spec.prop}</td>
                  <td>
                    <select
                      value={props[spec.prop] ?? ''}
                      aria-label={spec.prop}
                      onChange={(e) =>
                        setProps((all) => {
                          const next = { ...all }
                          if (e.target.value) next[spec.prop] = e.target.value
                          else delete next[spec.prop]
                          return next
                        })
                      }
                    >
                      <option value="">—</option>
                      {fields
                        .filter((f) => spec.types.includes(f.type))
                        .map((f) => (
                          <option key={f.key} value={f.key}>
                            {f.label}
                          </option>
                        ))}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {schemaKind && schemaKind !== collection.schema?.type && (
          <p className="muted small">{t('collections.schemaAfterSave')}</p>
        )}
      </Section>

      <Section title={t('collections.sectionPages')} description={t('collections.pagesHint')}>
        <label className="check">
          <input type="checkbox" checked={pagesOn} onChange={(e) => setPagesOn(e.target.checked)} />
          <span>{t('collections.pagesOn')}</span>
        </label>
        {pagesOn && (
          <>
            <Field label={t('collections.template')} hint={t('collections.templateHint')}>
              <select
                value={pages.template}
                onChange={(e) =>
                  setPages((p) => ({ ...p, template: e.target.value, bindings: {} }))
                }
              >
                <option value="">{t('collections.templateChoose')}</option>
                {workspace.pages
                  .filter((page) => !generated.has(page.path) || page.path === pages.template)
                  .map((page) => (
                    <option key={page.path} value={page.path}>
                      {page.path}
                    </option>
                  ))}
              </select>
            </Field>
            <Field label={t('collections.pattern')} hint={t('collections.patternHint')}>
              <input
                className="mono"
                value={pages.pattern}
                onChange={(e) => setPages((p) => ({ ...p, pattern: e.target.value }))}
              />
            </Field>
            {languages &&
              languages.languages
                .filter((l) => l.code !== languages.base)
                .map((l) => (
                  <Field
                    key={l.code}
                    label={t('collections.trPattern', { language: l.name })}
                    hint={t('collections.trPatternHint')}
                  >
                    <input
                      className="mono"
                      value={pages.patterns?.[l.code] ?? ''}
                      placeholder={languages.patterns[l.code] ?? ''}
                      onChange={(e) =>
                        setPages((p) => ({
                          ...p,
                          patterns: { ...p.patterns, [l.code]: e.target.value }
                        }))
                      }
                    />
                  </Field>
                ))}
            {linkFields.length > 0 && (
              <Field label={t('collections.cardLink')} hint={t('collections.cardLinkHint')}>
                <select
                  value={pages.cardLink ?? ''}
                  onChange={(e) => setPages((p) => ({ ...p, cardLink: e.target.value || null }))}
                >
                  <option value="">{t('collections.cardLinkNone')}</option>
                  {linkFields.map((f) => (
                    <option key={f.key} value={f.key}>
                      {f.label}
                    </option>
                  ))}
                </select>
              </Field>
            )}
            <div className="collection-pages__point">
              <span className="muted small">
                {t('collections.placed', { count: placed.length, total: fields.length })}
              </span>
              <button
                type="button"
                className="btn btn--small"
                disabled={!pages.template}
                onClick={() => onPoint(pages)}
              >
                {t('collections.pointButton')}
              </button>
            </div>
            {pages.template && placed.length === 0 && (
              <Notice kind="warning">{t('collections.pointFirst')}</Notice>
            )}
          </>
        )}
      </Section>

      <div className="collection-settings__foot">
        <button type="button" className="btn btn--danger-outline" onClick={onDelete}>
          {t('collections.deleteButton')}
        </button>
        <button
          type="submit"
          className="btn btn--primary"
          disabled={busy || (pagesOn && !pages.template)}
        >
          {busy ? t('common.saving') : t('collections.saveSettings')}
        </button>
      </div>
    </form>
  )
}
