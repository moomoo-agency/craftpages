import { useState } from 'react'
import { Notice } from './Field'
import { useT } from '../i18n'
import { errorMessage } from '../lib/api'
import type { DomainStatus } from '../../../shared/types'

interface Props {
  domains: DomainStatus[]
  onChange: (domains: DomainStatus[]) => void
}

const KIND = {
  attached: 'success',
  warning: 'warning',
  conflict: 'warning',
  error: 'error'
} as const

/**
 * After publishing to a Worker: how each custom domain went. A domain whose old DNS records
 * are in the way lists them, and they're replaced only on a second click.
 */
export default function DomainResults({ domains, onChange }: Props): React.JSX.Element {
  const t = useT()
  const [confirming, setConfirming] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const update = async (hostname: string, task: () => Promise<DomainStatus>): Promise<void> => {
    setBusy(hostname)
    setError(null)
    setConfirming(null)
    try {
      const next = await task()
      onChange(domains.map((domain) => (domain.hostname === hostname ? next : domain)))
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="domain-results">
      {domains.map((domain) => (
        <Notice key={domain.hostname} kind={KIND[domain.state]}>
          <p>{domain.message}</p>
          {domain.state === 'conflict' && domain.records && (
            <>
              <ul className="small mono">
                {domain.records.map((record) => (
                  <li key={record.id}>
                    {record.type} {domain.hostname} → {record.content}
                    {record.proxied ? ` (${t('publish.domainProxied')})` : ''}
                  </li>
                ))}
              </ul>
              {confirming === domain.hostname ? (
                <p>
                  {t('publish.domainReplaceAsk', { domain: domain.hostname })}{' '}
                  <button
                    className="btn btn--small btn--danger"
                    disabled={busy !== null}
                    onClick={() =>
                      update(domain.hostname, () =>
                        window.api.replaceDomainRecords(domain.hostname)
                      )
                    }
                  >
                    {t('publish.domainReplaceConfirm')}
                  </button>{' '}
                  <button className="btn btn--small btn--ghost" onClick={() => setConfirming(null)}>
                    {t('common.cancel')}
                  </button>
                </p>
              ) : (
                <button
                  className="btn btn--small"
                  disabled={busy !== null}
                  onClick={() => setConfirming(domain.hostname)}
                >
                  {busy === domain.hostname
                    ? t('publish.domainWorking')
                    : t('publish.domainReplace', { count: domain.records.length })}
                </button>
              )}
            </>
          )}
          {domain.state === 'warning' && (
            <button
              className="btn btn--small"
              disabled={busy !== null}
              onClick={() => update(domain.hostname, () => window.api.checkDomain(domain.hostname))}
            >
              {busy === domain.hostname ? t('publish.domainWorking') : t('publish.domainCheck')}
            </button>
          )}
        </Notice>
      ))}
      {error && (
        <div role="alert">
          <Notice kind="error">{error}</Notice>
        </div>
      )}
    </div>
  )
}
