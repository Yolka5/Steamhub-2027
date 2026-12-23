import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { selectAll, supabase } from './supabase'
import { useAuth } from './auth'
import { staying, useLeaving } from './later'
import { useReloadOnReturn } from './useReturn'
import type { Material, Piece } from './stock'

// The whole stock list is small (hundreds of rows), so it is loaded once and searched in the
// browser. That keeps search instant. Realtime keeps it in sync with everyone else's changes.

interface Store {
  pieces: Piece[]
  materials: Material[]
  locations: string[]
  densities: Map<string, number>
  loading: boolean
  error: string | null
  byId: (id: string) => Piece | undefined
  upsertLocal: (p: Piece) => void
  removeLocal: (id: string) => void
  reload: () => Promise<void>
}

const StoreContext = createContext<Store | null>(null)

export function StoreProvider({ children }: { children: ReactNode }) {
  const [all, setPieces] = useState<Piece[]>([])
  const leaving = useLeaving()
  // Pieces just deleted are out of every list while Undo is still up.
  const pieces = useMemo(() => staying(all, leaving), [all, leaving])
  const [materials, setMaterials] = useState<Material[]>([])
  const [locations, setLocations] = useState<string[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const reload = useCallback(async () => {
    const [p, m, l] = await Promise.all([
      selectAll<Piece>(() => supabase.from('pieces').select('*').order('id')),
      supabase.from('materials').select('name, density').order('sort'),
      supabase.from('locations').select('name').order('sort'),
    ])
    const err = p.error ?? m.error ?? l.error
    if (err) setError(err.message)
    else {
      setPieces(p.data!)
      setMaterials(m.data as Material[])
      setLocations((l.data ?? []).map((r) => r.name as string))
      setError(null)
    }
    setLoading(false)
  }, [])

  // Everything is behind sign-in, so nothing is fetched for the sign-in screen.
  const { userId } = useAuth()

  useEffect(() => {
    if (!userId) return
    reload()
    const channel = supabase
      .channel('pieces')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'pieces' }, (msg) => {
        setPieces((list) => {
          if (msg.eventType === 'DELETE') return list.filter((x) => x.id !== (msg.old as Piece).id)
          const row = msg.new as Piece
          const i = list.findIndex((x) => x.id === row.id)
          if (i === -1) return [...list, row].sort((x, y) => x.id.localeCompare(y.id))
          const next = list.slice()
          next[i] = row
          return next
        })
      })
      .subscribe()
    return () => {
      supabase.removeChannel(channel)
    }
  }, [reload, userId])
  // Realtime keeps the list current while the app is open. A phone drops that connection in the
  // background and wifi blips drop it too, so coming back (after a minute away, or when the
  // connection returns) reloads it. Switching apps for a second doesn't reload the whole list.
  useReloadOnReturn(() => userId && reload())

  const value = useMemo<Store>(() => {
    const map = new Map(pieces.map((p) => [p.id, p]))
    return {
      pieces,
      materials,
      locations,
      densities: new Map(materials.map((m) => [m.name, Number(m.density)])),
      loading,
      error,
      byId: (id) => map.get(id),
      upsertLocal: (row) =>
        setPieces((list) => {
          const i = list.findIndex((x) => x.id === row.id)
          if (i === -1) return [...list, row].sort((x, y) => x.id.localeCompare(y.id))
          const next = list.slice()
          next[i] = row
          return next
        }),
      removeLocal: (id) => setPieces((list) => list.filter((x) => x.id !== id)),
      reload,
    }
  }, [pieces, materials, locations, loading, error, reload])

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>
}

export function useStore() {
  const ctx = useContext(StoreContext)
  if (!ctx) throw new Error('useStore outside StoreProvider')
  return ctx
}
