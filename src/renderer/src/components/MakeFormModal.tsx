import { useEffect, useState } from 'react'
import Modal from './Modal'
import { Explainer, Notice } from './Field'
import { useT } from '../i18n'
import { errorMessage } from '../lib/api'
import { storedDomain } from '../../../shared/forms'
import SpotWhere from './SpotWhere'
import type {
  SharedPlacement,
  FormPosition,
  FormsForm,
  MakeFormResult,
  PageForm,
  PageFormField,
  PageSpot
} from '../../../shared/types'

interface Props {
  path: string
  /** The page's plain forms that don't send anywhere yet (may be empty for a spot). */
  forms: PageForm[]
  /** Opened from a right-click: put a form at this spot (or make the form there work). */
  spot?: PageSpot
  /** Which of `forms` to start on. */
  initial?: number
  onClose: () => void
  /** The page changed on disk: reload the editor, then say so. */
  onDone: (message: string) => void
}

type Need = Extract<MakeFormResult, { done: false }>
type Done = Extract<MakeFormResult, { done: true }>

const FIELD_TYPE: Record<PageFormField['type'], string> = {
  text: 'Aa',
  email: '@',
  tel: '☎',
  url: '🔗',
  number: '#',
  date: '📅',
  textarea: '¶',
  select: '▾',
  radio: '◉',
  checkbox: '☑',
  checkboxes: '☑☑',
  file: '📎'
}

/** What a spot's form starts from: the page's own form, a starter, or an existing form. */
type Source = 'page' | 'contact' | 'newsletter' | `form:${string}`

const STARTER_FIELDS: Record<
  'contact' | 'newsletter',
  { type: PageFormField['type']; key: string }[]
> = {
  contact: [
    { type: 'text', key: 'forms.spotFieldName' },
    { type: 'email', key: 'forms.spotFieldEmail' },
    { type: 'textarea', key: 'forms.spotFieldMessage' }
  ],
  newsletter: [{ type: 'email', key: 'forms.spotFieldEmail' }]
}

/**
 * "Make this a working form": one button that signs in to CraftForms when needed, builds
 * the same form there from the page's fields and puts it in place of the page's <form>.
 * It only stops to ask when it can't decide alone: the site's address, a form to reuse,
 * or a plan limit.
 */
export default function MakeFormModal({
  path,
  forms,
  spot,
  initial,
  onClose,
  onDone
}: Props): React.JSX.Element {
  const t = useT()
  const [chosen, setChosen] = useState(initial ?? 0)
  const form = forms[chosen] as PageForm | undefined
  // A right-click on a page form starts from its fields; anywhere else from a contact form.
  const [source, setSource] = useState<Source>(spot && initial === undefined ? 'contact' : 'page')
  const [position, setPosition] = useState<FormPosition>(spot?.suggested ?? 'after')
  const [title, setTitle] = useState(
    source === 'page' ? (form?.title ?? '') : t('forms.spotStarterContact')
  )
  const [connected, setConnected] = useState<boolean | null>(null)
  const [step, setStep] = useState<'ready' | 'connecting' | 'working'>('ready')
  const [need, setNeed] = useState<Need | null>(null)
  const [domain, setDomain] = useState('')
  const [existing, setExisting] = useState<FormsForm[] | null>(null)
  const [pick, setPick] = useState('')
  const [done, setDone] = useState<Done | null>(null)
  const [error, setError] = useState<string | null>(null)
  /** The account's CraftForms app (my.craftforms.app), for "ready-made forms" links. */
  const [service, setService] = useState('')

  useEffect(() => {
    window.api.formsProject().then(
      (project) => {
        const usable = project.accounts.filter((a) => a.hasToken)
        const bound =
          usable.find((a) => a.id === project.account) ??
          (!project.account && usable.length === 1 ? usable[0] : undefined)
        setConnected(Boolean(bound))
        setService(bound?.service ?? '')
        setDomain(project.domain)
      },
      () => setConnected(false)
    )
  }, [])

  // Asked to pick, or choosing for a spot while signed in: the account's forms for a site.
  useEffect(() => {
    if (need?.need !== 'pick' && !(spot && connected)) return
    window.api.formsList(storedDomain(domain) || undefined).then(
      (list) => {
        const usable = list.forms.filter((f) => f.published && f.embeddable)
        setExisting(usable)
        setPick(usable[0]?.id ?? '')
      },
      // Choosing for a spot: no list (no forms site yet…) only means no existing forms to offer.
      (failure) => (need?.need === 'pick' ? setError(errorMessage(failure)) : setExisting([]))
    )
  }, [need, domain, spot, connected])

  const run = async (
    choice: { formId?: string; domain?: string } = {},
    quiet = false
  ): Promise<void> => {
    setError(null)
    if (!quiet) setStep(connected ? 'working' : 'connecting')
    try {
      const existingId = source.startsWith('form:') ? source.slice(5) : undefined
      const target =
        source === 'page' && form
          ? { form: form.index }
          : { locator: spot!.locator, position: position }
      const result = await window.api.placeCraftForm(path, target, {
        title: title.trim() || undefined,
        ...(existingId ? { formId: existingId } : {}),
        ...(source === 'contact' || source === 'newsletter' ? { starter: source } : {}),
        ...choice
      })
      setConnected(true)
      if (result.done) {
        setNeed(null)
        setDone(result)
      } else setNeed(result)
    } catch (failure) {
      const text = errorMessage(failure)
      if (!/cancelled/i.test(text)) setError(text)
    } finally {
      setStep('ready')
    }
  }

  // Waiting for the email to be confirmed: try again every few seconds, so it continues by itself.
  useEffect(() => {
    if (need?.need !== 'verify') return
    const timer = window.setInterval(() => {
      if (step === 'ready') void run({}, true)
    }, 5000)
    return () => window.clearInterval(timer)
  })

  const close = (): void => {
    if (step === 'connecting') void window.api.cancelFormsConnect()
    if (done)
      onDone(
        t(!done.created && source === 'page' ? 'forms.makeDoneUsed' : 'forms.makeDoneCreated', {
          form: done.title,
          domain: done.domain
        })
      )
    else onClose()
  }

  const busy = step !== 'ready'
  const heading = t(spot && source !== 'page' ? 'forms.spotTitle' : 'forms.makeTitle')
  const isNew = !source.startsWith('form:')

  const chooseSource = (next: Source): void => {
    setSource(next)
    if (next === 'page') {
      setTitle(form?.title ?? '')
      setPosition('replace')
    } else if (next === 'contact' || next === 'newsletter') {
      setTitle(t(next === 'contact' ? 'forms.spotStarterContact' : 'forms.spotStarterNewsletter'))
      if (source === 'page')
        setPosition(spot?.suggested === 'replace' ? 'replace' : (spot?.suggested ?? 'after'))
    }
  }

  return (
    <Modal label={heading} className="modal--narrow modal--auto" onClose={close}>
      <form
        className="modal__form"
        onSubmit={(e) => {
          e.preventDefault()
          if (done) return close()
          if (need?.need === 'domain') return void run({ domain })
          if (need?.need === 'pick') return void run({ formId: pick })
          void run()
        }}
      >
        <header className="modal__head">
          <h2>{heading}</h2>
        </header>
        <div className="modal__body">
          {done ? (
            <>
              <Notice kind="success">
                {t(
                  !done.created && source === 'page'
                    ? 'forms.makeDoneUsed'
                    : 'forms.makeDoneCreated',
                  {
                    form: done.title,
                    domain: done.domain
                  }
                )}
              </Notice>
              {done.skipped.length > 0 && (
                <Notice kind="warning">
                  {t('forms.makeSkipped', { fields: done.skipped.join(', ') })}
                </Notice>
              )}
              {done.shared && <SharedNote shared={done.shared} />}
              <div className="make-form__next">
                <strong>{t('forms.makeNextTitle')}</strong>
                <p className="small">{t('forms.makeDoneHint')}</p>
                <div className="panel__actions">
                  {done.editUrl && (
                    <button
                      type="button"
                      className="btn btn--small"
                      onClick={() => window.open(done.editUrl)}
                    >
                      {t('forms.makeEdit')}
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn--small"
                    onClick={() => window.open(done.workspaceUrl)}
                  >
                    {t('forms.makeMore')}
                  </button>
                </div>
              </div>
            </>
          ) : need?.need === 'domain' ? (
            <label className="field">
              <span className="field__label">{t('forms.makeDomainAsk')}</span>
              <input
                value={domain}
                placeholder={t('forms.websitePlaceholder')}
                onChange={(e) => setDomain(e.target.value)}
                autoFocus
              />
              <span className="field__hint">{t('forms.makeDomainHint')}</span>
            </label>
          ) : need?.need === 'verify' ? (
            <Explainer fixed>{t('forms.makeVerify', { email: need.email })}</Explainer>
          ) : need?.need === 'site' ? (
            <Explainer fixed>
              {t('forms.makeSite')}{' '}
              <button type="button" className="link" onClick={() => window.open(need.dashboardUrl)}>
                {t('forms.dashboard')}
              </button>
            </Explainer>
          ) : need?.need === 'upgrade' ? (
            <Notice kind="warning">
              {t('forms.makeWebsiteLimit', { domain: storedDomain(domain) || domain })}{' '}
              {need.upgradeUrl && (
                <button type="button" className="link" onClick={() => window.open(need.upgradeUrl)}>
                  {t('forms.upgrade')}
                </button>
              )}
            </Notice>
          ) : need?.need === 'pick' ? (
            <>
              <Explainer fixed>
                {t(need.reason === 'form_limit' ? 'forms.makePickLimit' : 'forms.makePickOld')}{' '}
                {need.reason === 'form_limit' && need.upgradeUrl && (
                  <button
                    type="button"
                    className="link"
                    onClick={() => window.open(need.upgradeUrl)}
                  >
                    {t('forms.upgrade')}
                  </button>
                )}
              </Explainer>
              {existing === null ? (
                <p className="muted">{t('common.loading')}</p>
              ) : existing.length === 0 ? (
                <Notice kind="warning">{t('forms.makePickNone')}</Notice>
              ) : (
                <fieldset className="make-form__pick">
                  <legend className="field__label">{t('forms.makePickLegend')}</legend>
                  {existing.map((f) => (
                    <label key={f.id} className="check">
                      <input
                        type="radio"
                        name="make-form-pick"
                        checked={pick === f.id}
                        onChange={() => setPick(f.id)}
                      />
                      {f.title}
                    </label>
                  ))}
                </fieldset>
              )}
            </>
          ) : (
            <>
              <Explainer>{t(source === 'page' ? 'forms.makeIntro' : 'forms.spotIntro')}</Explainer>
              {spot && (
                <label className="field">
                  <span className="field__label">{t('forms.spotForm')}</span>
                  <select value={source} onChange={(e) => chooseSource(e.target.value as Source)}>
                    {spot.formIndex !== null && form && (
                      <option value="page">{t('forms.spotFromPage')}</option>
                    )}
                    <option value="contact">{t('forms.spotNewContact')}</option>
                    <option value="newsletter">{t('forms.spotNewNewsletter')}</option>
                    {existing && existing.length > 0 && (
                      <optgroup label={t('forms.spotYourForms')}>
                        {existing.map((f) => (
                          <option key={f.id} value={`form:${f.id}`}>
                            {f.title}
                          </option>
                        ))}
                      </optgroup>
                    )}
                  </select>
                  {connected === false ? (
                    <span className="field__hint">{t('forms.spotYourFormsLater')}</span>
                  ) : (
                    service && (
                      <span className="field__hint">
                        {t('forms.spotMoreForms')}{' '}
                        <button
                          type="button"
                          className="link"
                          onClick={() => window.open(`${service}/open?to=forms`)}
                        >
                          {t('forms.spotMoreFormsLink')}
                        </button>
                      </span>
                    )
                  )}
                </label>
              )}
              {spot && source !== 'page' && (
                <SpotWhere
                  value={position}
                  onChange={setPosition}
                  spot={spot}
                  label={t('forms.spotWhere')}
                />
              )}
              {source === 'page' && form && forms.length > 1 && !spot && (
                <label className="field">
                  <span className="field__label">{t('forms.makeWhich')}</span>
                  <select
                    value={chosen}
                    onChange={(e) => {
                      const next = Number(e.target.value)
                      setChosen(next)
                      setTitle(forms[next].title)
                    }}
                  >
                    {forms.map((f, i) => (
                      <option key={f.index} value={i}>
                        {f.title || f.locator.hint}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {isNew && (
                <label className="field">
                  <span className="field__label">{t('forms.makeName')}</span>
                  <input
                    value={title}
                    placeholder={t('forms.makeNamePlaceholder')}
                    onChange={(e) => setTitle(e.target.value)}
                  />
                </label>
              )}
              {(source === 'contact' || source === 'newsletter') && (
                <div className="field">
                  <span className="field__label">
                    {t('forms.makeFields', { count: STARTER_FIELDS[source].length })}
                  </span>
                  <ul className="make-form__fields">
                    {STARTER_FIELDS[source].map((field) => (
                      <li key={field.key}>
                        <span className="make-form__type" aria-hidden="true">
                          {FIELD_TYPE[field.type]}
                        </span>
                        <span>{t(field.key as 'forms.spotFieldName')}</span>
                        <span className="muted small"> *</span>
                      </li>
                    ))}
                  </ul>
                  <span className="field__hint">{t('forms.spotFieldsHint')}</span>
                </div>
              )}
              {source === 'page' && form && (
                <div className="field">
                  <span className="field__label">
                    {t('forms.makeFields', { count: form.fields.length })}
                  </span>
                  <ul className="make-form__fields">
                    {form.fields.map((field, i) => (
                      <li key={i}>
                        <span className="make-form__type" aria-hidden="true">
                          {FIELD_TYPE[field.type]}
                        </span>
                        <span>{field.label}</span>
                        {field.required && <span className="muted small"> *</span>}
                        {field.options.length > 0 && (
                          <span className="muted small"> ({field.options.join(', ')})</span>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {source === 'page' && form?.sendsTo === 'mailto' && (
                <p className="small muted">{t('forms.makeMailto')}</p>
              )}
              {connected === false && <p className="small">{t('forms.makeSignIn')}</p>}
            </>
          )}
          {step === 'connecting' && <p className="muted small">{t('forms.connecting')}</p>}
          {error && <Notice kind="error">{error}</Notice>}
        </div>
        <footer className="modal__foot">
          {!done && (
            <button type="button" className="btn btn--ghost" onClick={close}>
              {t('common.cancel')}
            </button>
          )}
          {done ? (
            <button type="submit" className="btn btn--primary">
              {t('forms.makeClose')}
            </button>
          ) : need?.need === 'upgrade' || need?.need === 'site' || need?.need === 'verify' ? (
            <button type="button" className="btn" disabled={busy} onClick={() => void run()}>
              {t('forms.makeRetry')}
            </button>
          ) : (
            <button
              type="submit"
              className="btn btn--primary"
              disabled={
                busy ||
                connected === null ||
                (need?.need === 'domain' && !storedDomain(domain)) ||
                (need?.need === 'pick' && !pick)
              }
            >
              {busy
                ? t(step === 'connecting' ? 'forms.connecting' : 'forms.makeWorking')
                : need?.need === 'pick'
                  ? t('forms.makeUse')
                  : need?.need === 'domain'
                    ? t('forms.makeContinue')
                    : source === 'page'
                      ? t(connected ? 'forms.makeButton' : 'forms.makeButtonSignIn')
                      : t(connected ? 'forms.spotButton' : 'forms.spotButtonSignIn')}
            </button>
          )}
        </footer>
      </form>
    </Modal>
  )
}

/** The form went into a shared part (a footer, a popup): where else it was placed. */
export function SharedNote({ shared }: { shared: SharedPlacement }): React.JSX.Element {
  const t = useT()
  return (
    <>
      {shared.pages > 0 && (
        <Notice kind="success">{t('forms.sharedPlaced', { count: shared.pages, part: shared.part })}</Notice>
      )}
      {shared.skipped.length > 0 && (
        <Notice kind="warning">
          {t('forms.sharedSkipped', { count: shared.skipped.length })}
          <details className="wp-details">
            <summary>{t('wordpress.showPages')}</summary>
            <ul className="mono small">
              {shared.skipped.slice(0, 50).map((page) => (
                <li key={page}>{page}</li>
              ))}
            </ul>
          </details>
        </Notice>
      )}
    </>
  )
}
