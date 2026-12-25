import { useEffect, useState } from 'react'
import { AdminOnly } from '../components/Gone'
import { MaterialsAdmin } from '../components/MaterialsAdmin'
import { useToast } from '../components/ui'
import { useCadPeople, usePitPeople } from '../lib/cad'
import { useAuth } from '../lib/auth'
import { ago, saveFile, type Profile } from '../lib/mfg'
import { buildZip } from '../lib/step/engine'
import { selectAll, supabase } from '../lib/supabase'

// The admin's page: everyone who has signed in, who else may join (new accounts are refused
// unless their email is on that list), how much each section is used, and a backup of everything.
// A ban takes effect on their next page load. Mentors have the same buttons, except
// on the admin's own row (profiles_mentor_guard). The captain sees it all without them.

export default function People() {
  const { isAdmin, seesAll, managesPeople, userId, profile } = useAuth()
  if (!profile) return <div className="page page--narrow"><p className="soft">Loading</p></div>
  if (!seesAll) return <AdminOnly />
  return <Admin userId={userId} edits={managesPeople} isAdmin={isAdmin} />
}

function Admin({ userId, edits, isAdmin }: { userId: string | null; edits: boolean; isAdmin: boolean }) {
  const toast = useToast()
  const [people, setPeople] = useState<Profile[]>([])
  const cad = useCadPeople()
  const pit = usePitPeople()
  const [armed, setArmed] = useState<string | null>(null)
  // Bumped when a request is approved, so Who can join (lower down) shows the new email.
  const [approved, setApproved] = useState(0)

  const load = async () => {
    // Emails come only through admin_people(). Before that migration runs, names are listed.
    const r = await supabase.rpc('admin_people')
    if (!r.error) return setPeople((r.data as Profile[]) ?? [])
    const { data } = await supabase.from('profiles').select('id, name, avatar, is_admin, banned, created_at').order('created_at', { ascending: false })
    setPeople((data as Profile[] | null) ?? [])
  }
  useEffect(() => {
    load()
  }, [])

  const setBan = async (p: Profile, banned: boolean) => {
    const { error } = await supabase.from('profiles').update({ banned }).eq('id', p.id)
    setArmed(null)
    if (error) return toast(error.message)
    await load()
    toast(banned ? `${p.name} is banned` : `${p.name} can sign in again`)
  }

  // The workshop PC's shared account: Start on it asks who's making the part.
  const setShared = async (p: Profile, shared: boolean) => {
    const { error } = await supabase.from('profiles').update({ shared }).eq('id', p.id)
    if (error) return toast(error.message)
    await load()
    toast(shared ? `${p.name} is the shared workshop PC. Start on it asks who's making the part.` : `${p.name} is a personal account again`)
  }

  // Which room a shared PC stands in. The CNC room's PC opens on the CNC Home.
  const setRoom = async (p: Profile, room: 'cnc' | null) => {
    const { error } = await supabase.from('profiles').update({ room }).eq('id', p.id)
    if (error) return toast(error.message)
    await load()
    toast(room === 'cnc' ? `${p.name} is the CNC room PC. It opens on the CNC parts.` : `${p.name} is the workshop PC again`)
  }

  // Workshop leads hand out parts on the board (WORKSHOP_TASKS.md).
  const setLead = async (p: Profile, lead: boolean) => {
    const { error } = await supabase.from('profiles').update({ workshop_lead: lead }).eq('id', p.id)
    if (error) return toast(error.message)
    await load()
    toast(lead ? `${p.name} can hand out parts on the board` : `${p.name} is no longer a workshop lead`)
  }

  // CAD people get the whole CAD list on Home (CHANGES.md).
  const setCad = async (p: Profile, on: boolean) => {
    const { error } = await supabase.from('profiles').update({ cad: on }).eq('id', p.id)
    if (error) return toast(error.code === 'PGRST204' ? "Steamhub's database needs its CAD list update first." : error.message)
    await cad.reload()
    toast(on ? `${p.name} gets the CAD list on Home` : `${p.name} no longer gets the whole CAD list`)
  }

  // Pit people are who Call to pit rings, with the CAD people (PIT.md).
  const setPit = async (p: Profile, on: boolean) => {
    const { error } = await supabase.from('profiles').update({ pit: on }).eq('id', p.id)
    if (error) return toast(error.message)
    await pit.reload()
    toast(on ? `${p.name} is called when the pit needs people` : `${p.name} is no longer a pit person`)
  }

  // Mentors open SteamLab (STEAMLAB.md). Leads and admins can without the switch.
  const setMentor = async (p: Profile, mentor: boolean) => {
    const { error } = await supabase.from('profiles').update({ mentor }).eq('id', p.id)
    if (error) return toast(error.message)
    await load()
    toast(mentor ? `${p.name} is a mentor and can open SteamLab` : `${p.name} is no longer a mentor`)
  }

  // Rows with only CAD and Pit: your own, the captain's, and the admin's when a mentor looks.
  const listsOnly = (p: Profile) => p.id === userId || p.captain || (p.is_admin && !isAdmin)

  return (
    <div className="page page--narrow">
      <div className="page__head">
        <h1 className="page__title">People</h1>
      </div>
      {/* Waiting people come first, so nobody has to scroll past the whole team to approve them. */}
      <JoinRequests edits={edits} onApproved={() => setApproved((n) => n + 1)} />
      <p className="soft">{people.length} accounts. Newest first.</p>
      <ul className="rows">
        {people.map((p) => (
          <li key={p.id} className="row people__row">
            <span className="avatar avatar--soft">{p.name[0]?.toUpperCase()}</span>
            <span className="row__main">
              <span className="strong">
                {p.name}
                {p.captain ? <span className="soft"> · Captain</span> : p.is_admin ? <span className="soft"> · admin</span> : null}
              </span>
              <span className="soft small">
                {p.email ? `${p.email} · ` : ''}joined {ago(p.created_at)}
              </span>
            </span>
            {p.banned && <span className="tag tag--bad">Banned</span>}
            {p.shared && <span className="tag">{p.room === 'cnc' ? 'Shared CNC PC' : 'Shared workshop PC'}</span>}
            {p.workshop_lead && <span className="tag">Workshop lead</span>}
            {p.mentor && <span className="tag">Mentor</span>}
            {cad.ids.includes(p.id) && <span className="tag">CAD</span>}
            {pit.ids.includes(p.id) && <span className="tag">Pit</span>}
            {/* These two are lists, not rights, so every row has them. */}
            {edits && !p.shared && listsOnly(p) && (
              <span className="row__end people__acts">
                <button type="button" className="q-btn q-btn--small" onClick={() => setCad(p, !cad.ids.includes(p.id))}>
                  {cad.ids.includes(p.id) ? 'Not CAD' : 'CAD'}
                </button>
                <button type="button" className="q-btn q-btn--small" onClick={() => setPit(p, !pit.ids.includes(p.id))}>
                  {pit.ids.includes(p.id) ? 'Not pit' : 'Pit'}
                </button>
              </span>
            )}
            {/* The database refuses these on the captain's row, and on the admin's from a mentor. */}
            {edits && !listsOnly(p) && (
              <span className="row__end people__acts">
                {!p.shared && (
                  <button type="button" className="q-btn q-btn--small" onClick={() => setCad(p, !cad.ids.includes(p.id))}>
                    {cad.ids.includes(p.id) ? 'Not CAD' : 'CAD'}
                  </button>
                )}
                {!p.shared && (
                  <button type="button" className="q-btn q-btn--small" onClick={() => setPit(p, !pit.ids.includes(p.id))}>
                    {pit.ids.includes(p.id) ? 'Not pit' : 'Pit'}
                  </button>
                )}
                {!p.shared && (
                  <button type="button" className="q-btn q-btn--small" onClick={() => setMentor(p, !p.mentor)}>
                    {p.mentor ? 'Not mentor' : 'Mentor'}
                  </button>
                )}
                {!p.shared && (
                  <button type="button" className="q-btn q-btn--small" onClick={() => setLead(p, !p.workshop_lead)}>
                    {p.workshop_lead ? 'Not lead' : 'Lead'}
                  </button>
                )}
                {p.shared && (
                  <button type="button" className="q-btn q-btn--small" onClick={() => setRoom(p, p.room === 'cnc' ? null : 'cnc')}>
                    {p.room === 'cnc' ? 'Workshop room' : 'CNC room'}
                  </button>
                )}
                <button type="button" className="q-btn q-btn--small" onClick={() => setShared(p, !p.shared)}>
                  {p.shared ? 'Not shared' : 'Shared PC'}
                </button>
                {p.banned ? (
                  <button type="button" className="q-btn q-btn--small" onClick={() => setBan(p, false)}>
                    Unban
                  </button>
                ) : armed === p.id ? (
                  <button type="button" className="q-btn q-btn--small q-btn--danger" onClick={() => setBan(p, true)}>
                    Ban {p.name.split(' ')[0]}
                  </button>
                ) : (
                  <button type="button" className="q-btn q-btn--small" onClick={() => setArmed(p.id)}>
                    Ban
                  </button>
                )}
              </span>
            )}
          </li>
        ))}
      </ul>

      <WhoCanJoin userId={userId} edits={edits} approved={approved} />
      <MaterialsAdmin edits={edits} />
      <SectionUse />
      <Backup />
    </div>
  )
}

/** People who asked for access from the sign-in screen (request_join). Approving adds their email to the list. */
function JoinRequests({ edits, onApproved }: { edits: boolean; onApproved: () => void }) {
  const toast = useToast()
  const [rows, setRows] = useState<{ id: number; shown_email: string; name: string; note: string | null; created_at: string }[]>([])
  const load = async () => {
    const { data } = await supabase.from('join_requests').select('id, shown_email, name, note, created_at').eq('status', 'pending').order('created_at')
    setRows(data ?? [])
  }
  useEffect(() => {
    load()
  }, [])
  const decide = async (id: number, ok: boolean, name: string) => {
    const { error } = await supabase.rpc('decide_join', { p_id: id, p_ok: ok })
    if (error) return toast(error.message)
    await load()
    if (ok) onApproved()
    toast(ok ? `${name} can sign in now` : `Declined ${name}`)
  }
  // When the link goes out to the whole team, requests come in by the dozen.
  const approveAll = async () => {
    const results = await Promise.all(rows.map((r) => supabase.rpc('decide_join', { p_id: r.id, p_ok: true })))
    const failed = results.filter((r) => r.error).length
    await load()
    onApproved()
    const done = rows.length - failed
    toast(failed ? `Approved ${done}, ${failed} didn't go through. Try again.` : done === 1 ? `${rows[0].name} can sign in now` : `${done} people can sign in now`)
  }
  if (!rows.length) return null
  return (
    <section className="section">
      <h2 className="section__title">
        Asking for access <span className="soft num">{rows.length}</span>
      </h2>
      <p className="soft small">Sent from the sign-in screen. Approving adds the email to the list below; tell them they can sign in.</p>
      {edits && rows.length > 1 && (
        <button type="button" className="q-btn q-btn--main people__bulk" onClick={approveAll}>
          Approve all {rows.length}
        </button>
      )}
      <ul className="rows">
        {rows.map((r) => (
          <li key={r.id} className="row">
            <span className="row__main">
              <span className="strong">{r.name}</span>
              <span className="soft small">
                {r.shown_email} · {ago(r.created_at)}
                {r.note ? ` · “${r.note}”` : ''}
              </span>
            </span>
            {edits && (
              <span className="row__end">
                <button type="button" className={`q-btn q-btn--small${rows.length === 1 ? ' q-btn--main' : ''}`} onClick={() => decide(r.id, true, r.name)}>
                  Approve
                </button>
                <button type="button" className="q-btn q-btn--small" onClick={() => decide(r.id, false, r.name)}>
                  Decline
                </button>
              </span>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}

/**
 * While settings 'signups_open_until' is in the future, any Google account can make an account
 * (handle_new_user). It closes by itself at that time; Close now ends it early.
 */
function OpenSignups({ edits }: { edits: boolean }) {
  const toast = useToast()
  const [until, setUntil] = useState<Date | null | undefined>(undefined)
  const load = async () => {
    const { data } = await supabase.rpc('signups_open_until')
    setUntil(data ? new Date(data as string) : null)
  }
  useEffect(() => {
    load()
  }, [])
  const set = async (to: Date | null) => {
    const { error } = to
      ? await supabase.from('settings').upsert({ key: 'signups_open_until', value: to.toISOString(), updated_at: new Date().toISOString() })
      : await supabase.from('settings').delete().eq('key', 'signups_open_until')
    if (error) return toast(error.message)
    await load()
    toast(to ? 'Sign-ups open for 24 hours' : 'Sign-ups closed. Only the list below can join.')
  }
  if (until === undefined) return null
  if (!until)
    return edits ? (
      <button type="button" className="q-btn people__bulk" onClick={() => set(new Date(Date.now() + 24 * 3600e3))}>
        Open sign-ups for 24 hours
      </button>
    ) : null
  const when = until.toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
  return (
    <div className="mfg-note mfg-note--warn">
      <p>
        <span className="strong">Sign-ups are open until {when}.</span> Any Google account can sign in and get an account, not only the list below. After that the list applies again by itself.
      </p>
      {edits && (
        <span>
          <button type="button" className="q-btn q-btn--small" onClick={() => set(null)}>
            Close now
          </button>
        </span>
      )}
    </div>
  )
}

/**
 * Emails that may make a new account. Accounts that already exist sign in as before; anyone else
 * gets "not on the list" (handle_new_user in the database refuses them).
 */
function WhoCanJoin({ userId, edits, approved }: { userId: string | null; edits: boolean; approved: number }) {
  const toast = useToast()
  const [rows, setRows] = useState<{ email: string; created_at: string }[] | null>(null)
  const [email, setEmail] = useState('')
  const load = async () => {
    const { data, error } = await supabase.from('allowed_emails').select('email, created_at').order('created_at', { ascending: false })
    setRows(error ? [] : (data ?? []))
  }
  useEffect(() => {
    load()
  }, [approved])

  const add = async (e: React.FormEvent) => {
    e.preventDefault()
    const list = email
      .split(/[\s,;]+/)
      .map((x) => x.trim())
      .filter(Boolean)
    if (!list.length) return
    const bad = list.find((x) => !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x))
    if (bad) return toast(`${bad} isn't an email`)
    const { error } = await supabase.from('allowed_emails').upsert(
      list.map((x) => ({ email: normEmail(x), added_by: userId })),
      { onConflict: 'email', ignoreDuplicates: true },
    )
    if (error) return toast(error.message)
    setEmail('')
    await load()
    toast(list.length === 1 ? `${list[0]} can join` : `${list.length} emails can join`)
  }

  const remove = async (x: string) => {
    const { error } = await supabase.from('allowed_emails').delete().eq('email', x)
    if (error) return toast(error.message)
    await load()
    toast(`${x} is off the list`)
  }

  return (
    <>
    <section className="section">
      <h2 className="section__title">Who can join</h2>
      <p className="soft small">Only these emails can make a new account. Everyone above already has one and keeps it. Removing an email here doesn't remove an account; use Ban for that.</p>
      <OpenSignups edits={edits} />
      {edits && <form className="inline-form people__add" onSubmit={add}>
        <input className="field" type="text" inputMode="email" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@gmail.com" aria-label="Email to allow" />
        <button type="submit" className="q-btn">
          Add
        </button>
      </form>}
      {rows == null ? (
        <p className="soft">Loading</p>
      ) : rows.length === 0 ? (
        <p className="soft">Nobody yet, so no new accounts can be made.</p>
      ) : (
        <ul className="rows">
          {rows.map((r) => (
            <li key={r.email} className="row">
              <span className="row__main">
                <span className="strong">{r.email}</span>
                <span className="soft small">added {ago(r.created_at)}</span>
              </span>
              {edits && (
                <span className="row__end">
                  <button type="button" className="q-btn q-btn--small" onClick={() => remove(r.email)}>
                    Remove
                  </button>
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
    </>
  )
}

/** Same as norm_email in the database: lower case, and Gmail ignores dots and "+anything". */
function normEmail(e: string) {
  const [name, domain] = e.trim().toLowerCase().split('@')
  if (domain === 'gmail.com' || domain === 'googlemail.com') return `${name.split('+')[0].replace(/\./g, '')}@gmail.com`
  return `${name}@${domain}`
}

const SECTION_NAME: Record<string, string> = {
  home: 'Home',
  stock: 'Stock',
  manufacturing: 'Manufacturing',
  prototypes: 'Prototypes',
  tools: 'Tools',
  calculators: 'Calculator',
  handbook: 'Handbook',
  notifications: 'Notifications',
  people: 'People',
}

/** Opens per section over the last 14 days, so the ones nobody uses can be removed. */
function SectionUse() {
  const [rows, setRows] = useState<{ section: string; n: number }[] | null>(null)
  useEffect(() => {
    const since = new Date(Date.now() - 14 * 86_400_000).toISOString().slice(0, 10)
    supabase
      .from('page_views')
      .select('section, n')
      .gte('day', since)
      .then(({ data, error }) => {
        if (error) return setRows([])
        const by = new Map<string, number>()
        for (const r of (data as { section: string; n: number }[]) ?? []) by.set(r.section, (by.get(r.section) ?? 0) + r.n)
        setRows([...by].map(([section, n]) => ({ section, n })).sort((a, b) => b.n - a.n))
      })
  }, [])
  const max = Math.max(1, ...(rows ?? []).map((r) => r.n))
  return (
    <section className="section">
      <h2 className="section__title">Sections used, last 14 days</h2>
      <p className="soft small">Page opens per section, counted without names. Two weeks after kickoff, the bottom of this list is what to remove.</p>
      {rows == null ? (
        <p className="soft">Loading</p>
      ) : rows.length === 0 ? (
        <p className="soft">Nothing counted yet.</p>
      ) : (
        <ul className="rows">
          {rows.map((r) => (
            <li key={r.section} className="row use-row">
              <span className="use-row__name">{SECTION_NAME[r.section] ?? r.section}</span>
              <span className="mfg-bar use-row__bar" aria-hidden="true">
                <span style={{ width: `${(r.n / max) * 100}%` }} />
              </span>
              <span className="num row__end">{r.n}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

/** Everything the team typed in, as CSV files in one zip. The free plan keeps no backups. */
const TABLES = [
  'pieces',
  'piece_events',
  'plates',
  'end_mills',
  'robots',
  'subsystems',
  'parts',
  'part_events',
  'wishlist',
  'prototypes',
  'prototype_tests',
  'param_defs',
  'prototype_blocks',
  'calc_robots',
  'hardware',
  'materials',
  'locations',
  'cal_groups',
  'cal_phases',
  'tasks',
  'task_owners',
  'task_waits',
  'cal_updates',
  'events',
  'change_reviews',
  'changes',
  'change_imports',
]

const csvCell = (v: unknown) => {
  const s = v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v)
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

function toCsv(rows: Record<string, unknown>[]) {
  if (!rows.length) return ''
  const cols = Object.keys(rows[0])
  return [cols.join(','), ...rows.map((r) => cols.map((c) => csvCell(r[c])).join(','))].join('\r\n')
}

function Backup() {
  const toast = useToast()
  const [busy, setBusy] = useState<string | null>(null)
  const run = async () => {
    if (busy) return
    const files: { name: string; data: string }[] = []
    try {
      for (const t of TABLES) {
        setBusy(`Reading ${t}`)
        const { data, error } = await selectAll<Record<string, unknown>>(() => supabase.from(t).select('*'))
        if (error) throw new Error(`${t}: ${error.message}`)
        files.push({ name: `${t}.csv`, data: toCsv(data ?? []) })
      }
      const day = new Date().toISOString().slice(0, 10)
      saveFile(`Steamhub backup ${day}.zip`, buildZip(files), 'application/zip')
      toast('Backup saved. Keep it somewhere outside Steamhub, like the team Drive.')
    } catch (e) {
      toast(`Backup failed: ${e instanceof Error ? e.message : e}`)
    } finally {
      setBusy(null)
    }
  }
  return (
    <section className="section">
      <h2 className="section__title">Backup</h2>
      <p className="soft small">Every list in Steamhub as CSV files in one zip: stock, plates, parts, prototypes, the calculator robot, and the Calendar's tasks, phases, updates, events and changes. Photos, drawings and videos stay in storage. Once a week in build season is plenty.</p>
      <button type="button" className="q-btn" onClick={run} disabled={!!busy}>
        {busy ?? 'Download a backup'}
      </button>
    </section>
  )
}
