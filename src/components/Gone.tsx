import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

/**
 * A link to something that isn't there (an old message, a deleted part), or a page for someone
 * else: what happened in one line, and where to go instead of a dead end.
 */
export function Gone({ title = 'Not here', children, to, label }: { title?: string; children: ReactNode; to: string; label: string }) {
  return (
    <div className="page page--narrow">
      <h1 className="page__title">{title}</h1>
      <p className="soft">{children}</p>
      <div className="page__actions">
        <Link to={to} className="q-btn q-btn--main">
          {label}
        </Link>
        {to !== '/' && (
          <Link to="/" className="q-btn">
            Home
          </Link>
        )}
      </div>
    </div>
  )
}

export const AdminOnly = () => (
  <Gone title="Admin only" to="/" label="Home">
    Only the team's admins open this page.
  </Gone>
)
