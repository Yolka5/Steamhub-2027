import { nest, type NestItem, type NestOpts, type NestResult } from './engine'

// Nesting runs here so the page stays responsive while it searches. One job per worker: the page
// ends the worker and starts a new one when the plate or parts change.

export type NestMsg = { id: number; result: NestResult } | { id: number; error: string }

self.onmessage = (e: MessageEvent<{ id: number; items: NestItem[]; opts: NestOpts }>) => {
  const { id, items, opts } = e.data
  const post = (m: NestMsg) => (self as unknown as Worker).postMessage(m)
  try {
    nest(items, opts, (result) => post({ id, result }))
  } catch (err) {
    post({ id, error: err instanceof Error ? err.message : String(err) })
  }
}
