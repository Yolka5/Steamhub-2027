import { Suspense, lazy, useCallback, useEffect, useState, type MouseEvent } from 'react'
import { PitAlarm } from './components/PitAlarm'
import { SolidSheet } from './components/Solid'
import { SEARCH_KEY } from './lib/pick'
import { PaletteContext } from './lib/palette'
import { supabase } from './lib/supabase'
import { flushSync } from 'react-dom'
import { Link, Navigate, NavLink, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom'
import { Gone } from './components/Gone'
import { Icon, type IconName } from './components/Icon'
import { AccountMenu } from './components/AccountMenu'
import { Crash } from './components/Crash'
import { BackButton } from './components/BackButton'
import { Indicator } from './components/Indicator'
import { LanguageSwitch } from './components/LanguageSwitch'
import { MoreSheet, MoreTab } from './components/MoreMenu'
import { Palette } from './components/Palette'
import { ToastProvider } from './components/ui'
import { useAuth } from './lib/auth'
import { switchTheme } from './lib/motion'
import Home from './pages/Home'
import CncHome from './pages/CncHome'
import Nest from './pages/Nest'
import Stock from './pages/Stock'
import PiecePage from './pages/Piece'
import AddStock from './pages/AddStock'
import NeedsPhoto from './pages/NeedsPhoto'
import CutList from './pages/CutList'
import Mechanisms from './pages/Mechanisms'
import Calculator from './pages/Calculator'
import Tools from './pages/Tools'
import ShopTool from './pages/ShopTool'
import Workshop from './pages/mfg/Workshop'
import Robots from './pages/mfg/Robots'
import RobotPage from './pages/mfg/Robot'
import SubsystemPage from './pages/mfg/SubsystemPage'
import ChangesLink from './pages/cal/ChangesLink'
import PartPage from './pages/mfg/PartPage'
import Wishlist from './pages/mfg/Wishlist'
import Catalog from './pages/mfg/Catalog'
import Screws from './pages/mfg/Screws'
import Board, { MfgStart } from './pages/mfg/Board'
import PersonList from './pages/mfg/PersonList'
import LabelPage from './pages/mfg/Label'
import DrawingsPage from './pages/mfg/Drawings'
import Prototypes from './pages/proto/Prototypes'
import PrototypePage from './pages/proto/PrototypePage'
import TestForm from './pages/proto/TestForm'
import Compare from './pages/proto/Compare'
import TestCompare from './pages/proto/TestCompare'
import Record from './pages/proto/Record'
import Summary from './pages/proto/Summary'
import Library from './pages/proto/Library'
import Plates from './pages/Plates'
import EndMills from './pages/EndMills'
import Notifications from './pages/Notifications'
import People from './pages/People'
import GuidePage from './pages/Guide'
import GuidePoster from './pages/GuidePoster'
import CalendarPage from './pages/cal/Calendar'
import GroupPage from './pages/cal/GroupPage'
import UpdatePage from './pages/cal/UpdatePage'
import CalSummary from './pages/cal/Summary'
import CalImport from './pages/cal/Import'
import CalSections from './pages/cal/Sections'
import ImportMeeting from './pages/cal/ImportMeeting'
import SteamLab from './pages/SteamLab'
import OAuthConsent from './pages/OAuthConsent'
import Pit from './pages/pit/Pit'
import PitTv from './pages/pit/PitTv'
import { useSteamlabAccess } from './lib/steamlab'
import { refreshPush } from './lib/push'
import { NoAccess, SignIn } from './components/SignIn'
import { useNotifications } from './lib/notifications'
import { useTall } from './lib/usePhone'

interface NavItem {
  to: string
  label: string
  icon: IconName
  end?: boolean
  /** Other pages that belong to this item, so it stays selected there. */
  also?: string[]
}

const HOME: NavItem = { to: '/', label: 'Home', icon: 'home', end: true }
const STOCK: NavItem = { to: '/stock', label: 'Stock', icon: 'stock' }
const MFG: NavItem = { to: '/manufacturing', label: 'Manufacturing', icon: 'gear' }
/** The CNC room's Home, for everyone else. The CNC PC has it as Home, so it doesn't get this too. */
const CNC: NavItem = { to: '/cnc', label: 'CNC Dashboard', icon: 'cut' }
/** Everything the FRC vendors sell (CATALOG.md); its own section since 2026-12-06. */
const CATALOG: NavItem = { to: '/catalog', label: 'Catalog', icon: 'cart' }
const PROTO: NavItem = { to: '/prototypes', label: 'Prototypes', icon: 'flask' }
const CAL: NavItem = { to: '/calendar', label: 'Calendar', icon: 'calendar' }
const TOOLS: NavItem = { to: '/tools', label: 'Tools', icon: 'wrench', also: ['/calculators'] }
// Their styles stay out of the app's own, which are swapped for mirrored ones in Hebrew: the Handbook is in English.
// Both are fetched right after the app starts, so opening the Handbook never waits.
const handbook = { home: () => import('./handbook/Home'), article: () => import('./handbook/Article') }
const HandbookHome = lazy(handbook.home)
const HandbookArticle = lazy(handbook.article)
setTimeout(() => Promise.all([handbook.home(), handbook.article()]).catch(() => {}), 1500)
/**
 * BeaverBoard (BEAVERBOARD.md), live since 2026-12-30. Its code and styles load when it's opened.
 * BEAVER_ON = false hides it everywhere again: the menu, Ctrl K and its pages.
 */
const BeaverPage = lazy(() => import('./beaver/Beaver'))
const Electronics = lazy(() => import('./pages/electronics/Electronics'))
const BEAVER: NavItem = { to: '/beaverboard', label: 'BeaverBoard', icon: 'board' }
const BEAVER_ON: boolean = true
const HANDBOOK: NavItem = { to: '/handbook', label: 'Handbook', icon: 'book' }
/** The robot's wiring: the planner, the cut list, finding faults and lessons (ELECTRONICS.md). */
const ELEC: NavItem = { to: '/electronics', label: 'Electronics', icon: 'bolt' }
/** The team's dashboard at competitions (PIT.md). */
const PIT: NavItem = { to: '/pit', label: 'Pit', icon: 'stopwatch' }
/** Mentors, leads and admins only (STEAMLAB.md). */
const STEAMLAB: NavItem = { to: '/steamlab', label: 'SteamLab', icon: 'chart' }

const NAV: NavItem[] = [HOME, STOCK, MFG, CNC, ELEC, CATALOG, PROTO, ...(BEAVER_ON ? [BEAVER] : []), CAL, PIT, TOOLS, HANDBOOK]
/** Manufacturing opens where you'd want it: the board, your list or the workshop list (MfgStart). */
const linkTo = (n: NavItem) => (n === MFG ? '/manufacturing/start' : n.to)
/**
 * Phones: the workshop needs Make in reach and leads use the Calendar daily, so those two sit on the
 * right. Add sits in the middle. Everything else is behind More, the last tab.
 */
const TABS_LEFT: NavItem[] = [HOME, STOCK]
const TABS_RIGHT: { item: NavItem; label: string }[] = [
  { item: MFG, label: 'Make' },
  { item: CAL, label: 'Calendar' },
]
const PEOPLE: NavItem = { to: '/people', label: 'People', icon: 'people' }
/** Behind More on phones. SteamLab and People join for those who can open them. */
const MORE: NavItem[] = [PIT, CNC, ELEC, CATALOG, PROTO, ...(BEAVER_ON ? [BEAVER] : []), TOOLS, HANDBOOK]
/**
 * The portrait TV in the CAD room: every section in the bottom bar, Calculator on its own because
 * it's one of the three pages used there most. Add moves up to the top bar.
 */
const CALC: NavItem = { to: '/calculators', label: 'Calculator', icon: 'calc' }
const TV_TABS: { item: NavItem; label: string }[] = [
  { item: HOME, label: 'Home' },
  { item: STOCK, label: 'Stock' },
  { item: MFG, label: 'Make' },
  { item: CNC, label: 'CNC' },
  { item: PROTO, label: 'Prototypes' },
  { item: CAL, label: 'Calendar' },
  { item: CALC, label: 'Calculator' },
  { item: { ...TOOLS, label: 'Tools', also: [] }, label: 'Tools' },
  { item: HANDBOOK, label: 'Handbook' },
]

/** Five minutes without a touch on the TV: back to Home, the status board. */
const TV_IDLE_MS = 5 * 60 * 1000

/**
 * The TV is always on and shown to visitors, so it finds its way back to Home after five quiet
 * minutes, and Home reloads every five quiet minutes so its numbers never go stale. Not while
 * someone is mid-typing in a field. Returns a number that changes on each reload, for Home's key.
 */
function useTvIdle(tall: boolean) {
  const navigate = useNavigate()
  const [reload, setReload] = useState(0)
  useEffect(() => {
    if (!tall) return
    let last = Date.now()
    const touched = () => (last = Date.now())
    const events = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const
    events.forEach((e) => window.addEventListener(e, touched, { passive: true }))
    const t = window.setInterval(() => {
      if (Date.now() - last < TV_IDLE_MS) return
      if (document.activeElement?.matches('input, textarea, select, [contenteditable="true"]')) return
      last = Date.now()
      // Another page, another month or an open sheet: back to Home as it starts.
      if (window.location.pathname !== '/' || window.location.search) navigate('/')
      else {
        window.scrollTo({ top: 0 })
        setReload((n) => n + 1)
      }
    }, 30000)
    return () => {
      events.forEach((e) => window.removeEventListener(e, touched))
      window.clearInterval(t)
    }
  }, [tall, navigate])
  return reload
}

/** The TV's clock: big time and the date, for a screen that's always on. */
function Clock() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 10000)
    return () => window.clearInterval(t)
  }, [])
  return (
    <div className="clock" aria-hidden="true">
      <b className="num">{now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</b>
      <span>{now.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}</span>
    </div>
  )
}

function Bell({ compact = false }: { compact?: boolean }) {
  const { unread } = useNotifications()
  const label = unread ? `Notifications, ${unread} new` : 'Notifications'
  return (
    <Link to="/notifications" className={compact ? 'icon-btn bell' : 'pick bell'} aria-label={compact ? label : undefined}>
      <span className="bell__icon">
        <Icon name="bell" />
        {unread > 0 && <span className="bell__count num">{unread > 9 ? '9+' : unread}</span>}
      </span>
      {!compact && <span className="rail__label">Notifications</span>}
    </Link>
  )
}

/** Stock stays unselected on Add, which has its own tab on phones. */
function isActive(n: NavItem, path: string, phone = false) {
  if (phone && path === '/stock/add') return false
  if (n.end) return path === n.to
  return [n.to, ...(n.also ?? [])].some((p) => path === p || path.startsWith(`${p}/`))
}

/** On a desktop the sidebar folds down to its icons, for pages that want the room. Remembered. */
const RAIL_KEY = 'steamhub.rail'
function useRailSmall() {
  const [small, setSmall] = useState(() => {
    try {
      return localStorage.getItem(RAIL_KEY) === 'small'
    } catch {
      return false
    }
  })
  const toggle = () =>
    setSmall((s) => {
      try {
        localStorage.setItem(RAIL_KEY, s ? 'big' : 'small')
      } catch {
        /* private mode */
      }
      return !s
    })
  return [small, toggle] as const
}

function useTheme() {
  const [theme, setTheme] = useState(() => document.documentElement.dataset.theme ?? 'light')

  const toggle = (e: MouseEvent) => {
    const next = theme === 'dark' ? 'light' : 'dark'
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
    // The DOM has to change inside the transition callback, so the theme is applied right there.
    switchTheme(
      () => {
        document.documentElement.dataset.theme = next
        flushSync(() => setTheme(next))
      },
      r.left + r.width / 2,
      r.top + r.height / 2,
    )
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', next === 'dark' ? '#0c0c0c' : '#fbfbf9')
    try {
      localStorage.setItem('theme', next)
    } catch {
      /* private mode */
    }
  }
  return [theme, toggle] as const
}

export default function App() {
  const [theme, toggleTheme] = useTheme()
  const [railSmall, toggleRail] = useRailSmall()
  const [paletteOpen, setPaletteOpen] = useState(false)
  // Opened by a click it drops in; opened by Ctrl K it appears instantly, since that happens constantly.
  const [paletteAnim, setPaletteAnim] = useState(false)
  const [paletteText, setPaletteText] = useState('')
  const openPalette = useCallback((text = '') => {
    setPaletteText(text)
    setPaletteAnim(true)
    setPaletteOpen(true)
  }, [])
  const { session, ready, banned, userId, name, room, seesAll } = useAuth()
  const [moreOpen, setMoreOpen] = useState(false)
  const closeMore = useCallback(() => setMoreOpen(false), [])
  // The CNC room's PC: Home is the CNC Home, so it says so.
  const navLabel = (n: NavItem) => (n === HOME && room === 'cnc' ? 'CNC' : n.label)
  const steamlab = useSteamlabAccess(userId)
  const tall = useTall()
  const homeReload = useTvIdle(tall)
  const notCncRoom = (n: NavItem) => n !== CNC || room !== 'cnc'
  const nav = (steamlab ? [...NAV, STEAMLAB] : NAV).filter(notCncRoom)
  const tvTabs = (steamlab ? [...TV_TABS, { item: STEAMLAB, label: 'SteamLab' }] : TV_TABS).filter((t) => notCncRoom(t.item))
  const location = useLocation()
  // A board gets the whole window: the sidebar folds to its icons, and on phones the bars go.
  const onBoard = BEAVER_ON && location.pathname.startsWith(`${BEAVER.to}/`)
  const small = railSmall || onBoard

  // How often each section is opened, so two weeks after kickoff the unused ones can go.
  // One counter per section per day, no names (count_view in the database).
  const section = location.pathname.split('/')[1] || 'home'
  useEffect(() => {
    if (!session) return
    supabase.rpc('count_view', { section }).then(
      () => {},
      () => {},
    )
  }, [section, session])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setPaletteAnim(false)
        setPaletteText('')
        setPaletteOpen((o) => !o)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  useEffect(() => {
    setPaletteOpen(false)
    setMoreOpen(false)
  }, [location.pathname, location.search])
  const more = [...MORE.filter(notCncRoom), ...(steamlab ? [STEAMLAB] : []), ...(seesAll ? [PEOPLE] : [])].map((n) => ({
    to: linkTo(n),
    label: n.label,
    icon: n.icon,
    active: isActive(n, location.pathname, true),
  }))

  // A phone with notifications on keeps them pointed at whoever is signed in.
  useEffect(() => {
    if (userId) refreshPush(userId)
  }, [userId])

  // Steamhub is for the team: nothing shows until you're signed in. While that's being checked,
  // the startup frame from index.html stays, so the screen never goes blank.
  // The wall poster is paper: no menus, signed in or not.
  if (location.pathname === '/guide/print') return <GuidePoster />

  if (!ready)
    return (
      <div className="boot" aria-hidden="true">
        <span className="boot__logo" />
      </div>
    )
  // The QR code on the workshop wall opens the guide on phones that aren't signed in yet.
  if (!session && location.pathname === '/guide') return <PublicGuide />
  if (!session) return <SignIn />
  if (banned) return <NoAccess />
  // Connecting Claude to Steamhub: the approval screen, on its own (CLAUDE_IN_STEAMHUB.md).
  if (location.pathname === '/oauth/consent') return <OAuthConsent />
  // The pit TV is the whole screen: no menus.
  if (location.pathname === '/pit/tv')
    return (
      <ToastProvider>
        <PitTv />
      </ToastProvider>
    )

  return (
    <PaletteContext.Provider value={openPalette}>
    <ToastProvider>
      <div className={`app${small ? ' app--rail-small' : ''}${onBoard ? ' app--board' : ''}`}>
        <aside className="rail" aria-label="Main">
          <NavLink to="/" className="brand">
            <span className="logo" style={{ width: 36, height: 36 }} aria-hidden="true" />
            <span className="brand__name">Steamhub</span>
          </NavLink>
          <button type="button" className="rail__search" onClick={() => openPalette()} aria-label={small ? 'Search' : undefined}>
            <Icon name="search" size={18} />
            <span className="rail__label">Search</span>
            <kbd>{SEARCH_KEY}</kbd>
          </button>
          <nav className="picks picks--stack">
            <Indicator selector='[aria-current="page"]' />
            {nav.map((n) => (
              <Link key={n.to} to={linkTo(n)} className="pick" aria-current={isActive(n, location.pathname) ? 'page' : undefined} title={small ? navLabel(n) : undefined}>
                <Icon name={n.icon} />
                <span className="rail__label">{navLabel(n)}</span>
              </Link>
            ))}
          </nav>
          <div className="rail__foot picks picks--stack">
            <Bell />
            <button type="button" className="pick" onClick={toggleTheme}>
              <span className="swap" key={theme}>
                <Icon name={theme === 'dark' ? 'sun' : 'moon'} />
              </span>
              <span className="rail__label">{theme === 'dark' ? 'Light mode' : 'Dark mode'}</span>
            </button>
            <LanguageSwitch look="rail" />
            {!onBoard && (
              <button type="button" className="pick" onClick={toggleRail} aria-expanded={!railSmall} title={railSmall ? 'Open the sidebar' : undefined}>
                <Icon name="sidebar" />
                <span className="rail__label">Collapse sidebar</span>
              </button>
            )}
            <AccountMenu placement="up" />
          </div>
        </aside>

        <header className="topbar">
          <NavLink to="/" className="brand">
            <span className="logo" aria-hidden="true" />
            <span className="brand__name">Steamhub</span>
          </NavLink>
          <div className="topbar__end">
            {tall && <Clock />}
            <button type="button" className="icon-btn" aria-label="Search" onClick={() => openPalette()}>
              <Icon name="search" />
            </button>
            {tall && (
              <Link to="/stock/add" className="icon-btn icon-btn--add" aria-label="Add stock">
                <Icon name="plus" />
              </Link>
            )}
            <Bell compact />
            <button type="button" className="icon-btn" aria-label="Toggle dark mode" onClick={toggleTheme}>
              <span className="swap" key={theme}>
                <Icon name={theme === 'dark' ? 'sun' : 'moon'} />
              </span>
            </button>
            <LanguageSwitch look="bar" />
            <AccountMenu placement="down" compact />
          </div>
        </header>

        <main className="main">
          {!onBoard && <BackButton />}
          <Crash at={location.pathname}>
          <Routes>
            <Route path="/" element={<Home key={homeReload} />} />
            <Route path="/cnc" element={<CncHome title="CNC Dashboard" />} />
            <Route path="/cnc/nest" element={<Nest />} />
            <Route path="/stock" element={<Stock />} />
            <Route path="/stock/add" element={<AddStock />} />
            <Route path="/stock/photos" element={<NeedsPhoto />} />
            <Route path="/stock/cut" element={<CutList />} />
            <Route path="/stock/mechanisms" element={<Mechanisms />} />
            <Route path="/stock/:id" element={<PiecePage />} />
            <Route path="/tools" element={<Tools />} />
            <Route path="/tools/tap-drills" element={<ShopTool key="sheet" which="sheet" />} />
            <Route path="/tools/center-distance" element={<ShopTool key="center" which="center" />} />
            <Route path="/calculators" element={<Calculator />} />
            <Route path="/handbook" element={<Suspense fallback={null}><HandbookHome /></Suspense>} />
            <Route path="/handbook/:slug" element={<Suspense fallback={null}><HandbookArticle /></Suspense>} />
            <Route path="/manufacturing" element={<Workshop />} />
            <Route path="/manufacturing/start" element={<MfgStart />} />
            <Route path="/manufacturing/board" element={<Board />} />
            <Route path="/manufacturing/board/:id" element={<PersonList />} />
            <Route path="/manufacturing/mine" element={<PersonList mine />} />
            <Route path="/manufacturing/robots" element={<Robots />} />
            <Route path="/manufacturing/r/:id" element={<RobotPage />} />
            <Route path="/manufacturing/s/:id" element={<SubsystemPage />} />
            <Route path="/manufacturing/p/:id" element={<PartPage />} />
            <Route path="/manufacturing/s/:id/screws" element={<Screws />} />
            {/* Old links: Bolts was renamed, and the assembly guide is gone. */}
            <Route path="/manufacturing/s/:id/bolts" element={<OldSubLink />} />
            <Route path="/manufacturing/s/:id/guide" element={<OldSubLink />} />
            <Route path="/manufacturing/wishlist" element={<Wishlist />} />
            <Route path="/catalog" element={<Catalog />} />
            <Route path="/manufacturing/catalog" element={<OldCatalogLink />} />
            <Route path="/manufacturing/label" element={<LabelPage />} />
            <Route path="/manufacturing/drawings" element={<DrawingsPage />} />
            <Route path="/prototypes" element={<Prototypes />} />
            <Route path="/prototypes/record" element={<Record />} />
            <Route path="/prototypes/compare" element={<Compare />} />
            <Route path="/prototypes/summary" element={<Summary />} />
            <Route path="/prototypes/library" element={<Library />} />
            <Route path="/prototypes/:id" element={<PrototypePage />} />
            <Route path="/prototypes/:id/compare" element={<TestCompare />} />
            <Route path="/prototypes/:id/test" element={<TestForm key="new" />} />
            <Route path="/prototypes/:id/test/:testId" element={<TestForm />} />
            <Route path="/stock/plates" element={<Plates />} />
            <Route path="/stock/end-mills" element={<EndMills />} />
            <Route path="/notifications" element={<Notifications />} />
            <Route path="/people" element={<People />} />
            <Route path="/guide" element={<GuidePage />} />
            <Route path="/calendar" element={<CalendarPage />} />
            <Route path="/calendar/g/:id" element={<GroupPage />} />
            <Route path="/calendar/update" element={<UpdatePage />} />
            <Route path="/calendar/summary" element={<CalSummary />} />
            <Route path="/calendar/import" element={<CalImport />} />
            <Route path="/calendar/sections" element={<CalSections />} />
            <Route path="/calendar/changes/import" element={<ImportMeeting />} />
            <Route path="/changes/:id" element={<ChangesLink />} />
            <Route path="/cad" element={<Navigate replace to="/?changes=1" />} />
            <Route path="/steamlab" element={<SteamLab />} />
            {BEAVER_ON && <Route path="/beaverboard/:id?" element={<Suspense fallback={null}><BeaverPage name={name ?? 'Me'} /></Suspense>} />}
            <Route path="/pit" element={<Pit />} />
            <Route path="/electronics/:view?" element={<Suspense fallback={null}><Electronics /></Suspense>} />
            <Route path="/pit/:view" element={<Pit />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
          </Crash>
        </main>

        {tall ? (
          <nav className="tabbar tabbar--tv" aria-label="Main" style={{ gridTemplateColumns: `repeat(${tvTabs.length}, minmax(0, 1fr))` }}>
            <Indicator selector='.tab[aria-current="page"]' />
            {tvTabs.map(({ item: n, label }) => (
              <Link key={n.to} to={linkTo(n)} className="tab" aria-current={isActive(n, location.pathname) ? 'page' : undefined}>
                <Icon name={n.icon} size={26} />
                {n === HOME ? navLabel(n) : label}
              </Link>
            ))}
          </nav>
        ) : (
        <nav className="tabbar" aria-label="Main">
          <Indicator selector='.tab:not(.tab--add)[aria-current="page"]' />
          {TABS_LEFT.map((n) => (
            <Link key={n.to} to={n.to} className="tab" aria-current={isActive(n, location.pathname, true) ? 'page' : undefined}>
              <Icon name={n.icon} size={22} />
              {navLabel(n)}
            </Link>
          ))}
          <NavLink to="/stock/add" className="tab tab--add">
            <span className="tab__plus">
              <Icon name="plus" size={22} />
            </span>
            Add
          </NavLink>
          {TABS_RIGHT.map(({ item: n, label }) => (
            <Link key={n.to} to={linkTo(n)} className="tab" aria-current={isActive(n, location.pathname, true) ? 'page' : undefined}>
              <Icon name={n.icon} size={22} />
              {label}
            </Link>
          ))}
          <MoreTab open={moreOpen} active={more.some((m) => m.active)} onToggle={() => setMoreOpen((o) => !o)} />
        </nav>
        )}
        {!tall && <MoreSheet open={moreOpen} items={more} onClose={closeMore} />}
      </div>
      <SolidSheet />
      <PitAlarm />
      <Palette open={paletteOpen} animated={paletteAnim} initial={paletteText} steamlab={!!steamlab} beaver={BEAVER_ON} onClose={() => setPaletteOpen(false)} />
    </ToastProvider>
    </PaletteContext.Provider>
  )
}

/** The guide for someone not signed in yet: the same page under a plain bar, with Sign in. */
function PublicGuide() {
  return (
    <div className="guide-public">
      <header className="guide-public__bar">
        <Link to="/" className="brand">
          <span className="logo" style={{ width: 32, height: 32 }} aria-hidden="true" />
          <span className="brand__name">Steamhub</span>
        </Link>
        <LanguageSwitch look="bar" />
      </header>
      <main className="main">
        <GuidePage signedIn={false} />
      </main>
    </div>
  )
}

/** Bolts became Screws and the assembly guide is gone: their old links land on Screws. */
function OldSubLink() {
  const { id } = useParams()
  return <Navigate to={`/manufacturing/s/${id}/screws`} replace />
}

/** The catalog moved out of Manufacturing: old links keep their search and item. */
function OldCatalogLink() {
  const { search } = useLocation()
  return <Navigate to={`/catalog${search}`} replace />
}

/** A mistyped or old link: say so, and offer the way back, instead of a blank page. */
function NotFound() {
  return (
    <Gone to="/" label="Home">
      There's no page at this link. It may have moved.
    </Gone>
  )
}
