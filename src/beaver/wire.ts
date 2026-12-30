// Other windows of this browser, straight away and also with no connection. Other people: cloud.ts.
import type { Op, Thing } from './model'

export type Msg =
  /** I'm here, and this is what I have. */
  | { t: 'hi' | 'have'; things: Thing[] }
  | { t: 'ops'; ops: Op[] }
  /** A cursor: where, what it's carrying, what it's saying. */
  | { t: 'at'; x: number; y: number; touch: boolean; hold: string[]; say: string; every: number }
  | { t: 'bye' }
export type Sent = Msg & { from: string; name: string; color: string; uid?: string }

export interface Wire {
  post(m: Sent): void
  close(): void
}

export function tabs(board: string, hear: (m: Sent) => void): Wire {
  if (!('BroadcastChannel' in window)) return { post() {}, close() {} }
  const ch = new BroadcastChannel(`beaverboard:${board}`)
  ch.onmessage = (e: MessageEvent<Sent>) => hear(e.data)
  return { post: (m) => ch.postMessage(m), close: () => ch.close() }
}
