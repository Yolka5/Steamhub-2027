import { createContext, useCallback, useContext, useEffect, useRef, useState, type FocusEvent, type MouseEvent, type PointerEvent, type ReactNode, type SyntheticEvent } from 'react'
import { createPortal } from 'react-dom'
import { copyText } from '../lib/copy'
import { Icon } from './Icon'

// ---------- Toast ----------

/** With undo, the toast gets an Undo button and stays long enough to reach it. */
type Toast = (msg: string, opts?: { undo?: () => void }) => void

const ToastContext = createContext<Toast>(() => {})

export function ToastProvider({ children }: { children: ReactNode }) {
  const [t, setT] = useState<{ msg: string; undo?: () => void } | null>(null)
  // An open sheet makes the rest of the page unreachable, Undo included, so the toast shows
  // inside the topmost open sheet while there is one.
  const [host, setHost] = useState<HTMLDialogElement | null>(null)
  const timer = useRef<number>(0)
  const show = useCallback<Toast>((msg, opts) => {
    const open = [...document.querySelectorAll<HTMLDialogElement>('dialog[open]')]
    setHost(open[open.length - 1] ?? null)
    setT({ msg, undo: opts?.undo })
    window.clearTimeout(timer.current)
    // Long messages (usually errors) and Undo stay up longer than a quick "Saved".
    const ms = opts?.undo ? 6000 : Math.min(6000, Math.max(2600, msg.length * 55))
    timer.current = window.setTimeout(() => setT(null), ms)
  }, [])
  // The sheet closing (Delete, Save) hands the toast back to the page.
  useEffect(() => {
    if (!host) return
    const back = () => setHost(null)
    host.addEventListener('close', back)
    return () => host.removeEventListener('close', back)
  }, [host])
  const undo = () => {
    window.clearTimeout(timer.current)
    const fn = t?.undo
    setT(null)
    fn?.()
  }
  const toast = (
    <div className="toast" role="status" aria-live="polite" data-open={t ? 'true' : 'false'} data-undo={t?.undo ? 'true' : undefined}>
      <span>{t?.msg}</span>
      {t?.undo && (
        <button type="button" className="toast__undo" onClick={undo}>
          Undo
        </button>
      )}
    </div>
  )
  return (
    <ToastContext.Provider value={show}>
      {children}
      {host?.isConnected && host.open ? createPortal(toast, host) : toast}
    </ToastContext.Provider>
  )
}

export const useToast = () => useContext(ToastContext)

// ---------- Couldn't load ----------

/**
 * What a page shows when its data didn't arrive, so a failed load never looks like an empty list
 * ("Nothing to make yet") or a deleted part.
 */
export function LoadError({ onRetry }: { onRetry?: () => void }) {
  return (
    <div className="mfg-empty" role="alert">
      <p className="empty">Couldn't load this.</p>
      <p className="soft">{navigator.onLine ? 'The connection dropped or the server is slow.' : 'No connection.'} Nothing was lost.</p>
      <button type="button" className="q-btn" onClick={() => (onRetry ? onRetry() : location.reload())}>
        Try again
      </button>
    </div>
  )
}

// ---------- One tap at a time ----------

/**
 * For every button that writes. A second tap while the first is still saving does nothing.
 * Busy state alone isn't enough: a double tap lands before the button re-renders as disabled.
 */
export function useBusy() {
  const running = useRef(false)
  const [busy, setBusy] = useState(false)
  const run = useCallback(async <T,>(fn: () => Promise<T>): Promise<T | undefined> => {
    if (running.current) return undefined
    running.current = true
    setBusy(true)
    try {
      return await fn()
    } finally {
      running.current = false
      setBusy(false)
    }
  }, [])
  return [busy, run] as const
}

// ---------- Copy a number ----------

/** Any value a CAD person might paste. Click copies it. */
export function Copy({ value, children }: { value: string | number; children?: ReactNode }) {
  const toast = useToast()
  return (
    <button
      type="button"
      className="copy num"
      title="Copy"
      onClick={(e) => {
        e.stopPropagation()
        e.preventDefault()
        copyText(String(value)).then((ok) => toast(ok ? `Copied ${value}` : `Couldn't copy ${value} here`))
      }}
    >
      {children ?? value}
    </button>
  )
}

// ---------- Sheet (dialog) ----------

/** `wide` for a sheet that holds a table or two columns, like the Pit's match and team cards. */
export function Sheet({ open, onClose, title, children, wide = false }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) {
      d.showModal()
      // showModal focuses the close button, so hand focus to the field that should take typing.
      d.querySelector<HTMLElement>('[data-autofocus]')?.focus()
    }
    if (!open && d.open) d.close()
  }, [open])
  const keep = useKeepTyped(open, onClose)
  return (
    <dialog ref={ref} className={wide ? 'sheet sheet--wide' : 'sheet'} onClose={onClose} {...keep.dialog}>
      <div className="sheet__head">
        <h2 className="sheet__title">{title}</h2>
        <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}>
          <Icon name="close" />
        </button>
      </div>
      {open && children}
      {keep.ask}
    </dialog>
  )
}

/**
 * A tap beside a pop-up, Escape, or Back on Android closes it. When something was typed, it asks
 * first: a debrief written in the pit was gone with one wrong tap. A field that saves on its own
 * is marked data-saves.
 */
export function useKeepTyped(open: boolean, onClose: () => void) {
  const [asking, setAsking] = useState(false)
  // What each field said when it was first entered
  const before = useRef(new Map<HTMLInputElement | HTMLTextAreaElement, string>())
  const downOutside = useRef(false)
  useEffect(() => {
    if (open) return
    before.current.clear()
    setAsking(false)
  }, [open])
  const typed = () => [...before.current].some(([el, was]) => el.isConnected && el.value.trim() !== '' && el.value !== was)
  return {
    dialog: {
      onFocus: (e: FocusEvent<HTMLDialogElement>) => {
        const el = e.target as Element
        const text = el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && !/^(search|checkbox|radio|range|file|color|button|submit)$/.test(el.type))
        if (text && !('saves' in el.dataset) && !before.current.has(el)) before.current.set(el, el.value)
      },
      onCancel: (e: SyntheticEvent<HTMLDialogElement>) => {
        if (e.target !== e.currentTarget || asking || !typed()) return
        e.preventDefault()
        setAsking(true)
      },
      // Selecting text and letting go outside isn't a tap beside it
      onPointerDown: (e: PointerEvent<HTMLDialogElement>) => {
        downOutside.current = e.target === e.currentTarget
      },
      onClick: (e: MouseEvent<HTMLDialogElement>) => {
        if (e.target !== e.currentTarget || !downOutside.current) return
        if (typed()) setAsking(true)
        else onClose()
      },
    },
    ask: asking && (
      <div className="sheet__ask" role="alert">
        <span className="strong">Close without saving?</span>
        <button type="button" className="q-btn" onClick={onClose}>
          Close
        </button>
        <button type="button" className="q-btn q-btn--main" onClick={() => setAsking(false)}>
          Keep writing
        </button>
      </div>
    ),
  }
}
