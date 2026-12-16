import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { findMatches, parseQuery, queryIsEmpty, sizeLabel } from '../lib/stock'
import { useStore } from '../lib/store'
import { findThreads, looksLikeThread } from '../lib/threads'
import { findChapters } from '../pages/Handbook'
import { OUR_TOOLS, OUTSIDE_TOOLS } from '../pages/Tools'
import { selectAll, supabase } from '../lib/supabase'
import { partName, type Part } from '../lib/mfg'
import { changesPath } from '../lib/changes'
import { cotsName, searchCots, type CotsItem } from '../lib/cots'

/** A part as Ctrl K needs it: enough to find it by number or name and say where it belongs. */
type FoundPart = Pick<Part, 'id' | 'part_no' | 'name' | 'cls' | 'size' | 'machine' | 'status'> & {
  sub: { number: number; name: string; robot: { name: string; archived: boolean } | null } | null
}

// Opened constantly with Ctrl K, so that never animates. A click on the search box gets a short drop-in.

interface Item {
  key: string
  label: string
  hint?: string
  to: string
  /** Outside links open in a new tab instead of navigating. */
  external?: boolean
  /** Extra words that match, English and Hebrew. */
  keywords?: string
}

const PAGES: Item[] = [
  { key: 'p-home', label: 'Home', to: '/' },
  { key: 'p-stock', label: 'Find stock', to: '/stock' },
  { key: 'p-add', label: 'Add stock', to: '/stock/add' },
  { key: 'p-cut', label: 'Cut list: lengths for a mechanism', to: '/stock/cut' },
  { key: 'p-mech', label: 'Mechanisms: CAD weight and reserved stock', to: '/stock/mechanisms' },
  { key: 'p-photos', label: 'Stock photos: shoot or copy from Drive', to: '/stock/photos', keywords: 'photo picture camera drive needs' },
  { key: 'p-make', label: 'Manufacturing: what to make', to: '/manufacturing', keywords: 'workshop make parts drawings cnc lathe print' },
  { key: 'p-robots', label: 'Robots and subsystems', to: '/manufacturing/robots', keywords: 'step upload bom subsystem mechanism' },
  { key: 'p-cnc', label: 'CNC Dashboard: parts to cut, by plate', to: '/cnc', keywords: 'cnc router dxf cut plate' },
  { key: 'p-plates', label: 'Plates: CNC plate stock', to: '/stock/plates', keywords: 'plate sheet aluminum polycarb cnc' },
  { key: 'p-mills', label: 'End mills', to: '/stock/end-mills', keywords: 'end mill cutter flute cnc' },
  { key: 'p-wish', label: 'Wishlist: parts to buy', to: '/manufacturing/wishlist', keywords: 'buy order missing uri' },
  { key: 'p-catalog', label: 'Catalog: everything the FRC vendors sell', to: '/catalog', keywords: 'cots buy vendor wcp rev andymark ctre thrifty swyft price shop' },
  { key: 'p-proto', label: 'Prototypes', to: '/prototypes', keywords: 'prototype test video parameters אב טיפוס' },
  { key: 'p-record', label: 'Record a prototype test', to: '/prototypes/record', keywords: 'film video test camera' },
  { key: 'p-pit', label: 'Pit: next match, queue and standings at competitions', to: '/pit', keywords: 'competition event match queue nexus tba statbotics epa ranking תחרות פיט' },
  { key: 'p-pit-batt', label: 'Pit: batteries', to: '/pit/batteries', keywords: 'battery charge voltage סוללה' },
  { key: 'p-pit-check', label: 'Pit: robot checklist', to: '/pit/robot', keywords: 'checklist match prep' },
  { key: 'p-pit-tv', label: 'Pit TV: full-screen pit dashboard', to: '/pit/tv', keywords: 'tv screen display' },
  { key: 'p-notes', label: 'Notifications', to: '/notifications', keywords: 'push phone notify bell' },
  { key: 'p-cal', label: 'Calendar: tasks for every team', to: '/calendar', keywords: 'tasks board monday לוח משימות' },
  { key: 'p-gantt', label: 'Gantt: phases and tasks on a timeline', to: '/calendar?view=gantt', keywords: 'timeline schedule plan גאנט' },
  { key: 'p-month', label: 'Calendar: month and events', to: '/calendar?view=calendar', keywords: 'event meeting competition kickoff אירוע פגישה תחרות' },
  { key: 'p-update', label: "Send today's update", to: '/calendar/update', keywords: 'daily summary lead עדכון יומי סיכום' },
  { key: 'p-updates', label: 'Updates: every group, one day', to: '/calendar/summary', keywords: 'daily summary סיכום יומי' },
  { key: 'p-calc', label: 'Motor and gearbox calculator', to: '/calculators' },
  { key: 'p-swerve', label: 'Swerve: compare drive ratios', to: '/calculators?tab=swerve' },
  { key: 'p-curves', label: 'Motor curves', to: '/calculators?tab=curves' },
  { key: 'p-voltage', label: 'Voltage map', to: '/calculators?tab=voltage' },
  { key: 'p-motors', label: 'Motors table', to: '/calculators?tab=motors' },
  { key: 'p-center', label: 'Center distance: belt, chain, gear', to: '/tools/center-distance' },
  { key: 'p-center-have', label: 'Center distance for a belt or chain I have', to: '/tools/center-distance?cd=have' },
  { key: 'p-sheet', label: 'Cheat sheet: tap drills, clearance holes, bearings and flanges, hex', to: '/tools/tap-drills', keywords: 'tap tapping thread flange flanged bearing הברזה הברזות קידוח מיסב' },
  { key: 'p-tools', label: 'Tools: every calculator and outside tool', to: '/tools', keywords: 'calculator כלים מחשבון' },
  { key: 'p-guide', label: 'How to use Steamhub', to: '/guide', keywords: 'guide help how to start new tutorial poster qr מדריך עזרה' },
  { key: 'p-hand', label: 'Mechanical design handbook', to: '/handbook/design', keywords: 'המדריך למתכנן המכני' },
  { key: 'p-sources', label: 'FRC information sources', to: '/handbook/sources', keywords: 'מקורות מידע tba chief delphi' },
]

export function Palette({ open, animated, initial = '', onClose }: { open: boolean; animated: boolean; initial?: string; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const [text, setText] = useState('')
  const [sel, setSel] = useState(0)
  // Arrow keys move the highlight; the list follows it so it never goes off the bottom.
  useEffect(() => {
    list.current?.querySelector<HTMLElement>(`[data-i="${sel}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [sel])
  const { pieces } = useStore()
  const navigate = useNavigate()
  const [parts, setParts] = useState<FoundPart[]>([])
  const [tasks, setTasks] = useState<{ id: string; title: string; status: string; group: { id: string; name: string; season: number } | null }[]>([])
  const [calGroups, setCalGroups] = useState<{ id: string; name: string; season: number }[]>([])
  const [changes, setChanges] = useState<{ id: string; text: string; status: string; group: { id: string; name: string; season: number } | null }[]>([])
  const [protos, setProtos] = useState<{ id: string; name: string; concept: string; season: number; subsystem_number: number | null }[]>([])
  // The vendors' catalog is too big to load: it's searched as you type, from 3 letters.
  const [cots, setCots] = useState<{ q: string; items: CotsItem[] }>({ q: '', items: [] })
  useEffect(() => {
    const q = text.trim()
    if (!open || q.length < 3 || /^\d{1,5}$/.test(q)) return
    const t = setTimeout(() => searchCots(q, { lim: 5 }).then(({ items }) => setCots({ q, items })), 220)
    return () => clearTimeout(t)
  }, [text, open])
  useEffect(() => {
    if (!open) return
    supabase
      .from('prototypes')
      .select('id, name, concept, season, subsystem_number')
      .order('updated_at', { ascending: false })
      .limit(200)
      .then(({ data }) => setProtos(data ?? []))
    // Calendar tasks and groups of the newest season.
    supabase
      .from('tasks')
      .select('id, title, status, group:cal_groups(id, name, season)')
      .order('updated_at', { ascending: false })
      .limit(500)
      .then(({ data }) => setTasks((data as typeof tasks | null) ?? []))
    // Changes from reviews (CHANGES.md): open ones first.
    supabase
      .from('changes')
      .select('id, text, status, group:cal_groups(id, name, season)')
      .order('status', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(500)
      .then(({ data }) => setChanges((data as typeof changes | null) ?? []))
    supabase
      .from('cal_groups')
      .select('id, name, season')
      .order('season', { ascending: false })
      .then(({ data }) => setCalGroups(data ?? []))
    // Parts of the robots being built, so "3004" or "side plate" jumps to the part and its drawing.
    selectAll<FoundPart>(() =>
      supabase
        .from('parts')
        .select('id, part_no, name, cls, size, machine, status, sub:subsystems(number, name, robot:robots(name, archived))')
        .neq('status', 'cancelled')
        .order('part_no')
        .order('id'),
    ).then(({ data }) => setParts((data ?? []).filter((p) => !p.sub?.robot?.archived)))
  }, [open])

  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) {
      d.showModal()
      setText(initial)
      setSel(0)
      input.current?.focus()
    }
    if (!open && d.open) d.close()
  }, [open, initial])

  const items = useMemo<Item[]>(() => {
    const t = text.trim().toLowerCase()
    const hit = (i: Item) => i.label.toLowerCase().includes(t) || !!i.keywords?.toLowerCase().includes(t)
    const pages = PAGES.filter((p) => !t || hit(p))
    if (!t) return pages
    const seen = new Set(pages.map((p) => p.to))
    const tools: Item[] = [...OUR_TOOLS, ...OUTSIDE_TOOLS]
      .map((x) => ({ key: `t-${x.name}`, label: x.name, hint: x.href ? 'Opens in a new tab' : 'Tool', to: x.href ?? x.to!, external: !!x.href, keywords: x.keywords }))
      .filter((x) => hit(x) && !seen.has(x.to))
    // A thread like M5 or 10-32 jumps straight to its tap drill.
    const threads: Item[] = looksLikeThread(text)
      ? findThreads(text)
          .slice(0, 3)
          .map((th) => ({
            key: `th-${th.name}`,
            label: `${th.name}: tap drill ${th.tap.toFixed(2)} mm`,
            hint: `clearance ${th.free.toFixed(2)} mm`,
            to: `/tools/tap-drills?t=${encodeURIComponent(th.name)}`,
          }))
      : []
    const chapters: Item[] = findChapters(text)
      .slice(0, 6)
      .map((c) => ({ key: `h-${c.id}`, label: c.title, hint: c.part, to: `${c.path}#${c.id}` }))
    const q = parseQuery(text)
    const stock: Item[] = []
    if (!queryIsEmpty(q)) {
      if (!q.id) stock.push({ key: 's-all', label: `Find stock: ${text.trim()}`, to: `/stock?q=${encodeURIComponent(text.trim())}` })
      for (const m of findMatches(pieces, q, 0.5).slice(0, 6)) {
        stock.push({
          key: m.piece.id,
          label: `${m.piece.id}  ${sizeLabel(m.piece)}`,
          hint: `${m.piece.length} mm`,
          to: `/stock/${m.piece.id}`,
        })
      }
    }
    const prototypes: Item[] = protos
      .filter((p) => p.name.toLowerCase().includes(t) || p.concept.toLowerCase().includes(t) || (p.subsystem_number != null && String(p.subsystem_number) === t))
      .slice(0, 6)
      .map((p) => ({ key: `pr-${p.id}`, label: p.name, hint: `Prototype${p.subsystem_number != null ? `, subsystem ${p.subsystem_number}` : ''}`, to: `/prototypes/${p.id}` }))
    const season = Math.max(0, ...calGroups.map((g) => g.season))
    const calItems: Item[] = t.length < 2 ? [] : [
      ...calGroups
        .filter((g) => g.season === season && g.name.toLowerCase().includes(t))
        .slice(0, 4)
        .map((g) => ({ key: `cg-${g.id}`, label: g.name, hint: 'Calendar group', to: `/calendar/g/${g.id}` })),
      ...tasks
        .filter((x) => x.group?.season === season && x.title.toLowerCase().includes(t))
        .sort((a, b) => Number(a.status === 'done') - Number(b.status === 'done'))
        .slice(0, 6)
        .map((x) => ({ key: `tk-${x.id}`, label: x.title, hint: `Task${x.group ? `, ${x.group.name}` : ''}${x.status === 'done' ? ', done' : ''}`, to: `/calendar?task=${x.id}` })),
      ...changes
        .filter((x) => x.group?.season === season && x.text.toLowerCase().includes(t))
        .sort((a, b) => Number(a.status === 'done') - Number(b.status === 'done'))
        .slice(0, 5)
        .map((x) => ({ key: `ch-${x.id}`, label: x.text, hint: `Change${x.group ? `, ${x.group.name}` : ''}${x.status === 'done' ? ', done' : ''}`, to: changesPath(x.group!.id) })),
    ]
    // A part number matches from its start (30 finds 3001-3099); names match anywhere, from 3 letters.
    const isNo = /^\d{2,5}$/.test(t)
    const robots = new Set(parts.map((p) => p.sub?.robot?.name))
    const found: Item[] = parts
      .filter((p) => (isNo ? String(p.part_no).startsWith(t) : t.length >= 3 && (partName(p).toLowerCase().includes(t) || p.name.toLowerCase().includes(t))))
      .slice(0, 8)
      .map((p) => ({
        key: `pt-${p.id}`,
        label: `${p.part_no}  ${partName(p)}`,
        hint: [p.sub ? `${p.sub.number} ${p.sub.name}` : '', robots.size > 1 ? p.sub?.robot?.name : '', p.machine].filter(Boolean).join(' · '),
        to: `/manufacturing/p/${p.id}`,
      }))
    const catalog: Item[] =
      cots.q === text.trim() && cots.items.length
        ? [
            ...cots.items.map((c) => ({
              key: `c-${c.key}`,
              label: `${c.sku ? `${c.sku}  ` : ''}${cotsName(c)}`,
              hint: [c.vendor, c.price_usd != null ? `$${c.price_usd}` : ''].filter(Boolean).join(' · '),
              to: `/catalog?q=${encodeURIComponent(text.trim())}&item=${encodeURIComponent(c.key)}`,
            })),
            { key: 'c-all', label: `Search the catalog: ${text.trim()}`, to: `/catalog?q=${encodeURIComponent(text.trim())}` },
          ]
        : []
    // A typed number is far more likely a part than a stock length, so parts go first then.
    if (isNo) return [...found, ...threads, ...stock, ...prototypes, ...calItems, ...pages, ...tools, ...chapters]
    return [...threads, ...stock, ...found, ...calItems, ...prototypes, ...catalog, ...pages, ...tools, ...chapters]
  }, [text, pieces, protos, parts, tasks, calGroups, cots, changes])

  const go = (item?: Item) => {
    if (!item) return
    if (item.external) window.open(item.to, '_blank', 'noopener,noreferrer')
    else navigate(item.to)
    onClose()
  }

  return (
    <dialog
      ref={ref}
      className="palette-dialog"
      data-anim={animated || undefined}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose()
      }}
    >
      <div className="palette">
        <input
          ref={input}
          className="palette__input"
          placeholder="Stock (20x40x1 700), part number (3004), M5, or a page"
          aria-label="Search Steamhub"
          role="combobox"
          aria-expanded="true"
          aria-controls="palette-list"
          aria-autocomplete="list"
          aria-activedescendant={items[sel] ? `palette-${sel}` : undefined}
          enterKeyHint="go"
          value={text}
          onChange={(e) => {
            setText(e.target.value)
            setSel(0)
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault()
              setSel((s) => Math.min(items.length - 1, s + 1))
            } else if (e.key === 'ArrowUp') {
              e.preventDefault()
              setSel((s) => Math.max(0, s - 1))
            } else if (e.key === 'Enter') {
              go(items[sel])
            }
          }}
        />
        <div ref={list} id="palette-list" className="picks picks--stack palette__list" role="listbox" aria-label="Results">
          {items.map((it, i) => (
            <button
              key={it.key}
              id={`palette-${i}`}
              data-i={i}
              tabIndex={-1}
              type="button"
              role="option"
              className="pick"
              aria-selected={i === sel}
              onMouseMove={() => setSel(i)}
              onClick={() => go(it)}
            >
              <span className="num">{it.label}</span>
              {it.hint && <span className="pick__end num">{it.hint}</span>}
            </button>
          ))}
          {items.length === 0 && <p className="palette__empty">Nothing found</p>}
        </div>
      </div>
    </dialog>
  )
}
