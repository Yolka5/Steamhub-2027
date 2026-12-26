import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useGroupSeason } from '../../components/cal'
import { Icon } from '../../components/Icon'
import { Select } from '../../components/Select'
import { LoadError, useBusy, useToast } from '../../components/ui'
import { useWho } from '../../lib/auth'
import { firstName, groupOrder, sectionName, todayIso, type CalGroup } from '../../lib/cal'
import { addChanges, changesPath, createReview, sameKey } from '../../lib/changes'
import { docIdFrom, driveKey, driveReady, fileKey, pickFromDrive, readDocx, splitMeeting, textKey, type MeetingSplit } from '../../lib/meeting'
import { supabase } from '../../lib/supabase'
import { putRows, useCal, type Cal } from '../../lib/useCal'
import { usePeople } from '../../lib/useMfg'
import { count } from '../../lib/words'
import { Indicator } from '../../components/Indicator'
import { tr } from '../../lib/i18n'

// Import meeting (CHANGES.md): a meeting summary in, each group's changes out. Claude reads the doc
// and sorts its changes by group; the person checks every line, can fix it, move it or drop it, and
// nothing reaches anyone's list until Save.

type Source = 'drive' | 'link' | 'file' | 'text'
const SOURCES: [Source, string][] = [
  ['drive', 'Google Drive'],
  ['link', 'Link'],
  ['file', '.docx file'],
  ['text', 'Text'],
]

interface Line {
  id: string
  text: string
  /** null: Claude wasn't sure, the person picks. */
  group: string | null
}

interface Draft {
  key: string
  name: string
  title: string
  day: string
  lines: Line[]
  /** Lines the doc gave that are already in the lists. */
  skipped: number
}

const DRAFT = 'meeting-draft'
const uid = () => Math.random().toString(36).slice(2, 10)

function readDraft(): Draft | null {
  try {
    return JSON.parse(sessionStorage.getItem(DRAFT) ?? 'null') as Draft | null
  } catch {
    return null
  }
}
function saveDraft(d: Draft | null) {
  try {
    if (d) sessionStorage.setItem(DRAFT, JSON.stringify(d))
    else sessionStorage.removeItem(DRAFT)
  } catch {
    /* a private window: the check just isn't kept if the page reloads */
  }
}

export default function ImportMeeting() {
  const [params] = useSearchParams()
  const from = params.get('g')
  const season = useGroupSeason(from)
  const cal = useCal(season)
  // A check in progress survives a reload, so Claude's work isn't paid for twice.
  const [draft, setDraftState] = useState<Draft | null>(readDraft)
  const setDraft = (d: Draft | null) => {
    setDraftState(d)
    saveDraft(d)
  }
  const back = from ? changesPath(from) : '/calendar'

  return (
    <div className="page page--narrow cal-page imp">
      <div className="page__head">
        <h1 className="page__title">Import meeting</h1>
      </div>
      {cal.error && !cal.groups.length ? (
        <LoadError onRetry={cal.reload} />
      ) : cal.loading ? (
        <p className="soft">Loading</p>
      ) : draft ? (
        <Check draft={draft} setDraft={setDraft} cal={cal} back={back} />
      ) : (
        <Pick cal={cal} season={season} onRead={setDraft} />
      )}
    </div>
  )
}

// ---------- Step 1: where the doc comes from ----------

function Pick({ cal, season, onRead }: { cal: Cal; season: number | null; onRead: (d: Draft) => void }) {
  const toast = useToast()
  const [source, setSource] = useState<Source>(driveReady() ? 'drive' : 'link')
  const [link, setLink] = useState('')
  const [text, setText] = useState('')
  const [reading, setReading] = useState<string | null>(null)
  const [busy, run] = useBusy()
  const [needsPick, setNeedsPick] = useState<string | null>(null)

  /** Claude's split, minus lines this doc already gave, as a check to go through. */
  const toDraft = (res: MeetingSplit, key: string, name: string): Draft => {
    const already = new Set(
      cal.changes.filter((c) => cal.reviews.some((r) => r.id === c.review_id && r.doc_key === key)).map((c) => sameKey(c.text)),
    )
    let skipped = 0
    const lines: Line[] = []
    const keep = (t: string, group: string | null) => {
      if (already.has(sameKey(t))) skipped++
      else lines.push({ id: uid(), text: t, group })
    }
    for (const g of res.groups) for (const t of g.changes) keep(t, g.group_id)
    for (const t of res.unsure) keep(t, null)
    const earlier = cal.reviews.find((r) => r.doc_key === key)
    return { key, name, title: earlier?.title ?? (res.title || name || 'Meeting'), day: earlier?.held_on ?? (res.held_on || todayIso()), lines, skipped }
  }

  const read = (input: { text?: string; doc_id?: string }, key: string, name: string) =>
    run(async () => {
      setNeedsPick(null)
      setReading(name || 'the meeting')
      const res = await splitMeeting({ ...input, doc_key: key, doc_name: name, season })
      setReading(null)
      if (res.code === 'not_public' && input.doc_id) return setNeedsPick(input.doc_id)
      if (res.error) return toast(res.error)
      onRead(toDraft(res.data!, key, name))
    })

  const fromDrive = async (fileId?: string) => {
    try {
      const doc = await pickFromDrive(fileId)
      if (doc) read({ text: doc.text }, driveKey(doc.id), doc.name)
    } catch (e) {
      toast((e as Error).message)
    }
  }

  const fromLink = () => {
    const id = docIdFrom(link)
    if (!id) return toast('Paste the link from the address bar of the Google Doc')
    read({ doc_id: id }, driveKey(id), '')
  }

  const fromFile = async (f: File | undefined) => {
    if (!f) return
    if (!/\.docx$/i.test(f.name)) return toast('Pick a .docx file. In Google Docs: File, Download, Microsoft Word.')
    try {
      const t = await readDocx(await f.arrayBuffer())
      const name = f.name.replace(/\.docx$/i, '')
      read({ text: t }, fileKey(f.name), name)
    } catch {
      toast("That file couldn't be read. Is it a Word document?")
    }
  }

  const fromText = async () => {
    if (text.trim().length < 10) return toast('Paste the meeting summary first')
    read({ text }, await textKey(text), '')
  }

  if (reading)
    return (
      <div className="imp-reading" role="status" aria-live="polite">
        <p className="strong">Claude is reading {reading === 'the meeting' ? tr('the meeting') : <bdi dir="auto">{reading}</bdi>}…</p>
        <p className="soft small">It sorts every change under its group. This takes about half a minute.</p>
      </div>
    )

  return (
    <>
      <p className="soft imp-lead">Claude reads the meeting summary and gives each group its changes. You check every line before anything is saved.</p>
      <div className="picks picks--seg imp-src" role="tablist" aria-label="Where the summary is">
        <Indicator />
        {SOURCES.map(([k, label]) => (
          <button key={k} type="button" role="tab" className="pick" aria-selected={source === k} onClick={() => setSource(k)}>
            {label}
          </button>
        ))}
      </div>

      {source === 'drive' &&
        (driveReady() ? (
          <div className="imp-box">
            <p className="soft small">Pick the doc in Google's own window. Steamhub only gets the file you pick, nothing else in your Drive.</p>
            <button type="button" className="q-btn q-btn--main" onClick={() => fromDrive()}>
              {busy ? 'Reading…' : 'Pick from Drive'}
            </button>
          </div>
        ) : (
          <div className="imp-box">
            <p className="strong">Google Drive isn't connected yet</p>
            <p className="soft small">An admin adds Steamhub's Google keys once. Until then, use a link, a .docx file or the text.</p>
          </div>
        ))}

      {source === 'link' && (
        <form
          className="imp-box"
          onSubmit={(e) => {
            e.preventDefault()
            fromLink()
          }}
        >
          <label className="imp-label">
            <span className="soft small">Google Docs link</span>
            <input className="field" value={link} onChange={(e) => setLink(e.target.value)} placeholder="docs.google.com/document/d/…" inputMode="url" autoComplete="off" />
          </label>
          <p className="soft small">
            {driveReady()
              ? "Works right away when the doc is open to anyone with the link. A private doc opens Google's window, so you allow that one file."
              : 'Works when the doc is open to anyone with the link. For a private doc, download it as .docx or copy the text.'}
          </p>
          <button type="submit" className="q-btn q-btn--main">
            {busy ? 'Reading…' : 'Read it'}
          </button>
          {needsPick && (
            <div className="imp-note" role="alert">
              <p>This doc is private, so Steamhub can't open it by itself.</p>
              {driveReady() ? (
                <button type="button" className="q-btn" onClick={() => fromDrive(needsPick)}>
                  Allow it in Google
                </button>
              ) : (
                <p className="soft small">In the doc: Share, then anyone with the link can view. Or use File, Download, Microsoft Word and pick the file here.</p>
              )}
            </div>
          )}
        </form>
      )}

      {source === 'file' && (
        <div className="imp-box">
          <p className="soft small">In Google Docs: File, Download, Microsoft Word (.docx). The file is read on this device.</p>
          <label className="q-btn q-btn--main imp-file">
            <Icon name="upload" size={18} />
            {busy ? 'Reading…' : 'Choose a .docx file'}
            <input type="file" accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document" hidden onChange={(e) => fromFile(e.target.files?.[0]).then(() => (e.target.value = ''))} />
          </label>
        </div>
      )}

      {source === 'text' && (
        <form
          className="imp-box"
          onSubmit={(e) => {
            e.preventDefault()
            fromText()
          }}
        >
          <label className="imp-label">
            <span className="soft small">Meeting summary</span>
            <textarea className="field imp-text" dir="auto" rows={10} value={text} onChange={(e) => setText(e.target.value)} placeholder={'אינטייק:\n1. פלטה 3001 מ-5 מ"מ ל-3\n2. להזיז את הבלוק 10 מ"מ למעלה'} />
          </label>
          <button type="submit" className="q-btn q-btn--main">
            {busy ? 'Reading…' : 'Read it'}
          </button>
        </form>
      )}
    </>
  )
}

// ---------- Step 2: check every line, then save ----------

function Check({ draft, setDraft, cal, back }: { draft: Draft; setDraft: (d: Draft | null) => void; cal: Cal; back: string }) {
  const toast = useToast()
  const who = useWho()
  const navigate = useNavigate()
  const { people } = usePeople()
  const [busy, run] = useBusy()
  const groups = useMemo(() => [...cal.groups].sort(groupOrder), [cal.groups])
  const lead = (g: CalGroup) => firstName(people.find((p) => p.id === g.lead_id)?.name)
  const options = useMemo(() => groups.map((g) => ({ value: g.id, label: g.name, group: sectionName(g.team) })), [groups])

  const set = (patch: Partial<Draft>) => setDraft({ ...draft, ...patch })
  const setLine = (id: string, patch: Partial<Line>) => set({ lines: draft.lines.map((l) => (l.id === id ? { ...l, ...patch } : l)) })
  const drop = (id: string) => set({ lines: draft.lines.filter((l) => l.id !== id) })
  // A line Claude missed: an empty one in that group (or with no group yet), right after `after`.
  const [focusId, setFocusId] = useState<string | null>(null)
  const addLine = (group: string | null, after?: string) => {
    const line: Line = { id: uid(), text: '', group }
    const at = after ? draft.lines.findIndex((l) => l.id === after) + 1 : draft.lines.length
    set({ lines: [...draft.lines.slice(0, at), line, ...draft.lines.slice(at)] })
    setFocusId(line.id)
  }

  // An empty line with no group is just a line nobody typed in yet: it doesn't block Save.
  const unsure = draft.lines.filter((l) => !l.group && l.text.trim())
  const unplaced = draft.lines.filter((l) => !l.group)
  const used = groups.filter((g) => draft.lines.some((l) => l.group === g.id))
  const total = draft.lines.filter((l) => l.text.trim()).length

  // Leaving the check: confirm only when there's something to lose.
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (draft.lines.length) e.preventDefault()
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [draft.lines.length])

  const save = () =>
    run(async () => {
      if (!who) return
      if (unsure.length) return toast(`Pick a group for the ${count(unsure.length, 'line')} under Not sure where, or delete ${unsure.length === 1 ? 'it' : 'them'}`)
      if (!draft.title.trim()) return toast('Name the meeting first')
      if (!total) return toast('Nothing to save. Every line was deleted.')
      let saved = 0
      let into = 0
      for (const g of used) {
        const lines = draft.lines.filter((l) => l.group === g.id).map((l) => l.text.trim()).filter(Boolean)
        if (!lines.length) continue
        let review = cal.reviews.find((r) => r.group_id === g.id && r.doc_key === draft.key)
        if (!review) {
          const r = await createReview({ group_id: g.id, title: draft.title.trim(), held_on: draft.day || todayIso(), doc_key: draft.key, doc_name: draft.name || null, source: 'meeting' })
          if (r.error) return toast(`${g.name}: ${r.error}`)
          review = r.data!
          putRows('change_reviews', [review])
        }
        const res = await addChanges(g, review.id, lines, who, { reviewTitle: draft.title.trim() })
        if (res.error) return toast(`${g.name}: ${res.error}. The groups before it were saved.`)
        putRows('changes', res.data!)
        saved += res.data!.length
        into++
        // Saved groups leave the check, so a retry after an error doesn't save them twice.
        draft = { ...draft, lines: draft.lines.filter((l) => l.group !== g.id) }
        setDraft(draft)
      }
      await supabase.from('change_imports').insert({ doc_key: draft.key, doc_name: draft.name || draft.title, lines: saved })
      setDraft(null)
      toast(`${count(saved, 'change')} saved to ${count(into, 'group')}`)
      navigate(back)
    })

  if (!draft.lines.length)
    return (
      <div className="imp-box">
        <p className="strong">{draft.skipped ? 'Nothing new in this doc' : 'No changes found'}</p>
        <p className="soft small">
          {draft.skipped
            ? `All ${count(draft.skipped, 'change')} in it ${draft.skipped === 1 ? 'is' : 'are'} already in the lists.`
            : "Claude didn't find anything a group has to do in it. Check it's the right doc."}
        </p>
        <button type="button" className="q-btn" onClick={() => setDraft(null)}>
          Import another
        </button>
      </div>
    )

  const lineRow = (l: Line) => (
    <li key={l.id} className="imp-line">
      <input
        className="field imp-line__text"
        dir="auto"
        value={l.text}
        autoFocus={l.id === focusId}
        onChange={(e) => setLine(l.id, { text: e.target.value })}
        onKeyDown={(e) => {
          // Enter opens the next line in the same group, as typing live does.
          if (e.key === 'Enter') {
            e.preventDefault()
            if (l.text.trim()) addLine(l.group, l.id)
          }
        }}
        placeholder="Plate 3001 from 5 mm to 3"
        aria-label="Change"
        enterKeyHint="next"
      />
      <Select className="imp-line__group" value={l.group ?? ''} options={options} placeholder="Pick a group" label={`Group for: ${l.text}`} onChange={(v) => setLine(l.id, { group: v || null })} />
      <button type="button" className="icon-btn" aria-label={`Delete: ${l.text}`} onClick={() => drop(l.id)}>
        <Icon name="close" size={16} />
      </button>
    </li>
  )

  return (
    <>
      <p className="soft imp-lead">
        {count(total, 'change')} for {count(used.filter((g) => draft.lines.some((l) => l.group === g.id && l.text.trim())).length, 'group')}
        {draft.name ? (
          <>
            {' '}
            from “<bdi dir="auto">{draft.name}</bdi>”
          </>
        ) : null}
        .{draft.skipped > 0 && ` ${count(draft.skipped, 'line')} already in the lists ${draft.skipped === 1 ? 'was' : 'were'} left out.`} Fix, move or delete anything before saving.
      </p>

      <div className="imp-meta">
        <label className="imp-label">
          <span className="soft small">Meeting</span>
          <input className="field" dir="auto" value={draft.title} onChange={(e) => set({ title: e.target.value })} />
        </label>
        <label className="imp-label imp-label--day">
          <span className="soft small">Day</span>
          <input className="field" type="date" value={draft.day} onChange={(e) => set({ day: e.target.value })} />
        </label>
      </div>

      {unplaced.length > 0 && (
        <section className="imp-group imp-group--unsure">
          <h2 className="imp-group__name">
            Not sure where <span className="soft small">Pick a group for each, or delete it</span>
          </h2>
          <ul className="imp-lines">{unplaced.map(lineRow)}</ul>
        </section>
      )}

      {used.map((g) => (
        <section key={g.id} className="imp-group">
          <h2 className="imp-group__name">
            {g.name}{' '}
            <span className="soft small">
              {[g.kind !== 'team' ? sectionName(g.team) : null, lead(g) ? `lead ${lead(g)}` : null].filter(Boolean).join(' · ')}
            </span>
          </h2>
          <ul className="imp-lines">{draft.lines.filter((l) => l.group === g.id).map(lineRow)}</ul>
          <button type="button" className="q-btn q-btn--small imp-add" onClick={() => addLine(g.id)}>
            <Icon name="plus" size={16} /> Change
          </button>
        </section>
      ))}

      <button type="button" className="q-btn imp-add imp-add--other" onClick={() => addLine(null)}>
        <Icon name="plus" size={16} /> Change for another group
      </button>

      <div className="imp-foot">
        <button type="button" className="q-btn q-btn--main" onClick={save}>
          {busy ? 'Saving…' : `Save ${count(total, 'change')}`}
        </button>
        <button type="button" className="q-btn" onClick={() => setDraft(null)}>
          Start over
        </button>
        <Link to={back} className="text-btn soft small imp-foot__later" onClick={() => setDraft(null)}>
          Cancel
        </Link>
      </div>
    </>
  )
}
