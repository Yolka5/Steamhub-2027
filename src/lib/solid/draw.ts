import type { Mesh } from './mesh'

// Draws a solid into any canvas. One WebGL context for the whole site: a phone allows only a few,
// and a list has dozens of parts. Each picture is drawn off screen and copied to its canvas.

/** Rows are the screen's right, up and towards-you directions, in the part's own axes. */
export type Turn = [number, number, number, number, number, number, number, number, number]
export type Tint = [number, number, number]

const VERT = `
attribute vec3 p; attribute vec3 n;
uniform mat3 turn; uniform vec4 fit; uniform float depth; uniform float eye;
varying vec3 vn; varying vec3 vv;
void main() {
  vec3 q = turn * p;
  vn = turn * n; vv = vec3(-q.xy, eye - q.z) / eye;
  float w = 1.0 - q.z / eye;
  gl_Position = vec4(q.x * fit.x + fit.z * w, q.y * fit.y + fit.w * w, -q.z / depth + depth / eye, w);
}`
// Light from the top left, a soft one from the right, and a rim, the way CAD shows brushed metal
const FRAG = `
precision mediump float;
uniform vec3 tint; uniform float shine;
varying vec3 vn; varying vec3 vv;
void main() {
  vec3 v = normalize(vv);
  vec3 n = normalize(vn);
  if (dot(n, v) < 0.0) n = -n;
  float key = max(dot(n, normalize(vec3(-0.45, 0.75, 0.62))), 0.0);
  float side = max(dot(n, normalize(vec3(0.9, 0.05, 0.35))), 0.0);
  float sky = 0.5 + 0.5 * n.y;
  vec3 h = normalize(normalize(vec3(-0.45, 0.75, 0.62)) + v);
  float spec = pow(max(dot(n, h), 0.0), 38.0) * shine;
  float rim = pow(1.0 - max(dot(n, v), 0.0), 3.0) * 0.18;
  vec3 c = tint * (0.4 + 0.19 * sky + 0.38 * key + 0.17 * side) + spec + rim * tint;
  gl_FragColor = vec4(min(c, 1.0), 1.0);
}`
const LVERT = `
attribute vec3 p;
uniform mat3 turn; uniform vec4 fit; uniform float depth; uniform float eye;
void main() {
  vec3 q = turn * p;
  float w = 1.0 - q.z / eye;
  gl_Position = vec4(q.x * fit.x + fit.z * w, q.y * fit.y + fit.w * w, -q.z / depth + depth / eye - 0.002 * w, w);
}`
const LFRAG = `
precision mediump float;
uniform vec4 ink;
void main() { gl_FragColor = vec4(ink.rgb * ink.a, ink.a); }`

interface Buffers {
  pos: WebGLBuffer
  nrm: WebGLBuffer
  lines: WebGLBuffer
}
interface Kit {
  gl: WebGLRenderingContext
  canvas: HTMLCanvasElement
  face: WebGLProgram
  line: WebGLProgram
  /** Newest last; the oldest are let go so the graphics memory stays small. */
  held: Map<Mesh, Buffers>
}

let kit: Kit | null = null
let dead = false

function start(): Kit | null {
  if (kit || dead) return kit
  const canvas = document.createElement('canvas')
  const gl = canvas.getContext('webgl', { alpha: true, antialias: true, premultipliedAlpha: true, powerPreference: 'low-power' })
  if (!gl) {
    dead = true
    return null
  }
  const program = (v: string, f: string) => {
    const P = gl.createProgram()!
    for (const [type, src] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]] as const) {
      const s = gl.createShader(type)!
      gl.shaderSource(s, src)
      gl.compileShader(s)
      gl.attachShader(P, s)
    }
    gl.bindAttribLocation(P, 0, 'p')
    gl.bindAttribLocation(P, 1, 'n')
    gl.linkProgram(P)
    return P
  }
  // The phone took the graphics away (another app needed them): start over at the next picture
  canvas.addEventListener('webglcontextlost', () => (kit = null))
  const face = program(VERT, FRAG)
  const line = program(LVERT, LFRAG)
  // A graphics chip that won't take them: the line pictures stay
  if (![face, line].every((P) => gl.getProgramParameter(P, gl.LINK_STATUS))) {
    dead = true
    return null
  }
  kit = { gl, canvas, face, line, held: new Map() }
  return kit
}

export const can3d = () => !!start()

const HELD = 12
function buffers(k: Kit, m: Mesh): Buffers {
  const { gl, held } = k
  const have = held.get(m)
  if (have) {
    held.delete(m)
    held.set(m, have)
    return have
  }
  const make = (data: Float32Array) => {
    const b = gl.createBuffer()!
    gl.bindBuffer(gl.ARRAY_BUFFER, b)
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW)
    return b
  }
  const b = { pos: make(m.pos), nrm: make(m.nrm), lines: make(m.lines) }
  held.set(m, b)
  for (const [old, x] of held) {
    if (held.size <= HELD) break
    for (const y of [x.pos, x.nrm, x.lines]) gl.deleteBuffer(y)
    held.delete(old)
  }
  return b
}

const EYE = 5.5 // how far the eye is, in part radii: enough depth to feel solid, no fish eye

const radius = (m: Mesh) => Math.hypot(m.size[0], m.size[1], m.size[2]) / 2 || 1

/** The part's box on screen at this turn, before any scaling: left, bottom, right, top. */
function extent(m: Mesh, t: Turn): [number, number, number, number] {
  const eye = radius(m) * EYE
  const o: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity]
  for (let i = 0; i < 8; i++) {
    const c = [i & 1 ? 0.5 : -0.5, i & 2 ? 0.5 : -0.5, i & 4 ? 0.5 : -0.5].map((k, j) => k * m.size[j])
    const w = 1 - (t[6] * c[0] + t[7] * c[1] + t[8] * c[2]) / eye
    const x = (t[0] * c[0] + t[1] * c[1] + t[2] * c[2]) / w
    const y = (t[3] * c[0] + t[4] * c[1] + t[5] * c[2]) / w
    o[0] = Math.min(o[0], x)
    o[1] = Math.min(o[1], y)
    o[2] = Math.max(o[2], x)
    o[3] = Math.max(o[3], y)
  }
  return o
}

/** Pixels per millimetre that make the part fill `w` × `h` at this turn. */
export const fitScale = (m: Mesh, t: Turn, w: number, h: number, margin = 0.84) => {
  const [x0, y0, x1, y1] = extent(m, t)
  return Math.min(w / (x1 - x0 || 1), h / (y1 - y0 || 1)) * margin
}

export interface Look {
  turn: Turn
  /** Canvas pixels per millimetre. */
  scale: number
  tint: Tint
  /** 0 matte (printed, Delrin) to 1 metal. */
  shine: number
  /** Moved by this many canvas pixels. */
  shift?: [number, number]
}

/** Draws the solid over the whole canvas. False when this device can't. */
export function drawSolid(target: HTMLCanvasElement, m: Mesh, look: Look): boolean {
  const k = start()
  const ctx = target.getContext('2d')
  if (!k || !ctx) return false
  const { gl, canvas } = k
  const W = target.width
  const H = target.height
  if (!W || !H) return false
  // Only ever grows, and only the corner that's needed is drawn: changing its size is slow
  if (canvas.width < W || canvas.height < H) {
    canvas.width = Math.max(canvas.width, W)
    canvas.height = Math.max(canvas.height, H)
  }
  const b = buffers(k, m)
  const R = radius(m)
  gl.viewport(0, 0, W, H)
  gl.enable(gl.SCISSOR_TEST)
  gl.scissor(0, 0, W, H)
  gl.clearColor(0, 0, 0, 0)
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
  gl.enable(gl.DEPTH_TEST)
  gl.depthFunc(gl.LEQUAL)
  const t = look.turn
  // GLSL wants columns
  const turn = [t[0], t[3], t[6], t[1], t[4], t[7], t[2], t[5], t[8]]
  // The nearer end looks bigger, so the middle of the picture isn't the middle of the part
  const [x0, y0, x1, y1] = extent(m, t)
  const sx = (look.shift?.[0] ?? 0) - ((x0 + x1) / 2) * look.scale
  const sy = (look.shift?.[1] ?? 0) + ((y0 + y1) / 2) * look.scale
  const common = (P: WebGLProgram) => {
    gl.useProgram(P)
    gl.uniformMatrix3fv(gl.getUniformLocation(P, 'turn'), false, turn)
    gl.uniform4f(gl.getUniformLocation(P, 'fit'), (2 * look.scale) / W, (2 * look.scale) / H, (2 * sx) / W, (-2 * sy) / H)
    gl.uniform1f(gl.getUniformLocation(P, 'depth'), R * 1.05)
    gl.uniform1f(gl.getUniformLocation(P, 'eye'), R * EYE)
  }
  const attr = (i: number, buf: WebGLBuffer) => {
    gl.bindBuffer(gl.ARRAY_BUFFER, buf)
    gl.enableVertexAttribArray(i)
    gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 0, 0)
  }
  gl.disable(gl.BLEND)
  common(k.face)
  attr(0, b.pos)
  attr(1, b.nrm)
  let first = 0
  for (const x of m.paint ?? [{ count: m.pos.length / 3, tint: look.tint, shine: look.shine }]) {
    gl.uniform3fv(gl.getUniformLocation(k.face, 'tint'), x.tint)
    gl.uniform1f(gl.getUniformLocation(k.face, 'shine'), 0.06 + 0.3 * x.shine)
    gl.drawArrays(gl.TRIANGLES, first, x.count)
    first += x.count
  }

  gl.enable(gl.BLEND)
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
  common(k.line)
  gl.uniform4f(gl.getUniformLocation(k.line, 'ink'), 0.09, 0.09, 0.08, 0.8)
  gl.disableVertexAttribArray(1)
  attr(0, b.lines)
  gl.drawArrays(gl.LINES, 0, m.lines.length / 3)

  ctx.clearRect(0, 0, W, H)
  ctx.drawImage(canvas, 0, canvas.height - H, W, H, 0, 0, W, H)
  return true
}

// ---------- Turning ----------

const mul = (a: Turn, b: Turn): Turn => {
  const o = [] as unknown as Turn
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o[r * 3 + c] = a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c]
  return o
}

/** Turned by a finger moving right (x) and down (y), in radians. */
export function turned(t: Turn, x: number, y: number): Turn {
  const [cx, sx, cy, sy] = [Math.cos(x), Math.sin(x), Math.cos(y), Math.sin(y)]
  const around: Turn = [cx, 0, sx, 0, 1, 0, -sx, 0, cx]
  const over: Turn = [1, 0, 0, 0, cy, -sy, 0, sy, cy]
  const r = mul(mul(over, around), t)
  // Back to exactly square, or it would slowly skew after many turns
  const u = unit([r[0], r[1], r[2]])
  const k = r[3] * u[0] + r[4] * u[1] + r[5] * u[2]
  const v = unit([r[3] - k * u[0], r[4] - k * u[1], r[5] - k * u[2]])
  return [...u, ...v, u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]] as Turn
}
const unit = (a: number[]) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1
  return a.map((x) => x / l)
}

/** How a part lies when it's first shown: long across the screen, its busier side up, seen from a little above. */
export function restTurn({ size, under }: Mesh): Turn {
  const flat = size[2] < size[1] * 0.35
  const k = under ? -1 : 1
  // Plates lean back like on a stand; bars and blocks lie on their side
  const start: Turn = flat ? [k, 0, 0, 0, 1, 0, 0, 0, k] : [1, 0, 0, 0, 0, k, 0, -k, 0]
  // A long shaft or tube turns more towards you, or it would be a thread across the picture
  const long = Math.min(1, Math.max(0, (size[0] / Math.max(size[1], 1e-6) - 4) / 14))
  return flat ? turned(start, -0.5 - 0.35 * long, -0.6) : turned(start, 0.6 + 0.5 * long, 0.45)
}

/** What it's made of, roughly as it looks: [colour, shine]. */
export function tintOf(material = '', machine = ''): [Tint, number] {
  const m = material.toLowerCase()
  if (machine === '3D print' || /pla|petg|abs|nylon|onyx|tpu|print/.test(m)) return [[0.98, 0.5, 0.16], 0]
  if (/poly ?carb|lexan|\bpc\b/.test(m)) return [[0.72, 0.84, 0.92], 0.8]
  if (/delrin|pom|acetal/.test(m)) return [[0.88, 0.87, 0.84], 0.15]
  if (/hdpe|uhmw/.test(m)) return [[0.9, 0.9, 0.88], 0.1]
  if (/wood|ply|mdf/.test(m)) return [[0.85, 0.7, 0.5], 0]
  if (/brass|bronze/.test(m)) return [[0.86, 0.72, 0.42], 1]
  if (/steel|iron/.test(m)) return [[0.66, 0.68, 0.7], 1]
  if (machine === 'Bought') return [[0.7, 0.71, 0.72], 0.6]
  return [[0.83, 0.845, 0.86], 1]
}
