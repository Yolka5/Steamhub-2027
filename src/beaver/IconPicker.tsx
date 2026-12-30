import { useMemo, useState, type CSSProperties } from 'react'
import { Sheet } from '../components/ui'
import { COLORS, Tile, useBoardInfo, useIcons } from './boards'

/** Shown before anything is searched: what a robotics team names boards after. */
const FIRST = (
  'robot gear gear-six wrench hammer screwdriver toolbox nut pipe-wrench engine cpu circuitry lightning battery-charging plug ' +
  'crane fan steering-wheel tire speedometer crosshair target basketball soccer-ball trophy medal flag-checkered strategy ' +
  'cube cube-focus cylinder ruler compass-tool blueprint pencil-ruler scissors magnet spring flask test-tube math-operations function chart-line chart-bar ' +
  'lightbulb brain sparkle rocket-launch star flag fire puzzle-piece list-checks check-square calendar-dots clock hourglass kanban ' +
  'users-three handshake student chalkboard-teacher megaphone chat-circle video-camera camera image paint-brush palette microphone ' +
  'folder file-text notebook book-open graduation-cap link-simple globe map-trifold airplane truck package shopping-cart money bank ' +
  'code terminal-window git-branch database wifi-high eye camera-rotate cursor-click bug shield-check warning first-aid-kit heart coffee pizza house tree sun moon'
).split(' ')
const STEP = 240

function find(all: Record<string, [string, string]>, q: string) {
  const words = q.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)
  if (!words.length) return []
  const score = (name: string, tags: string) => {
    let sum = 0
    for (const w of words) {
      const parts = name.split('-')
      const s = name === w ? 5 : parts.includes(w) ? 4 : parts.some((p) => p.startsWith(w)) ? 3 : tags.split(' ').includes(w) ? 2 : w.length > 2 && tags.includes(w) ? 1 : 0
      if (!s) return 0
      sum += s
    }
    return sum
  }
  return Object.entries(all)
    .map(([name, [, tags]]) => [name, score(name, tags)] as const)
    .filter(([, s]) => s)
    .sort((a, b) => b[1] - a[1] || a[0].length - b[0].length)
    .map(([name]) => name)
}

/** A board's icon and color. Every press is saved at once. */
export function IconPicker({ id, onClose }: { id: string; onClose: () => void }) {
  return (
    <Sheet open onClose={onClose} title="Icon and color">
      <LookBody id={id} />
    </Sheet>
  )
}

export function LookBody({ id }: { id: string }) {
  const { info, set } = useBoardInfo(id)
  const all = useIcons()
  const [q, setQ] = useState('')
  const [more, setMore] = useState(STEP)
  // The name it had when this opened: suggestions shouldn't move while picking
  const [title] = useState(String(info.title ?? ''))

  const list = useMemo(() => {
    if (!all) return []
    if (q.trim()) return find(all, q)
    const fit = [...new Set(title.split(/\s+/).filter((w) => w.length > 2).flatMap((w) => find(all, w).slice(0, 6)))].slice(0, 12)
    const first = FIRST.filter((n) => n in all)
    return [...new Set([...fit, ...first, ...Object.keys(all)])]
  }, [all, q, title])

  return (
    <div className="form bb-look">
      <div className="bb-opt-name">
        <Tile info={info} />
        <input className="field" type="search" placeholder={all ? `Search ${Object.keys(all).length.toLocaleString('en')} icons` : 'Search icons'} aria-label="Search icons" value={q} autoComplete="off"
          onChange={(e) => {
            setQ(e.target.value)
            setMore(STEP)
          }} />
      </div>
      <div className="bb-colors" role="radiogroup" aria-label="Color">
        {COLORS.map(([c, name]) => (
          <button key={c} type="button" role="radio" aria-checked={info.color === c} aria-label={name} title={name} style={{ '--c': `var(--bt-${c})` } as CSSProperties} onClick={() => set({ color: c })} />
        ))}
      </div>
      <div className="bb-icons" role="radiogroup" aria-label="Icon"
        onScroll={(e) => {
          const el = e.currentTarget
          if (more < list.length && el.scrollHeight - el.scrollTop - el.clientHeight < 600) setMore(more + STEP)
        }}>
        {all && list.slice(0, more).map((n) => (
          <button key={n} type="button" role="radio" aria-checked={info.icon === n} aria-label={n.replace(/-/g, ' ')} title={n.replace(/-/g, ' ')} onClick={() => set({ icon: n })}>
            <svg viewBox="0 0 256 256" aria-hidden="true">
              <path d={all[n][0]} />
            </svg>
          </button>
        ))}
        {all && !list.length && <p className="soft">No icon called “{q}”. Try one simple word, like wheel or battery.</p>}
      </div>
    </div>
  )
}
