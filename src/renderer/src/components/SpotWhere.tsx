import { useT } from '../i18n'
import type { FormPosition, PageSpot } from '../../../shared/types'

interface Props {
  value: FormPosition
  onChange: (position: FormPosition) => void
  spot: PageSpot
  label: string
}

/**
 * Where something goes relative to the right-clicked element: above, below, inside it
 * (an empty box waiting for content), or instead of it (an empty box, or a page form).
 */
export default function SpotWhere({ value, onChange, spot, label }: Props): React.JSX.Element {
  const t = useT()
  const options: { value: FormPosition; label: string }[] = [
    { value: 'before', label: t('pages.spotAbove') },
    { value: 'after', label: t('pages.spotBelow') },
    ...(spot.canHoldInside ? [{ value: 'end' as const, label: t('pages.spotInside') }] : []),
    ...(spot.empty || spot.tag === 'form'
      ? [{ value: 'replace' as const, label: t('pages.spotInstead') }]
      : [])
  ]
  return (
    <div className="field">
      <span className="field__label" id="spot-where-label">
        {label}
      </span>
      <div className="segmented" role="radiogroup" aria-labelledby="spot-where-label">
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={value === option.value}
            className={value === option.value ? 'is-active' : ''}
            onClick={() => onChange(option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>
      <span className="field__hint mono">{spot.hint}</span>
    </div>
  )
}
