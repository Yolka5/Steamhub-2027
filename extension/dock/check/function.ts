// Runs one of Steamhub's edge functions with its Onshape calls sent to the fake one.
const [name, port] = Deno.args, real = fetch
globalThis.fetch = ((u: string | URL | Request, o?: RequestInit) => real(typeof u === 'string' ? u.replace('https://cad.onshape.com', Deno.env.get('FAKE_ONSHAPE')!) : u, o)) as typeof fetch
const serve = Deno.serve
// deno-lint-ignore no-explicit-any
;(Deno as any).serve = (fn: Deno.ServeHandler) => serve({ port: Number(port), hostname: '127.0.0.1', onListen() {} }, fn)
await import(`../../../supabase/functions/${name}/index.ts`)
