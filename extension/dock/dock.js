// The dock in Onshape. It shows what's going on and passes requests along. The jobs themselves live
// in Steamhub, so reloading the page or using another tab loses nothing.
{
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';')
/** Something for the background script. After an extension update the old page can't reach it any more. */
async function ask(m) {
  let r
  try { r = await chrome.runtime.sendMessage(m) } catch { throw new Error('The extension was updated. Reload this page') }
  if (!r) throw new Error('The extension did not answer. Try again')
  if (r.error) throw new Error(r.error)
  return r.ok
}

const btns = { prompt: 'b-ask', jobs: 'b-jobs', vers: 'b-vers' }
const TAG = { queued: 'Waiting', working: 'Working', asking: 'Needs you', done: 'Done', kept: 'Done', undone: 'Undone', error: "Didn't work", stopped: 'Stopped' }
const LIVE = ['queued', 'working', 'asking']
let place = null, person = {}, ready = {}, trouble = ''
let jobs = [], chat = null, sel = [], dropped = new Set(), selecting = false, open = null
let card = '', closed = new Set(), seen = new Set(), pictures = {}, vers = null, first = true

/* ---------- What's picked in Onshape ---------- */

const KIND = { FACE: 'Face', EDGE: 'Edge', VERTEX: 'Point', BODY: 'Part', PART: 'Part', FEATURE: 'Feature', INSTANCE: 'Part' }
const label = (s) => s.name || (s.featureType === 'newSketch' ? 'Sketch' : s.featureType && s.featureType[0].toUpperCase() + s.featureType.slice(1)) || KIND[String(s.entityType || s.type || '').toUpperCase()] || 'Something'
const key = (s) => s.deterministicId || s.selectionId || s.idString || label(s)
addEventListener('steamhub-dock-selection', (e) => {
  let d; try { d = JSON.parse(e.detail) } catch { return }
  if (!selecting) return
  if (d.error) { if (open === 'prompt') say("Can't read what's picked in Onshape. You can still describe it"); return }
  const next = (d.selections || []).slice(0, 60), now = next.map(key).join()
  if (now === sel.map(key).join()) return
  dropped = new Set([...dropped].filter((k) => next.some((s) => key(s) === k)))
  sel = next
  if (sel.length && open !== 'prompt' && !LIVE.includes(current()?.status)) show('prompt', false); else if (open === 'prompt') prompt()
})
setInterval(() => { if (selecting && !document.hidden) dispatchEvent(new CustomEvent('steamhub-dock-read')) }, 300)
const picked = () => sel.filter((s) => !dropped.has(key(s)))

/* ---------- Panels ---------- */

const current = () => jobs.find((j) => LIVE.includes(j.status)) || jobs.find((j) => ['done', 'error', 'undone'].includes(j.status) && !closed.has(j.id + j.status))
const paint = () => face(open || (card ? 'card' : null), btns, open, selecting)
function show(p, focus = true) {
  open = p
  if (p !== 'prompt') hush()
  if (p === 'prompt') prompt()
  if (p === 'jobs') { jobList(); todoList() }
  if (p === 'vers') versions()
  drawCard(); paint()
  if (p === 'prompt' && focus) $('ask').focus({ preventScroll: true })
}
function say(t) { $('msg').textContent = t || ''; $('msg').hidden = !t }
const keep = (el, html) => { if (el.dataset.was !== html) { el.dataset.was = html; el.innerHTML = html; return true } }
// What these mean is in CHECKS in supabase/functions/mcp/cad.ts.
const CHECKS = ['Check my subsystem', 'Go over my checklist']
function prompt() {
  const p = picked()
  keep($('chips'), p.length ? p.slice(0, 12).map((s, i) => `<span class="chip">${esc(label(s))}<button data-un="${i}" aria-label="Remove ${esc(label(s))}">${IC.x}</button></span>`).join('') + (p.length > 12 ? `<span class="soft">and ${p.length - 12} more</span>` : '') : `<span class="soft">${selecting ? 'Nothing picked yet. Click something in Onshape.' : 'Turn on Select to point at something.'}</span>`)
  const need = !ready.signedIn ? 'Sign in to Steamhub first' : !ready.task ? "Claude isn't connected yet" : ''
  keep($('tries'), need ? `<span class="soft">${need}</span><button class="try" data-set>Open settings</button>` : CHECKS.map((t, i) => `<button class="try" data-check="${i}">${t}</button>`).join(''))
  const n = jobs.filter((j) => j.chat_id === chat).length
  $('thread').textContent = chat && n ? `Same chat, ${n} ${n === 1 ? 'job' : 'jobs'} so far` : 'Starts a new chat'
}
$('chips').onclick = (e) => { const i = e.target.closest('[data-un]')?.dataset.un; if (i !== undefined) { dropped.add(key(picked()[i])); prompt() } }
$('tries').onclick = (e) => {
  const i = e.target.closest('[data-check]')?.dataset.check
  if (i !== undefined) return send(CHECKS[i])
  if (e.target.closest('[data-set]')) ask({ do: 'options' }).catch((x) => say(x.message))
}
const typed = () => $('line').toggleAttribute('data-ready', !!$('ask').value.trim())
$('ask').oninput = () => { hush(); typed(); say() }
$('ask').onkeydown = (e) => { if (e.key === 'Enter' && !e.isComposing) send() }
$('send').onclick = () => send()

// Talking instead of typing. Chrome writes what it hears into the box, and it's only sent when you send it.
const Speech = globalThis.webkitSpeechRecognition
let hearing = null
$('mic').hidden = !Speech
function heard(r) {
  hearing = r
  $('line').toggleAttribute('data-hearing', !!r); $('mic').ariaPressed = String(!!r); $('mic').ariaLabel = r ? 'Stop listening' : 'Talk'
  $('ask').placeholder = r ? 'Listening' : 'Ask about this design'
}
/** Stops at once. What's in the box stays, and nothing is added to it any more. */
function hush() { const r = hearing; if (r) { heard(null); r.abort() } }
$('mic').onclick = () => {
  $('ask').focus({ preventScroll: true })
  // The last words are still on their way, so this waits for them.
  if (hearing) return hearing.stop()
  const r = new Speech(), before = $('ask').value.trim()
  r.lang = 'en-US'; r.continuous = true; r.interimResults = true
  r.onresult = (e) => {
    if (hearing !== r) return
    const said = [...e.results].map((x) => x[0].transcript.trim()).filter(Boolean).join(' ')
    $('ask').value = before ? before + ' ' + said : said
    $('ask').scrollLeft = $('ask').scrollWidth; typed()
  }
  r.onerror = (e) => {
    if (hearing !== r || ['no-speech', 'aborted'].includes(e.error)) return
    say({ 'not-allowed': "Chrome doesn't let Onshape use the microphone. Click the icon left of the address and allow it", 'audio-capture': "Chrome can't find a microphone", network: 'Talking needs the internet, and Chrome could not reach it' }[e.error] || "Couldn't hear that. Try again")
  }
  r.onend = () => { if (hearing === r) heard(null) }
  say(); heard(r)
  try { r.start() } catch { heard(null); say("Couldn't start listening. Try again") }
}
$('b-select').onclick = () => { selecting = !selecting; if (!selecting) { sel = []; dropped.clear() } if (selecting) show('prompt', false); else if (open === 'prompt') show(null); else paint() }
$('b-ask').onclick = () => show(open === 'prompt' ? null : 'prompt')
$('b-jobs').onclick = () => show(open === 'jobs' ? null : 'jobs')
$('b-vers').onclick = () => { if (open === 'vers') return show(null); vers = null; show('vers') }
$('b-new').onclick = () => { chat = null; show('prompt'); say('New chat. Claude still sees its past edits and your saved answers.') }

let sending = false
async function request(text, what = picked()) {
  if (!place) throw new Error("Onshape hasn't said which document this is yet. Try again in a moment")
  if (place.wvm !== 'w') throw new Error("This is a saved version, and Claude checks the workspace. Open that first")
  const r = await ask({ do: 'send', text, picked: what, place: here(), chat, person })
  for (const j of jobs) if (j.status === 'done') ask({ do: 'set', job: j.id, from: ['done'], to: { status: 'kept' } }).catch(() => {})
  chat = r.chat
  jobs = [r.job, ...jobs.filter((j) => j.id !== r.job.id)]
  refresh()
}
async function send(check) {
  hush()
  const text = check || $('ask').value.trim()
  if (!text) { $('ask').focus(); return say('Write a question first, or pick a check.') }
  if (sending) return
  sending = true
  try { await request(text); if (!check) $('ask').value = ''; typed(); show(null) } catch (e) { say(e.message) }
  sending = false
}

/* ---------- The card for the job that's on now ---------- */

const btn = (a, t, main) => `<button class="go${main ? ' go--main' : ''}" data-a="${a}">${esc(t)}</button>`
const mark = (j) => `<span class="tag" data-k="${j.status}">${['done', 'kept'].includes(j.status) ? IC.check : ''}${TAG[j.status]}</span>`
// Taking back an earlier request's edit is a change too.
const edited = (j) => j.calls.some((c) => c.status === 'done' && !c.undone_at && (c.kind === 'edit' || (c.kind === 'undo' && !j.calls.some((x) => x.id === c.edit))))
function drawCard() {
  const j = current(), c = $('card')
  if (!j) { card = ''; return }
  const id = [j.id, j.status, j.status === 'asking' ? JSON.stringify(j.question) : j.status === 'done' ? j.result + !!pictures[j.id] + edited(j) : '', j.result, trouble].join('|')
  const run = ['queued', 'working'].includes(j.status)
  c.dataset.w = run ? 400 : j.status === 'asking' ? 500 : 480
  if (run) {
    if (card !== id) c.innerHTML = `<div class="run"><div class="orb"><i></i><i></i><i></i></div><div><b>${esc(j.text)}</b><span class="stepname"></span></div>${btn('stop', 'Stop')}</div>`
    card = id
    const step = trouble || (j.status === 'queued' ? 'Starting Claude' : j.step || 'Thinking')
    const old = c.querySelector('.stepname'); if (old.textContent !== step) { const s = document.createElement('span'); s.className = 'stepname'; s.textContent = step; old.replaceWith(s) }
    return
  }
  if (card === id) return
  card = id
  let h = `<div class="jobhead"><h3>${esc(j.text)}</h3>${mark(j)}</div>`
  if (j.status === 'asking') {
    const q = j.question || {}
    h += `<p class="text">${esc(q.ask)}</p>`
    if (q.rows) h += `<div class="list">${q.rows.map((r, i) => `<div class="ver"><span style="padding-top:6px">${i + 1}</span><span>${r.was ? `<small>${esc(r.was)}</small>` : ''}<input class="field" data-r="${i}" data-c="name" aria-label="Name" value="${esc(r.name)}"><input class="field" data-r="${i}" data-c="description" aria-label="Description" value="${esc(r.description)}"></span></div>`).join('')}</div>`
    h += `<div class="acts">${(q.options || []).map((o, i) => btn('o' + i, o, !i)).join('')}${btn('stop', 'Stop')}</div><div class="own"><input id="own" autocomplete="off" placeholder="Or write your own answer" aria-label="Your answer">${btn('own', 'Answer')}</div>`
  }
  if (j.status === 'done') {
    const p = pictures[j.id]
    if (p?.before && p?.after) h += `<div class="cmp"><img src="${esc(p.before)}" alt="The part before"><img src="${esc(p.after)}" alt="The part after"><span>Before</span><span>After</span><u>${IC.sides}</u><input type="range" min="0" max="100" value="50" aria-label="Compare before and after"></div>`
    h += `<p class="text">${esc(j.result)}</p><div class="acts">${edited(j) ? btn('keep', 'Keep', 1) + btn('undo', 'Undo') : btn('keep', 'Got it', 1)}${j.chat?.url ? btn('chat', 'Open chat') : ''}</div>`
  }
  if (j.status === 'undone') h += `<p class="text">Claude's edits are taken back. Later edits stay.</p><div class="acts">${btn('redo', 'Bring it back')}${btn('shut', 'Close')}</div>`
  if (j.status === 'error') h += `<p class="text">${esc(j.result || "Claude didn't start.")}</p><div class="acts">${btn('retry', 'Try again', 1)}${/settings/.test(j.result) ? btn('settings', 'Open settings') : ''}${btn('shut', 'Close')}</div>`
  c.innerHTML = h
  const cmp = c.querySelector('.cmp')
  if (cmp) { const r = cmp.querySelector('input'); r.oninput = () => cmp.style.setProperty('--p', r.value + '%'); cmp.style.setProperty('--p', '50%') }
}
$('card').onclick = (e) => { const a = e.target.closest('[data-a]')?.dataset.a, j = current(); if (a && j) act(j, a).catch((x) => note(j, x.message)) }
$('card').onkeydown = (e) => { if (e.key === 'Enter' && e.target.id === 'own') act(current(), 'own').catch((x) => note(current(), x.message)) }
/** A problem with a button, shown right under it. */
function note(j, text, again) {
  const c = $(open === 'jobs' ? 'jobs' : 'card'); c.querySelector('.oops')?.remove()
  const p = document.createElement('p'); p.className = 'oops'; p.style.marginTop = '10px'; p.textContent = text + ' '; p.setAttribute('role', 'alert')
  if (again) { const b = document.createElement('button'); b.className = 'try'; b.textContent = 'Undo anyway'; b.onclick = () => act(j, 'force').catch((x) => note(j, x.message)); p.append(b) }
  c.append(p); paint()
}
const put = (j, from, to) => ask({ do: 'set', job: j.id, from, to }).then((ok) => { if (ok) Object.assign(j, to); refresh() })
async function act(j, a) {
  if (/^o\d$/.test(a) || a === 'own') {
    const text = a === 'own' ? $('own').value.trim() : j.question.options[+a[1]]
    if (!text) return $('own').focus()
    const rows = j.question.rows?.map((r, i) => ({ ...r, ...Object.fromEntries([...$('card').querySelectorAll(`[data-r="${i}"]`)].map((x) => [x.dataset.c, x.value])) }))
    return put(j, ['asking'], { answer: { text, ...(rows ? { rows } : {}) }, status: 'working', step: 'Reading your answer' })
  }
  if (a === 'stop') return put(j, LIVE, { status: 'stopped', step: null, question: null })
  if (a === 'keep') { await put(j, ['done'], { status: 'kept' }); if (selecting) show('prompt', false); return }
  if (a === 'shut') { closed.add(j.id + j.status); return refresh() }
  if (a === 'chat') { if (/^https:\/\/claude\.ai\//.test(j.chat?.url)) window.open(j.chat.url, '_blank', 'noopener'); return }
  if (a === 'retry') { await ask({ do: 'retry', job: j.id }); j.status = 'queued'; return refresh() }
  if (a === 'settings') return ask({ do: 'options' })
  if (['undo', 'force', 'redo'].includes(a)) return turn(j, a === 'redo', a === 'force')
}

/* ---------- Doing things in Onshape ---------- */

// One thing at a time, so two edits never meet.
let line = Promise.resolve()
const queue = (fn) => { const p = line.then(fn); line = p.catch(() => {}); return p }

/** Takes a whole job back, last edit first, or brings it back in the order it was made. */
const turn = (j, forward, force) => queue(async () => {
  if (LIVE.includes(j.status)) throw new Error('Claude is still working on this one')
  const list = await ask({ do: 'undos', job: j.id, undone: forward })
  if (!list.length) throw new Error('There is nothing to undo in this one')
  if (list.some((c) => !c.undo)) throw new Error("This one can't be brought back. Onshape's daily limit was used up, so there was no full copy to keep. Ask Claude to do it again")
  note(j, forward ? 'Bringing it back...' : 'Taking it back...')
  let back
  const save = async (r, set = {}) => {
    for (const [i, c] of list.entries()) await ask({ do: 'call', call: c.id, set: { undo: r.records[i], ...set } })
    if (r.ids.length) await ask({ do: 'renamed', did: j.did, ids: r.ids })
  }
  try { back = await Onshape.revertAll(list.map((c) => c.undo), force) } catch (e) {
    if (e.records) await save(e)
    // A chamfer that comes back has new edges in Onshape, and mates on the old ones can't find them.
    const broke = forward && e.message.match(/^This would break (.+), which was made later/)
    if (broke) { note(j, `This one can't be brought back, because it would break ${broke[1].split(', ').filter((x) => !x.startsWith('"Claude: point')).join(', ') || 'mates in the assembly'}. Nothing changed. Ask Claude to do it again`); return }
    note(j, e.message, !force && /Someone changed/.test(e.message)); return
  }
  const at = new Date().toISOString()
  await save(back)
  // An edit of an earlier request that this one took back goes the other way.
  for (const c of list) { await ask({ do: 'call', call: c.id, set: { undone_at: !forward !== !!c.by ? at : null } }); if (c.by) await ask({ do: 'call', call: c.by, set: { undone_at: forward ? null : at } }) }
  closed.delete(j.id + 'undone')
  await put(j, ['done', 'kept', 'undone', 'stopped'], { status: forward ? 'kept' : 'undone' })
})

const shot = () => Onshape.picture({ w: 960, h: 360 }).then((x) => 'data:image/png;base64,' + x).catch(() => null)
const fixed = new Set()
/** Something Claude asked for. The answer always gets back to Steamhub, also when it fails. */
const run = (c) => queue(async () => {
  let set
  try {
    if (Onshape.here()?.did !== c.did) throw new Error('That document is not open in this tab any more')
    if (c.kind === 'look') set = { status: 'done', result: (await Onshape.look(c.op, c.args)) ?? null }
    else if (c.kind === 'edit') {
      if (!fixed.has(c.job_id)) { fixed.add(c.job_id); if (!(await ask({ do: 'pictures', job: c.job_id }))?.before) { const before = await shot(); if (before) await ask({ do: 'set', job: c.job_id, from: LIVE, to: { before } }) } }
      const r = await Onshape.edit(c.op, c.args)
      set = { status: 'done', result: r.result, undo: r.undo }
    } else {
      const e = await ask({ do: 'undoOf', call: c.args.edit })
      if (!e?.undo || e.undone_at) throw new Error('That edit is already undone')
      const back = await Onshape.revert(e.undo)
      await ask({ do: 'call', call: e.id, set: { undo: back, undone_at: new Date().toISOString() } })
      set = { status: 'done', result: { undone: true } }
    }
  } catch (e) { set = { status: 'failed', error: e.message } }
  await ask({ do: 'call', call: c.id, set: { ...set, done_at: new Date().toISOString() } })
})

async function finish(j) { // the after picture, once
  if (seen.has(j.id) || !j.calls.some((c) => c.kind === 'edit' && c.status === 'done')) return
  seen.add(j.id)
  if (j.status === 'done') ask({ do: 'changed', did: j.did }).catch(() => {})
  let p = await ask({ do: 'pictures', job: j.id }).catch(() => null)
  if (p?.before && !p.after) { const after = await queue(shot); if (after) { await ask({ do: 'set', job: j.id, from: ['done', 'kept'], to: { after } }).catch(() => {}); p = { ...p, after } } }
  if (p?.before && p.after) { pictures[j.id] = p; refresh() }
}

/* ---------- Jobs and versions ---------- */

// The subsystem's Changes and your open tasks, from Steamhub. One you tick stays in the list until it's opened again, so a wrong tick is easy to take back.
let todos = null
const day = (d) => new Date(d + 'T00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
function todoList() {
  ask({ do: 'todos', person: person.person_id, place }).then((t) => { todos = t }, (e) => { todos = e.message }).then(() => { if (open === 'jobs') { jobList(); paint() } })
}
const todoRows = () => {
  if (!todos) return '<p class="soft" style="margin-top:5px">Reading your list…</p>'
  if (typeof todos === 'string') return `<p style="margin-top:5px">${esc(todos)}</p>`
  if (!todos.length) return '<p class="soft" style="margin-top:5px">No open changes or tasks for you in Steamhub.</p>'
  const today = new Date().toLocaleDateString('en-CA')
  return `<div class="list todo">${todos.map((t) => `<label><input type="checkbox" data-t="${t.id}"${t.off ? ' checked' : ''}><span>${esc(t.title)}<small>${esc([t.group?.name, t.from, t.due_on && (t.due_on < today && !t.off ? `late, was due ${day(t.due_on)}` : `due ${day(t.due_on)}`)].filter(Boolean).join(', '))}</small></span></label>`).join('')}</div>`
}
$('jobs').onchange = async (e) => {
  const t = Array.isArray(todos) && todos.find((x) => x.id === e.target.dataset.t)
  if (!t) return
  t.off = e.target.checked
  try { await ask({ do: 'tick', id: t.id, status: t.off ? 'done' : t.status, change: t.change, task: t.task }) } catch (x) { t.off = !t.off; $('jobs').dataset.was = ''; jobList(); note(null, x.message) }
}
function jobList() {
  const b = (j, a, t) => `<button class="go" data-j="${j.id}" data-a="${a}">${t}</button>`
  const r = Onshape.reads(), low = r && (r.until > Date.now() || (!r.until && r.left < 25))
  const limit = low ? `<p class="soft" style="margin-top:5px">${r.until ? `Onshape's daily limit for full reads is used up until ${new Date(r.until).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}. Most edits still work.` : `Onshape gives ${r.left} more full reads today.`}</p>` : ''
  keep($('jobs'), '<h3>To-do</h3>' + todoRows() + '<h3 class="next">Asked Claude</h3>' + limit + (jobs.length ? `<div class="list">${jobs.map((j) => `<div><span>${esc(j.text)}<small>${esc(j.status === 'asking' ? 'Waiting for your answer' : j.result || j.step || j.picked.map(label).join(', ') || 'Nothing picked')}</small></span>${mark(j)}${j.status === 'asking' ? b(j, 'see', 'Answer') : j.status === 'undone' ? b(j, 'redo', 'Bring back') : !LIVE.includes(j.status) && edited(j) ? b(j, 'undo', 'Undo') : ''}</div>`).join('')}</div>` : '<p class="soft" style="margin-top:5px">Everything you ask Claude for in this document shows up here.</p>'))
}
$('jobs').onclick = (e) => { const b = e.target.closest('[data-j]'); if (!b) { const s = e.target.closest('.list:not(.todo) small'); if (s) { s.classList.toggle('all'); paint() } return } const j = jobs.find((x) => x.id === b.dataset.j); if (b.dataset.a === 'see') return show(null); act(j, b.dataset.a).catch((x) => note(j, x.message)) }
function versions() {
  const el = $('vers')
  if (!vers) {
    keep(el, '<h3>Versions</h3><p class="soft" style="margin-top:5px">Reading the versions…</p>')
    Onshape.versions().then((v) => { vers = v.filter((x) => x.name !== 'Start').reverse() }, (e) => { vers = e.message }).then(() => { if (open === 'vers') { versions(); paint() } })
    return
  }
  if (typeof vers === 'string') return keep(el, `<h3>Versions</h3><p style="margin-top:5px">${esc(vers)}</p>`)
  keep(el, `<h3>Versions</h3>` + (vers.length ? `<div class="list">${vers.map((v) => `<div><span>${esc(v.name)}<small>${esc(v.description || 'No description')}</small></span></div>`).join('')}</div><div class="acts"><button class="go go--main" data-names>Suggest names</button></div>` : '<p class="soft" style="margin-top:5px">No saved versions yet.</p>'))
}
$('vers').onclick = async (e) => {
  if (!e.target.closest('[data-names]')) return
  try { await request('Suggest names for the versions', []); show(null) } catch (x) { $('vers').querySelector('.oops')?.remove(); const p = document.createElement('p'); p.className = 'oops'; p.style.marginTop = '10px'; p.textContent = x.message; $('vers').append(p); paint() }
}

/* ---------- Staying up to date ---------- */

function refresh() {
  const j = current()
  // Results and questions show by themselves, but never on top of something you're typing.
  if (open === 'prompt' && j && ['asking', 'done', 'error'].includes(j.status) && !$('ask').value && !closed.has('shown' + j.id + j.status)) open = null
  if (j && !open) closed.add('shown' + j.id + j.status)
  if (j?.status === 'done') finish(j)
  if (open === 'jobs') jobList()
  if (open === 'prompt') prompt()
  const n = jobs.filter((x) => LIVE.includes(x.status)).length, had = $('b-jobs').querySelector('.count')
  if (!n) had?.remove(); else if (had) had.textContent = n; else $('b-jobs').insertAdjacentHTML('beforeend', `<span class="count">${n}</span>`)
  drawCard(); paint()
}
chrome.runtime.onMessage.addListener((m, from, reply) => {
  if (m.do === 'jobs') {
    jobs = m.jobs; trouble = ''
    // Old results from before this page was opened stay in Jobs and don't pop up.
    if (first) { first = false; for (const j of jobs) if (['done', 'error', 'undone'].includes(j.status)) closed.add(j.id + j.status) }
    refresh()
  }
  if (m.do === 'trouble') { trouble = m.text; refresh() }
  if (m.do === 'run') { reply(true); run(m.call) }
})

const here = () => ({ ...place, ...person })
let last = ''
/** Onshape changes page without reloading, so look at the address now and then. */
async function look() {
  const h = Onshape.here(), now = JSON.stringify(h)
  if (now === last) return
  const old = last && JSON.parse(last)
  last = now
  if (!h) { place = null; host.hidden = true; ask({ do: 'here', place: null }).catch(() => {}); return }
  host.hidden = false
  if (old?.did !== h.did) { jobs = []; chat = null; first = true; sel = []; vers = null; pictures = {}; show(null) }
  try {
    const p = await Onshape.place()
    if (JSON.stringify(Onshape.here()) !== now) return
    place = p
    ready = await ask({ do: 'here', place: here() })
    if (ready.signedIn && !('person_name' in person)) { person = await ask({ do: 'person', ...(await Onshape.who()) }); await ask({ do: 'here', place: here() }) }
  } catch (e) { trouble = e.message; if (!place) last = '' }
  refresh()
}
// Coming back from the settings page: check the sign-in again.
document.addEventListener('visibilitychange', () => { if (!document.hidden) last = last && last + ' ' })

/* ---------- Putting it on the page ---------- */

// Onshape has one-letter shortcuts, so what's typed here must not reach it.
for (const k of ['keydown', 'keyup', 'keypress']) host.addEventListener(k, (e) => e.stopPropagation())
root.addEventListener('keydown', (e) => { if (e.key === 'Escape' && open) show(null) })
document.documentElement.append(host)
const grow = new ResizeObserver(paint); for (const id of PANELS) grow.observe($(id))
addEventListener('resize', () => { fit(); paint() })
fit(); paint()
setInterval(look, 1500); look()
}
