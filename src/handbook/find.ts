import { HANDBOOK_SYNONYMS } from '../content/handbookSynonyms'
import { createSearch, type SearchDoc } from '../lib/smartSearch'
import { ENTRIES } from './catalog'
import { loadTexts } from './data'

// The Handbook in Ctrl K: every part of every article, found by its title or its words.

let look: ((q: string) => { path: string; title: string; article: string }[]) | null = null

export async function loadHandbookSearch() {
  if (look) return
  const texts = await loadTexts()
  const parts: { path: string; title: string; article: string }[] = []
  const docs: SearchDoc[] = []
  const add = (path: string, title: string, article: string, body: string) => {
    docs.push({ id: String(parts.length), title: [article, title], strong: [], body: [body.replace(/[\w-]+\.(webp|png|jpg)|\(https?:[^)]*\)/g, ' ')] })
    parts.push({ path, title, article })
  }
  for (const e of ENTRIES) {
    const t = texts.find((x) => x.slug === e.slug && x.lang === 'en')
    if (!t) continue
    // The pieces between the big titles, numbered as Text.tsx numbers them
    const [intro, ...rest] = t.body.split(/^## /m)
    add(`/handbook/${e.slug}`, e.name.en, 'Handbook', `${e.what.en} ${t.lead} ${intro}`)
    rest.forEach((p, i) => {
      const [title, ...body] = p.split('\n')
      add(`/handbook/${e.slug}#part-${i}`, title.trim(), e.name.en, body.join(' '))
    })
  }
  const search = createSearch(docs, HANDBOOK_SYNONYMS)
  look = (q) => [...search(q).scores].sort((a, b) => b[1] - a[1]).map(([id]) => parts[+id])
}

export const findInHandbook = (q: string) => (q.trim().length > 1 ? (look?.(q) ?? []) : [])
