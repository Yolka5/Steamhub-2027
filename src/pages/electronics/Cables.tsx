import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Icon } from '../../components/Icon'
import { useBusy, useToast } from '../../components/ui'
import { useAuth, useWho } from '../../lib/auth'
import { copyText } from '../../lib/copy'
import { ltr } from '../../lib/i18n'
import { usePeople } from '../../lib/useMfg'
import { askToBuyOnce } from '../../lib/wish'
import { cutListText, inCm, labelsText, useMade, type Cable, type Facts, type RobotPlan } from '../../lib/wiring'
import { Seg } from './Seg'

const TONE: Record<Cable['kind'], string> = { main: 'red', power: 'red', phase: 'red', can: 'can', can4: 'can', eth: 'eth', usb: 'usb', sig: 'sig' }
/** Things you do to a wire, not things you buy. */
const WORK = /^(stripped|solder)/i

/** What to cut and crimp for this robot, and what it takes. */
export function Cables({ plan }: { plan: RobotPlan }) {
  const facts = plan.facts
  const [view, setView] = useState<'cut' | 'buy'>('cut')
  if (!facts?.rows.length)
    return (
      <div className="el-first">
        <h2>No cables yet</h2>
        <p>Wire the robot first. Then every cable is here with its length, its ends and its fuse.</p>
        <Link className="q-btn q-btn--main" to="/electronics">
          Open the planner
        </Link>
      </div>
    )
  return (
    <>
      <Seg
        label="Cables"
        className="el-phone el-seg--full"
        options={[
          ['cut', 'Cut list'],
          ['buy', 'What it takes'],
        ]}
        value={view}
        onChange={setView}
      />
      <div className={`el-cables el-cables--${view}`}>
        <CutList plan={plan} rows={facts.rows} />
        <Takes facts={facts} />
      </div>
    </>
  )
}

function CutList({ plan, rows }: { plan: RobotPlan; rows: Cable[] }) {
  const { userId } = useAuth()
  const { nameOf } = usePeople()
  const toast = useToast()
  const [made, setMade] = useMade(plan.id, userId)
  const groups = useMemo(() => {
    const g = new Map<string, Cable[]>()
    for (const r of rows) g.set(r.mat, [...(g.get(r.mat) ?? []), r])
    return [...g]
  }, [rows])
  const done = rows.filter((r) => made.has(r.key)).length
  const tick = async (r: Cable, on: boolean) => {
    if (!(await setMade(r.key, on))) toast("Couldn't save that. Check the connection.")
  }
  const copy = async (text: string, said: string) => toast((await copyText(text)) ? said : "Couldn't copy here")
  return (
    <div className="el-cut">
      <div className="el-made">
        <p>
          <b className="num">
            {done} of {rows.length}
          </b>{' '}
          cables made
        </p>
        <div className="el-copy">
          <button type="button" className="q-btn" onClick={() => void copy(cutListText(rows), 'Copied. Paste it into a sheet.')}>
            <Icon name="copy" size={18} />
            Copy the list
          </button>
          <button type="button" className="q-btn" onClick={() => void copy(labelsText(rows), 'Copied. One line for each end of a cable.')}>
            Copy the labels
          </button>
        </div>
        <div className="el-bar" role="img" aria-label={`${done} of ${rows.length} cables made`}>
          <i style={{ width: `${(done / rows.length) * 100}%` }} />
        </div>
      </div>
      {groups.map(([mat, list]) => (
        <section key={mat}>
          <h2 className="el-h2">
            <bdi dir="ltr">{mat}</bdi>
          </h2>
          <ul className="rows">
            {list.map((r) => {
              const m = made.get(r.key)
              return (
                <li key={r.key} className={`row el-cable${m ? ' el-cable--on' : ''}`}>
                  <button type="button" role="checkbox" aria-checked={!!m} aria-label={`Cable ${r.n} is made`} className="el-box" onClick={() => void tick(r, !m)}>
                    <Icon name="check" size={16} />
                  </button>
                  <span className="el-n num" style={{ borderColor: `var(--el-${r.pole === '-' ? 'neg' : TONE[r.kind]})` }}>
                    {r.n}
                  </span>
                  <span className="row__main">
                    <span dir="ltr">
                      {r.from} <Icon name="next" size={14} /> {r.to}
                    </span>
                    <span className="soft small">{m ? `Made by ${m.who === userId ? 'you' : (nameOf(m.who) ?? 'someone')}` : ltr(r.ends.join(', '))}</span>
                  </span>
                  {r.fuse && <b dir="ltr" className={`el-fuse el-fuse--${r.fuse}`}>{r.fuse} A</b>}
                  <b className="el-cm num" dir="ltr">
                    {inCm(r.mm)} <small>cm</small>
                  </b>
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </div>
  )
}

/** Wire, plugs, fuses and ties for the whole robot. */
function Takes({ facts }: { facts: Facts }) {
  const who = useWho()
  const toast = useToast()
  const [, run] = useBusy()
  const [asked, setAsked] = useState<Set<string>>(new Set())
  const wire: [string, string, number][] = facts.wire.map(([n, mm]) => [n, `${(mm / 1000).toFixed(1)} m`, Math.ceil(mm / 1000)])
  const items: [string, string, number][] = facts.items.filter(([n]) => !WORK.test(n)).map(([n, q]) => [n, String(q), q])
  const ask = (item: string, qty: number, metres: boolean) =>
    run(async () => {
      if (!who) return
      const r = await askToBuyOnce({ item: metres ? `${item}, in metres` : item, qty }, who)
      toast(r.error ? `Couldn't add it. ${r.error}` : r.said)
      if (!r.error) setAsked((s) => new Set(s).add(item))
    })
  const row = (metres: boolean) =>
    function Row([name, text, qty]: [string, string, number]) {
      return (
        <li key={name} className="row">
          <span className="row__main" dir="ltr">
            {name}
          </span>
          <b className="num" dir="ltr">
            {text}
          </b>
          {asked.has(name) ? (
            <span className="el-asked" role="img" aria-label="On the Wishlist">
              <Icon name="check" size={18} />
            </span>
          ) : (
            <button type="button" className="q-btn el-ask" aria-label={`Ask to buy ${name}`} title="Ask to buy" onClick={() => void ask(name, qty, metres)}>
              <Icon name="plus" size={18} />
            </button>
          )}
        </li>
      )
    }
  return (
    <aside className="el-takes">
      <h2 className="el-h2">What it takes</h2>
      <p className="soft">Missing something? The plus puts it on the Wishlist.</p>
      <ul className="rows">{wire.map(row(true))}</ul>
      <ul className="rows">{items.map(row(false))}</ul>
    </aside>
  )
}
