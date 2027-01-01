// The languages. Pages are written in plain English; scripts/i18n/plugin.mjs turns their wording into
// calls to the __functions below while the app is built, and src/i18n/*.json hold the translations.
// The language is picked per device and kept in localStorage. How to add texts: TRANSLATIONS.md.
import { createElement, Fragment, type ReactNode } from 'react'

export type Lang = 'en' | 'fr' | 'nb' | 'ru' | 'he'
type Dict = Record<string, string>

export interface Language {
  code: Lang
  /** In its own language: whoever needs it may not read the current one. */
  name: string
  /** In English, translated like any other text. */
  english: string
  dir: 'ltr' | 'rtl'
  locale: string
}

export const LANGS: Language[] = [
  { code: 'en', name: 'English', english: 'English', dir: 'ltr', locale: 'en-GB' },
  { code: 'fr', name: 'Français', english: 'French', dir: 'ltr', locale: 'fr-FR' },
  { code: 'nb', name: 'Norsk', english: 'Norwegian', dir: 'ltr', locale: 'nb-NO' },
  { code: 'ru', name: 'Русский', english: 'Russian', dir: 'ltr', locale: 'ru-RU' },
  { code: 'he', name: 'עברית', english: 'Hebrew', dir: 'rtl', locale: 'he-IL' },
]

const LOAD: Record<Exclude<Lang, 'en'>, () => Promise<{ default: Dict }>> = {
  fr: () => import('../i18n/fr.json'),
  nb: () => import('../i18n/nb.json'),
  ru: () => import('../i18n/ru.json'),
  he: () => import('../i18n/he.json'),
}

let lang: Lang = 'en'
let dict: Dict | null = null
let plural: Intl.PluralRules | null = null
const watchers = new Set<() => void>()

export const currentLang = () => lang
export const languageOf = (code: Lang) => LANGS.find((l) => l.code === code)!
export const isRtl = () => document.documentElement.dir === 'rtl'
export const watchLang = (cb: () => void) => {
  watchers.add(cb)
  return () => void watchers.delete(cb)
}

export function savedLang(): Lang {
  try {
    const v = localStorage.getItem('lang')
    return LANGS.some((l) => l.code === v) ? (v as Lang) : 'en'
  } catch {
    return 'en'
  }
}

/** Fetches a language's texts, and the mirrored styles for Hebrew, without switching to it. */
export async function loadLang(code: Lang): Promise<() => void> {
  const [texts, sheet] = await Promise.all([code === 'en' ? null : LOAD[code]().then((m) => m.default), languageOf(code).dir === 'rtl' ? mirrored() : null])
  return () => {
    lang = code
    dict = texts
    plural = code === 'en' ? null : new Intl.PluralRules(code)
    const { dir } = languageOf(code)
    const root = document.documentElement
    root.lang = code
    root.dir = dir
    useMirrored(sheet)
    try {
      localStorage.setItem('lang', code)
    } catch {
      // private window: the choice lasts until the tab closes
    }
    for (const cb of watchers) cb()
  }
}

// ---------- Hebrew runs right to left ----------
// A second copy of the styles with left and right swapped (scripts/i18n/rtl.mjs). While it's on, the
// normal ones are off; both at once would fight over every margin.

let rtl: HTMLStyleElement | null = null

async function mirrored() {
  if (rtl) return rtl
  const { default: css } = await import('virtual:steamhub-rtl')
  rtl = document.createElement('style')
  rtl.dataset.rtl = ''
  rtl.textContent = css
  return rtl
}

function useMirrored(sheet: HTMLStyleElement | null) {
  if (sheet && !sheet.isConnected) document.head.append(sheet)
  if (rtl?.sheet) rtl.sheet.disabled = !sheet
  for (const el of document.querySelectorAll<HTMLLinkElement | HTMLStyleElement>('link[rel="stylesheet"], style')) {
    if (el === rtl || !el.sheet) continue
    if (isPageStyle(el)) el.sheet.disabled = !!sheet
  }
}

/** The app's own styles. KaTeX and anything else loaded later stays as it is. */
function isPageStyle(el: HTMLLinkElement | HTMLStyleElement) {
  if (el instanceof HTMLLinkElement) return /\/assets\/index-[^/]+\.css$/.test(el.href)
  return /\/src\/(styles|lab)\//.test(el.dataset.viteDevId ?? '')
}

// ---------- Finding the wording ----------

/** The wording for a text, in the current language; the English one when it isn't translated. */
function find(key: string, n?: number, one?: string): string {
  const text = key.trim()
  const hit = dict?.[text]
  if (hit === undefined) return n === 1 && one !== undefined ? one : key
  let out = hit
  if (hit.includes('^')) {
    const forms = hit.split('^')
    if (n === undefined) out = forms[forms.length - 1]
    else {
      const rule = plural!.select(n)
      // Hebrew says "two" with its own rule; the texts only tell one from many.
      out = rule === 'one' ? forms[0] : rule === 'few' && forms.length > 2 ? forms[1] : forms[forms.length - 1]
    }
  }
  if (text === key) return out
  return key.slice(0, key.length - key.trimStart().length) + out + key.slice(key.trimEnd().length)
}

const HOLE = /\{(\d+)\}/

export function __t(key: string, args?: unknown[], n?: number, one?: string): string {
  const text = find(key, n, one)
  if (!args || !args.length) return text
  return text
    .split(HOLE)
    .map((part, i) => {
      if (i % 2 === 0) return part
      const v = args[Number(part)]
      return typeof v === 'string' ? ltr(v) : String(v)
    })
    .join('')
}

/** The same with elements in the holes: links and bold words stay themselves, in the order the language needs. */
export function __x(key: string, args?: unknown[], n?: number, one?: string): ReactNode {
  const text = find(key, n, one)
  if (!args || !args.length) return text
  const parts = text.split(HOLE).map((part, i) => {
    if (i % 2 === 0) return part
    const v = args[Number(part)] as ReactNode
    return typeof v === 'string' ? ltr(v) : v
  })
  return createElement(Fragment, null, ...parts)
}

type Words = [key: string, args?: unknown[], n?: number, one?: string]
const Text = ({ words }: { words: Words }) => __x(...words)
/** For elements made once at the top of a file, like the guide's: they read their words when drawn. */
export const __lazyText = (...words: Words): ReactNode => createElement(Text, { words })

export const __loc = () => languageOf(lang).locale

const LAZY = Symbol('text')
type Lazy = (() => unknown) & { [LAZY]?: true }
export const __lazy = (get: () => unknown): Lazy => Object.assign(get, { [LAZY]: true as const })

/** An array from the top of a file whose texts are read each time, so they follow the language. */
export function __list<T>(items: T[]): T[] {
  items.forEach((item, i) => {
    const get = item as unknown as Lazy
    if (typeof get === 'function' && get[LAZY]) Object.defineProperty(items, i, { get, enumerable: true, configurable: true })
  })
  return items
}

/** From one thing to the next, the way the language reads. */
export const arrow = (back = false) => ((languageOf(lang).dir === 'rtl') !== back ? '←' : '→')

/**
 * Keeps "3 Intake" and "20 × 40 × 1" in their own order inside Hebrew, where a number at the start
 * would move to the other end. Invisible marks, so only for showing.
 */
export function ltr(text: string): string {
  if (lang !== 'he' || !/[0-9]/.test(text) || !/[^0-9.,]/.test(text) || /[\u0590-\u05ff\u2066-\u2069]/.test(text)) return text
  return `\u2066${text}\u2069`
}

/** Translates a value that has to stay English in the code or the database: a machine, a status. */
export function tr(text: string): string
export function tr(text: string | null | undefined): string | null | undefined
export function tr(text: string | null | undefined) {
  return text ? find(text) : text
}

/** The English text whatever language is on: for things saved for the whole team, and exports. */
export function inEnglish<T>(make: () => T): T {
  const was = [lang, dict, plural] as const
  lang = 'en'
  dict = null
  plural = null
  try {
    return make()
  } finally {
    ;[lang, dict, plural] = was
  }
}
