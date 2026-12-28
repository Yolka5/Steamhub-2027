// Rig: global rotations per bone, two-bone IK for arms and legs. Local frame: x = their left, y up, z forward. Metres.
export const V = {
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  mul: (a, k) => [a[0] * k, a[1] * k, a[2] * k],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  len: (a) => Math.hypot(...a),
  norm(a) {
    const l = Math.hypot(...a) || 1
    return [a[0] / l, a[1] / l, a[2] / l]
  },
  lerp: (a, b, t) => a.map((x, i) => x + (b[i] - x) * t),
}
const { add, sub, mul, dot, cross, norm, len } = V
// 3x3, row major
const mm = (a, b) => {
  const r = Array(9)
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) r[i * 3 + j] = a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j]
  return r
}
const mv = (m, v) => [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]]
const T = (m) => [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]]
const cols = (a, b, c) => [a[0], b[0], c[0], a[1], b[1], c[1], a[2], b[2], c[2]]
const RX = (a) => {
    const c = Math.cos(a),
      s = Math.sin(a)
    return [1, 0, 0, 0, c, -s, 0, s, c]
  },
  RY = (a) => {
    const c = Math.cos(a),
      s = Math.sin(a)
    return [c, 0, s, 0, 1, 0, -s, 0, c]
  },
  RZ = (a) => {
    const c = Math.cos(a),
      s = Math.sin(a)
    return [c, -s, 0, s, c, 0, 0, 0, 1]
  }
/** pitch forward, yaw to their left, roll to their right */
export const eul = (p, y, r) => mm(RY(y), mm(RX(p), RZ(r)))
const axis = (u, a) => {
  const c = Math.cos(a),
    s = Math.sin(a),
    t = 1 - c,
    [x, y, z] = u
  return [t * x * x + c, t * x * y - s * z, t * x * z + s * y, t * x * y + s * z, t * y * y + c, t * y * z - s * x, t * x * z - s * y, t * y * z + s * x, t * z * z + c]
}
const frame = (d, p) => {
  const x = norm(d),
    z = norm(sub(p, mul(x, dot(p, x))))
  return cols(x, cross(z, x), z)
}
export function makeRig(M) {
  const B = Object.fromEntries(M.bones.map((b, i) => [b, i])),
    J = M.joint,
    n = M.bones.length
  const L = (a, b) => len(sub(J[B[b]], J[B[a]]))
  const rest = {}
  for (const s of ['_l', '_r']) {
    const h = J[B['hand' + s]],
      f = norm(sub(J[B['fing' + s]], h)),
      th = norm(sub(J[B['thumb' + s]], h))
    // back of the hand -> palm, from finger and thumb directions
    const palm = norm(mul(cross(f, th), s === '_l' ? 1 : -1))
    rest['palm' + s] = palm
    rest['hand' + s] = frame(f, palm)
  }
  /** pose -> {R,p} per bone */
  return function solve(q) {
    const R = Array(n),
      p = Array(n)
    const put = (b, r) => {
      const i = B[b],
        k = M.parent[i]
      p[i] = k < 0 ? q.pelvis : add(p[k], mv(R[k], sub(J[i], J[k])))
      R[i] = r
    }
    const root = eul(q.hip[0], q.hip[1], q.hip[2])
    put('pelvis', root)
    const sp = (k) => mm(root, eul(q.spine[0] * k, q.spine[1] * k, q.spine[2] * k))
    put('spine_01', sp(0.3))
    put('spine_02', sp(0.65))
    put('spine_03', sp(1))
    const chest = sp(1)
    const hd = eul(q.head[0], q.head[1], q.head[2])
    const half = eul((q.hip[0] + q.spine[0] + q.head[0]) / 2, (q.hip[1] + q.spine[1] + q.head[1]) / 2, (q.hip[2] + q.spine[2] + q.head[2]) / 2)
    put('neck_01', half)
    put('head', hd)
    for (const s of ['_l', '_r']) {
      const sg = s === '_l' ? 1 : -1,
        a = q['arm' + s]
      // shoulder follows a high or far reach a little
      put('clavicle' + s, chest)
      put('upperarm' + s, chest)
      const reach = sub(a.at, p[B['upperarm' + s]])
      const lift = Math.max(0, Math.min(1, (reach[1] + 0.12) / 0.4)) * 0.28,
        fw = Math.max(0, Math.min(1, (reach[2] - 0.25) / 0.3)) * 0.22
      put('clavicle' + s, mm(chest, mm(RZ(sg * lift), RY(-sg * fw))))
      // arm
      const ui = B['upperarm' + s]
      put('upperarm' + s, chest)
      const o = p[ui],
        l1 = L('upperarm' + s, 'lowerarm' + s),
        l2 = L('lowerarm' + s, 'hand' + s)
      const ik = (o, t, l1, l2, pole) => {
        let d = sub(t, o),
          D = Math.min(len(d), (l1 + l2) * 0.995)
        d = norm(d)
        const x = (D * D + l1 * l1 - l2 * l2) / (2 * D),
          h = Math.sqrt(Math.max(0, l1 * l1 - x * x))
        const pp = norm(sub(pole, mul(d, dot(pole, d))))
        const mid = add(o, add(mul(d, x), mul(pp, h)))
        return [mid, add(o, mul(d, D)), pp]
      }
      const [el, wr, pe] = ik(o, a.at, l1, l2, a.pole || [sg * 0.5, -1, -0.35])
      const f0 = [0, 0, 1],
        d1 = sub(J[B['lowerarm' + s]], J[ui]),
        d2 = sub(J[B['hand' + s]], J[B['lowerarm' + s]])
      const bend = mul(pe, -1) // the forearm flexes away from the elbow's side
      R[ui] = mm(frame(sub(el, o), bend), T(frame(d1, f0)))
      let Rf = mm(frame(sub(wr, el), bend), T(frame(d2, f0)))
      // hand: finger direction and where the palm looks
      const fd = a.fing || norm(add(norm(sub(wr, el)), [0, -0.15, 0]))
      const Rh = a.palm ? mm(frame(fd, a.palm), T(rest['hand' + s])) : Rf
      if (a.palm) {
        // share the wrist's twist with the forearm
        const ax = norm(sub(wr, el)),
          rel = mm(Rh, T(Rf)),
          want = mv(rel, mv(Rf, rest['palm' + s])),
          have = mv(Rf, rest['palm' + s])
        const u = norm(sub(have, mul(ax, dot(have, ax)))),
          v = norm(sub(want, mul(ax, dot(want, ax))))
        const ang = Math.atan2(dot(cross(u, v), ax), dot(u, v))
        Rf = mm(axis(ax, ang * 0.55), Rf)
      }
      put('lowerarm' + s, Rf)
      put('hand' + s, Rh)
      const cu = a.curl ?? 0.5,
        hx = norm(cross(mv(Rh, norm(sub(J[B['fing' + s]], J[B['hand' + s]]))), mv(Rh, rest['palm' + s])))
      put('fing' + s, mm(axis(hx, cu * 1.2), Rh))
      put('thumb' + s, mm(axis(hx, cu * 0.35), Rh))
      // leg
      const g = q['leg' + s],
        hi = B['thigh' + s]
      put('thigh' + s, root)
      const Lf = mm(RY(g.yaw), RX(g.pitch)),
        A = J[B['foot' + s]],
        ball = J[B['ball' + s]]
      // heel up pivots on the ball, toes up pivots on the heel
      const piv = g.pitch > 0 ? [ball[0], 0, ball[2]] : [A[0], 0, A[2] - 0.05]
      const base = RY(g.yaw),
        off = add(mv(base, sub(piv, [A[0], 0, A[2]])), mv(Lf, sub(A, piv)))
      const ank = add(g.at, off)
      const kp = norm(add(mv(RY(g.yaw * 0.6 + q.hip[1] * 0.4), [sg * 0.12, 0, 1]), [0, 0, 0]))
      const [kn, an, pk] = ik(p[hi], ank, L('thigh' + s, 'calf' + s), L('calf' + s, 'foot' + s), kp)
      const back = mul(pk, -1),
        t1 = sub(J[B['calf' + s]], J[hi]),
        t2 = sub(J[B['foot' + s]], J[B['calf' + s]])
      R[hi] = mm(frame(sub(kn, p[hi]), back), T(frame(t1, [0, 0, -1])))
      put('calf' + s, mm(frame(sub(an, kn), back), T(frame(t2, [0, 0, -1]))))
      put('foot' + s, Lf)
      put('ball' + s, g.pitch > 0 ? mm(RY(g.yaw), RX(g.pitch * 0.25)) : Lf)
    }
    return { R, p }
  }
}
/** Skin into out (local metres). */
export function skin(M, { R, p }, out) {
  const n = M.p.length / 3,
    J = M.joint
  // per bone offset: v' = R v + (p - R j)
  const o = R.map((r, i) => sub(p[i], mv(r, J[i])))
  for (let i = 0; i < n; i++) {
    const x = M.p[i * 3],
      y = M.p[i * 3 + 1],
      z = M.p[i * 3 + 2]
    let a = 0,
      b = 0,
      c = 0
    for (let k = 0; k < 4; k++) {
      const w = M.ww[i * 4 + k]
      if (!w) continue
      const j = M.wi[i * 4 + k],
        r = R[j],
        t = o[j]
      a += w * (r[0] * x + r[1] * y + r[2] * z + t[0])
      b += w * (r[3] * x + r[4] * y + r[5] * z + t[1])
      c += w * (r[6] * x + r[7] * y + r[8] * z + t[2])
    }
    out[i * 3] = a
    out[i * 3 + 1] = b
    out[i * 3 + 2] = c
  }
  return out
}
