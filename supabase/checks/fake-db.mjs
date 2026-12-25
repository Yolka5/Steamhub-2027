// A small stand-in for supabase-js over plain arrays, for claude-work.mjs. Only what the functions use.
export const T = {}, RPC = {}
export let user = null
export const as = (id) => { user = id }
const get = (r, k) => k.includes('->>') ? ((v) => (v == null ? null : String(v)))(r[k.split('->>')[0]]?.[k.split('->>')[1]]) : r[k]
class Q {
  constructor(t) { this.t = t; this.f = []; this.op = 'select' }
  select(_c, o) { this.back = true; this.head = o?.head; return this }
  insert(v) { this.op = 'insert'; this.v = v; return this }
  upsert(v, o) { this.op = 'upsert'; this.v = v; this.on = o.onConflict.split(','); return this }
  update(v) { this.op = 'update'; this.v = v; return this }
  delete() { this.op = 'delete'; return this }
  add(fn) { this.f.push(fn); return this }
  eq(k, v) { return this.add((r) => get(r, k) === v) }
  neq(k, v) { return this.add((r) => get(r, k) !== v) }
  in(k, v) { return this.add((r) => v.includes(get(r, k))) }
  is(k, v) { return this.add((r) => (get(r, k) ?? null) === v) }
  not(k, _o, v) { return this.add((r) => (get(r, k) ?? null) !== v) }
  lt(k, v) { return this.add((r) => get(r, k) < v) }
  gte(k, v) { return this.add((r) => get(r, k) >= v) }
  or(s) { return this.add((r) => s.split(',').some((x) => { const [k, o, ...v] = x.split('.'); const a = get(r, k) ?? null, b = v.join('.'); return o === 'is' ? a === null : o === 'lt' ? a !== null && a < b : String(a) === b })) }
  order(k, o) { this.o = [k, o?.ascending === false ? -1 : 1]; return this }
  limit(n) { this.n = n; return this }
  single() { this.one = true; return this }
  maybeSingle() { this.one = true; return this }
  run() {
    const tab = (T[this.t] ??= []), now = new Date().toISOString()
    const make = (v) => { const r = { id: crypto.randomUUID(), created_at: now, updated_at: now, ...(this.t === 'claude_work' ? { status: 'queued' } : {}), ...structuredClone(v) }; tab.push(r); return r }
    let rows
    if (this.op === 'insert') rows = [this.v].flat().map(make)
    else if (this.op === 'upsert') rows = [this.v].flat().map((v) => { const old = tab.find((r) => this.on.every((k) => r[k] === v[k])); return old ? Object.assign(old, v) : make(v) })
    else {
      rows = tab.filter((r) => this.f.every((f) => f(r)))
      if (this.op === 'update') rows.forEach((r) => Object.assign(r, structuredClone(this.v), { updated_at: now }))
      if (this.op === 'delete') T[this.t] = tab.filter((r) => !rows.includes(r))
    }
    if (this.o) rows = [...rows].sort((a, b) => (a[this.o[0]] > b[this.o[0]] ? 1 : a[this.o[0]] < b[this.o[0]] ? -1 : 0) * this.o[1])
    if (this.n) rows = rows.slice(0, this.n)
    return { data: this.head ? null : structuredClone(this.one ? rows[0] ?? null : rows), count: rows.length, error: null }
  }
  then(a, b) { return Promise.resolve().then(() => this.run()).then(a, b) }
}
export const createClient = () => ({
  from: (t) => new Q(t),
  rpc: async (n, a) => ({ data: RPC[n]?.(a) ?? null, error: null }),
  auth: { getUser: async (id) => ({ data: { user: id ? { id } : null } }) },
})
