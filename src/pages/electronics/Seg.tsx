import { Indicator } from '../../components/Indicator'

/** Two to four views side by side. */
export function Seg<T extends string>({ label, options, value, onChange, className = '' }: { label: string; options: [T, string][]; value: T; onChange: (v: T) => void; className?: string }) {
  return (
    <div className={`picks picks--seg el-seg ${className}`} role="radiogroup" aria-label={label}>
      <Indicator />
      {options.map(([v, text]) => (
        <button key={v} type="button" role="radio" className="pick" aria-checked={v === value} onClick={() => onChange(v)}>
          {text}
        </button>
      ))}
    </div>
  )
}
