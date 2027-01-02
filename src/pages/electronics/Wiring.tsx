import { useState } from 'react'
import { usePeople } from '../../lib/useMfg'
import { currentLang } from '../../lib/i18n'
import { ago } from '../../lib/mfg'
import type { RobotPlan } from '../../lib/wiring'
import { PlannerFrame } from './Frame'

export function Wiring({ plan, flat }: { plan: RobotPlan; flat: boolean }) {
  const { nameOf } = usePeople()
  const [turn, setTurn] = useState(plan.turn)
  const who = (id: string | null) => nameOf(id) ?? 'Someone'
  if (turn !== plan.turn) setTurn(plan.turn)
  return (
    <>
      {plan.clash ? (
        <div className="el-note" role="alert">
          <p>
            <b>
              {who(plan.clash.by)} changed this plan {ago(plan.clash.at)}.
            </b>{' '}
            Yours isn't saved yet. If you save yours, theirs stays in the earlier versions.
          </p>
          <button type="button" className="q-btn" onClick={() => void plan.takeTheirs()}>
            Open theirs
          </button>
          <button type="button" className="q-btn q-btn--main" onClick={() => plan.keepMine()}>
            Save mine
          </button>
        </div>
      ) : plan.newer ? (
        <div className="el-note" role="status">
          <p>
            <b>
              {who(plan.newer.by)} changed this plan {ago(plan.newer.at)}.
            </b>{' '}
            You're looking at the one before it.
          </p>
          <button type="button" className="q-btn q-btn--main" onClick={() => void plan.takeTheirs()}>
            Open the new one
          </button>
        </div>
      ) : plan.cadTooBig ? (
        <div className="el-note" role="status">
          <p>This robot's CAD is too big to keep for the team, so the others see the plan without the robot around it. Export it without screws and small parts, and load it again.</p>
        </div>
      ) : plan.state === 'waiting' ? (
        <div className="el-note" role="status">
          <p>Not saved for the team yet. It's kept on this device, and sent when the connection is back.</p>
        </div>
      ) : null}
      <PlannerFrame key={`${plan.id}.${turn}.${currentLang() === 'he'}`} plan={plan} flat={flat} />
    </>
  )
}
