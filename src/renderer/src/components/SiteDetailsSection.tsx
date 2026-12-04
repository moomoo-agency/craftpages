import { useEffect, useMemo, useState } from 'react'
import { Explainer, Field, Notice, Section } from './Field'
import { useT, useLocale, type Key } from '../i18n'
import { errorMessage } from '../lib/api'
import { listPages } from '../lib/page-list'
import { formatHours } from '../../../shared/details'
import type {
  DetailKey,
  DetailPlace,
  DetailsSave,
  DetailsState,
  OpeningHours,
  SiteDetails
} from '../../../shared/types'

type Message = { kind: 'error' | 'success' | 'warning'; text: string; undo?: string } | null

const TEXT_FIELDS: { key: Exclude<keyof SiteDetails, 'hours' | 'socials'>; label: Key }[] = [
  { key: 'name', label: 'project.detailsName' },
  { key: 'phone', label: 'project.detailsPhone' },
  { key: 'email', label: 'project.detailsEmail' },
  { key: 'street', label: 'project.detailsStreet' },
  { key: 'postalCode', label: 'project.detailsPostalCode' },
  { key: 'city', label: 'project.detailsCity' },
  { key: 'region', label: 'project.detailsRegion' },
  { key: 'country', label: 'project.detailsCountry' }
]

const PLACE_LABELS: Record<DetailKey, Key> = {
  name: 'project.detailsName',
  phone: 'project.detailsPhone',
  email: 'project.detailsEmail',
  street: 'project.detailsStreet',
  postalCode: 'project.detailsPostalCode',
  city: 'project.detailsCity',
  region: 'project.detailsRegion',
  country: 'project.detailsCountry',
  hours: 'project.detailsHours',
  social: 'project.detailsSocials'
}

/** schema.org types offered for the structured data: the common local-business ones. */
const SCHEMA_TYPES = [
  'LocalBusiness',
  'Organization',
  'Restaurant',
  'CafeOrCoffeeShop',
  'BarOrPub',
  'Bakery',
  'Store',
  'ProfessionalService',
  'LegalService',
  'AccountingService',
  'RealEstateAgent',
  'HomeAndConstructionBusiness',
  'AutomotiveBusiness',
  'HealthAndBeautyBusiness',
  'MedicalBusiness',
  'Dentist',
  'LodgingBusiness',
  'SportsActivityLocation',
  'EntertainmentBusiness',
  'EducationalOrganization'
]

const DAYS = [0, 1, 2, 3, 4, 5, 6]

/**
 * Project settings → Site details: the business's name, phone, email, address, hours and
 * social links, kept once and updated on every page that shows them.
 */
export default function SiteDetailsSection(): React.JSX.Element {
  const t = useT()
  const [locale] = useLocale()
  const [state, setState] = useState<DetailsState | null>(null)
  const [value, setValue] = useState<SiteDetails | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<Message>(null)

  const load = (): Promise<void> =>
    window.api.getSiteDetails().then((next) => {
      setState(next)
      setValue(next.details)
    })
  useEffect(() => {
    load().catch((e) => setMessage({ kind: 'error', text: errorMessage(e) }))
  }, [])

  const dayName = useMemo(() => {
    const format = new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' })
    return (day: number): string => format.format(new Date(Date.UTC(2024, 0, 1 + day)))
  }, [locale])

  if (!state || !value) return <Section title={t('project.details')}>{null}</Section>

  const dirty = JSON.stringify(value) !== JSON.stringify(state.details)
  const set = (patch: Partial<SiteDetails>): void => setValue({ ...value, ...patch })
  const setRow = (index: number, patch: Partial<OpeningHours>): void =>
    set({ hours: value.hours.map((row, i) => (i === index ? { ...row, ...patch } : row)) })

  // What the site shows that the form doesn't have yet.
  const suggestions = Object.entries(state.detected).filter(([key, found]) => {
    const current = value[key as keyof SiteDetails]
    return Array.isArray(found)
      ? found.length > 0 && !(current as string[]).length
      : Boolean(found) && !current
  })

  const report = (result: DetailsSave, done: string): void => {
    const text = [
      done,
      result.skipped.length
        ? t('project.detailsSkipped', {
            count: result.skipped.length,
            pages: listPages(result.skipped)
          })
        : ''
    ]
      .filter(Boolean)
      .join(' ')
    setMessage({
      kind: result.skipped.length ? 'warning' : 'success',
      text,
      undo: result.historyId ?? undefined
    })
  }

  const run = async (task: () => Promise<void>): Promise<void> => {
    setBusy(true)
    setMessage(null)
    try {
      await task()
    } catch (e) {
      setMessage({ kind: 'error', text: errorMessage(e) })
    } finally {
      setBusy(false)
    }
  }

  const save = (): Promise<void> =>
    run(async () => {
      const result = await window.api.saveSiteDetails(value)
      await load()
      report(
        result,
        result.pages.length
          ? t('project.detailsSavedPages', { count: result.pages.length })
          : t('project.detailsSaved')
      )
    })

  const mark = (keys: DetailKey[]): Promise<void> =>
    run(async () => {
      const result = await window.api.markSiteDetails(keys)
      await load()
      report(result, t('project.detailsMarked', { count: result.pages.length }))
    })

  const unmark = (key: DetailKey): Promise<void> =>
    run(async () => {
      const result = await window.api.unmarkSiteDetail(key)
      await load()
      report(result, t('project.detailsUnmarked', { count: result.pages.length }))
    })

  const undo = (historyId: string): Promise<void> =>
    run(async () => {
      await window.api.revertHistory(historyId)
      await load()
      setMessage({ kind: 'success', text: t('project.detailsUndone') })
    })

  // Where the pages show each detail.
  const byKey = new Map<DetailKey, DetailPlace[]>()
  for (const place of state.places) byKey.set(place.key, [...(byKey.get(place.key) ?? []), place])
  const unmarked = state.places.filter((place) => !place.marked)
  const hoursPreview = formatHours(value.hours, locale)

  return (
    <Section
      title={t('project.details')}
      description={t('project.detailsDescription')}
      actions={
        <>
          {dirty && (
            <span className="muted small settings__unsaved">{t('project.unsavedChanges')}</span>
          )}
          <button className="btn btn--primary" onClick={save} disabled={busy || !dirty}>
            {busy ? t('common.saving') : t('common.save')}
          </button>
        </>
      }
    >
      {suggestions.length > 0 && (
        <Notice kind="info">
          {t('project.detailsFound', {
            values: suggestions
              .map(([, found]) => (Array.isArray(found) ? found.join(', ') : String(found)))
              .join(' · ')
              .slice(0, 300),
            fields: suggestions.length
          })}{' '}
          <button
            className="btn btn--small"
            onClick={() => set(Object.fromEntries(suggestions) as Partial<SiteDetails>)}
          >
            {t('project.detailsUseFound')}
          </button>
        </Notice>
      )}

      <div className="grid-2">
        {TEXT_FIELDS.map(({ key, label }) => (
          <Field key={key} label={t(label)}>
            <input
              type={key === 'email' ? 'email' : key === 'phone' ? 'tel' : 'text'}
              value={value[key]}
              onChange={(e) => set({ [key]: e.target.value })}
            />
          </Field>
        ))}
      </div>

      <h3 className="settings__subhead">{t('project.detailsHours')}</h3>
      {value.hours.map((row, index) => (
        <div key={index} className="details__hours-row">
          <div className="segmented" role="group" aria-label={t('project.detailsDays')}>
            {DAYS.map((day) => {
              const on = row.days.includes(day)
              return (
                <button
                  key={day}
                  type="button"
                  aria-pressed={on}
                  className={on ? 'is-active' : ''}
                  onClick={() =>
                    setRow(index, {
                      days: on ? row.days.filter((d) => d !== day) : [...row.days, day]
                    })
                  }
                >
                  {dayName(day)}
                </button>
              )
            })}
          </div>
          <input
            type="time"
            aria-label={t('project.detailsOpens')}
            value={row.opens}
            onChange={(e) => setRow(index, { opens: e.target.value })}
          />
          <span aria-hidden="true">–</span>
          <input
            type="time"
            aria-label={t('project.detailsCloses')}
            value={row.closes}
            onChange={(e) => setRow(index, { closes: e.target.value })}
          />
          <button
            className="btn btn--small btn--ghost"
            onClick={() => set({ hours: value.hours.filter((_, i) => i !== index) })}
          >
            {t('common.remove')}
          </button>
        </div>
      ))}
      <p>
        <button
          className="btn btn--small"
          onClick={() =>
            set({
              hours: [
                ...value.hours,
                {
                  days: value.hours.length ? [5] : [0, 1, 2, 3, 4],
                  opens: '09:00',
                  closes: '18:00'
                }
              ]
            })
          }
        >
          {t('project.detailsAddHours')}
        </button>
      </p>
      <Field label={t('project.detailsHoursText')} hint={t('project.detailsHoursTextHint')}>
        <input
          value={value.hoursText}
          placeholder={hoursPreview}
          onChange={(e) => set({ hoursText: e.target.value })}
        />
      </Field>

      <Field label={t('project.detailsSocials')} hint={t('project.detailsSocialsHint')}>
        <textarea
          className="mono"
          rows={3}
          value={value.socials.join('\n')}
          onChange={(e) => set({ socials: e.target.value.split('\n') })}
        />
      </Field>

      <div className="grid-2">
        <Field label={t('project.detailsSchemaType')} hint={t('project.detailsSchemaTypeHint')}>
          <select value={value.schemaType} onChange={(e) => set({ schemaType: e.target.value })}>
            <option value="">{t('project.detailsSchemaNone')}</option>
            {SCHEMA_TYPES.map((type) => (
              <option key={type} value={type}>
                {type}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t('project.detailsPriceRange')} hint={t('project.detailsPriceRangeHint')}>
          <input
            value={value.priceRange}
            placeholder="€€"
            onChange={(e) => set({ priceRange: e.target.value })}
          />
        </Field>
      </div>

      <h3 className="settings__subhead">{t('project.detailsWhere')}</h3>
      <Explainer>{t('project.detailsWhereExplain')}</Explainer>
      {dirty && <p className="muted small">{t('project.detailsSaveFirst')}</p>}
      {byKey.size === 0 ? (
        <p className="muted">{t('project.detailsNowhere')}</p>
      ) : (
        <table className="list details__places">
          <thead>
            <tr>
              <th scope="col">{t('project.detailsColDetail')}</th>
              <th scope="col">{t('project.detailsColPlaces')}</th>
              <th scope="col">
                <span className="visually-hidden">{t('languages.colActions')}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {[...byKey].map(([key, places]) => {
              const open = places.filter((place) => !place.marked)
              const marked = places.length - open.length
              return (
                <tr key={key}>
                  <td>{t(PLACE_LABELS[key])}</td>
                  <td>
                    <details>
                      <summary>
                        {[
                          marked ? t('project.detailsMarkedCount', { count: marked }) : '',
                          open.length ? t('project.detailsFoundCount', { count: open.length }) : ''
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </summary>
                      <ul className="small">
                        {places.map((place, index) => (
                          <li key={index}>
                            <span className="mono">{place.page}</span>{' '}
                            <span className="muted">“{place.text}”</span>
                            {!place.marked && (
                              <span className="badge badge--muted">
                                {t('project.detailsNotMarked')}
                              </span>
                            )}
                          </li>
                        ))}
                      </ul>
                    </details>
                  </td>
                  <td className="details__actions">
                    {open.length > 0 && (
                      <button
                        className="btn btn--small"
                        disabled={busy || dirty}
                        onClick={() => mark([key])}
                      >
                        {t('project.detailsMark', { count: open.length })}
                      </button>
                    )}
                    {marked > 0 && (
                      <button className="link small" disabled={busy} onClick={() => unmark(key)}>
                        {t('project.detailsUnmark')}
                      </button>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
      {unmarked.length > 0 && byKey.size > 1 && (
        <p>
          <button
            className="btn"
            disabled={busy || dirty}
            onClick={() => mark([...new Set(unmarked.map((place) => place.key))])}
          >
            {t('project.detailsMarkAll', { count: unmarked.length })}
          </button>
        </p>
      )}

      {state.structuredData && (
        <details className="details__code">
          <summary>{t('project.detailsStructuredData')}</summary>
          <pre className="mono small">{state.structuredData}</pre>
        </details>
      )}

      {message && (
        <div role={message.kind === 'error' ? 'alert' : 'status'}>
          <Notice kind={message.kind}>
            {message.text}{' '}
            {message.undo && (
              <button className="link" onClick={() => undo(message.undo!)}>
                {t('common.undo')}
              </button>
            )}
          </Notice>
        </div>
      )}
    </Section>
  )
}
