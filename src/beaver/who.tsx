import { useState } from 'react'
import { usePeople } from '../lib/useMfg'

// People's own pictures, from their Google account. Only here: the rest of Steamhub shows letters.

const broken = new Set<string>()
export const initials = (name: string) => name.split(/\s+/).slice(0, 2).map((w) => w[0] ?? '').join('').toUpperCase()

/** Only Google's own picture addresses, which is where they come from. */
export const goodPicture = (url: string | null | undefined) => (url && /^https:\/\/lh\d+\.googleusercontent\.com\//.test(url) && !broken.has(url) ? url : null)

export function Photo({ id, name, letters }: { id: string | null | undefined; name: string; letters?: string }) {
  const { people } = usePeople()
  const [, again] = useState(0)
  const url = goodPicture(people.find((p) => p.id === id)?.avatar)
  if (!url) return <>{letters ?? initials(name)}</>
  return <img className="bb-photo" src={url} alt="" referrerPolicy="no-referrer" draggable={false} onError={() => {
    broken.add(url)
    again((n) => n + 1)
  }} />
}
export function Avatar({ id, name, className = '' }: { id: string; name: string; className?: string }) {
  return <span className={`avatar avatar--soft ${className}`} title={name || undefined} aria-hidden="true"><Photo id={id} name={name} /></span>
}
