import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useAuth } from './auth'
import { supabase } from './supabase'
import { useReloadOnReturn } from './useReturn'

// The signed-in person's notifications, live. Shown as a count on the bell and as a list.

export interface Note {
  id: number
  kind: string
  text: string
  link: string | null
  read_at: string | null
  created_at: string
}

interface Notes {
  notes: Note[]
  unread: number
  /** An empty list is only "nothing yet" once an answer came. */
  state: 'loading' | 'ready' | 'failed'
  reload: () => void
  markRead: (ids?: number[]) => Promise<void>
}

const Ctx = createContext<Notes>({ notes: [], unread: 0, state: 'loading', reload: () => {}, markRead: async () => {} })

export function NotificationsProvider({ children }: { children: ReactNode }) {
  const { userId } = useAuth()
  const [notes, setNotes] = useState<Note[]>([])
  const [state, setState] = useState<Notes['state']>('loading')

  const load = useCallback(() => {
    if (!userId) return
    supabase
      .from('notifications')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(60)
      .then(({ data, error }) => {
        if (error) return setState((s) => (s === 'ready' ? s : 'failed'))
        setNotes((data as Note[]) ?? [])
        setState('ready')
      })
  }, [userId])
  // Notes sent while realtime was down (phone in a pocket, wifi blip) arrive here.
  useReloadOnReturn(load)

  useEffect(() => {
    if (!userId) {
      setNotes([])
      setState('loading')
      return
    }
    load()
    const channel = supabase
      .channel(`notes-${userId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${userId}` }, (msg) =>
        setNotes((cur) => [msg.new as Note, ...cur]),
      )
      .subscribe()
    return () => {
      supabase.removeChannel(channel)
    }
  }, [userId, load])

  const markRead = useCallback(
    async (ids?: number[]) => {
      const now = new Date().toISOString()
      const target = ids ?? notes.filter((n) => !n.read_at).map((n) => n.id)
      if (!target.length) return
      setNotes((cur) => cur.map((n) => (target.includes(n.id) ? { ...n, read_at: n.read_at ?? now } : n)))
      await supabase.from('notifications').update({ read_at: now }).in('id', target)
    },
    [notes],
  )

  const value = useMemo(() => ({ notes, unread: notes.filter((n) => !n.read_at).length, state, reload: load, markRead }), [notes, state, load, markRead])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export const useNotifications = () => useContext(Ctx)
