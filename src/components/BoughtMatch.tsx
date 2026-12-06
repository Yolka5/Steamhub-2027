import { useState } from 'react'
import { Link } from 'react-router-dom'
import { CotsRow, CotsSearch, CotsThumb } from './CotsSearch'
import { PartThumb } from './PartThumb'
import { useBusy, useToast } from './ui'
import { confirmCots, cotsName, needsConfirm, priceText, SURE, useCotsItems, useUsdRate, type CotsItem } from '../lib/cots'
import { partName, type Part } from '../lib/mfg'
import { useShelfCounts } from '../lib/shelf'

// Bought parts matched to the vendors' catalog (CATALOG.md, phase D). Steamhub guesses (team memory,
// the name's numbers, then Claude with the part's picture); the uploader confirms here in one tap.
// "Right" teaches the name, so the next upload with it needs nobody.

export function BoughtMatch({ parts, checking, onChanged }: { parts: Part[]; checking: string | null; onChanged: () => void }) {
  const toast = useToast()
  const [busy, run] = useBusy()
  const todo = parts.filter(needsConfirm)
  const items = useCotsItems(todo.flatMap((p) => [p.cots_guess?.key, ...(p.cots_guess?.alts ?? [])]))
  const sure = todo.filter((p) => p.cots_guess?.key && p.cots_guess.sure >= SURE && items.has(p.cots_guess.key))

  const confirmSure = () =>
    run(async () => {
      for (const p of sure) {
        const err = await confirmCots(p.id, p.cots_guess!.key)
        if (err) return toast(err)
      }
      toast(`Confirmed ${sure.length}`)
      onChanged()
    })

  if (!todo.length)
    return <p className="soft">{checking ?? 'Every bought part is matched to the catalog.'}</p>

  return (
    <div className="bmatch">
      <p className="soft small">Steamhub guessed which catalog item each bought part is. Right teaches it the name, so the next upload knows it.</p>
      {checking && <p className="soft small num">{checking}</p>}
      {sure.length > 0 && (
        <button type="button" className="q-btn q-btn--main q-btn--wide" disabled={busy} onClick={confirmSure}>
          {busy ? 'Confirming' : `Confirm the ${sure.length} sure ${sure.length === 1 ? 'one' : 'ones'}`}
        </button>
      )}
      <ul className="bmatch__list">
        {todo.map((p) => (
          <li key={p.id}>
            <MatchRow part={p} items={items} onChanged={onChanged} />
          </li>
        ))}
      </ul>
    </div>
  )
}

function MatchRow({ part, items, onChanged }: { part: Part; items: Map<string, CotsItem>; onChanged: () => void }) {
  const toast = useToast()
  const g = part.cots_guess
  const guess = g?.key ? items.get(g.key) : undefined
  const [other, setOther] = useState(false)
  const [busy, run] = useBusy()

  const pick = (key: string | null) =>
    run(async () => {
      const err = await confirmCots(part.id, key)
      if (err) return toast(err)
      toast(key ? 'Saved. Steamhub will know this name next time.' : 'Marked as not in the catalog')
      onChanged()
    })

  const alts = (g?.alts ?? []).map((k) => items.get(k)).filter((c): c is CotsItem => !!c)
  const open = other || !guess

  return (
    <div className="bmatch__row">
      <div className="bmatch__part">
        <Link to={`/manufacturing/p/${part.id}`} className="sp-row__thumb" tabIndex={-1} aria-hidden="true">
          <PartThumb part={part} />
        </Link>
        <span className="bmatch__name">
          <span className="strong">{partName(part)}</span>
          <span className="soft small num">×{part.qty}</span>
        </span>
      </div>
      {guess ? (
        <div className="bmatch__guess">
          <CotsRow
            item={guess}
            end={
              <button type="button" className="q-btn q-btn--small" disabled={busy} onClick={() => pick(guess.key)}>
                Right
              </button>
            }
          />
          <p className="soft small">
            {g!.by === 'claude' ? `Claude: ${g!.why || 'picked from the picture and the name.'}` : g!.by === 'memory' ? 'Confirmed for this name before.' : 'From the numbers in the name.'}
            {g!.sure < SURE && <span className="tag tag--warn">Not sure</span>}
          </p>
        </div>
      ) : (
        <p className="soft small">{g ? 'No guess: the name says too little. Pick it below.' : 'Not guessed yet.'}</p>
      )}
      <p className="bmatch__more small">
        {!open && (
          <>
            <button type="button" className="text-btn" onClick={() => setOther(true)}>
              Something else
            </button>
            {' · '}
          </>
        )}
        <button type="button" className="text-btn" disabled={busy} onClick={() => pick(null)}>
          Not in the catalog
        </button>
      </p>
      {open && (
        <div className="bmatch__pick">
          {alts.length > 0 && (
            <ul className="rows">
              {alts.map((c) => (
                <li key={c.key}>
                  <CotsRow item={c} onClick={() => pick(c.key)} />
                </li>
              ))}
            </ul>
          )}
          <CotsSearch q={/^\s*part\s*\d+\s*$/i.test(part.name) ? '' : partName(part).replace(/-\s*m\s*irrored/i, '')} onPick={(c) => pick(c.key)} limit={12} />
        </div>
      )}
    </div>
  )
}

/** One line on a bought part's row: the item it is, or the guess waiting for a tap. */
export function CotsLine({ part, onCheck }: { part: Part; onCheck: () => void }) {
  const { rate } = useUsdRate()
  const key = part.cots_key ?? part.cots_guess?.key ?? null
  const item = useCotsItems([key]).get(key ?? '')
  const onShelf = useShelfCounts([part.cots_key]).get(part.cots_key ?? '')
  if (part.cots_key && item)
    return (
      <Link to={`/catalog?item=${encodeURIComponent(item.key)}`} className="small sp-row__why cots-line">
        <CotsThumb item={item} size={20} />
        {[item.sku, cotsName(item), priceText(item.price_usd, rate, item.price_from)].filter(Boolean).join(' · ')}
        {onShelf != null && part.status !== 'done' && (
          <span className={`tag${onShelf >= part.qty ? ' tag--ok' : ''}`}>
            {onShelf} on the shelf
          </span>
        )}
      </Link>
    )
  if (!needsConfirm(part)) return null
  return (
    <span className="small sp-row__why cots-line">
      {item ? <>Looks like {item.sku ?? cotsName(item)}. </> : 'Not matched to the catalog yet. '}
      <button type="button" className="text-btn" onClick={onCheck}>
        {item ? 'Check' : 'Pick it'}
      </button>
    </span>
  )
}
