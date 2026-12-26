import type { ReactNode } from 'react'

// The controls under a drawing.

export function Pick<T extends string>({ label, value, options, onPick }: { label: string; value: T; options: [T, string][]; onPick: (v: T) => void }) {
  return (
    <div className="hbx-pick" role="radiogroup" aria-label={label} data-at={options.findIndex(([v]) => v === value)}>
      {options.map(([v, name]) => (
        <button key={v} type="button" role="radio" aria-checked={v === value} onClick={() => onPick(v)}>
          {name}
        </button>
      ))}
    </div>
  )
}

export function Slide({ label, value, min, max, step, shown, onChange }: { label: string; value: number; min: number; max: number; step: number; shown: ReactNode; onChange: (v: number) => void }) {
  return (
    <label className="hbx-slide" style={{ ['--at' as string]: (value - min) / (max - min) }}>
      <span className="hbx-slide__name">{label}</span>
      <output className="hbx-slide__value" dir="ltr">
        {shown}
      </output>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(+e.target.value)} />
    </label>
  )
}

/** One of up to five, on one line. */
export function Tabs({ label, names, at, onPick }: { label?: string; names: string[]; at: number; onPick: (i: number) => void }) {
  return (
    <div className="hbx-tabs" role="radiogroup" aria-label={label} style={{ ['--n' as string]: names.length, ['--at' as string]: at }}>
      {names.map((t, i) => (
        <button key={t} type="button" role="radio" aria-checked={i === at} onClick={() => onPick(i)}>
          <bdi>{t}</bdi>
        </button>
      ))}
    </div>
  )
}
