import { useEffect, useState, type FormEvent } from 'react'
import { Icon } from '../../components/Icon'
import { Sheet, useBusy, useToast } from '../../components/ui'
import { useAuth } from '../../lib/auth'
import { ago } from '../../lib/mfg'
import { usePeople } from '../../lib/useMfg'
import { changeRobot, type OldPlan, type RobotPlan, type WiringRobot } from '../../lib/wiring'

function NewRobot({ onMade, main = false }: { onMade: (id: string) => void; main?: boolean }) {
  const [name, setName] = useState('')
  const [busy, run] = useBusy()
  const toast = useToast()
  const make = (e: FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return toast('Give the robot a name first')
    void run(async () => {
      const r = await changeRobot(null, { name })
      if (!r.id) return toast(`Couldn't make the robot. ${r.error ?? ''}`)
      setName('')
      onMade(r.id)
    })
  }
  return (
    <form className="el-new" onSubmit={make}>
      <label>
        <span className="soft small">Name of the robot</span>
        <input className="field" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} dir="auto" autoComplete="off" />
      </label>
      <button className={main ? 'q-btn q-btn--main' : 'q-btn'}>{busy ? 'Making it' : 'Add the robot'}</button>
    </form>
  )
}

/** Nobody planned a robot yet. */
function First({ onMade }: { onMade: (id: string) => void }) {
  return (
    <div className="el-first">
      <h2>Start with a robot</h2>
      <p>Load its CAD and the planner finds the motors, the PDH, the radio and the rest, then wires them. The whole team sees the same plan.</p>
      <NewRobot onMade={onMade} main />
    </div>
  )
}

function RobotsSheet({ open, onClose, robots, robot, plan, pick, reload }: { open: boolean; onClose: () => void; robots: WiringRobot[]; robot: WiringRobot; plan: RobotPlan; pick: (id: string) => void; reload: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title="Robots">
      <div className="el-robots">
        <div className="picks picks--stack" role="radiogroup" aria-label="Robots">
          {robots.map((r) => (
            <button
              key={r.id}
              type="button"
              role="radio"
              className="pick"
              aria-checked={r.id === robot.id}
              onClick={() => {
                pick(r.id)
                onClose()
              }}
            >
              {r.name}
              <span className="pick__end soft small">{r.rev ? `Changed ${ago(r.id === robot.id && plan.row ? plan.row.updated_at : r.updated_at)}` : 'Empty'}</span>
            </button>
          ))}
        </div>
        <NewRobot onMade={(id) => (pick(id), reload(), onClose())} />
        <This robot={robot} plan={plan} reload={reload} onClose={onClose} />
      </div>
    </Sheet>
  )
}

/** The robot that's open: its name, its earlier versions, and removing it. */
function This({ robot, plan, reload, onClose }: { robot: WiringRobot; plan: RobotPlan; reload: () => void; onClose: () => void }) {
  const { userId, isAdmin } = useAuth()
  const { nameOf } = usePeople()
  const toast = useToast()
  const [busy, run] = useBusy()
  const [name, setName] = useState(robot.name)
  const [old, setOld] = useState<OldPlan[] | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    void plan.history().then((h) => (h ? setOld(h) : setFailed(true)))
  }, [plan])
  const rename = (e: FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return toast('Give the robot a name first')
    void run(async () => {
      const r = await changeRobot(robot.id, { name })
      if (r.error) return toast(`Couldn't rename it. ${r.error}`)
      reload()
      toast('Renamed')
    })
  }
  const remove = () =>
    run(async () => {
      const r = await changeRobot(robot.id, { off: true })
      if (r.error) return toast(`Couldn't remove it. ${r.error}`)
      reload()
      onClose()
      toast(`${robot.name} is off the list`, {
        undo: async () => {
          await changeRobot(robot.id, { off: false })
          reload()
        },
      })
    })
  const back = (o: OldPlan) =>
    run(async () => {
      const ok = await plan.goBack(o.id)
      toast(ok ? 'The earlier plan is back. The one you had is in the list too.' : "Couldn't open it. Wait until your changes are saved and try again.")
      if (ok) onClose()
    })
  return (
    <section className="el-this">
      <h3>{robot.name}</h3>
      <form className="el-new" onSubmit={rename}>
        <label>
          <span className="soft small">Name</span>
          <input className="field" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} dir="auto" autoComplete="off" />
        </label>
        <button className="q-btn">Rename</button>
      </form>
      <h4>Earlier versions</h4>
      {failed ? (
        <p className="soft">Couldn't load them.</p>
      ) : old?.length ? (
        <ul className="rows">
          {old.map((o) => (
            <li key={o.id} className="row">
              <span className="row__main">
                <span>{ago(o.at)}</span>
                <span className="soft small">{nameOf(o.who) ?? 'Someone'}</span>
              </span>
              <button type="button" className="q-btn row__end" onClick={() => void back(o)}>
                {busy ? 'Opening' : 'Go back to this'}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="soft">{old ? 'None yet. One is kept every half hour of work.' : 'Loading'}</p>
      )}
      {(robot.created_by === userId || isAdmin) && (
        <button type="button" className="q-btn el-remove" onClick={() => void remove()}>
          <Icon name="trash" size={18} />
          Remove this robot
        </button>
      )}
    </section>
  )
}

export const Robots = { First, Sheet: RobotsSheet }
