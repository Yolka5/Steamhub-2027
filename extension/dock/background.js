// Runs behind the page: signs in to Steamhub, passes work between Claude and the open tabs, and
// starts Claude. It does the checking for new work itself, because Chrome slows down timers in tabs
// that aren't in front, and edits have to work while you're away.
importScripts('config.js')

const store = chrome.storage.local
// The page scripts never see the sign-in or the Claude token.
store.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' })

/* ---------- Signing in, the same way Claude's connector does ---------- */

const AUTH = CONFIG.SUPABASE + '/auth/v1'
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const random = () => b64(crypto.getRandomValues(new Uint8Array(32)))

async function token(params) {
  const r = await fetch(AUTH + '/oauth/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', apikey: CONFIG.KEY }, body: new URLSearchParams(params) })
  const t = await r.json().catch(() => ({}))
  if (!r.ok) throw Object.assign(new Error(t.error_description || t.msg || `Steamhub said no (${r.status})`), { refused: r.status >= 400 && r.status < 500 && r.status !== 429 })
  const { session } = await store.get('session')
  const next = { access: t.access_token, refresh: t.refresh_token || session?.refresh, until: Date.now() + (t.expires_in - 90) * 1000 }
  await store.set({ session: next })
  return next
}

async function signIn() {
  const back = chrome.identity.getRedirectURL()
  let { client } = await store.get('client')
  if (!client) {
    const r = await fetch(AUTH + '/oauth/clients/register', { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: CONFIG.KEY },
      body: JSON.stringify({ client_name: 'Steamhub for Onshape', redirect_uris: [back], token_endpoint_auth_method: 'none', grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'] }) })
    const c = await r.json().catch(() => ({}))
    if (!r.ok || !c.client_id) throw new Error(c.msg || c.error_description || `Steamhub didn't accept the extension (${r.status})`)
    client = c.client_id
    await store.set({ client })
  }
  const verifier = random(), state = random()
  const challenge = b64(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)))
  const url = `${AUTH}/oauth/authorize?${new URLSearchParams({ response_type: 'code', client_id: client, redirect_uri: back, code_challenge: challenge, code_challenge_method: 'S256', state, scope: 'email profile' })}`
  const done = new URL(await chrome.identity.launchWebAuthFlow({ url, interactive: true }))
  if (done.searchParams.get('state') !== state) throw new Error("The sign-in didn't match, try again")
  const code = done.searchParams.get('code')
  if (!code) throw new Error(done.searchParams.get('error_description') || 'Sign-in was cancelled')
  await token({ grant_type: 'authorization_code', code, redirect_uri: back, client_id: client, code_verifier: verifier })
  wake()
}

let renewing = null
async function access() {
  const { session, client } = await store.get(['session', 'client'])
  if (!session) return null
  if (Date.now() < session.until) return session.access
  renewing ??= token({ grant_type: 'refresh_token', refresh_token: session.refresh, client_id: client })
    .catch(async (e) => { if (e.refused) await store.remove('session'); throw e }).finally(() => { renewing = null })
  return (await renewing).access
}

/** One request to Steamhub's database, as the person who signed in. */
async function rest(method, path, body, prefer) {
  const t = await access()
  if (!t) throw new Error('Sign in to Steamhub first')
  const r = await fetch(`${CONFIG.SUPABASE}/rest/v1/${path}`, { method, headers: { apikey: CONFIG.KEY, Authorization: `Bearer ${t}`, 'Content-Type': 'application/json', Prefer: prefer || 'return=representation' }, body: body === undefined ? undefined : JSON.stringify(body) })
  const text = await r.text()
  if (!r.ok) { let m = text; try { m = JSON.parse(text).message } catch { /* not JSON */ } throw new Error(m || `Steamhub answered ${r.status}`) }
  return text ? JSON.parse(text) : null
}

/* ---------- Starting Claude ---------- */

async function start(job) {
  const { task } = await store.get('task')
  if (!task) throw new Error("Claude isn't set up yet. Open the settings and paste the task's address and token")
  const r = await fetch(`${CONFIG.CLAUDE}/v1/claude_code/routines/${task.id}/fire`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${task.token}`, 'anthropic-version': '2023-06-01', 'anthropic-beta': 'experimental-cc-routine-2026-04-01', 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: `A request is waiting in Onshape. Call Steamhub's cad_start with job ${job.id}.` }),
  })
  const out = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error({ 401: "Claude didn't accept the token. Paste a new one in the settings", 404: "That Claude task doesn't exist any more", 429: 'Claude was started too many times this hour' }[r.status] || out.error?.message || `Claude answered ${r.status}`)
  if (job.chat_id) await rest('PATCH', `cad_chats?id=eq.${job.chat_id}`, { url: out.claude_code_session_url ?? null, listening_at: null })
}

/** The Calendar group whose Changes belong to a document. Finds the subsystem the way whose() in supabase/functions/mcp/cad.ts does. */
async function groupOf(place) {
  const ok = (x) => /^[0-9a-f]{24}$/i.test(x || '')
  if (!ok(place?.did)) return null
  const one = (rows) => { const ids = [...new Set(rows.map((r) => r.subsystem_id))]; return ids.length === 1 ? ids[0] : null }
  const known = await rest('GET', `cad_places?ref=in.(${[place.did, place.folder].filter(ok).join()})&select=kind,subsystem_id`)
  const id = (known.find((k) => k.kind === 'document') ?? known[0])?.subsystem_id
    ?? one(await rest('GET', `onshape_links?did=eq.${place.did}&subsystem_id=not.is.null&select=subsystem_id&limit=5`))
    ?? one(await rest('GET', `parts?os_document=eq.${place.did}&select=subsystem_id&limit=200`))
  if (!id) return null
  const [sub] = await rest('GET', `subsystems?id=eq.${id}&select=number,robot:robots(season,offseason)`)
  if (!sub?.robot) return null
  const [g] = await rest('GET', `cal_groups?${sub.robot.offseason ? `kind=eq.project&subsystem_id=eq.${id}` : `kind=eq.subsystem&season=eq.${sub.robot.season}&subsystem_number=eq.${sub.number}`}&select=id`)
  return g?.id ?? null
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
/** Gives a new request to the chat that's waiting for one, or starts a new chat. */
async function hand(job) {
  try {
    const [chat] = await rest('GET', `cad_chats?id=eq.${job.chat_id}&select=listening_at`)
    if (chat?.listening_at && Date.now() - Date.parse(chat.listening_at) < 25_000) {
      for (let i = 0; i < 12; i++) {
        await sleep(1000)
        const [now] = await rest('GET', `cad_jobs?id=eq.${job.id}&select=status`)
        if (now?.status !== 'queued') return
      }
    }
    await start(job)
  } catch (e) {
    await rest('PATCH', `cad_jobs?id=eq.${job.id}&status=eq.queued`, { status: 'error', result: e.message }).catch(() => {})
  }
}

/* ---------- Tabs and work ---------- */

// Chrome may stop this script at any time, so what's open is kept in session storage.
const open = async () => (await chrome.storage.session.get('tabs')).tabs || {}
let saving = Promise.resolve()
const change = (fn) => (saving = saving.then(async () => { const t = await open(); fn(t); await chrome.storage.session.set({ tabs: t }) }).catch(() => {}))
const tell = (id, msg) => chrome.tabs.sendMessage(Number(id), msg).catch(() => change((t) => { delete t[id] }))

const FIELDS = 'id,chat_id,text,picked,did,place,status,step,question,result,source,created_at,updated_at,chat:cad_chats(url),calls:cad_calls(id,kind,op,say,status,undone_at,created_at,edit:args->>edit)'
let running = false, beat = 0, alive = 0, rouse = null
async function loop() {
  if (running) return
  running = true
  try {
    for (;;) {
      const tabs = await open(), list = Object.entries(tabs)
      if (!list.length || !(await store.get('session')).session) break
      let busy = false
      try {
        const dids = [...new Set(list.map(([, p]) => p.did))]
        if (Date.now() - beat > 30_000) {
          beat = Date.now()
          await rest('POST', 'cad_tabs?on_conflict=user_id,did', dids.map((did) => ({ did, place: list.find(([, p]) => p.did === did)[1], seen_at: new Date().toISOString() })), 'resolution=merge-duplicates,return=minimal')
        }
        const jobs = await rest('GET', `cad_jobs?did=in.(${dids.join(',')})&select=${FIELDS}&order=created_at.desc&limit=40`)
        busy = jobs.some((j) => ['queued', 'working', 'asking'].includes(j.status) && Date.now() - Date.parse(j.updated_at) < 600_000)
        working = busy
        for (const [id, p] of list) tell(id, { do: 'jobs', jobs: jobs.filter((j) => j.did === p.did) })
        for (const j of jobs) for (const c of j.calls.filter((x) => x.status === 'waiting').sort((a, b) => a.created_at.localeCompare(b.created_at))) {
          // The document can be open more than once: the tab the request came from first.
          const from = j.place || {}, near = (p) => (p.wid === from.wid) + (p.wid === from.wid && p.eid === from.eid)
          const to = list.filter(([, p]) => p.did === j.did && p.wvm === 'w').sort(([, a], [, b]) => near(b) - near(a))[0]
          if (!to) continue
          const [mine] = await rest('PATCH', `cad_calls?id=eq.${c.id}&status=eq.waiting`, { status: 'running' })
          if (!mine) continue
          // Unless Claude names another one, it means the Part Studio or assembly the request was about.
          if (from.eid && to[1].wid === from.wid) mine.args = { ...mine.args, tab: mine.args?.tab || from.eid }
          // A tab that just closed never got it, so it goes back for another one.
          try { await chrome.tabs.sendMessage(Number(to[0]), { do: 'run', call: mine }) } catch {
            change((t) => { delete t[to[0]] })
            await rest('PATCH', `cad_calls?id=eq.${c.id}&status=eq.running`, { status: 'waiting' })
          }
        }
      } catch (e) { for (const [id] of list) tell(id, { do: 'trouble', text: e.message }); await sleep(4000) }
      // Any extension call keeps Chrome from stopping this script while a document is open.
      if (Date.now() - alive > 20_000) { alive = Date.now(); await chrome.runtime.getPlatformInfo() }
      await Promise.race([sleep(busy ? 1000 : 4000), new Promise((r) => { rouse = r })])
    }
  } finally { running = false }
}
function wake() { rouse?.(); loop() }
chrome.alarms.create('wake', { periodInMinutes: 0.5 })
chrome.alarms.onAlarm.addListener(() => { wake(); renew().catch(() => {}) })
chrome.tabs.onRemoved.addListener((id) => change((t) => { delete t[id] }))
chrome.action.onClicked.addListener(() => chrome.runtime.openOptionsPage())
chrome.runtime.onInstalled.addListener(({ reason }) => { if (reason === 'install') chrome.runtime.openOptionsPage() })

/** Loaded from a folder, Chrome never updates it. So when the version in the folder is newer, it reloads
 *  itself, when nothing is running. Open Onshape tabs say to reload the page. */
let working = false, turning = 0
async function renew() {
  const m = chrome.runtime.getManifest()
  if (m.update_url || working || Date.now() - turning < 60_000) return
  const disk = await (await fetch(chrome.runtime.getURL('manifest.json'), { cache: 'no-store' })).json()
  if (disk.version !== m.version) chrome.runtime.reload()
}

/** Steamhub checks this document now instead of tonight: weights, and released parts that changed. */
async function sync(did, edited = false) {
  try {
    const t = await access()
    if (t) await fetch(`${CONFIG.SUPABASE}/functions/v1/onshape`, { method: 'POST', headers: { apikey: CONFIG.KEY, Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'opened', did, edited }) })
  } catch { /* the nightly sync still does it */ }
}

/* ---------- What the dock and the settings page can ask for ---------- */

const uuid = /^[0-9a-f-]{36}$/
let keeping = Promise.resolve() // One at a time, so two never overwrite each other.
const actions = {
  /** Complete copies of sketches, so they don't have to be read again (the last 40), and sizes of library parts (300). */
  keep: ({ key, feature, where }) => (keeping = keeping.catch(() => {}).then(async () => {
    const at = where === 'boxes' ? 'boxes' : 'copies', all = (await store.get(at))[at] || {}
    delete all[key]; all[key] = feature
    for (const k of Object.keys(all).slice(0, at === 'boxes' ? -300 : -40)) delete all[k]
    await store.set({ [at]: all })
  })),
  async kept({ key, where }) { const at = where === 'boxes' ? 'boxes' : 'copies'; return (await store.get(at))[at]?.[key] ?? null },
  async here({ place }, tab) {
    if (place) { chrome.tabs.update(tab.id, { autoDiscardable: false }).catch(() => {}); const old = (await open())[tab.id]?.did; await change((t) => { t[tab.id] = place }); beat = 0; wake(); if (old !== place.did) sync(place.did) } else await change((t) => { delete t[tab.id] })
    const { session, task } = await store.get(['session', 'task'])
    return { signedIn: !!session, task: !!task }
  },
  /** Who this is in Steamhub, from the Onshape account signed in to the tab. */
  /** The open Changes of the subsystem this document belongs to, and the person's own from other ones. Then their
   * open tasks. The person is whoever is signed in to Onshape, or the Steamhub account when that isn't linked. */
  async todos({ person, place }) {
    const who = uuid.test(person || '') ? person : JSON.parse(atob((await access()).split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).sub
    const [rows, all, here] = await Promise.all([
      rest('GET', `task_owners?user_id=eq.${who}&select=task:tasks!inner(id,title,status,due_on,group:cal_groups(name))&task.status=in.(todo,doing,delayed)&limit=100`),
      rest('GET', 'changes?status=eq.todo&select=id,text,status,assignee_id,group_id,group:cal_groups(name,lead_id),review:change_reviews(title),task:tasks(id,status)&order=sort&limit=1000'),
      groupOf(place).catch(() => null),
    ])
    // A change made into a task follows that task, like on the site.
    const open = all.filter((c) => !['done', 'cancelled'].includes(c.task?.status))
    const near = open.filter((c) => c.group_id === here), mine = open.filter((c) => c.group_id !== here && (c.assignee_id ?? c.group?.lead_id) === who)
    const inList = new Set([...near, ...mine].map((c) => c.task?.id))
    const tasks = rows.map((r) => r.task).filter((t) => !inList.has(t.id)).sort((a, b) => (a.due_on || '9').localeCompare(b.due_on || '9'))
    return [...[...near, ...mine].map((c) => ({ id: c.id, change: true, title: c.text, status: c.status, group: c.group, from: c.review?.title, task: c.task })), ...tasks]
  },
  async tick({ id, status, change, task }) {
    if (change) {
      if (!uuid.test(id) || !['todo', 'done'].includes(status)) throw new Error('No such change')
      if (task && (!uuid.test(task.id) || !['todo', 'doing', 'delayed'].includes(task.status))) throw new Error('No such task')
      if (!(await rest('PATCH', `changes?id=eq.${id}`, { status })).length) throw new Error('This change was deleted in Steamhub')
      if (task) await rest('PATCH', `tasks?id=eq.${task.id}`, { status: status === 'done' ? 'done' : task.status })
      return
    }
    if (!uuid.test(id) || !['todo', 'doing', 'delayed', 'done'].includes(status)) throw new Error('No such task')
    if (!(await rest('PATCH', `tasks?id=eq.${id}`, { status })).length) throw new Error('This task was deleted in Steamhub')
  },
  async person({ id, name }) {
    const rows = await rest('GET', 'onshape_accounts?select=user_id,onshape_id,onshape_name,person:profiles(name)')
    const same = rows.filter((r) => r.onshape_id ? r.onshape_id === id : r.onshape_name && r.onshape_name === name)
    return same.length === 1 ? { person_id: same[0].user_id, person_name: same[0].person?.name ?? name } : { person_id: null, person_name: name }
  },
  async send({ text, picked, place, chat, person }) {
    const id = uuid.test(chat || '') ? chat : (await rest('POST', 'cad_chats', {}))[0].id
    const [job] = await rest('POST', 'cad_jobs', { chat_id: id, text, picked, place, did: place.did, ...person })
    hand(job); wake()
    return { chat: id, job: { ...job, calls: [], chat: null } }
  },
  async retry({ job }) { const [j] = await rest('PATCH', `cad_jobs?id=eq.${job}&status=eq.error`, { status: 'queued', result: null }); if (j) { hand(j); wake() } },
  async set({ job, from, to }) { return (await rest('PATCH', `cad_jobs?id=eq.${job}&status=in.(${from.join(',')})`, to)).length > 0 },
  async pictures({ job }) { return (await rest('GET', `cad_jobs?id=eq.${job}&select=before,after`))[0] },
  /** The edits to take back (newest first) or bring back (oldest first). An earlier request's edit that this
   *  one took back is there too, with `by`, the call that did it. What Claude took back of its own stays away. */
  async undos({ job, undone }) {
    turning = Date.now()
    const rows = await rest('GET', `cad_calls?job_id=eq.${job}&kind=in.(edit,undo)&status=eq.done&select=id,kind,undo,undone_at,edit:args->>edit&order=created_at.${undone ? 'asc' : 'desc'}`)
    const own = new Set(rows.filter((r) => r.kind === 'edit').map((r) => r.id)), taken = rows.filter((r) => r.kind === 'undo')
    const far = taken.filter((r) => !own.has(r.edit) && !!r.undone_at === undone).map((r) => r.edit)
    const old = new Map((far.length ? await rest('GET', `cad_calls?id=in.(${far.join(',')})&select=id,undo,undone_at`) : []).map((r) => [r.id, r]))
    return rows.flatMap((r) => {
      if (r.kind === 'undo') { const e = !!r.undone_at === undone && old.get(r.edit); return e && e.undo && !!e.undone_at !== undone ? [{ id: e.id, undo: e.undo, by: r.id }] : [] }
      return !!r.undone_at === undone && !taken.some((x) => x.edit === r.id) && (undone || r.undo) ? [{ id: r.id, undo: r.undo }] : []
    })
  },
  /** Features that were added again have new ids, so the other requests' records follow. */
  async renamed({ did, ids }) {
    const rows = await rest('GET', `cad_calls?did=eq.${encodeURIComponent(did)}&kind=eq.edit&status=eq.done&undo=not.is.null&select=id,undo&order=created_at.desc&limit=200`)
    for (const r of rows) {
      let s = JSON.stringify(r.undo); const was = s
      for (const [a, b] of ids) s = s.replaceAll(a, b)
      if (s !== was) await rest('PATCH', `cad_calls?id=eq.${r.id}`, { undo: JSON.parse(s) }, 'return=minimal')
    }
  },
  async undoOf({ call }) { return (await rest('GET', `cad_calls?id=eq.${call}&select=id,undo,undone_at`))[0] },
  async call({ call, set }) { if ('undone_at' in set) turning = Date.now(); await rest('PATCH', `cad_calls?id=eq.${call}`, set, 'return=minimal') },
  async changed({ did }) { sync(String(did), true) },
  options: () => chrome.runtime.openOptionsPage(),
}
// Only from the settings page, never from a web page.
const own = {
  signIn,
  async signOut() { await store.remove('session') },
  async task({ url, token: t }) {
    const id = String(url).match(/trig_[A-Za-z0-9]+/)?.[0]
    if (!id) throw new Error("That address has no task in it. It looks like .../routines/trig_.../fire")
    if (!/^sk-ant-\S+$/.test(t || '')) throw new Error("That doesn't look like a token. It starts with sk-ant-")
    await store.set({ task: { id, token: t } })
  },
  async forget() { await store.remove('task') },
  async state() {
    const { session, task } = await store.get(['session', 'task'])
    let name = null
    if (session) name = await access().then((t) => rest('GET', `profiles?id=eq.${JSON.parse(atob(t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).sub}&select=name`)).then((r) => r[0]?.name).catch(() => null)
    return { signedIn: !!(await store.get('session')).session, name, task: task?.id ?? null, onlyCopies: CONFIG.ONLY_COPIES }
  },
}
chrome.runtime.onMessage.addListener((m, from, reply) => {
  const settings = from.url?.startsWith(chrome.runtime.getURL(''))
  const fn = Object.hasOwn(actions, m.do) ? actions[m.do] : settings && Object.hasOwn(own, m.do) ? own[m.do] : null
  if (!fn) return false
  if (['job', 'call'].some((k) => m[k] !== undefined && !uuid.test(m[k]))) { reply({ error: 'Bad id' }); return false }
  Promise.resolve(fn(m, from.tab)).then((ok) => reply({ ok: ok ?? null }), (e) => reply({ error: e.message }))
  return true
})
wake()
