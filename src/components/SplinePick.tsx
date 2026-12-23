import { SPLINES } from '../lib/stock'
import { Indicator } from './Indicator'

/** Spline shaft is picked by type, never typed: its size comes with the type. */
export function SplinePick({ value, onPick }: { value: string; onPick: (od: string) => void }) {
  return (
    <div className="ctl">
      <span className="ctl__name">Type</span>
      <div className="picks" role="radiogroup" aria-label="Spline type">
        <Indicator />
        {SPLINES.map((s) => (
          <button key={s.name} type="button" role="radio" className="pick" aria-checked={Number(value) === s.od} onClick={() => onPick(String(s.od))}>
            {s.name} <span className="soft small">{s.by}</span>
          </button>
        ))}
      </div>
    </div>
  )
}
