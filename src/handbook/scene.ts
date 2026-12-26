import type { Paint, Shape } from '../lib/solid/shapes'

// Draws a mechanism made of moving pieces: first as an ink drawing that draws itself, then as metal
// that fills in from the floor up. Real shadows, lines of an even weight on every screen.
// The parts catalogue has its own, simpler renderer (lib/solid/draw.ts): one still part per picture.

export type V3 = [number, number, number]

/** A piece that moves as one. `at` is set before each frame; `spin` turns it around z at its own middle. */
export interface Piece {
  at: V3
  spin: number
  /** Nothing of it shows below this height, mm: it comes up through something. */
  over?: number
  vao: WebGLVertexArrayObject
  lineVao: WebGLVertexArrayObject
  count: number
  lines: number
  data: WebGLBuffer[]
}

/** A belt in the plane facing you: the way it runs, and how much of it is there yet. */
export interface Belt {
  path: [number, number][]
  z: number
  width: number
  /** 0 to 1, from the end of the path back to its start. */
  shown: number
  /** How far it has run, mm: its teeth move along. */
  run?: number
  tint?: Paint
}

export interface Frame {
  /** 0 to 1: how much of the ink drawing is there. */
  drawn: number
  /** How far from the middle the shadow on the floor has faded out, mm. */
  reach?: number
  /** mm above the floor the metal has filled up to. */
  filled: number
  yaw: number
  pitch: number
  /** Middle of the picture, mm, and how much height it shows. */
  look: V3
  tall: number
  dark: boolean
  paper: V3
  belts: Belt[]
}

const VERT = `#version 300 es
layout(location=0) in vec3 p; layout(location=1) in vec3 n; layout(location=2) in vec4 c;
uniform mat4 cam; uniform mat4 sun; uniform vec3 at; uniform vec2 spin;
out vec3 vn; out vec3 vw; out vec4 vc; out vec4 vs;
vec3 r(vec3 v){ return vec3(v.x*spin.x - v.y*spin.y, v.x*spin.y + v.y*spin.x, v.z); }
void main(){ vec3 w = r(p) + at; vn = r(n); vw = w; vc = c; vs = sun * vec4(w + vn*3.0, 1.0); gl_Position = cam * vec4(w,1.0); }`

const SHADE = `
uniform highp sampler2DShadow map;
const vec2 D[12] = vec2[](vec2(-.33,-.84),vec2(.96,-.19),vec2(-.7,.46),vec2(-.2,.62),vec2(.47,-.75),vec2(-.92,-.4),vec2(.79,.6),vec2(.19,.05),vec2(-.45,-.1),vec2(.35,.89),vec2(.5,.25),vec2(.1,-.4));
float lit(vec4 s, float soft){
  vec3 q = s.xyz*.5+.5; float a = 0.0;
  float t = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898,78.233)))*43758.5453)*6.283;
  mat2 m = mat2(cos(t),sin(t),-sin(t),cos(t));
  for(int i=0;i<12;i++) a += texture(map, vec3(q.xy + m*D[i]*soft, q.z - .0012));
  return a/12.0;
}`

const FACE = `#version 300 es
precision highp float;
in vec3 vn; in vec3 vw; in vec4 vc; in vec4 vs; out vec4 o;
uniform vec3 eye; uniform float filled; uniform vec3 paper; uniform float night; uniform float over;
${SHADE}
void main(){
  if (vw.y < over) discard;
  if (vw.y > filled) { o = vec4(paper,1.0); return; }
  vec3 v = normalize(eye - vw); vec3 n = normalize(vn); if (dot(n,v)<0.0) n=-n;
  vec3 L = normalize(vec3(-.5,.85,.75));
  float key = max(dot(n,L),0.0) * lit(vs, .0011);
  float side = max(dot(n, normalize(vec3(.9,.1,.3))),0.0);
  vec3 r = reflect(-v,n);
  // Two studio softboxes, what makes brushed metal read as metal
  float box = smoothstep(.15,.75,r.y)*smoothstep(-.9,.2,r.z) + .55*smoothstep(.55,.95,r.x);
  float spec = pow(max(dot(n,normalize(L+v)),0.0),46.0);
  float low = .8 + .2*smoothstep(0.0,260.0,vw.y);
  vec3 c = vc.rgb*(.5 + .2*(.5+.5*n.y) + .52*key + .1*side)*low + vc.a*(.22*box*mix(vc.rgb,vec3(1),.4) + .35*spec*key);
  float edge = 1.0 - smoothstep(0.0, 26.0, filled - vw.y);
  c = mix(c, vec3(.996,.416,0.), edge*step(filled, 2600.0));
  o = vec4(mix(c, c*.92, night),1.0);
}`

const FLOOR = `#version 300 es
precision highp float;
in vec3 vw; in vec4 vs; in vec3 vn; in vec4 vc; out vec4 o; uniform float filled; uniform float night; uniform float reach;
${SHADE}
void main(){
  float d = length(vw.xz*vec2(1.0,1.05));
  float a = (1.0-lit(vs,.0045))*mix(.36,.7,night)*(1.0-smoothstep(reach*.48,reach,d))*smoothstep(0.0,1200.0,filled);
  o = vec4(0.0,0.0,0.0,a);
}`

const LINEV = `#version 300 es
layout(location=0) in vec2 q; layout(location=1) in vec3 a; layout(location=2) in vec3 b; layout(location=3) in float t;
uniform mat4 cam; uniform vec3 at; uniform vec2 spin; uniform vec2 px; uniform float w; uniform float drawn;
out float wy; out float side;
vec3 r(vec3 v){ return vec3(v.x*spin.x - v.y*spin.y, v.x*spin.y + v.y*spin.x, v.z) + at; }
void main(){
  float k = clamp((drawn - t*.72)/.28, 0.0, 1.0); k = 1.0-pow(1.0-k,3.0);
  vec3 A = r(a), B = mix(A, r(b), k);
  vec4 ca = cam*vec4(A,1.0), cb = cam*vec4(B,1.0);
  vec2 d = (cb.xy/cb.w - ca.xy/ca.w)*px; float l = length(d); d = l>1e-4 ? d/l : vec2(1,0);
  vec4 c = q.x<.5 ? ca : cb;
  c.xy += (vec2(-d.y,d.x)*q.y + d*(q.x*2.0-1.0)*.35)*w/px*c.w*(k>0.0?1.0:0.0);
  c.z -= .0009*c.w; wy = mix(A.y,B.y,q.x); side = q.y; gl_Position = c;
}`
const LINEF = `#version 300 es
precision highp float; in float wy; in float side; out vec4 o; uniform vec4 ink; uniform vec4 done; uniform float filled; uniform float over;
void main(){ if (wy < over) discard; vec4 c = wy < filled ? done : ink; o = vec4(c.rgb*c.a, c.a)*(1.0-smoothstep(.55,1.0,abs(side))); }`

const DEEP = `#version 300 es
precision highp float; in vec3 vw; uniform float over; out vec4 o; void main(){ if (vw.y < over) discard; o=vec4(1); }`

// ---------- Matrices, column first ----------
type M4 = Float32Array
const mul4 = (a: M4, b: M4) => {
  const o = new Float32Array(16)
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]
  return o
}
const norm = (a: V3): V3 => {
  const l = Math.hypot(...a) || 1
  return [a[0] / l, a[1] / l, a[2] / l]
}
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
function lookAt(eye: V3, to: V3): M4 {
  const z = norm([eye[0] - to[0], eye[1] - to[1], eye[2] - to[2]])
  const x = norm(cross([0, 1, 0], z))
  const y = cross(z, x)
  return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, eye), -dot(y, eye), -dot(z, eye), 1])
}

const SUN = 2048
const ORANGE: Paint = { tint: [1, 0.44, 0.05], shine: 0.15 }

/** What every drawing shares. A browser only allows a few 3D canvases at a time, and the home page has
 *  thirteen drawings: they're all made on one hidden canvas and copied to their own. */
interface Press {
  gl: WebGL2RenderingContext
  sheet: HTMLCanvasElement
  progs: Record<'face' | 'floor' | 'line' | 'deep', WebGLProgram>
  at: Map<WebGLProgram, Map<string, WebGLUniformLocation | null>>
  shadow: WebGLFramebuffer
  depth: WebGLTexture
  quad: WebGLBuffer
  floor: Piece
  belt: { vao: WebGLVertexArrayObject; buf: WebGLBuffer }
}
let press: Press | null = null

function layout(gl: WebGL2RenderingContext) {
  ;[[0, 3, 0], [1, 3, 12], [2, 4, 24]].forEach(([i, n, off]) => {
    gl.enableVertexAttribArray(i)
    gl.vertexAttribPointer(i, n, gl.FLOAT, false, 40, off)
  })
}

function upload({ gl, quad }: Pick<Press, 'gl' | 'quad'>, pos: V3[], nrm: V3[], col: number[], lines: V3[], at: V3 = [0, 0, 0]): Piece {
  const data = new Float32Array(pos.length * 10)
  pos.forEach((p, i) => data.set([...p, ...nrm[i], ...col.slice(i * 4, i * 4 + 4)], i * 10))
  const vao = gl.createVertexArray()!
  const buffers = [gl.createBuffer()!, gl.createBuffer()!]
  gl.bindVertexArray(vao)
  gl.bindBuffer(gl.ARRAY_BUFFER, buffers[0])
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW)
  layout(gl)

  const lineVao = gl.createVertexArray()!
  gl.bindVertexArray(lineVao)
  gl.bindBuffer(gl.ARRAY_BUFFER, quad)
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
  const n = lines.length / 2
  const L = new Float32Array(n * 7)
  for (let i = 0; i < n; i++) {
    const [a, b] = [lines[i * 2], lines[i * 2 + 1]]
    // Drawn from the floor up, with a little of a hand's disorder
    const [lo, hi] = a[1] <= b[1] ? [a, b] : [b, a]
    const t = Math.min(1, Math.max(0, ((lo[1] + at[1]) / 1150) * 0.8 + 0.2 * Math.abs(Math.sin(i * 0.37))))
    L.set([...lo, ...hi, t], i * 7)
  }
  gl.bindBuffer(gl.ARRAY_BUFFER, buffers[1])
  gl.bufferData(gl.ARRAY_BUFFER, L, gl.STATIC_DRAW)
  ;[[1, 3, 0], [2, 3, 12], [3, 1, 24]].forEach(([i, k, off]) => {
    gl.enableVertexAttribArray(i)
    gl.vertexAttribPointer(i, k, gl.FLOAT, false, 28, off)
    gl.vertexAttribDivisor(i, 1)
  })
  gl.bindVertexArray(null)
  return { at: [...at], spin: 0, vao, lineVao, count: pos.length, lines: n, data: buffers }
}

function start(): Press | null {
  if (press && !press.gl.isContextLost()) return press
  const sheet = document.createElement('canvas')
  const gl = sheet.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: true })
  if (!gl) return null
  const make = (v: string, f: string) => {
    const P = gl.createProgram()!
    for (const [type, src] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]] as const) {
      const s = gl.createShader(type)!
      gl.shaderSource(s, src)
      gl.compileShader(s)
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(s))
      gl.attachShader(P, s)
    }
    gl.linkProgram(P)
    return P
  }
  const progs = { face: make(VERT, FACE), floor: make(VERT, FLOOR), line: make(LINEV, LINEF), deep: make(VERT, DEEP) }
  const quad = gl.createBuffer()!
  gl.bindBuffer(gl.ARRAY_BUFFER, quad)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, -1, 1, -1, 0, 1, 1, 1]), gl.STATIC_DRAW)

  const depth = gl.createTexture()!
  gl.bindTexture(gl.TEXTURE_2D, depth)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, SUN, SUN, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null)
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL]]) gl.texParameteri(gl.TEXTURE_2D, k, v)
  const shadow = gl.createFramebuffer()!
  gl.bindFramebuffer(gl.FRAMEBUFFER, shadow)
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth, 0)
  gl.drawBuffers([gl.NONE])
  gl.bindFramebuffer(gl.FRAMEBUFFER, null)

  const F = 1500
  const f: V3[] = [[-F, 0, -F], [-F, 0, F], [F, 0, F], [-F, 0, -F], [F, 0, F], [F, 0, -F]]
  const floor = upload({ gl, quad }, f, f.map((): V3 => [0, 1, 0]), f.flatMap(() => [0, 0, 0, 0]), [])
  const vao = gl.createVertexArray()!
  const buf = gl.createBuffer()!
  gl.bindVertexArray(vao)
  gl.bindBuffer(gl.ARRAY_BUFFER, buf)
  layout(gl)
  return (press = { gl, sheet, progs, at: new Map(), shadow, depth, quad, floor, belt: { vao, buf } })
}

export class Scene {
  private ink: CanvasRenderingContext2D
  private canvas: HTMLCanvasElement
  private made: { by: Press; what: Piece }[] = []
  readonly pieces: Piece[] = []
  private cam: M4 = new Float32Array(16)

  static on(canvas: HTMLCanvasElement) {
    const ink = canvas.getContext('2d')
    return ink && start() ? new Scene(ink, canvas) : null
  }

  private constructor(ink: CanvasRenderingContext2D, canvas: HTMLCanvasElement) {
    this.ink = ink
    this.canvas = canvas
  }

  /** The page is gone: gives its parts' memory back. */
  close() {
    for (const { by, what } of this.made) {
      if (by !== press) continue
      by.gl.deleteVertexArray(what.vao)
      by.gl.deleteVertexArray(what.lineVao)
      for (const b of what.data) by.gl.deleteBuffer(b)
    }
    this.made = []
    this.pieces.length = 0
  }

  add(s: Shape, at: V3 = [0, 0, 0]): Piece {
    const { pos, nrm, lines, paint } = s.raw()
    const col: number[] = []
    for (const p of paint) for (let i = 0; i < p.count; i++) col.push(...p.tint, p.shine)
    const by = start()!
    const piece = upload(by, pos, nrm, col, lines, at)
    this.made.push({ by, what: piece })
    this.pieces.push(piece)
    return piece
  }

  /** Where a point in the scene is on the canvas, in CSS pixels. */
  spot(p: V3): [number, number] {
    const m = this.cam
    const o = [0, 1, 3].map((r) => m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r])
    return [((o[0] / o[2] + 1) / 2) * this.canvas.clientWidth, ((1 - o[1] / o[2]) / 2) * this.canvas.clientHeight]
  }

  private u(P: WebGLProgram, name: string) {
    const { at, gl } = press!
    let m = at.get(P)
    if (!m) at.set(P, (m = new Map()))
    if (!m.has(name)) m.set(name, gl.getUniformLocation(P, name))
    return m.get(name)!
  }

  private belts(list: Belt[]) {
    const out: number[] = []
    for (const b of list) {
      const P = b.path
      if (P.length < 2 || b.shown <= 0) continue
      const run = b.run ?? 0
      const tint = b.tint ?? ORANGE
      const len = [0]
      for (let i = 1; i < P.length; i++) len.push(len[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]))
      const total = len[len.length - 1]
      const from = total * (1 - b.shown)
      const T = 2.4
      const [z0, z1] = [b.z - b.width / 2, b.z + b.width / 2]
      const tri = (a: V3, c: V3, d: V3, e: V3, n: V3, k: number) => {
        for (const v of [a, c, d, a, d, e]) out.push(...v, ...n, tint.tint[0] * k, tint.tint[1] * k, tint.tint[2] * k, tint.shine)
      }
      for (let i = 1; i < P.length; i++) {
        const [a, c] = [P[i - 1], P[i]]
        const l = len[i] - len[i - 1]
        if (l < 1e-6 || len[i] <= from) continue
        const d = [(c[0] - a[0]) / l, (c[1] - a[1]) / l]
        const n: V3 = [-d[1], d[0], 0]
        // Teeth: short dark steps measured from the belt's fixed end, so they travel with the belt
        const PITCH = 16
        let s = Math.max(len[i - 1], from)
        while (s < len[i] - 1e-6) {
          const cell = Math.floor((s - run) / (PITCH / 2) + 1e-6)
          const e = Math.min(len[i], (cell + 1) * (PITCH / 2) + run)
          const [u, w] = [s - len[i - 1], e - len[i - 1]]
          const tooth = cell % 2 === 0
          const q = (t: number, side: number, z: number): V3 => [a[0] + d[0] * t + n[0] * side * T, a[1] + d[1] * t + n[1] * side * T, z]
          const k = tooth ? 1 : 0.8
          tri(q(u, 1, z0), q(w, 1, z0), q(w, 1, z1), q(u, 1, z1), n, k)
          tri(q(u, -1, z0), q(w, -1, z0), q(w, -1, z1), q(u, -1, z1), [-n[0], -n[1], 0], k)
          tri(q(u, -1, z1), q(w, -1, z1), q(w, 1, z1), q(u, 1, z1), [0, 0, 1], k)
          tri(q(u, -1, z0), q(w, -1, z0), q(w, 1, z0), q(u, 1, z0), [0, 0, -1], k)
          s = e
        }
      }
    }
    return new Float32Array(out)
  }

  draw(f: Frame) {
    const { canvas } = this
    const [W, H] = [canvas.width, canvas.height]
    if (!W || !H || !press || press.gl.isContextLost()) return
    const { gl, progs, sheet } = press
    // The hidden sheet only ever grows
    if (sheet.width < W || sheet.height < H) {
      sheet.width = Math.max(sheet.width, W)
      sheet.height = Math.max(sheet.height, H)
    }
    const belt = this.belts(f.belts)
    gl.bindBuffer(gl.ARRAY_BUFFER, press!.belt.buf)
    gl.bufferData(gl.ARRAY_BUFFER, belt, gl.DYNAMIC_DRAW)

    // A long lens: enough depth to feel solid, uprights stay upright
    const fov = 0.36
    const dist = f.tall / 2 / Math.tan(fov / 2)
    const dir: V3 = [Math.sin(f.yaw) * Math.cos(f.pitch), Math.sin(f.pitch), Math.cos(f.yaw) * Math.cos(f.pitch)]
    const eye: V3 = [f.look[0] + dir[0] * dist, f.look[1] + dir[1] * dist, f.look[2] + dir[2] * dist]
    const [near, far] = [Math.max(dist * 0.2, dist - 1700), dist + 1700]
    const k = 1 / Math.tan(fov / 2)
    const proj = new Float32Array([(k * H) / W, 0, 0, 0, 0, k, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, (2 * far * near) / (near - far), 0])
    this.cam = mul4(proj, lookAt(eye, f.look))
    const s = norm([-0.5, 0.85, 0.75])
    const R = 1500
    const sunView = lookAt([s[0] * 2500, 800 + s[1] * 2500, s[2] * 2500], [0, 800, 0])
    const sun = mul4(new Float32Array([1 / R, 0, 0, 0, 0, 1 / R, 0, 0, 0, 0, -1 / 2400, 0, 0, 0, -2500 / 2400, 1]), sunView)

    const place = (P: WebGLProgram, p?: Piece) => {
      gl.uniform3fv(this.u(P, 'at'), p?.at ?? [0, 0, 0])
      gl.uniform2f(this.u(P, 'spin'), Math.cos(p?.spin ?? 0), Math.sin(p?.spin ?? 0))
      gl.uniform1f(this.u(P, 'over'), p?.over ?? -1e5)
    }
    const solids = (P: WebGLProgram) => {
      for (const p of this.pieces) {
        place(P, p)
        gl.bindVertexArray(p.vao)
        gl.drawArrays(gl.TRIANGLES, 0, p.count)
      }
      place(P)
      gl.bindVertexArray(press!.belt.vao)
      if (belt.length) gl.drawArrays(gl.TRIANGLES, 0, belt.length / 10)
    }

    gl.enable(gl.DEPTH_TEST)
    gl.depthFunc(gl.LEQUAL)
    gl.disable(gl.BLEND)
    gl.bindFramebuffer(gl.FRAMEBUFFER, press.shadow)
    gl.viewport(0, 0, SUN, SUN)
    gl.clear(gl.DEPTH_BUFFER_BIT)
    gl.useProgram(progs.deep)
    gl.uniformMatrix4fv(this.u(progs.deep, 'cam'), false, sun)
    solids(progs.deep)

    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.viewport(0, 0, W, H)
    gl.enable(gl.SCISSOR_TEST)
    gl.scissor(0, 0, W, H)
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, press.depth)
    const common = (P: WebGLProgram) => {
      gl.useProgram(P)
      gl.uniformMatrix4fv(this.u(P, 'cam'), false, this.cam)
      gl.uniformMatrix4fv(this.u(P, 'sun'), false, sun)
      gl.uniform1f(this.u(P, 'filled'), f.filled)
      gl.uniform1f(this.u(P, 'night'), f.dark ? 1 : 0)
      gl.uniform1i(this.u(P, 'map'), 0)
    }
    common(progs.face)
    gl.uniform3fv(this.u(progs.face, 'eye'), eye)
    gl.uniform3fv(this.u(progs.face, 'paper'), f.paper)
    solids(progs.face)

    gl.enable(gl.BLEND)
    gl.blendFuncSeparate(gl.ZERO, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    gl.depthMask(false)
    common(progs.floor)
    place(progs.floor)
    gl.uniform1f(this.u(progs.floor, 'reach'), f.reach ?? 1050)
    gl.bindVertexArray(press.floor.vao)
    gl.drawArrays(gl.TRIANGLES, 0, 6)

    const P = progs.line
    common(P)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    const d = W / (canvas.clientWidth || W)
    gl.uniform2f(this.u(P, 'px'), W / 2, H / 2)
    gl.uniform1f(this.u(P, 'w'), Math.max(0.9, 0.75 * d))
    gl.uniform1f(this.u(P, 'drawn'), f.drawn)
    gl.uniform4fv(this.u(P, 'ink'), f.dark ? [0.93, 0.92, 0.9, 0.9] : [0.1, 0.1, 0.09, 0.9])
    gl.uniform4fv(this.u(P, 'done'), f.dark ? [0.02, 0.02, 0.02, 0.6] : [0.08, 0.08, 0.08, 0.5])
    for (const p of this.pieces) {
      if (!p.lines) continue
      place(P, p)
      gl.bindVertexArray(p.lineVao)
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, p.lines)
    }
    gl.bindVertexArray(null)
    gl.depthMask(true)
    gl.disable(gl.SCISSOR_TEST)
    this.ink.clearRect(0, 0, W, H)
    this.ink.drawImage(sheet, 0, sheet.height - H, W, H, 0, 0, W, H)
  }
}
