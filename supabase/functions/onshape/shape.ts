// Did a part's shape really change? Volume, surface and principal inertia don't care where a part
// is or how it's turned, so dragging it changes nothing. A new size, a hole that moved, or another
// material does.

// deno-lint-ignore no-explicit-any
type Any = any
/** v: volume in mm3. a: surface in mm2. i: inertia per kg, in mm2, smallest first. m: material. */
export interface Shape { v: number; a: number; i: number[] | null; m: string | null }

const mid = (x: Any): number => Number(Array.isArray(x) ? x[0] : x) || 0

/** From one body in Onshape's mass properties. Null when it has no volume to compare. */
export function shape(body: Any, material: string | null): Shape | null {
  const v = mid(body?.volume) * 1e9
  if (!(v > 0)) return null
  const mass = mid(body.mass)
  // Without a material Onshape has no mass, so there is no inertia to compare either.
  const i = body.hasMass && mass > 0 && Array.isArray(body.principalInertia) ? body.principalInertia.slice(0, 3).map((x: Any) => (Number(x) / mass) * 1e6).sort((a: number, b: number) => a - b) : null
  return { v, a: mid(body.periphery) * 1e6, i, m: material }
}

const same = (a: number, b: number) => Math.abs(a - b) <= 2e-6 * Math.max(Math.abs(a), Math.abs(b))

/** What changed, in words, or null when it's the same part. */
export function difference(was: Shape, now: Shape): string | null {
  const out: string[] = []
  if (!same(was.v, now.v)) {
    const d = now.v - was.v, n = Math.abs(d)
    out.push(`its volume went ${d > 0 ? 'up' : 'down'} by ${n >= 1000 ? `${(n / 1000).toFixed(1)} cm³` : `${n >= 1 ? Math.round(n) : n.toFixed(2)} mm³`}`)
  } else if (!same(was.a, now.a) || (was.i && now.i && was.i.some((x, k) => !same(x, now.i![k])))) out.push('something in it moved or changed shape, like a hole')
  if (was.m && now.m && was.m !== now.m) out.push(`its material is now ${now.m}, not ${was.m}`)
  return out.length ? out.join(', and ') : null
}
