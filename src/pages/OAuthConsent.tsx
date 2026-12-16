import { useEffect, useState } from 'react'
import { useAuth } from '../lib/auth'
import { supabase } from '../lib/supabase'

// Where Supabase Auth's OAuth server sends someone who is connecting Claude (or another app) to
// Steamhub (CLAUDE_IN_STEAMHUB.md, the connector). Shown after the Google sign-in, on its own,
// without the app around it. Approving lets that app act as this person, with their rights.
// Calls the auth server directly: the installed supabase-js predates its oauth methods.

const AUTH = `${import.meta.env.VITE_SUPABASE_URL as string}/auth/v1`
const KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string

interface Details {
  authorization_id?: string
  redirect_url?: string
  redirect_uri?: string
  scope?: string
  client?: { client_id: string; client_name?: string; client_uri?: string; logo_uri?: string }
}

async function call(path: string, init: RequestInit = {}) {
  const { data } = await supabase.auth.getSession()
  const token = data.session?.access_token
  if (!token) throw new Error('Sign in again.')
  const r = await fetch(`${AUTH}${path}`, {
    ...init,
    headers: { apikey: KEY, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(init.headers ?? {}) },
  })
  const body = await r.json().catch(() => ({}))
  if (body.error_code === 'feature_disabled') throw new Error("Connecting apps to Steamhub isn't switched on yet. Tell Yoni.")
  if (!r.ok) throw new Error(body.msg ?? body.error_description ?? body.message ?? `The sign-in server said no (${r.status}).`)
  return body as Details
}

/** "claude.ai" from a link, for showing where the person will be sent. */
const host = (u?: string) => {
  try {
    return u ? new URL(u).host : null
  } catch {
    return null
  }
}

export default function OAuthConsent() {
  const { profile, signOut } = useAuth()
  const id = new URLSearchParams(window.location.search).get('authorization_id')
  const [details, setDetails] = useState<Details | null>(null)
  const [error, setError] = useState<string | null>(id ? null : 'This link is missing its authorization. Start connecting again from Claude.')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!id) return
    call(`/oauth/authorizations/${encodeURIComponent(id)}`)
      .then((d) => {
        // Already approved before: go straight back.
        if (d.redirect_url && !d.authorization_id) window.location.replace(d.redirect_url)
        else setDetails(d)
      })
      .catch((e: Error) => setError(e.message))
  }, [id])

  const decide = async (action: 'approve' | 'deny') => {
    if (!id || busy) return
    setBusy(true)
    try {
      const d = await call(`/oauth/authorizations/${encodeURIComponent(id)}/consent`, { method: 'POST', body: JSON.stringify({ action }) })
      if (d.redirect_url) window.location.replace(d.redirect_url)
      else throw new Error('The sign-in server gave no way back.')
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }

  const name = details?.client?.client_name || 'An app'
  const back = host(details?.redirect_uri)

  return (
    <main className="gate">
      <div className="shell gate__box">
        <span className="logo gate__logo" style={{ width: 72, height: 72 }} aria-hidden="true" />
        <h1 className="gate__title gate__title--small">Connect to Steamhub</h1>
        {error ? (
          <p className="error small">{error}</p>
        ) : !details ? (
          <p className="soft gate__sub">Loading…</p>
        ) : (
          <>
            <p className="gate__sub">
              <strong>{name}</strong> wants to use Steamhub as <strong>{profile?.name ?? 'you'}</strong>.
            </p>
            <ul className="soft small consent__list">
              <li>It can read what you can read, and change what you can change: parts, tasks, daily updates, stock reservations, notes.</li>
              <li>Every change it makes is marked as made through Claude, under your name.</li>
              <li>You can stop it any time by removing the connector in Claude.</li>
            </ul>
            {back && <p className="soft small">You'll go back to {back}.</p>}
            <button type="button" className="q-btn q-btn--big q-btn--wide" disabled={busy} onClick={() => decide('approve')}>
              Allow
            </button>
            <button type="button" className="q-btn q-btn--wide" disabled={busy} onClick={() => decide('deny')}>
              Don't allow
            </button>
          </>
        )}
        <p className="soft small gate__new">
          Not {profile?.name ?? 'you'}?{' '}
          <button type="button" className="text-btn" onClick={() => signOut()}>
            Use another account
          </button>
        </p>
      </div>
    </main>
  )
}
