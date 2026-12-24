import { useLocation, useNavigate } from 'react-router-dom'
import { Icon } from './Icon'

// One back button for every page below the main sections. It goes back through the app's own
// history; when the page was opened straight from a link (nothing to go back to), it goes up
// to the section the page belongs to instead of leaving Steamhub.

const TOP = ['/', '/stock', '/tools', '/handbook', '/manufacturing', '/manufacturing/start', '/manufacturing/board', '/manufacturing/robots', '/manufacturing/wishlist', '/catalog', '/prototypes', '/notifications', '/calendar', '/calendar/summary']

/** Where "up" is for a page opened from a link (a WhatsApp link to a prototype, a part, a piece). */
function parentOf(path: string) {
  if (path.startsWith('/manufacturing/')) return '/manufacturing'
  if (path.startsWith('/prototypes/')) return '/prototypes'
  if (path.startsWith('/calendar/')) return '/calendar'
  if (path.startsWith('/calculators') || path.startsWith('/tools/')) return '/tools'
  if (path.startsWith('/stock/')) return '/stock'
  if (path.startsWith('/handbook/')) return '/handbook'
  return '/'
}

export function BackButton() {
  const location = useLocation()
  const navigate = useNavigate()
  // The Pit's tabs are all one section, so none of them gets a back button.
  if (TOP.includes(location.pathname) || /^\/pit(\/|$)/.test(location.pathname)) return null

  // React Router numbers the pages of a visit from 0. The page's key isn't enough: a page that
  // forwards to another one (Make, from a link) gives the new page a key with nothing behind it,
  // and Back then left Steamhub.
  const hasHistory = (window.history.state?.idx ?? 0) > 0

  return (
    <button type="button" className="back" onClick={() => (hasHistory ? navigate(-1) : navigate(parentOf(location.pathname)))}>
      <Icon name="back" size={18} /> Back
    </button>
  )
}
