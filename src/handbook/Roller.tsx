import { WORDS, type Lang } from './catalog'

// Kept out of the JSX: each language is written in itself, whatever language Steamhub is in
const SIDES = { en: ['A', 'English'], he: ['א', 'עברית'] }

/** A drum with A on one side and א on the other. */
export function Roller({ lang, onFlip }: { lang: Lang; onFlip: () => void }) {
  return (
    <button type="button" className="hbx-roller" data-lang={lang} onClick={onFlip} aria-label={WORDS[lang].lang} dir="ltr">
      <span className="hbx-roller__slot" aria-hidden="true">
        <span className="hbx-roller__drum">
          <i>{SIDES.en[0]}</i>
          <i />
          <i>{SIDES.he[0]}</i>
          <i />
        </span>
      </span>
      <span className="hbx-roller__name" aria-hidden="true">
        <span>{SIDES.en[1]}</span>
        <span>{SIDES.he[1]}</span>
      </span>
    </button>
  )
}
