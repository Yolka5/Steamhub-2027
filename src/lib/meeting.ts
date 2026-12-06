// Import meeting (CHANGES.md): a meeting summary in, each group's changes out. The doc comes from
// Google Drive (Google's own picker), a Docs link, a .docx file or pasted text. Claude splits it in
// the `claude` edge function; nothing is saved until the person checks it and presses Save.
import { supabase } from './supabase'

export interface MeetingSplit {
  title: string
  /** YYYY-MM-DD when the doc says the date, else empty. */
  held_on: string
  groups: { group_id: string; changes: string[] }[]
  unsure: string[]
  chars: number
}

type Res<T> = { data?: T; error?: string; code?: string }

/** Sends the doc to Claude. `doc_key` lets it skip what this doc already gave. */
export async function splitMeeting(input: { text?: string; doc_id?: string; doc_key: string; doc_name: string; season: number | null }): Promise<Res<MeetingSplit>> {
  const { data, error } = await supabase.functions.invoke('claude', { body: { feature: 'meeting_changes', ...input } })
  if (error) return { error: navigator.onLine ? "Couldn't reach Claude. Try again." : 'No connection.' }
  if (data && typeof data === 'object' && 'error' in data) {
    const d = data as { error: unknown; code?: unknown }
    return { error: String(d.error), code: typeof d.code === 'string' ? d.code : undefined }
  }
  return { data: data as MeetingSplit }
}

// ---------- Where a doc came from, so importing it again only adds what's new ----------

export async function textKey(text: string) {
  const bytes = new TextEncoder().encode(text.trim())
  const hash = await crypto.subtle.digest('SHA-256', bytes)
  return `text:${[...new Uint8Array(hash)]
    .slice(0, 12)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')}`
}

/** A file is the same doc when it has the same name: an edited export of "Meeting 2 Dec" matches. */
export const fileKey = (name: string) => `file:${name.trim().toLowerCase().replace(/\.docx$/, '')}`
export const driveKey = (id: string) => `drive:${id}`

/** The file id in a Google Docs or Drive link, or null. */
export function docIdFrom(link: string): string | null {
  const s = link.trim()
  const m = /\/(?:document|file)\/(?:u\/\d+\/)?d\/([\w-]{20,80})/.exec(s) ?? /[?&]id=([\w-]{20,80})/.exec(s)
  if (m) return m[1]
  return /^[\w-]{25,80}$/.test(s) ? s : null
}

// ---------- .docx, read in the browser so the file never leaves the device ----------

export async function readDocx(data: ArrayBuffer): Promise<string> {
  const mammoth = (await import('mammoth/mammoth.browser.js')).default
  const res = await mammoth.extractRawText({ arrayBuffer: data })
  return res.value.replace(/\r/g, '').replace(/\n{3,}/g, '\n\n').trim()
}

// ---------- Google Drive: Google's picker, allowed per file ----------
// Needs three public values from the Google Cloud project that Google sign-in uses (CHANGES.md,
// "Setting up Drive"): an OAuth client id, an API key with the Picker API, and the project number.

const CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined
const API_KEY = import.meta.env.VITE_GOOGLE_API_KEY as string | undefined
const APP_ID = import.meta.env.VITE_GOOGLE_APP_ID as string | undefined

export const driveReady = () => !!(CLIENT_ID && API_KEY && APP_ID)

const DOC = 'application/vnd.google-apps.document'
const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'

// Google's scripts have no types here; only what's used is described.
interface TokenResponse {
  access_token?: string
  expires_in?: number
  error?: string
}
interface PickedDoc {
  id: string
  name: string
  mimeType: string
}
interface GoogleApi {
  accounts: {
    oauth2: {
      initTokenClient(cfg: { client_id: string; scope: string; callback: (r: TokenResponse) => void; error_callback?: (e: { type: string }) => void }): {
        requestAccessToken(o?: { prompt?: string }): void
      }
    }
  }
  picker: {
    ViewId: { DOCS: string }
    DocsViewMode: { LIST: string }
    Action: { PICKED: string; CANCEL: string }
    DocsView: new (id: string) => { setMimeTypes(m: string): unknown; setMode(m: string): unknown; setFileIds(id: string): unknown; setIncludeFolders(b: boolean): unknown }
    PickerBuilder: new () => PickerBuilder
  }
}
interface PickerBuilder {
  addView(v: unknown): PickerBuilder
  setOAuthToken(t: string): PickerBuilder
  setDeveloperKey(k: string): PickerBuilder
  setAppId(id: string): PickerBuilder
  setTitle(t: string): PickerBuilder
  setCallback(cb: (d: { action: string; docs?: PickedDoc[] }) => void): PickerBuilder
  build(): { setVisible(v: boolean): void }
}
const win = window as unknown as { google?: GoogleApi; gapi?: { load(lib: string, cb: () => void): void } }

const loaded = new Map<string, Promise<void>>()
function script(src: string) {
  if (!loaded.has(src))
    loaded.set(
      src,
      new Promise<void>((resolve, reject) => {
        const s = document.createElement('script')
        s.src = src
        s.async = true
        s.onload = () => resolve()
        s.onerror = () => {
          loaded.delete(src)
          reject(new Error("Google didn't load. Check the connection and try again."))
        }
        document.head.append(s)
      }),
    )
  return loaded.get(src)!
}

let token: { value: string; until: number } | null = null

async function driveToken(): Promise<string> {
  if (token && token.until > Date.now() + 60_000) return token.value
  await script('https://accounts.google.com/gsi/client')
  return new Promise((resolve, reject) => {
    const client = win.google!.accounts.oauth2.initTokenClient({
      client_id: CLIENT_ID!,
      // Only the files the person picks, nothing else in their Drive.
      scope: 'https://www.googleapis.com/auth/drive.file',
      callback: (r) => {
        if (!r.access_token) return reject(new Error(r.error === 'access_denied' ? 'Google access was not allowed.' : "Google didn't sign you in. Try again."))
        token = { value: r.access_token, until: Date.now() + (r.expires_in ?? 3000) * 1000 }
        resolve(r.access_token)
      },
      error_callback: (e) => reject(new Error(e.type === 'popup_closed' ? 'The Google window was closed.' : "Google didn't sign you in. Try again.")),
    })
    client.requestAccessToken({ prompt: '' })
  })
}

/**
 * Opens Google's picker (on one file when `fileId` is given, as from a private link) and returns
 * the doc's text, or null when the person closes it.
 */
export async function pickFromDrive(fileId?: string): Promise<{ id: string; name: string; text: string } | null> {
  if (!driveReady()) throw new Error("Google Drive isn't connected to Steamhub yet.")
  const tok = await driveToken()
  await script('https://apis.google.com/js/api.js')
  await new Promise<void>((r) => win.gapi!.load('picker', r))
  const g = win.google!.picker
  const view = new g.DocsView(g.ViewId.DOCS)
  view.setMimeTypes(`${DOC},${DOCX}`)
  view.setMode(g.DocsViewMode.LIST)
  view.setIncludeFolders(true)
  if (fileId) view.setFileIds(fileId)
  const doc = await new Promise<PickedDoc | null>((resolve) => {
    new g.PickerBuilder()
      .addView(view)
      .setOAuthToken(tok)
      .setDeveloperKey(API_KEY!)
      .setAppId(APP_ID!)
      .setTitle('Pick the meeting summary')
      .setCallback((d) => {
        if (d.action === g.Action.PICKED) resolve(d.docs?.[0] ?? null)
        else if (d.action === g.Action.CANCEL) resolve(null)
      })
      .build()
      .setVisible(true)
  })
  if (!doc) return null
  const base = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(doc.id)}`
  const head = { Authorization: `Bearer ${tok}` }
  if (doc.mimeType === DOC) {
    const res = await fetch(`${base}/export?mimeType=text/plain`, { headers: head })
    if (!res.ok) throw new Error("Google didn't send the doc. Try again.")
    return { id: doc.id, name: doc.name, text: (await res.text()).replace(/^\uFEFF/, '') }
  }
  const res = await fetch(`${base}?alt=media`, { headers: head })
  if (!res.ok) throw new Error("Google didn't send the file. Try again.")
  return { id: doc.id, name: doc.name.replace(/\.docx$/i, ''), text: await readDocx(await res.arrayBuffer()) }
}
