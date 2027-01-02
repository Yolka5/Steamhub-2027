import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Icon } from '../../components/Icon'
import { Indicator } from '../../components/Indicator'
import { LoadError } from '../../components/ui'
import { usePlan, useWiringRobots, type RobotPlan } from '../../lib/wiring'
import { Cables } from './Cables'
import { Fix } from './Fix'
import { Learn } from './Learn'
import { Robots } from './Robots'
import { Seg } from './Seg'
import { Wiring } from './Wiring'

// Electronics (ELECTRONICS.md): the robot's wiring. Plan it in 3D, make the cables, find what broke, learn how.

const VIEWS = ['wiring', 'cables', 'fix', 'learn'] as const
type View = (typeof VIEWS)[number]

export default function Electronics() {
  const { view: seg = '' } = useParams()
  const view: View = VIEWS.find((v) => v === seg) ?? 'wiring'
  const { robots, robot, failed, load, pick } = useWiringRobots()
  const plan = usePlan(robot?.id ?? null)
  const [flat, setFlat] = useState(false)
  const [sheet, setSheet] = useState(false)
  const tabs: [View, string][] = [
    ['wiring', 'Wiring'],
    ['cables', 'Cables'],
    ['fix', 'Fix'],
    ['learn', 'Learn'],
  ]
  // The planner takes the whole window, so the page under it doesn't scroll
  useEffect(() => void window.scrollTo({ top: 0 }), [view])

  const needs = view === 'wiring' || view === 'cables'
  return (
    <div className={`page page--wide el el--${view}`}>
      <div className="page__head el-head">
        <h1 className="page__title">Electronics</h1>
        <nav className="picks picks--seg el-tabs" aria-label="Electronics">
          <Indicator />
          {tabs.map(([k, n]) => (
            <Link key={k} to={k === 'wiring' ? '/electronics' : `/electronics/${k}`} className="pick" aria-current={view === k ? 'page' : undefined}>
              {n}
            </Link>
          ))}
        </nav>
        {view !== 'learn' && robot && (
          <div className="page__actions el-actions">
            {view === 'wiring' && (
              <Seg
                label="View"
                options={[
                  ['3d', '3D'],
                  ['2d', '2D'],
                ]}
                value={flat ? '2d' : '3d'}
                onChange={(v) => setFlat(v === '2d')}
              />
            )}
            <button type="button" className="q-btn el-robot" onClick={() => setSheet(true)}>
              <span className="el-robot__name">{robot.name}</span>
              <Icon name="down" size={18} />
            </button>
          </div>
        )}
      </div>
      {failed && !robots && view !== 'learn' ? (
        <LoadError onRetry={load} />
      ) : needs && robots && !robot ? (
        <Robots.First onMade={(id) => (pick(id), load())} />
      ) : (
        <div className="el-body" key={view}>
          {view === 'wiring' && plan && <Opened plan={plan}>{() => <Wiring plan={plan} flat={flat} />}</Opened>}
          {view === 'cables' && plan && <Opened plan={plan}>{() => <Cables plan={plan} />}</Opened>}
          {view === 'fix' && <Fix facts={plan?.facts ?? null} />}
          {view === 'learn' && <Learn />}
        </div>
      )}
      {robots && robot && plan && <Robots.Sheet open={sheet} onClose={() => setSheet(false)} robots={robots} robot={robot} plan={plan} pick={pick} reload={load} />}
    </div>
  )
}

/** Waits for the robot's plan, and says so when it can't be had. */
function Opened({ plan, children }: { plan: RobotPlan; children: () => React.ReactNode }) {
  if (plan.error) return <LoadError onRetry={() => void plan.load()} />
  if (!plan.row) return <p className="soft">Loading the plan</p>
  return children()
}
