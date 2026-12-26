import { Link, useSearchParams } from 'react-router-dom'
import { copyText } from '../../lib/copy'
import { Icon } from '../../components/Icon'
import { CalTabs, useCalSeason } from '../../components/cal'
import { CommentsHost, targetOf, useOpenComments } from '../../components/Comments'
import { UpdatePhotos } from '../../components/UpdatePhotos'
import { LoadError, useToast } from '../../components/ui'
import { addDays, canEditUpdate, openDatePicker, firstName, groupOrder, isoDay, longDay, updatesDay, sectionList, sectionName, todayIso, type CalComment } from '../../lib/cal'
import { useCal } from '../../lib/useCal'
import { useAuth } from '../../lib/auth'
import { usePhone } from '../../lib/usePhone'
import { usePeople } from '../../lib/useMfg'
import { DoneChanges } from '../../components/Changes'
import { tr } from '../../lib/i18n'

// One day's updates from every group, by section, with the day's comments, on one screen. Leads who haven't sent theirs show
// as "Not sent yet". Copy turns the whole day into text for the team chat.

export default function Summary() {
  const season = useCalSeason()
  const cal = useCal(season)
  const { people, nameOf } = usePeople()
  const openComments = useOpenComments()
  const toast = useToast()
  const { userId } = useAuth()
  const phone = usePhone()
  const [params, setParams] = useSearchParams()
  const today = todayIso()
  // Opens on yesterday until today's updates start coming in. The arrows still reach today.
  const opens = updatesDay(cal.updates)
  const day = params.get('d') ?? opens
  const go = (d: string) => setParams(d === opens ? {} : { d }, { replace: true })

  if (cal.error && !cal.groups.length) return <LoadError onRetry={cal.reload} />

  const groups = [...cal.groups].sort(groupOrder)
  // The day's comments, under the group of what they're on (replies stay in the comments panel).
  const dayComments = cal.comments
    .filter((n) => !n.parent_id && isoDay(new Date(n.created_at)) === day)
    .map((n) => ({ n, t: targetOf(cal, n.target_kind, n.target_id) }))
    .filter((x): x is { n: CalComment; t: NonNullable<ReturnType<typeof targetOf>> } => !!x.t)
  const notesOf = (groupId: string) =>
    dayComments
      .filter((x) => x.t.groupId === groupId)
      .sort((a, b) => (a.n.created_at < b.n.created_at ? -1 : 1))
  const teams = sectionList().map((x) => x.key)
  const rows = groups
    .map((g) => ({ g, u: cal.updates.find((u) => u.group_id === g.id && u.day === day), notes: notesOf(g.id) }))
    // Groups with no lead only show when someone wrote for them anyway.
    .filter((r) => r.u || r.g.lead_id || r.notes.length)
  const sent = rows.filter((r) => r.u).length

  const copy = () => {
    const lines = [`Steamhub updates, ${longDay(day)}`]
    for (const t of teams) {
      const mine = rows.filter((r) => r.g.team === t && (r.u || r.notes.length))
      if (!mine.length) continue
      lines.push('', `*${sectionName(t)}*`)
      for (const r of mine) {
        if (r.u) lines.push(`${r.g.name} (${firstName(nameOf(r.u.author_id))}): ${r.u.text}`)
        for (const { n, t: on } of r.notes) lines.push(`  ${on.title} · ${firstName(nameOf(n.author_id))}: ${n.text || 'a photo'}`)
      }
    }
    copyText(lines.join('\n')).then((ok) => toast(ok ? 'Copied. Paste it in the team chat.' : "Couldn't copy here. Select the text instead."))
  }

  return (
    <div className="page cal-page cal-summary">
      <div className="page__head">
        <h1 className="page__title">Updates</h1>
        {!phone && (
          <div className="cal-head-end">
            <CalTabs />
          </div>
        )}
      </div>
      {phone && <CalTabs />}

      <div className="cal-summary__bar">
        <button type="button" className="icon-btn" aria-label="Day before" onClick={() => go(addDays(day, -1))}>
          <Icon name="back" />
        </button>
        <label className="cal-summary__day">
          <span className="strong">{day === today ? 'Today' : day === addDays(today, -1) ? 'Yesterday' : longDay(day)}</span>
          <input type="date" className="cal-summary__pick" onClick={openDatePicker} aria-label="Pick a day" value={day} max={today} onChange={(e) => e.target.value && go(e.target.value)} />
        </label>
        <button type="button" className="icon-btn cal-flip" aria-label="Day after" onClick={() => day < today && go(addDays(day, 1))} hidden={day >= today}>
          <Icon name="back" />
        </button>
        <span className="soft small num">
          {sent} of {rows.length} sent
        </span>
        {(sent > 0 || rows.some((r) => r.notes.length)) && (
          <button type="button" className="q-btn q-btn--small" onClick={copy}>
            <Icon name="copy" size={16} /> Copy as text
          </button>
        )}
      </div>

      {cal.loading ? (
        <p className="soft">Loading</p>
      ) : rows.length === 0 ? (
        <div className="mfg-empty">
          <p className="empty">No leads set yet.</p>
          <p className="soft">Each group's lead writes one update at the end of the day. Set leads on the group pages.</p>
        </div>
      ) : (
        teams.map((t) => {
          const mine = rows.filter((r) => r.g.team === t)
          if (!mine.length) return null
          return (
            <section key={t} className="cal-summary__team">
              <h2 className="cal-team">{sectionName(t)}</h2>
              <div className="cal-summary__grid">
                {mine.map(({ g, u, notes }) => {
                  const phase = u?.phase_id ? cal.phases.find((p) => p.id === u.phase_id) : null
                  return (
                    <article key={g.id} className="cal-card" data-missing={!u || undefined}>
                      <div className="cal-card__head">
                        <Link to={`/calendar/g/${g.id}`} className="strong">
                          {g.name}
                        </Link>
                        <span className="soft small">
                          {firstName(nameOf(u?.author_id ?? g.lead_id))}
                          {phase ? ` · ${tr(phase.name)}` : ''}
                        </span>
                      </div>
                      {u ? (
                        <>
                          <p className="cal-card__text" dir="auto">
                            {u.text}
                          </p>
                          <UpdatePhotos paths={u.photos} group={g.name} />
                          <DoneChanges cal={cal} groupId={g.id} day={day} />
                          {canEditUpdate(u, g, userId) && (
                            <div className="cal-card__edit">
                              <Link to={day === today ? `/calendar/update?g=${g.id}` : `/calendar/update?g=${g.id}&d=${day}`} className="q-btn q-btn--small">
                                Edit
                              </Link>
                            </div>
                          )}
                        </>
                      ) : (
                        <div className="cal-card__missing">
                          <span className="soft small">{day === today ? 'Not sent yet' : 'Not sent'}</span>
                          {/* Bright on your own groups, quiet on the rest, so a full screen of missing cards doesn't shout. */}
                          {day <= today && (
                            <Link
                              to={day === today ? `/calendar/update?g=${g.id}` : `/calendar/update?g=${g.id}&d=${day}`}
                              className={`q-btn q-btn--small${g.lead_id === userId ? ' q-btn--main' : ''}`}
                            >
                              Write it
                            </Link>
                          )}
                        </div>
                      )}
                      {notes.length > 0 && (
                        <ul className="cal-card__notes">
                          {notes.map(({ n, t: on }) => (
                            <li key={n.id}>
                              <button type="button" className="cal-card__note" onClick={() => openComments(n.target_kind, n.target_id)}>
                                <span className="soft small">
                                  <bdi dir="auto">{on.title}</bdi> · {firstName(nameOf(n.author_id))}
                                  {n.photos.length ? ` · ${n.photos.length === 1 ? 'photo' : `${n.photos.length} photos`}` : ''}
                                </span>
                                <span className="small" dir="auto">
                                  {n.text}
                                </span>
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </article>
                  )
                })}
              </div>
            </section>
          )
        })
      )}
      <CommentsHost cal={cal} people={people} />
    </div>
  )
}
