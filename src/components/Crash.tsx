import { Component, type ReactNode } from 'react'

/**
 * The safety net: when a page breaks, the menu stays and the page says so, instead of a white
 * screen. Going to another page clears it (`at` changes).
 */
export class Crash extends Component<{ at: string; children: ReactNode }, { broke: string | null; at: string }> {
  state = { broke: null as string | null, at: this.props.at }

  static getDerivedStateFromError(e: unknown) {
    return { broke: e instanceof Error ? e.message : String(e) }
  }

  static getDerivedStateFromProps(props: { at: string }, state: { broke: string | null; at: string }) {
    return props.at === state.at ? null : { at: props.at, broke: null }
  }

  render() {
    if (this.state.broke == null) return this.props.children
    return (
      <div className="page">
        <h1 className="page__title">This page broke</h1>
        <p className="soft">What you saved is safe. Try again, and if it keeps happening send a screenshot of this to whoever looks after Steamhub.</p>
        <p>
          <button type="button" className="q-btn q-btn--main" onClick={() => this.setState({ broke: null })}>
            Try again
          </button>{' '}
          <button type="button" className="q-btn" onClick={() => location.reload()}>
            Reload Steamhub
          </button>
        </p>
        <p className="soft small">
          {this.state.at}: {this.state.broke}
        </p>
      </div>
    )
  }
}
