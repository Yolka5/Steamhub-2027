import { Fragment, useSyncExternalStore, type ReactNode } from 'react'
import { currentLang, watchLang } from '../lib/i18n'

/**
 * Pages read their wording while they draw, so a new language means drawing them again. What was
 * loaded lives above this (the store, sign-in, notifications) and stays.
 */
export function LanguageRoot({ children }: { children: ReactNode }) {
  const lang = useSyncExternalStore(watchLang, currentLang)
  return <Fragment key={lang}>{children}</Fragment>
}
