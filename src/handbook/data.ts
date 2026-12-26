import { supabase } from '../lib/supabase'
import type { Lang } from './catalog'

export interface Text {
  slug: string
  lang: Lang
  title: string
  lead: string
  body: string
}

let all: Promise<Text[]> | null = null

/** Every article in both languages: they're small, and switching language must not wait. */
export function loadTexts(): Promise<Text[]> {
  all ??= Promise.resolve(supabase.from('handbook_articles').select('slug, lang, title, lead, body')).then(({ data, error }) => {
    if (error || !data?.length) {
      all = null
      throw error ?? new Error('no articles')
    }
    return data as Text[]
  })
  return all
}

const WPM = { en: 210, he: 180 }
export const minutes = (t: Text) => Math.max(1, Math.round(t.body.split(/\s+/).length / WPM[t.lang]))
