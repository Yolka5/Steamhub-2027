import { useState } from 'react'

/** The number between − and +: tap it to type a count instead of tapping up to it. */
export function CountField({ value, label, onChange }: { value: number; label: string; onChange: (n: number) => void }) {
  const [text, setText] = useState<string | null>(null)
  const done = () => {
    const n = text == null || text.trim() === '' ? NaN : Math.round(Number(text))
    setText(null)
    if (Number.isFinite(n) && n >= 0 && n !== value) onChange(n)
  }
  return (
    <input
      className="num strong mill-qty__n"
      data-zero={value === 0 || undefined}
      inputMode="numeric"
      aria-label={label}
      value={text ?? String(value)}
      onFocus={(e) => {
        setText(String(value))
        const el = e.currentTarget
        requestAnimationFrame(() => el.select())
      }}
      onChange={(e) => setText(e.target.value.replace(/[^\d]/g, ''))}
      onBlur={done}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault()
          e.currentTarget.blur()
        }
        if (e.key === 'Escape') {
          e.stopPropagation()
          setText(null)
        }
      }}
    />
  )
}
