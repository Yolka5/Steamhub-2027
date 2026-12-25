// Steamhub's side of the Claude features (ONSHAPE.md phase 4). Each one is done by the person's own
// Claude (claudeWork.ts); the rules live in the claude-work function. Drawings go through drawJobs.ts.
import { useCallback, useEffect, useState } from 'react'
import { ownClaude } from './claudeWork'
import { supabase } from './supabase'

// ---------- Ask (SteamLab) ----------

export interface Answer {
  answer: string
  numbers: { label: string; value: string }[]
}
export const askClaude = (question: string) => ownClaude<Answer>({ feature: 'ask', question })

// ---------- Pictures ----------

/** The drawing as a picture Claude can read: white paper, 1400 px wide. */
export async function svgToPng(svg: string, width = 1400): Promise<string> {
  const withNs = /<svg[^>]*xmlns=/.test(svg) ? svg : svg.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"')
  const url = URL.createObjectURL(new Blob([withNs], { type: 'image/svg+xml' }))
  try {
    const img = new Image()
    await new Promise<void>((ok, fail) => {
      img.onload = () => ok()
      img.onerror = () => fail(new Error('The drawing could not be turned into a picture'))
      img.src = url
    })
    const box = /viewBox="[\d.\-e]+[ ,]+[\d.\-e]+[ ,]+([\d.e]+)[ ,]+([\d.e]+)"/.exec(withNs)
    const ratio = img.naturalWidth && img.naturalHeight ? img.naturalHeight / img.naturalWidth : box ? Number(box[2]) / Number(box[1]) : 0.707
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = Math.round(width * ratio)
    const g = canvas.getContext('2d')!
    g.fillStyle = '#fff'
    g.fillRect(0, 0, canvas.width, canvas.height)
    g.drawImage(img, 0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/png')
  } finally {
    URL.revokeObjectURL(url)
  }
}

// ---------- Reject reports ----------

export interface RejectItem {
  part_id: string
  part_no: number
  name: string
  note: string
  by: string
  why: string
  fix: string
  stock: string
}
export interface RejectReport {
  id: number
  headline: string
  items: RejectItem[]
  created_at: string
}

/** Open reports on parts the workshop sent back, newest first. */
export function useRejectReports(subsystemId: string) {
  const [reports, setReports] = useState<RejectReport[]>([])
  const reload = useCallback(async () => {
    const { data, error } = await supabase.from('reject_reports').select('id, headline, items, created_at').eq('subsystem_id', subsystemId).is('closed_at', null).order('created_at', { ascending: false }).limit(5)
    if (!error) setReports((data as RejectReport[]) ?? [])
  }, [subsystemId])
  useEffect(() => {
    reload()
  }, [reload])
  const close = async (id: number, by: string | null) => {
    setReports((l) => l.filter((r) => r.id !== id))
    await supabase.from('reject_reports').update({ closed_at: new Date().toISOString(), closed_by: by }).eq('id', id)
  }
  return { reports, close }
}

// ---------- COTS match (CATALOG.md, phase D) ----------

/** Claude picks the catalog item for one bought part, from its name, size and a picture of its shape. */
export const matchCotsPart = (partId: string, image?: string) => ownClaude<{ guess: unknown }>({ feature: 'cots_match', part_id: partId, image })
