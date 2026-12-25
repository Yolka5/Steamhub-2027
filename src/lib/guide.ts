import { useCallback, useEffect, useState } from 'react'
import { download, gunzip } from './mfg'
import { jointHardware, setHardwareStock } from './step/engine'
import type { AJoint, Analysis } from './step/worker'
import { supabase } from './supabase'

// The screw table's joints, read from what the upload saved (see upload.ts, saveAnalysis).

const cache = new Map<string, Promise<unknown>>()
function loadGz<T>(path: string): Promise<T> {
  let p = cache.get(path) as Promise<T> | undefined
  if (!p) {
    p = download('parts', path)
      .then(gunzip)
      .then((t) => JSON.parse(t) as T)
    p.catch(() => cache.delete(path))
    cache.set(path, p)
  }
  return p
}

export const loadAnalysis = (path: string) => loadGz<Analysis>(path)

// ---------- Hardware ----------

export const JOINT_WORD: Record<string, string> = {
  nut: 'Screw and nut',
  tap: 'Screw into a tap',
  rivet: 'Rivet',
  shaft: 'Shaft-end screw',
  tapOpen: 'Tapped, nothing on it',
  open: 'Open hole',
  none: 'Not fastened',
}

export interface Stock {
  metric?: number[]
  inch?: number[]
  nut?: 'nylock' | 'plain'
  heads?: string
  rivets?: string
  notes?: string
}

export function useHardwareStock() {
  const [stock, setStock] = useState<Stock | null>(null)
  const reload = useCallback(async () => {
    const { data } = await supabase.from('settings').select('value').eq('key', 'hardware_stock').maybeSingle()
    setStock((data?.value as Stock) ?? {})
  }, [])
  useEffect(() => {
    reload()
  }, [reload])
  return { stock, reload }
}

export async function saveHardwareStock(value: Stock) {
  const { error } = await supabase.from('settings').upsert({ key: 'hardware_stock', value, updated_at: new Date().toISOString() })
  return error ? { error: error.message } : {}
}

export interface JointRow {
  j: AJoint
  type: string
  hw: { items: [string, number][]; text: string; ok: boolean }
}

/** What each joint gets, and the shopping list with 10% spare. */
export function hardwareRows(joints: AJoint[], stock: Stock | null) {
  setHardwareStock(stock)
  const rows: JointRow[] = joints.map((j) => {
    const type = j.type === 'open' || j.type === 'tapOpen' ? 'none' : j.type
    return { j, type, hw: type === 'none' ? { items: [], text: 'Nothing', ok: true } : jointHardware(j, type) }
  })
  const tot = new Map<string, number>()
  for (const r of rows) for (const [name, q] of r.hw.items) tot.set(name, (tot.get(name) ?? 0) + q * r.j.count)
  const list = [...tot]
    .sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true }))
    .map(([name, qty]) => ({ name, qty, take: Math.ceil(qty * 1.1) }))
  return { rows, list }
}
