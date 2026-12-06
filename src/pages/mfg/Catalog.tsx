import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { CotsSearch } from '../../components/CotsSearch'
import { CotsItemSheet } from '../../components/CotsItem'
import { getCots, type CotsItem } from '../../lib/cots'

// The vendors' catalog (CATALOG.md, phase C): search everything the FRC stores sell, see the price
// in USD and NIS, open the store page, put it on the wishlist. Its own section (/catalog) since
// 2026-12-06; an empty search lists everything.

export default function Catalog() {
  const [params, setParams] = useSearchParams()
  const [open, setOpen] = useState<CotsItem | null>(null)
  const itemKey = params.get('item')

  // Ctrl K and links open an item straight away.
  useEffect(() => {
    if (!itemKey) return setOpen(null)
    if (open?.key === itemKey) return
    getCots(itemKey).then((c) => setOpen(c))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [itemKey])

  const onQuery = useCallback(
    (q: string, cat: string | null) => {
      setParams(
        (cur) => {
          const next = new URLSearchParams(cur)
          if (q.trim()) next.set('q', q)
          else next.delete('q')
          if (cat) next.set('cat', cat)
          else next.delete('cat')
          return next
        },
        { replace: true },
      )
    },
    [setParams],
  )

  const pick = (c: CotsItem) => {
    setOpen(c)
    setParams((cur) => {
      const next = new URLSearchParams(cur)
      next.set('item', c.key)
      return next
    })
  }
  const close = () => {
    setOpen(null)
    setParams(
      (cur) => {
        const next = new URLSearchParams(cur)
        next.delete('item')
        return next
      },
      { replace: true },
    )
  }

  return (
    <div className="page">
      <div className="page__head">
        <h1 className="page__title">Catalog</h1>
        <Link to="/manufacturing/wishlist" className="q-btn">
          Wishlist
        </Link>
      </div>
      <CotsSearch q={params.get('q') ?? ''} cat={params.get('cat')} onQuery={onQuery} onPick={pick} autoFocus limit={60} browse />
      <CotsItemSheet item={open} onClose={close} onChanged={(c) => setOpen(c)} />
    </div>
  )
}
