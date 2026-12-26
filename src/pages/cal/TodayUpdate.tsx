import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { AddPhotoButton, EditPhotos, UpdatePhotos, useUpdatePhotos } from '../../components/UpdatePhotos'
import { useBusy, useToast } from '../../components/ui'
import { useWho } from '../../lib/auth'
import { addDays, canEditUpdate, saveUpdate, todayIso, type CalGroup, type Phase } from '../../lib/cal'
import { putRows, type Cal } from '../../lib/useCal'
import { DoneChanges } from '../../components/Changes'
import { DeleteUpdate } from '../../components/DeleteUpdate'
import { doneOn } from '../../lib/changes'
import { tr } from '../../lib/i18n'

// Today's update, written right where the group's updates are read. Not sent yet: a box and
// Send, and photos if there are any. Sent: the text and photos, with Edit. Sending again the same
// day replaces it.

export function TodayUpdate({ group, phase, cal }: { group: CalGroup; phase: Phase | null; cal: Cal }) {
  const who = useWho()
  const toast = useToast()
  const [busy, run] = useBusy()
  const today = todayIso()
  const sent = cal.updates.find((u) => u.group_id === group.id && u.day === today)
  const [editing, setEditing] = useState(!sent)
  const [text, setText] = useState(sent?.text ?? '')
  useEffect(() => {
    if (!editing) setText(sent?.text ?? '')
  }, [sent?.text, editing])
  useEffect(() => setEditing(!sent), [sent?.id])
  const pics = useUpdatePhotos(group.id, sent?.photos ?? [])

  const send = () =>
    run(async () => {
      if (!who) return
      const t = text.trim()
      if (!t) return toast('Write what happened today first')
      if (pics.uploading) return toast('Wait for the photos to finish uploading')
      const done = doneOn(cal.changes, group.id, today, cal.tasks).map((c) => c.id)
      const res = await saveUpdate(group.id, phase?.id ?? null, today, t, who, { now: pics.photos, before: sent?.photos ?? [] }, sent, done)
      if (res.error) return toast(res.error)
      putRows('cal_updates', [res.data!])
      setEditing(false)
      toast(sent ? 'Update changed' : `${group.name} update sent`)
    })

  if (sent && !editing)
    return (
      <div className="cal-today cal-today--sent">
        <div className="cal-feed__head">
          <span className="strong">Today</span>
          <span className="soft small">Sent{phase ? ` · ${tr(phase.name)}` : ''}</span>
          {canEditUpdate(sent, group, who?.userId ?? null) && (
            <button type="button" className="q-btn q-btn--small cal-today__edit" onClick={() => setEditing(true)}>
              Edit
            </button>
          )}
        </div>
        <p className="cal-feed__text" dir="auto">
          {sent.text}
        </p>
        <UpdatePhotos paths={sent.photos} group={group.name} />
        <DoneChanges cal={cal} groupId={group.id} day={today} />
      </div>
    )

  return (
    <form
      className="cal-today"
      onSubmit={(e) => {
        e.preventDefault()
        send()
      }}
    >
      <label className="strong" htmlFor={`today-${group.id}`}>
        Today's update
      </label>
      <textarea
        id={`today-${group.id}`}
        className="field cal-update__text cal-today__text"
        rows={4}
        dir="auto"
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="What happened today, what's next, what's stuck."
      />
      {phase && <span className="soft small">Goes under {tr(phase.name)}.</span>}
      <DoneChanges cal={cal} groupId={group.id} day={today} label="Changes done today go with it" />
      <EditPhotos photos={pics.photos} uploading={pics.uploading} remove={pics.remove} />
      <div className="cal-today__foot">
        <AddPhotoButton add={pics.add} label="Photos" />
        {!sent && (
          <Link to={`/calendar/update?g=${group.id}&d=${addDays(today, -1)}`} className="q-btn">
            Earlier day
          </Link>
        )}
        {sent && <DeleteUpdate update={sent} group={group.name} />}
        <span className="cal-today__gap" />
        {sent && (
          <button
            type="button"
            className="q-btn"
            onClick={() => {
              pics.reset()
              setEditing(false)
            }}
          >
            Cancel
          </button>
        )}
        <button type="submit" className="q-btn q-btn--main">
          {busy ? 'Sending' : sent ? 'Save' : 'Send'}
        </button>
      </div>
    </form>
  )
}
