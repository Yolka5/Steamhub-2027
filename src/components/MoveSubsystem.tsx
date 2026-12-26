import { useMemo, useState } from 'react'
import { ltr } from '../lib/i18n'
import { useNavigate } from 'react-router-dom'
import type { Part, Robot, Subsystem } from '../lib/mfg'
import { supabase } from '../lib/supabase'
import { useRobots } from '../lib/useMfg'
import { Select } from './Select'
import { useBusy, useToast } from './ui'

// CATALOG.md phase B. Fixing a mistake in where a subsystem lives: another robot, another number,
// or its own robot (Woodbot was opened as a subsystem of Before season Projects). Same people as
// deleting robots; the database checks it again (move_subsystem, make_robot_from_subsystem).

const range = (n: number, count: number) => (count ? `${n * 1000 + 1}${count > 1 ? ` to ${n * 1000 + count}` : ''}` : '')

export function MoveSubsystem({ sub, robot, parts, onDone }: { sub: Subsystem; robot: Robot; parts: Part[]; onDone: () => void }) {
  const toast = useToast()
  const navigate = useNavigate()
  const { robots, subs, reload } = useRobots()
  const [mode, setMode] = useState<'move' | 'robot'>('move')
  const [to, setTo] = useState(robot.id)
  const [num, setNum] = useState(String(sub.number))
  const [busy, run] = useBusy()

  // Parts that follow the number (21001–21999) and the ones already out in the workshop.
  const numbered = parts.filter((p) => p.part_no != null && Math.floor(p.part_no / 1000) === sub.number)
  const out = numbered.filter((p) => p.released_at || p.status === 'doing' || p.status === 'done')
  const target = robots.find((r) => r.id === to) ?? robot
  const taken = subs.filter((s) => s.robot_id === to && s.id !== sub.id)
  const n = Number(num)
  const clash = taken.find((s) => s.number === n)
  const changed = to !== robot.id || n !== sub.number

  const pickRobot = (id: string) => {
    setTo(id)
    // Keep the number when it's free there, otherwise the next free one.
    const there = subs.filter((s) => s.robot_id === id && s.id !== sub.id).map((s) => s.number)
    if (there.includes(Number(num))) setNum(String(Math.max(0, ...there) + 1))
  }

  const move = () =>
    run(async () => {
      if (!changed) return toast('Pick another robot or number first')
      if (!n || n > 999) return toast('Give it a number from 1 to 999')
      if (clash) return toast(`${target.name} already has ${clash.number} ${clash.name}`)
      const back = { robot: robot.id, number: sub.number }
      const { data, error } = await supabase.rpc('move_subsystem', { p_sub: sub.id, p_robot: to, p_number: n })
      if (error) return toast(error.message)
      const moved = (data as { parts: number } | null)?.parts ?? 0
      await reload()
      onDone()
      const where = to !== robot.id ? `Moved to ${target.name}` : `Now number ${n}`
      toast(`${where}${n !== sub.number && numbered.length ? `. Parts are ${range(n, numbered.length)}` : moved ? ` with ${moved} parts` : ''}`, {
        undo: async () => {
          const { error: e } = await supabase.rpc('move_subsystem', { p_sub: sub.id, p_robot: back.robot, p_number: back.number })
          if (e) return toast(e.message)
          await reload()
          onDone()
          toast('Moved back')
        },
      })
    })

  return mode === 'move' ? (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault()
        move()
      }}
    >
      <div className="dims">
        <label className="ctl">
          <span className="ctl__name">Robot</span>
          <Select value={to} onChange={pickRobot} options={robots.filter((r) => !r.archived || r.id === robot.id).map((r) => ({ value: r.id, label: r.id === robot.id ? `${r.name} (now)` : r.name }))} />
        </label>
        <label className="ctl">
          <span className="ctl__name">Number</span>
          <input className="field num" inputMode="numeric" value={num} onChange={(e) => setNum(e.target.value.replace(/\D/g, ''))} />
        </label>
      </div>
      {clash ? (
        <p className="small">
          {target.name} already has <strong>{ltr(`${clash.number} ${clash.name}`)}</strong>. Pick another number.
        </p>
      ) : n !== sub.number && n > 0 && numbered.length > 0 ? (
        <p className="soft small num">
          Its {numbered.length} {numbered.length === 1 ? 'part becomes' : 'parts become'} {range(n, numbered.length)}, in the same order.
        </p>
      ) : (
        <p className="soft small">Part numbers stay as they are. Uploads, checks, prototypes and its Calendar group come along.</p>
      )}
      {n !== sub.number && out.length > 0 && !clash && (
        <p className="small move-warn">
          {out.length} {out.length === 1 ? 'part is' : 'parts are'} already released. Printed drawings and labels show the old number ({out[0].part_no}), so reprint
          them after the move.
        </p>
      )}
      <button type="submit" className="q-btn q-btn--main q-btn--wide">
        {busy ? 'Moving' : to !== robot.id ? `Move to ${target.name}` : 'Change the number'}
      </button>
      <p className="soft small">
        Was it really its own robot?{' '}
        <button type="button" className="text-btn" onClick={() => setMode('robot')}>
          Make it its own robot
        </button>
      </p>
    </form>
  ) : (
    <OwnRobot sub={sub} robot={robot} subs={subs} onBack={() => setMode('move')} onDone={(id) => (reload(), navigate(`/manufacturing/r/${id}`))} />
  )
}

function OwnRobot({ sub, robot, subs, onBack, onDone }: { sub: Subsystem; robot: Robot; subs: Subsystem[]; onBack: () => void; onDone: (robotId: string) => void }) {
  const toast = useToast()
  const [busy, run] = useBusy()
  const [name, setName] = useState(sub.name)
  const others = useMemo(() => subs.filter((s) => s.robot_id === robot.id && s.id !== sub.id).sort((a, b) => a.number - b.number), [subs, robot.id, sub.id])
  // Subsystems that carry its name ("intake woodbot") are probably its own.
  const word = sub.name.trim().toLowerCase()
  const [picked, setPicked] = useState<Set<string>>(() => new Set(others.filter((s) => word.length > 2 && s.name.toLowerCase().includes(word)).map((s) => s.id)))
  const [renumber, setRenumber] = useState(false)

  const flip = (id: string) =>
    setPicked((p) => {
      const n = new Set(p)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })

  const make = () =>
    run(async () => {
      if (!name.trim()) return toast('Give the robot a name')
      const { data, error } = await supabase.rpc('make_robot_from_subsystem', { p_sub: sub.id, p_name: name.trim(), p_move: [...picked], p_renumber: renumber })
      if (error) return toast(error.message)
      toast(`${name.trim()} is a robot now${picked.size ? ` with ${picked.size} ${picked.size === 1 ? 'subsystem' : 'subsystems'}` : ''}`)
      onDone(data as string)
    })

  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault()
        make()
      }}
    >
      <label className="ctl">
        <span className="ctl__name">Robot name</span>
        <input className="field" data-autofocus value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <p className="soft small">
        A new off-season robot. If {sub.name} has no parts or uploads, it was only a name: its Calendar tasks stay under {name.trim() || 'the robot'} and the empty
        subsystem goes. Otherwise it moves in as a subsystem.
      </p>
      {others.length > 0 && (
        <fieldset className="move-pick">
          <legend className="ctl__name">Bring these from {robot.name}</legend>
          {others.map((s) => (
            <label key={s.id} className="check">
              <input type="checkbox" checked={picked.has(s.id)} onChange={() => flip(s.id)} />
              <span>
                <span className="num">{s.number}</span> {s.name}
              </span>
            </label>
          ))}
        </fieldset>
      )}
      <label className="check small">
        <input type="checkbox" checked={renumber} onChange={(e) => setRenumber(e.target.checked)} />
        Number them 1, 2, 3 in the new robot (their part numbers change too)
      </label>
      <button type="submit" className="q-btn q-btn--main q-btn--wide">
        {busy ? 'Making it' : `Make ${name.trim() || 'it'} a robot`}
      </button>
      <p className="soft small">
        <button type="button" className="text-btn" onClick={onBack}>
          Back to moving it
        </button>
      </p>
    </form>
  )
}
