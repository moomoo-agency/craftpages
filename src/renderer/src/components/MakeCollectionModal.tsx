import { useEffect, useState } from 'react'
import Modal from './Modal'
import { Explainer, Field, Notice } from './Field'
import { useT } from '../i18n'
import { FIELD_TYPE_LABELS } from '../lib/collections'
import { errorMessage } from '../lib/api'
import type {
  Collection,
  CollectionSummary,
  ListInspection,
  ListMatch
} from '../../../shared/types'

interface Props {
  path: string
  /** The right-clicked element's number in the editor's copy. */
  n: number
  onClose: () => void
  /** The page changed on disk: reload the editor, then offer to open the collection. */
  onDone: (collection: Collection, added: boolean) => void
}

/**
 * "Make this list a collection": shows the fields read from the list's first item (the
 * owner can rename them) and how many entries it will have, then makes it. Or, when the
 * site has collections, shows one of them in this list: each part of the card is matched to
 * a field (or becomes a new one).
 */
export default function MakeCollectionModal({
  path,
  n,
  onClose,
  onDone
}: Props): React.JSX.Element {
  const t = useT()
  const [found, setFound] = useState<ListInspection | null>(null)
  const [existing, setExisting] = useState<CollectionSummary[]>([])
  const [mode, setMode] = useState<'new' | string>('new')
  const [match, setMatch] = useState<ListMatch | null>(null)
  const [targets, setTargets] = useState<Record<string, string>>({})
  const [name, setName] = useState('')
  const [labels, setLabels] = useState<Record<string, string>>({})
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [fieldsOf, setFieldsOf] = useState<Collection | null>(null)

  useEffect(() => {
    window.api.inspectList(path, n).then(
      (inspection) => {
        setFound(inspection)
        setName(inspection.name)
        setLabels(Object.fromEntries(inspection.fields.map((f) => [f.key, f.label])))
      },
      (e) => setError(errorMessage(e))
    )
    window.api.listCollections().then(setExisting, () => setExisting([]))
  }, [path, n])

  /** Switches between a new collection and showing one the site has. */
  const pick = (next: string): void => {
    setMode(next)
    setMatch(null)
    setFieldsOf(null)
    setError(null)
    if (next === 'new') {
      if (found) setLabels(Object.fromEntries(found.fields.map((f) => [f.key, f.label])))
      return
    }
    Promise.all([window.api.matchList(path, n, next), window.api.getCollection(next)]).then(
      ([matched, collection]) => {
        setMatch(matched)
        setFieldsOf(collection)
        setTargets(Object.fromEntries(matched.parts.map((p) => [p.key, p.target])))
        setLabels(Object.fromEntries(matched.parts.map((p) => [p.key, p.label])))
      },
      (e) => setError(errorMessage(e))
    )
  }

  const taken = Boolean(
    found?.taken.some((other) => other.toLowerCase() === name.trim().toLowerCase())
  )

  const submit = async (): Promise<void> => {
    setBusy(true)
    setError(null)
    try {
      if (mode === 'new') onDone(await window.api.makeCollection(path, n, name, labels), false)
      else onDone(await window.api.addList(path, n, mode, targets, labels), true)
    } catch (e) {
      setError(errorMessage(e))
      setBusy(false)
    }
  }

  const title = mode === 'new' ? t('collections.makeTitle') : t('collections.showTitle')

  return (
    <Modal label={title} className="modal--narrow modal--auto" onClose={onClose}>
      <form
        className="modal__form"
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        <header className="modal__head">
          <h2>{title}</h2>
        </header>
        <div className="modal__body">
          {!found && !error && (
            <p className="muted" role="status">
              {t('collections.reading')}
            </p>
          )}
          {found && existing.length > 0 && (
            <fieldset className="make-collection__mode">
              <legend className="field__label">{t('collections.modeLegend')}</legend>
              <label className="check">
                <input
                  type="radio"
                  name="mode"
                  checked={mode === 'new'}
                  onChange={() => pick('new')}
                />
                <span>{t('collections.modeNew')}</span>
              </label>
              <label className="check">
                <input
                  type="radio"
                  name="mode"
                  checked={mode !== 'new'}
                  onChange={() => pick(existing[0].id)}
                />
                <span>{t('collections.modeExisting')}</span>
              </label>
              {mode !== 'new' && (
                <select
                  value={mode}
                  aria-label={t('collections.modeExisting')}
                  onChange={(e) => pick(e.target.value)}
                >
                  {existing.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              )}
            </fieldset>
          )}
          {found && mode === 'new' && (
            <>
              <Explainer id="collections.makeIntro">
                <p>{t('collections.makeIntro', { count: found.entries })}</p>
              </Explainer>
              <Field
                label={t('collections.name')}
                hint={taken ? t('collections.nameTaken') : t('collections.nameHint')}
              >
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  autoFocus
                  required
                  aria-invalid={taken || undefined}
                />
              </Field>
              <table className="list make-collection__fields">
                <caption className="visually-hidden">{t('collections.fieldsCaption')}</caption>
                <thead>
                  <tr>
                    <th scope="col">{t('collections.fieldName')}</th>
                    <th scope="col">{t('collections.fieldType')}</th>
                    <th scope="col">{t('collections.fieldSample')}</th>
                  </tr>
                </thead>
                <tbody>
                  {found.fields.map((field) => (
                    <tr key={field.key}>
                      <td>
                        <input
                          className="input--compact"
                          value={labels[field.key] ?? ''}
                          aria-label={t('collections.fieldNameOf', { sample: field.sample })}
                          onChange={(e) =>
                            setLabels((all) => ({ ...all, [field.key]: e.target.value }))
                          }
                        />
                      </td>
                      <td className="muted small">{t(FIELD_TYPE_LABELS[field.type])}</td>
                      <td className="make-collection__sample small" title={field.sample}>
                        {field.sample || (
                          <span className="muted">{t('collections.emptyValue')}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="muted small">{t('collections.makeAfter')}</p>
            </>
          )}
          {mode !== 'new' && !match && !error && (
            <p className="muted" role="status">
              {t('collections.reading')}
            </p>
          )}
          {match && fieldsOf && (
            <>
              <Explainer id="collections.showIntro">
                <p>
                  {t('collections.showIntro', {
                    count: match.items,
                    name: match.collection
                  })}{' '}
                  {match.matched === match.items
                    ? t('collections.showMatchedAll')
                    : t('collections.showMatched', { count: match.matched })}{' '}
                  {match.items < match.published &&
                    t('collections.showLimit', { count: match.items })}
                </p>
              </Explainer>
              <table className="list make-collection__fields">
                <caption className="visually-hidden">{t('collections.partsCaption')}</caption>
                <thead>
                  <tr>
                    <th scope="col">{t('collections.partSample')}</th>
                    <th scope="col">{t('collections.partField')}</th>
                  </tr>
                </thead>
                <tbody>
                  {match.parts.map((part) => (
                    <tr key={part.key}>
                      <td className="make-collection__sample small" title={part.sample}>
                        {part.sample || (
                          <span className="muted">{t('collections.emptyValue')}</span>
                        )}
                      </td>
                      <td>
                        <select
                          value={targets[part.key] ?? ''}
                          aria-label={t('collections.partFieldOf', { sample: part.sample })}
                          onChange={(e) =>
                            setTargets((all) => ({ ...all, [part.key]: e.target.value }))
                          }
                        >
                          {fieldsOf.fields
                            .filter(
                              (f) =>
                                f.type === part.type ||
                                (['text', 'richtext', 'number', 'date'].includes(f.type) &&
                                  ['text', 'richtext', 'number', 'date'].includes(part.type))
                            )
                            .map((f) => (
                              <option key={f.key} value={f.key}>
                                {f.label}
                              </option>
                            ))}
                          <option value="new">
                            {t('collections.partNew', { label: labels[part.key] ?? part.label })}
                          </option>
                          <option value="">{t('collections.partKeep')}</option>
                        </select>
                        {targets[part.key] === 'new' && (
                          <input
                            className="input--compact make-collection__new"
                            value={labels[part.key] ?? ''}
                            aria-label={t('collections.fieldNameOf', { sample: part.sample })}
                            onChange={(e) =>
                              setLabels((all) => ({ ...all, [part.key]: e.target.value }))
                            }
                          />
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="muted small">{t('collections.showAfter')}</p>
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
          {mode === 'new' ? (
            <button
              type="submit"
              className="btn btn--primary"
              disabled={!found || busy || !name.trim() || taken}
            >
              {busy ? t('collections.making') : t('collections.makeButton')}
            </button>
          ) : (
            <button type="submit" className="btn btn--primary" disabled={!match || busy}>
              {busy ? t('collections.making') : t('collections.showButton')}
            </button>
          )}
        </footer>
      </form>
    </Modal>
  )
}
