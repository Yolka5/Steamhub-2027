import { useLayoutEffect } from 'react'
import { useNavigationType } from 'react-router-dom'

/** A page opens at its top. Going back (and a reload) stays where the browser puts you. */
export function useTop() {
  const type = useNavigationType()
  useLayoutEffect(() => {
    if (type !== 'POP') scrollTo({ top: 0, behavior: 'instant' })
    // Only when the page opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
}
