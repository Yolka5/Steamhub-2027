import { useState } from 'react'
import { ElevatorDrawing } from './ElevatorDrawing'
import type { Rig } from './elevator'
import './handbook-new.css'

const RIGS: Record<Rig, { name: string; line: string }> = {
  cascade: { name: 'Cascade', line: 'Both parts rise together. The motors move 700 mm of belt but pull hard: they carry everything, and the carriage counts twice.' },
  continuous: { name: 'Continuous', line: 'One long belt. The light carriage goes first and takes the stage along when it reaches the top. Less pull, but 1400 mm of belt to move.' },
}

/** One drawing on its own, for Yoni to judge before the rest of the new Handbook is made in this style. */
export default function DrawingTry() {
  const [rig, setRig] = useState<Rig>('cascade')
  return (
    <div className="hbx">
      <header className="hbx__head">
        <h1>Elevators</h1>
        <p className="hbx__lead">Drag the carriage up and down. Drag beside it to turn the drawing.</p>
        <div className="hbx-pick" role="radiogroup" aria-label="Rigging" data-at={rig}>
          {(Object.keys(RIGS) as Rig[]).map((r) => (
            <button key={r} type="button" role="radio" aria-checked={r === rig} onClick={() => setRig(r)}>{RIGS[r].name}</button>
          ))}
        </div>
        <p key={rig} className="hbx__line">{RIGS[rig].line}</p>
        <p className="hbx__note">Example: carriage 5 kg, stage 4 kg, no friction.</p>
      </header>
      <ElevatorDrawing rig={rig} />
    </div>
  )
}
