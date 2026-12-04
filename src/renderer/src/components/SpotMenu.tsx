import { useEffect, useLayoutEffect, useRef, useState } from 'react'

export interface SpotMenuItem {
  label: string
  hint?: string
  disabled?: boolean
  separated?: boolean
  onSelect: () => void
}

interface Props {
  /** Where the right-click was, in the app window's coordinates. */
  x: number
  y: number
  title: string
  items: SpotMenuItem[]
  onClose: () => void
}

/**
 * The page editor's right-click menu: what can go at the clicked element. Arrow keys
 * move, Enter picks, Escape or a click elsewhere closes. Kept inside the window.
 */
export default function SpotMenu({ x, y, title, items, onClose }: Props): React.JSX.Element {
  const ref = useRef<HTMLDivElement>(null)
  const [at, setAt] = useState({ left: x, top: y })

  useLayoutEffect(() => {
    const box = ref.current!.getBoundingClientRect()
    setAt({
      left: Math.max(8, Math.min(x, window.innerWidth - box.width - 8)),
      top: Math.max(8, Math.min(y, window.innerHeight - box.height - 8))
    })
    ref.current!.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus()
  }, [x, y])

  useEffect(() => {
    const away = (event: MouseEvent): void => {
      if (!ref.current?.contains(event.target as Node)) onClose()
    }
    const blur = (): void => onClose()
    window.addEventListener('mousedown', away, true)
    window.addEventListener('blur', blur)
    return () => {
      window.removeEventListener('mousedown', away, true)
      window.removeEventListener('blur', blur)
    }
  }, [onClose])

  const move = (event: React.KeyboardEvent): void => {
    const buttons = [...ref.current!.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')]
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement)
    if (event.key === 'Escape') {
      event.preventDefault()
      onClose()
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      const step = event.key === 'ArrowDown' ? 1 : -1
      buttons[(index + step + buttons.length) % buttons.length]?.focus()
    } else if (event.key === 'Tab') {
      event.preventDefault()
    }
  }

  return (
    <div
      ref={ref}
      className="spot-menu"
      role="menu"
      aria-label={title}
      style={{ left: at.left, top: at.top }}
      onKeyDown={move}
    >
      <div className="spot-menu__title mono">{title}</div>
      {items.map((item, i) => (
        <button
          key={i}
          role="menuitem"
          className={`spot-menu__item${item.separated ? ' is-separated' : ''}`}
          disabled={item.disabled}
          onClick={() => {
            onClose()
            item.onSelect()
          }}
        >
          <span>{item.label}</span>
          {item.hint && <span className="spot-menu__hint">{item.hint}</span>}
        </button>
      ))}
    </div>
  )
}
