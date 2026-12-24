import { useLayoutEffect, useRef, useState } from 'react'
import { dismissFailed, send, useOfflineQueue } from '../lib/offline'
import { applyUpdate, useOnline, useShowingSaved, useUpdateReady } from '../lib/pwa'
import { Sheet } from './ui'

const n = (k: number, word: string) => `${k} ${word}${k === 1 ? '' : 's'}`

/**
 * One quiet bar at the top: no connection, changes waiting to send, changes that couldn't be sent,
 * a slow connection showing saved data, or a new version ready.
 */
export function AppStatus() {
  const update = useUpdateReady()
  const online = useOnline()
  const saved = useShowingSaved()
  const q = useOfflineQueue()
  const [open, setOpen] = useState(false)

  const list = (
    <Sheet open={open} onClose={() => setOpen(false)} title="Changes on this device">
      <div className="form">
        {q.failed.length > 0 && (
          <section className="offline-list">
            <h3 className="offline-list__title">Couldn't be sent</h3>
            <ul className="rows">
              {q.failed.map((f) => (
                <li key={f.id} className="row offline-list__row">
                  <span className="row__main">
                    <strong>{f.label}</strong>
                    <span className="soft small">{f.why}</span>
                  </span>
                  <button type="button" className="text-btn" onClick={() => dismissFailed(f.id)}>
                    OK
                  </button>
                </li>
              ))}
            </ul>
            <p className="soft small">Do these again if they're still needed. Nothing else was lost.</p>
          </section>
        )}
        {q.waiting > 0 && (
          <section className="offline-list">
            <h3 className="offline-list__title">Waiting to send</h3>
            <ul className="rows">
              {q.items.map((it, i) => (
                <li key={i} className="row offline-list__row">
                  <span className="row__main">{it.label}</span>
                  <span className="soft small num row__end">{new Date(it.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</span>
                </li>
              ))}
            </ul>
            <p className="soft small">They're saved on this device and go out by themselves, in order, when there's a connection. Keep using Steamhub as normal.</p>
            {online && (
              <button type="button" className="q-btn q-btn--main q-btn--wide" disabled={q.sending} onClick={() => send()}>
                {q.sending ? 'Sending' : 'Send now'}
              </button>
            )}
          </section>
        )}
        {!q.waiting && !q.failed.length && <p className="soft">Everything is sent.</p>}
      </div>
    </Sheet>
  )

  const see = (
    <button type="button" className="q-btn q-btn--small" onClick={() => setOpen(true)}>
      See
    </button>
  )

  let bar: React.ReactNode = null
  if (q.failed.length)
    bar = (
      <div className="app-status app-status--problem" role="status">
        <span>{n(q.failed.length, 'change')} couldn't be sent.</span>
        {see}
      </div>
    )
  else if (!online)
    bar = (
      <div className="app-status" role="status">
        <span>{q.waiting ? `No connection. ${n(q.waiting, 'change')} saved here, sent when it's back.` : 'No connection. Changes are saved here and sent when it’s back.'}</span>
        {q.waiting > 0 && see}
      </div>
    )
  else if (q.waiting)
    bar = (
      <div className="app-status" role="status">
        <span>{q.sending ? `Sending ${n(q.waiting, 'change')}…` : `${n(q.waiting, 'change')} waiting to send.`}</span>
        {see}
      </div>
    )
  else if (saved)
    bar = (
      <div className="app-status" role="status">
        <span>Slow connection. Showing what was saved; it updates when the network answers.</span>
      </div>
    )
  else if (update)
    bar = (
      <div className="app-status" role="status">
        <span>New version of Steamhub.</span>
        <button type="button" className="q-btn q-btn--main q-btn--small" onClick={applyUpdate}>
          Refresh
        </button>
      </div>
    )

  // On a phone the page moves down by the bar's height, so it never sits on a button (Call to pit was under it).
  const box = useRef<HTMLDivElement>(null)
  const shown = !!bar
  useLayoutEffect(() => {
    const el = box.current?.firstElementChild
    if (!shown || !el) return
    const root = document.documentElement.style
    const seen = new ResizeObserver(() => root.setProperty('--status-h', `${Math.ceil(el.getBoundingClientRect().height) + 8}px`))
    seen.observe(el)
    return () => {
      seen.disconnect()
      root.removeProperty('--status-h')
    }
  }, [shown, q.failed.length > 0, online, q.waiting > 0, saved]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      <div ref={box}>{bar}</div>
      {list}
    </>
  )
}
