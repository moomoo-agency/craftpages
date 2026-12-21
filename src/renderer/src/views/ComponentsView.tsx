import { useEffect, useMemo, useRef, useState } from 'react'
import { Explainer, Notice } from '../components/Field'
import { errorMessage } from '../lib/api'
import { useT } from '../i18n'
import { languageName } from '../../../shared/languages'
import { componentName } from '../lib/components'
import type { ComponentGroup, ComponentVariant, PageEntry, Workspace } from '../../../shared/types'

/** The scan keeps the first 120 characters of the block's text. */
const PREVIEW_LENGTH = 120

/** A variant with more pages than this starts folded, with a search box. */
const OPEN_UP_TO = 8

/**
 * The last scan, per workspace scan: coming back from a page (unchanged site) shows it at once.
 * Any change to the files gives a new workspace object, so a stale list is never shown.
 */
let lastScan: { workspace: Workspace; groups: ComponentGroup[] } | null = null

interface Props {
  workspace: Workspace | null
  /** The part (and page) opened last: shown open and scrolled to on the way back. */
  focus?: { id: string; page: string } | null
  onEditPage: (path: string, focusComponent?: string) => void
}

export default function ComponentsView({ workspace, focus, onEditPage }: Props): React.JSX.Element {
  const t = useT()
  const cached = lastScan && lastScan.workspace === workspace ? lastScan.groups : null
  const [groups, setGroups] = useState<ComponentGroup[] | null>(cached)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!workspace) return
    const scan =
      lastScan?.workspace === workspace ? Promise.resolve(lastScan.groups) : window.api.scanComponents()
    scan.then(
      (found) => {
        lastScan = { workspace, groups: found }
        setGroups(found)
      },
      (e) => setError(errorMessage(e))
    )
  }, [workspace])

  const titles = useMemo(
    () => new Map((workspace?.pages ?? []).map((page: PageEntry) => [page.path, page.title])),
    [workspace]
  )

  // Back from a page: the part it was opened from comes into view.
  const focused = useRef<HTMLElement | null>(null)
  useEffect(() => {
    if (groups && focus) focused.current?.scrollIntoView({ block: 'start' })
  }, [groups, focus])

  if (!workspace) {
    return (
      <div className="empty">
        <h2>{t('components.title')}</h2>
        <p>{t('components.empty')}</p>
      </div>
    )
  }
  if (error) {
    return (
      <div role="alert">
        <Notice kind="error">{error}</Notice>
      </div>
    )
  }
  if (!groups) {
    return (
      <p className="muted" role="status">
        {t('components.scanning')}
      </p>
    )
  }

  const bold = (chunk: string): React.ReactNode => <strong>{chunk}</strong>

  return (
    <div className="components">
      <Explainer>
        <p>{t.rich('components.intro', { b: bold })}</p>
        <p>{t('components.variantsNote')}</p>
      </Explainer>
      {groups.length === 0 && <p className="muted">{t('components.none')}</p>}
      {groups.map((group) => {
        const varied = group.variants.length > 1
        return (
          <article
            key={group.id}
            ref={focus?.id === group.id ? focused : undefined}
            className={focus?.id === group.id ? 'component-card component-card--focus' : 'component-card'}
            aria-labelledby={`component-${group.id}`}
          >
            <header className="component-card__head">
              <div className="component-card__heading">
                <h2 id={`component-${group.id}`} className="component-card__title">
                  {componentName(t, group)}
                </h2>
                <code className="component-card__selector">{group.label}</code>
                {group.language && (
                  <span className="badge badge--muted" title={languageName(group.language)}>
                    {group.language.toUpperCase()}
                  </span>
                )}
                {varied && (
                  <span className="badge badge--warn">
                    {t('components.variants', { count: group.variants.length })}
                  </span>
                )}
              </div>
              <button
                className="btn btn--accent btn--small"
                aria-label={t('components.editLabel', { name: componentName(t, group) })}
                onClick={() => onEditPage(group.pages[0], group.id)}
              >
                {t('components.editAll')}
              </button>
            </header>

            <figure className="component-card__content">
              <figcaption>{t('components.textLabel')}</figcaption>
              {group.preview ? (
                <blockquote>
                  {group.preview}
                  {group.preview.length >= PREVIEW_LENGTH && '…'}
                </blockquote>
              ) : (
                <p className="muted">{t('components.noText')}</p>
              )}
            </figure>

            <div className="component-card__usage">
              {group.variants.map((variant, index) => (
                <VariantPages
                  key={variant.hash}
                  variant={variant}
                  label={
                    varied
                      ? `${t('components.variant', { n: index + 1 })} · ${t('common.pages', { count: variant.pages.length })}`
                      : `${t('components.usedOn')} ${t('common.pages', { count: variant.pages.length })}`
                  }
                  titles={titles}
                  openAtStart={variant.pages.length <= OPEN_UP_TO || (focus?.id === group.id && variant.pages.includes(focus.page))}
                  lastPage={focus?.id === group.id ? focus.page : undefined}
                  onOpen={(page) => onEditPage(page, group.id)}
                />
              ))}
            </div>
          </article>
        )
      })}
    </div>
  )
}

/** One variant's pages: folded when long, with a search by title or address. */
function VariantPages({
  variant,
  label,
  titles,
  openAtStart,
  lastPage,
  onOpen
}: {
  variant: ComponentVariant
  label: string
  titles: Map<string, string>
  openAtStart: boolean
  lastPage?: string
  onOpen: (page: string) => void
}): React.JSX.Element {
  const t = useT()
  const [open, setOpen] = useState(openAtStart)
  const [query, setQuery] = useState('')
  const long = variant.pages.length > OPEN_UP_TO
  const needle = query.trim().toLowerCase()
  const shown = needle
    ? variant.pages.filter((page) => page.toLowerCase().includes(needle) || (titles.get(page) ?? '').toLowerCase().includes(needle))
    : variant.pages
  return (
    <details className="component-card__variant" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="component-card__label">{label}</summary>
      {open && (
        <>
          {long && (
            <input
              type="search"
              className="component-card__search"
              placeholder={t('components.searchPages')}
              aria-label={t('components.searchPages')}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          )}
          <ul className="component-card__pages">
            {shown.map((page) => {
              const title = titles.get(page)
              return (
                <li key={page}>
                  <button
                    className={page === lastPage ? 'component-page component-page--last' : 'component-page'}
                    title={t('components.openPage', { page })}
                    onClick={() => onOpen(page)}
                  >
                    <span className="component-page__title">{title || page}</span>
                    {title && <span className="component-page__path mono">{page}</span>}
                  </button>
                </li>
              )
            })}
            {shown.length === 0 && <li className="muted small">{t('components.noPagesFound')}</li>}
          </ul>
        </>
      )}
    </details>
  )
}
