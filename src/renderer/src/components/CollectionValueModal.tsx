import { useEffect, useState } from 'react'
import Modal from './Modal'
import { Explainer, Field, Notice } from './Field'
import { useT } from '../i18n'
import { errorMessage } from '../lib/api'
import type { Collection, CollectionSummary } from '../../../shared/types'

interface Props {
  path: string
  n: number
  /** The right-clicked element is an image. */
  image: boolean
  onClose: () => void
  onDone: (collection: Collection) => void
}

const plain = (value: unknown): string =>
  typeof value === 'string'
    ? value
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
    : ''

/** "Show a value from a collection": one field of one entry in this spot, kept up to date. */
export default function CollectionValueModal({
  path,
  n,
  image,
  onClose,
  onDone
}: Props): React.JSX.Element {
  const t = useT()
  const [collections, setCollections] = useState<CollectionSummary[] | null>(null)
  const [collection, setCollection] = useState<Collection | null>(null)
  const [entryId, setEntryId] = useState('')
  const [field, setField] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const choose = (id: string): void => {
    window.api.getCollection(id).then(
      (c) => {
        setCollection(c)
        setEntryId(c.entries[0]?.id ?? '')
        setField(
          c.fields.find((f) =>
            image ? f.type === 'image' : f.type !== 'image' && f.type !== 'list'
          )?.key ?? ''
        )
      },
      (e) => setError(errorMessage(e))
    )
  }

  useEffect(() => {
    window.api.listCollections().then(
      (all) => {
        setCollections(all)
        if (all[0]) choose(all[0].id)
      },
      (e) => setError(errorMessage(e))
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const fields = (collection?.fields ?? []).filter((f) =>
    image ? f.type === 'image' : f.type !== 'image' && f.type !== 'list'
  )

  const entry = collection?.entries.find((e) => e.id === entryId)
  const preview = entry && field ? entry.values[field] : undefined
  const title = t('collections.valueTitle')

  return (
    <Modal label={title} className="modal--narrow modal--auto" onClose={onClose}>
      <form
        className="modal__form"
        onSubmit={async (e) => {
          e.preventDefault()
          if (!collection) return
          setBusy(true)
          setError(null)
          try {
            onDone(await window.api.addSingle(path, n, collection.id, entryId, field))
          } catch (err) {
            setError(errorMessage(err))
            setBusy(false)
          }
        }}
      >
        <header className="modal__head">
          <h2>{title}</h2>
        </header>
        <div className="modal__body">
          <Explainer>
            <p>{t('collections.valueIntro')}</p>
          </Explainer>
          {collections && collections.length === 0 && (
            <p className="muted">{t('collections.valueNone')}</p>
          )}
          {collections && collections.length > 0 && (
            <>
              <Field label={t('collections.valueCollection')}>
                <select value={collection?.id ?? ''} onChange={(e) => choose(e.target.value)}>
                  {collections.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </Field>
              {collection && (
                <>
                  <Field label={t('collections.valueEntry')}>
                    <select value={entryId} onChange={(e) => setEntryId(e.target.value)}>
                      {collection.entries.map((e) => (
                        <option key={e.id} value={e.id}>
                          {plain(e.values[collection.titleField]) || e.slug}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label={t('collections.valueField')}>
                    <select value={field} onChange={(e) => setField(e.target.value)}>
                      {fields.map((f) => (
                        <option key={f.key} value={f.key}>
                          {f.label}
                        </option>
                      ))}
                    </select>
                  </Field>
                  {fields.length === 0 && (
                    <Notice kind="warning">{t('collections.valueNoFields')}</Notice>
                  )}
                  {preview !== undefined && (
                    <p className="small">
                      <span className="muted">{t('collections.valuePreview')}</span>{' '}
                      {typeof preview === 'string' ? plain(preview) : preview.src}
                    </p>
                  )}
                </>
              )}
            </>
          )}
          {error && (
            <div role="alert">
              <Notice kind="error">{error}</Notice>
            </div>
          )}
        </div>
        <footer className="modal__foot">
          <button type="button" className="btn btn--ghost" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button
            type="submit"
            className="btn btn--primary"
            disabled={busy || !collection || !entryId || !field}
          >
            {t('collections.valueButton')}
          </button>
        </footer>
      </form>
    </Modal>
  )
}
