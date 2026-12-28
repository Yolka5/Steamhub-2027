// Draws one person: skin on the CPU, one small shared WebGL canvas, the room's own oblique camera.
import { makeRig, skin } from './rig.js'
const VS = `attribute vec3 p;attribute vec3 n;attribute vec2 c;attribute vec3 k;varying vec3 vk;uniform vec4 cam;uniform vec4 box;varying vec3 vp;varying vec3 vn;varying vec2 vc;
void main(){float X=p.x+cam.x*p.z,Y=cam.z*p.y-cam.y*p.z;vp=p;vn=n;vc=c;vk=k;float d=dot(p-vec3(box.xy,.9),vec3(-cam.x,cam.y/cam.z,1.));
gl_Position=vec4((X-box.x)*box.z,-(Y-box.y)*box.w,-d*.25,1.);}`
const FS = `#extension GL_OES_standard_derivatives : enable
precision highp float;varying vec3 vp;varying vec3 vn;varying vec2 vc;uniform vec4 cam;uniform float dark;varying vec3 vk;
void main(){vec3 f=normalize(cross(dFdx(vp),dFdy(vp)));vec3 V=normalize(vec3(-cam.x,cam.y/cam.z,1.));if(dot(f,V)<0.)f=-f;vec3 s=normalize(vn);if(dot(s,V)<0.)s=normalize(s-V*dot(s,V)*1.05);
vec3 N=normalize(mix(s,f,.6));float ao=clamp(vc.y,0.,1.1);
float key=max(0.,dot(N,normalize(vec3(-.62,.42,.72)))),sky=.5+.5*N.z,bounce=max(0.,-N.z)*.12;
float o=smoothstep(.18,.92,ao);
float L=(key*.86+sky*sky*.26+bounce)*mix(.3,1.,o);
L*=vk.x;
vec3 lo=vec3(.20,.0,.012),md=vec3(.56,.01,.02),mi=vec3(.88,.055,.04),hi=vec3(1.,.21,.15),top=vec3(1.,.5,.4);
vec3 col=mix(lo,md,smoothstep(0.,.3,L));col=mix(col,mi,smoothstep(.25,.58,L));col=mix(col,hi,smoothstep(.55,.92,L));col=mix(col,top,smoothstep(.92,1.2,L)*.8);
col+=vec3(-.05*max(0.,-vk.y),.085*max(0.,vk.y),.13*max(0.,-vk.y))*smoothstep(0.,.7,L);
float rim=pow(1.-max(0.,dot(s,V)),3.);col+=vec3(1.,.3,.2)*rim*mix(.14,.24,dark)*(.4+.6*sky);
if(vc.x>4.5&&vc.x<5.5){float q=.42+.58*max(0.,dot(f,normalize(vec3(-.45,.5,.95))));col=mix(mix(vec3(.38,.37,.35),vec3(.68,.66,.63),q),mix(vec3(.5),vec3(.95),q),dark);}gl_FragColor=vec4(col,1.);}`
// Everyone glows red. Parts differ in how light a red ([0]), people also by a slight lean to
// crimson (-1) or to orange (1) ([1]).
const TONE = { skin: [1.28, 0], shirt: [1, 0], legs: [0.6, 0], hair: [0.42, 0], shoes: [0.6, 0] }
const tones = (M) => {
  const c = { ...TONE, ...M.tone },
    split = !M.m.includes(8),
    seam = ([l, h]) => [l < 0.6 ? l * 1.8 : l * 0.55, h],
    of = [c.skin, c.shirt, c.shoes, c.hair, [0.2, 0], c.skin, [0.13, 0], [1.6, 0], c.legs, [c.hair[0] * 0.45 + 0.42, 0], [0.12, 0], seam(c.shirt), seam(c.legs), [1.3, 0], [0.5, 0]]
  return M.m.flatMap((m, i) => [...(split && m === 1 && M.p[i * 3 + 1] < 0.93 ? c.legs : of[m]), 0])
}
export function makePainter(M) {
  const cv = document.createElement('canvas'),
    gl = cv.getContext('webgl', { antialias: true, alpha: true, premultipliedAlpha: true, preserveDrawingBuffer: true })
  if (!gl || !gl.getExtension('OES_standard_derivatives')) return null
  const pr = gl.createProgram()
  for (const [t, s] of [
    [gl.VERTEX_SHADER, VS],
    [gl.FRAGMENT_SHADER, FS],
  ]) {
    const o = gl.createShader(t)
    gl.shaderSource(o, s)
    gl.compileShader(o)
    if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(o))
    gl.attachShader(pr, o)
  }
  gl.linkProgram(pr)
  gl.useProgram(pr)
  gl.enable(gl.DEPTH_TEST)
  const n0 = M.p.length / 3,
    n = n0 + 24,
    loc = new Float32Array(n * 3),
    pos = new Float32Array(n * 3),
    nor = new Float32Array(n * 3),
    idx = new Uint16Array([...M.t, ...[0, 1, 2, 3, 4, 5].flatMap((f) => [0, 1, 2, 0, 2, 3].map((k) => n0 + f * 4 + k))]),
    solve = makeRig(M)
  const buf = (d, name, size, use) => {
    const b = gl.createBuffer(),
      l = gl.getAttribLocation(pr, name)
    gl.bindBuffer(gl.ARRAY_BUFFER, b)
    gl.bufferData(gl.ARRAY_BUFFER, d, use)
    gl.enableVertexAttribArray(l)
    gl.vertexAttribPointer(l, size, gl.FLOAT, false, 0, 0)
    return b
  }
  const bp = buf(pos, 'p', 3, gl.DYNAMIC_DRAW),
    bn = buf(nor, 'n', 3, gl.DYNAMIC_DRAW)
  buf(new Float32Array([...M.m.flatMap((m, i) => [m, M.ao[i]]), ...Array(24).fill([5, 1]).flat()]), 'c', 2, gl.STATIC_DRAW)
  buf(new Float32Array([...tones(M), ...Array(72).fill(0)]), 'k', 3, gl.STATIC_DRAW)
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW)
  const U = (k) => gl.getUniformLocation(pr, k),
    uc = U('cam'),
    ub = U('box'),
    ud = U('dark')
  // box around the person, in room metres on the picture: x -1.1..1.1, y -2.0..+.5 from the feet
  const BW = 2.2,
    BH = 2.5
  const SIZE = {
    plate: [0.014, 0.4, 0.56, 0.0, 0.1, 0.02],
    tube: [0.045, 0.045, 1.05, 0, 0, 0.06],
    bar: [0.06, 0.06, 0.36, 0, 0, 0.02],
    block: [0.08, 0.08, 0.2, 0, 0, 0.02],
    part: [0.03, 0.2, 0.26, 0, -0.06, 0.02],
  }
  const HR = M.bones.indexOf('fing_r'),
    FACE = [
      [0, 1, 2],
      [1, 2, 0],
      [2, 0, 1],
    ].flatMap((a) => [
      [a, 1],
      [a, -1],
    ])
  function prop(per, s) {
    const z = per.load && per.lk > 0.01 ? SIZE[per.load] : null,
      k = per.lk || 0,
      h = s.p[HR].map((v) => v * K)
    let o = n0 * 3
    for (const [[a, b, c], sg] of FACE)
      for (const [u, v] of [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ]) {
        const p = [0, 0, 0]
        if (z) {
          p[a] = (sg * z[a]) / 2
          p[b] = ((u * z[b]) / 2) * sg
          p[c] = (v * z[c]) / 2
          loc[o] = h[0] - 0.01 + (p[0] + z[3]) * k
          loc[o + 1] = h[1] - 0.02 + (p[1] + z[4]) * k
          loc[o + 2] = h[2] + (p[2] + z[5]) * k
        } else loc[o] = loc[o + 1] = loc[o + 2] = 0
        o += 3
      }
  }
  // One set of moves for every body: a taller or wider person still puts their hands on the same
  // lever. `near` is 1 at the machine (hands exact), 0 on the way (the swing grows with them).
  const K = M.k || 1,
    wide = M.wide || 0
  const fit = (q, near) => {
    if (K === 1 && !wide) return q
    const back = wide * near,
      o = { ...q, pelvis: [q.pelvis[0] / K, q.pelvis[1], (q.pelvis[2] - back) / K] }
    for (const [s, sg] of [
      ['l', 1],
      ['r', -1],
    ]) {
      const a = q['arm_' + s],
        g = q['leg_' + s],
        far = [a.at[0] + sg * wide, a.at[1], a.at[2]]
      o['arm_' + s] = { ...a, at: a.at.map((v, i) => far[i] + (v / K - far[i]) * near) }
      o['leg_' + s] = { ...g, at: [(g.at[0] + sg * wide * 0.35) / K, g.at[1], (g.at[2] - back) / K] }
    }
    return o
  }
  return {
    BW,
    BH,
    cv,
    render(per, cam0, pxPerM, dark) {
      const cam = { ...cam0, kx: cam0.kx * (per.sh ?? 1) }
      const s = solve(fit(per.q, per.near ?? 1))
      skin(M, s, loc)
      if (K !== 1) for (let i = 0; i < n0 * 3; i++) loc[i] *= K
      prop(per, s)
      const f = [Math.cos(per.h), Math.sin(per.h)],
        l = [f[1], -f[0]]
      for (let i = 0; i < n; i++) {
        const a = loc[i * 3],
          b = loc[i * 3 + 1],
          c = loc[i * 3 + 2]
        pos[i * 3] = per.pos[0] + l[0] * a + f[0] * c
        pos[i * 3 + 1] = per.pos[1] + l[1] * a + f[1] * c
        pos[i * 3 + 2] = b
      }
      nor.fill(0)
      for (let k = 0; k < idx.length; k += 3) {
        const a = idx[k] * 3,
          b = idx[k + 1] * 3,
          c = idx[k + 2] * 3,
          ux = pos[b] - pos[a],
          uy = pos[b + 1] - pos[a + 1],
          uz = pos[b + 2] - pos[a + 2],
          vx = pos[c] - pos[a],
          vy = pos[c + 1] - pos[a + 1],
          vz = pos[c + 2] - pos[a + 2]
        // the room's frame is mirrored, so the outward normal flips
        const x = uy * vz - uz * vy,
          y = uz * vx - ux * vz,
          z = ux * vy - uy * vx
        for (const q of [a, b, c]) {
          nor[q] += x
          nor[q + 1] += y
          nor[q + 2] += z
        }
      }
      const W = Math.ceil(BW * pxPerM),
        H = Math.ceil(BH * pxPerM)
      if (cv.width !== W || cv.height !== H) {
        cv.width = W
        cv.height = H
      }
      gl.viewport(0, 0, W, H)
      gl.clearColor(0, 0, 0, 0)
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
      // centre of the box on the picture
      const cx = per.pos[0] + cam.kx * 0.9,
        cy = cam.ys * per.pos[1] - 0.75
      gl.uniform4f(uc, cam.kx, cam.ky, cam.ys, 0)
      gl.uniform1f(ud, dark ? 1 : 0)
      gl.uniform4f(ub, cx, cy, 2 / BW, 2 / BH)
      gl.bindBuffer(gl.ARRAY_BUFFER, bp)
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, pos)
      gl.bindBuffer(gl.ARRAY_BUFFER, bn)
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, nor)
      gl.drawElements(gl.TRIANGLES, idx.length, gl.UNSIGNED_SHORT, 0)
      return {
        x: cx - BW / 2,
        y: cy - BH / 2,
        feet: ['l', 'r'].map((k) => per.q['leg_' + k].at).map((a) => [per.pos[0] + l[0] * a[0] + f[0] * (a[2] + 0.06), per.pos[1] + l[1] * a[0] + f[1] * (a[2] + 0.06), a[1]]),
      }
    },
  }
}
