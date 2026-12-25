// What's left of a used plate, as geometry only (no database here, so it can be checked on its own).
// A plate keeps its cut spots as outlines in mm from its corner, x along the long side. Everything
// else is worked out from them: the clean rectangles, whether a part fits in one, the area left.

type Poly = [number, number][]

/** A clean rectangle left on a plate, in mm from its corner, x along the long side. */
export interface Piece {
  x: number
  y: number
  w: number
  h: number
}

export interface CleanLeft {
  /** The clean rectangle with the biggest area. */
  biggest: Piece | null
  /** Sizes [long, short] that no other clean rectangle beats both ways. A part fits when it fits in one. */
  sizes: [number, number][]
  /** Every clean rectangle that can't grow, for plates marked with a few boxes. Null for cut outlines. */
  rects: Piece[] | null
  /** Clean area in mm². */
  area: number
}

/** The plate as cells: column edges, row edges, and which cells are taken. */
interface Cells {
  xs: number[]
  ys: number[]
  taken: Uint8Array
}

/** Boxes a plate can have and still list its pieces one by one. */
const FEW = 40

export const isBox = (poly: Poly) => poly.length === 4 && new Set(poly.map((q) => q[0])).size === 2 && new Set(poly.map((q) => q[1])).size === 2

const boxPoly = (x0: number, y0: number, x1: number, y1: number): Poly => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
]

const steps = (values: number[], hi: number) => [...new Set([0, hi, ...values.map((v) => Math.max(0, Math.min(hi, v)))])].sort((a, b) => a - b)

/** Cells cut exactly at the boxes' edges. */
function boxCells(L: number, W: number, boxes: [number, number, number, number][]): Cells {
  const xs = steps(boxes.flatMap((b) => [b[0], b[2]]), L)
  const ys = steps(boxes.flatMap((b) => [b[1], b[3]]), W)
  const nx = xs.length - 1
  const taken = new Uint8Array(nx * (ys.length - 1))
  for (const [x0, y0, x1, y1] of boxes)
    for (let j = 0; j < ys.length - 1; j++)
      for (let i = 0; i < nx; i++) if (xs[i] < x1 && xs[i + 1] > x0 && ys[j] < y1 && ys[j + 1] > y0) taken[j * nx + i] = 1
  return { xs, ys, taken }
}

/**
 * About 100k even cells: one is taken when its centre is inside a spot or a spot's edge crosses it,
 * then every taken cell grows by `clear`.
 */
function evenCells(L: number, W: number, spots: Poly[], clear: number): Cells {
  const c = Math.max(1, Math.sqrt((L * W) / 100000))
  const nx = Math.max(1, Math.floor(L / c))
  const ny = Math.max(1, Math.floor(W / c))
  const cx = L / nx
  const cy = W / ny
  const taken = new Uint8Array(nx * ny)
  for (const poly of spots) {
    if (poly.length < 3) continue
    let y0 = Infinity
    let y1 = -Infinity
    for (const q of poly) {
      y0 = Math.min(y0, q[1])
      y1 = Math.max(y1, q[1])
    }
    const j0 = Math.max(0, Math.floor(y0 / cy))
    const j1 = Math.min(ny - 1, Math.floor(y1 / cy))
    for (let j = j0; j <= j1; j++) {
      // Even-odd crossings of the row's centre line, then fill between pairs.
      const yc = (j + 0.5) * cy
      const xs: number[] = []
      for (let k = 0, m = poly.length - 1; k < poly.length; m = k++) {
        const [ax, ay] = poly[m]
        const [bx, by] = poly[k]
        if (ay > yc !== by > yc) xs.push(ax + ((yc - ay) / (by - ay)) * (bx - ax))
      }
      xs.sort((a, b) => a - b)
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const i0 = Math.max(0, Math.ceil(xs[k] / cx - 0.5))
        const i1 = Math.min(nx - 1, Math.floor(xs[k + 1] / cx - 0.5))
        for (let i = i0; i <= i1; i++) taken[j * nx + i] = 1
      }
    }
    // A thin spot can miss every centre: mark the cells its edges pass through too.
    for (let k = 0, m = poly.length - 1; k < poly.length; m = k++) {
      const [ax, ay] = poly[m]
      const [bx, by] = poly[k]
      const n = Math.ceil(Math.hypot(bx - ax, by - ay) / (Math.min(cx, cy) / 2)) + 1
      for (let t = 0; t <= n; t++) {
        const i = Math.floor((ax + ((bx - ax) * t) / n) / cx)
        const j = Math.floor((ay + ((by - ay) * t) / n) / cy)
        if (i >= 0 && i < nx && j >= 0 && j < ny) taken[j * nx + i] = 1
      }
    }
  }
  // Grow by the clearance: a square around each taken cell, done as two 1D passes.
  const gx = Math.ceil(clear / cx)
  const gy = Math.ceil(clear / cy)
  const grow = (src: Uint8Array, r: number, along: 'x' | 'y') => {
    if (r <= 0) return src
    const out = new Uint8Array(src.length)
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        if (!src[j * nx + i]) continue
        if (along === 'x') for (let d = Math.max(0, i - r); d <= Math.min(nx - 1, i + r); d++) out[j * nx + d] = 1
        else for (let d = Math.max(0, j - r); d <= Math.min(ny - 1, j + r); d++) out[d * nx + i] = 1
      }
    return out
  }
  const edges = (n: number, size: number) => Array.from({ length: n + 1 }, (_, i) => i * size)
  return { xs: edges(nx, cx), ys: edges(ny, cy), taken: grow(grow(taken, gx, 'x'), gy, 'y') }
}

/** Calls back once for every clean rectangle that can't grow in any direction (histogram per row). */
function eachRect({ xs, ys, taken }: Cells, found: (r: Piece) => void) {
  const nx = xs.length - 1
  const ny = ys.length - 1
  const hist = new Int32Array(nx)
  // How many cells of the next row are taken up to each column, to see if a rectangle could grow into it.
  const next = new Int32Array(nx + 1)
  const stack: number[] = []
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      hist[i] = taken[j * nx + i] ? 0 : hist[i] + 1
      next[i + 1] = next[i] + (j + 1 < ny ? taken[(j + 1) * nx + i] : 1)
    }
    stack.length = 0
    for (let i = 0; i <= nx; i++) {
      const height = i < nx ? hist[i] : 0
      while (stack.length && hist[stack[stack.length - 1]] >= height) {
        const h = hist[stack.pop()!]
        // Equal heights: the last one popped has the full width.
        if (h === height) continue
        const left = stack.length ? stack[stack.length - 1] + 1 : 0
        if (next[i] === next[left]) continue
        found({ x: xs[left], y: ys[j - h + 1], w: xs[i] - xs[left], h: ys[j + 1] - ys[j - h + 1] })
      }
      stack.push(i)
    }
  }
}

/**
 * What's clean on an L × W plate once the given spots are cut out, keeping `clear` mm off each spot
 * (the end mill's path runs outside the part). Spots that are all square boxes (typed, or marked by
 * hand) are worked out exactly; cut outlines on a grid, a few mm on the safe side.
 */
export function cleanLeft(L: number, W: number, spots: Poly[], clear = 3): CleanLeft {
  if (!(L > 0 && W > 0)) return { biggest: null, sizes: [], rects: [], area: 0 }
  const few = spots.length <= FEW && spots.every(isBox)
  const cells = few
    ? boxCells(
        L,
        W,
        spots.map((poly) => {
          const xs = poly.map((q) => q[0])
          const ys = poly.map((q) => q[1])
          return [Math.min(...xs) - clear, Math.min(...ys) - clear, Math.max(...xs) + clear, Math.max(...ys) + clear]
        }),
      )
    : evenCells(L, W, spots, clear)

  let biggest: Piece | null = null
  let sizes: [number, number][] = []
  const rects: Piece[] = []
  eachRect(cells, (r) => {
    if (!biggest || r.w * r.h > biggest.w * biggest.h) biggest = r
    if (few) rects.push(r)
    const a = Math.max(r.w, r.h)
    const b = Math.min(r.w, r.h)
    if (sizes.some((s) => s[0] >= a && s[1] >= b)) return
    sizes = sizes.filter((s) => s[0] > a || s[1] > b)
    sizes.push([a, b])
  })
  const nx = cells.xs.length - 1
  let area = 0
  cells.taken.forEach((t, k) => {
    const [i, j] = [k % nx, Math.floor(k / nx)]
    if (!t) area += (cells.xs[i + 1] - cells.xs[i]) * (cells.ys[j + 1] - cells.ys[j])
  })
  return { biggest, sizes, rects: few ? rects.sort((p, q) => q.w * q.h - p.w * p.h) : null, area }
}

/** Whether a rectangle this big fits in one of the clean pieces, either way round. */
export const fitsIn = (sizes: [number, number][], x: number, y: number) => sizes.some((s) => s[0] >= Math.max(x, y) && s[1] >= Math.min(x, y))

/**
 * The cut spots of a plate where only the given clean pieces are left: everything outside them, as
 * boxes. Pieces may overlap, which is how an L is two strips sharing a corner.
 */
export function outsidePieces(L: number, W: number, pieces: Piece[]): Poly[] {
  const { xs, ys, taken: clean } = boxCells(L, W, pieces.map((p) => [p.x, p.y, p.x + p.w, p.y + p.h]))
  const nx = xs.length - 1
  const done: [number, number, number, number][] = []
  let open: [number, number, number, number][] = []
  for (let j = 0; j < ys.length - 1; j++) {
    const row: typeof open = []
    for (let i = 0; i < nx; i++) {
      if (clean[j * nx + i]) continue
      const from = i
      while (i + 1 < nx && !clean[j * nx + i + 1]) i++
      // The same stretch cut in the row below: one taller box.
      const same = open.find((b) => b[0] === xs[from] && b[2] === xs[i + 1])
      row.push([xs[from], same ? same[1] : ys[j], xs[i + 1], ys[j + 1]])
      if (same) open = open.filter((b) => b !== same)
    }
    done.push(...open)
    open = row
  }
  return [...done, ...open].map((b) => boxPoly(...b))
}

// ----- Typing what's left -----

/** Where a piece sits along one side: against its start, against its end, or this far in. */
export type Side = 'start' | 'end' | number

/** One clean piece as it's typed: the numbers can still be empty. */
export interface TypedPiece {
  length: string
  width: string
  x: Side
  y: Side
}

export type LeftKind = 'one' | 'l' | 'two'

/** The shapes to start from. An L and two pieces ask for two numbers, the same as one rectangle. */
export function startPieces(kind: LeftKind, L: number, W: number): TypedPiece[] {
  if (kind === 'l')
    return [
      { length: String(L), width: '', x: 'start', y: 'start' },
      { length: '', width: String(W), x: 'start', y: 'start' },
    ]
  if (kind === 'two')
    return [
      { length: '', width: String(W), x: 'start', y: 'start' },
      { length: '', width: String(W), x: 'end', y: 'start' },
    ]
  return [{ length: '', width: '', x: 'start', y: 'start' }]
}

const CORNERS: [Side, Side][] = [
  ['start', 'start'],
  ['end', 'start'],
  ['end', 'end'],
  ['start', 'end'],
]

/** The next corner round, skipping ones that would leave a full-length piece where it is. */
export function nextCorner(p: TypedPiece, L: number, W: number): TypedPiece {
  const now = placeTyped(p, L, W)
  const at = CORNERS.findIndex(([x, y]) => p.x === x && p.y === y)
  for (let n = 1; n <= 4; n++) {
    const [x, y] = CORNERS[(at + n + 4) % 4]
    const there = placeTyped({ ...p, x, y }, L, W)
    if (there.x !== now.x || there.y !== now.y) return { ...p, x, y }
  }
  return p
}

/** Another piece, in the first corner no other piece holds. */
export function morePieces(pieces: TypedPiece[]): TypedPiece[] {
  const free = CORNERS.find(([x, y]) => !pieces.some((p) => p.x === x && p.y === y)) ?? CORNERS[0]
  return [...pieces, { length: '', width: '', x: free[0], y: free[1] }]
}

const num = (t: string) => {
  const n = Number(t.trim().replace(',', '.'))
  return t.trim() && n > 0 ? n : null
}

/** Where a typed piece lies on the plate. A number not typed yet gets a stand-in, and `guess` says so. */
export function placeTyped(p: TypedPiece, L: number, W: number): Piece & { guess: boolean } {
  let [w, h] = [num(p.length), num(p.width)]
  // Typed the other way round, and it only fits turned.
  if (w && h && (w > L || h > W) && h <= L && w <= W) [w, h] = [h, w]
  const guess = !w || !h
  const pw = Math.min(L, w ?? L * 0.35)
  const ph = Math.min(W, h ?? W * 0.35)
  const at = (s: Side, room: number) => (s === 'start' ? 0 : s === 'end' ? room : Math.max(0, Math.min(room, s)))
  return { x: at(p.x, L - pw), y: at(p.y, W - ph), w: pw, h: ph, guess }
}

/** What's wrong with the typed pieces, in words for a toast, or null when they can be saved. */
export function typedProblem(pieces: TypedPiece[], L: number, W: number): string | null {
  for (const [i, p] of pieces.entries()) {
    const name = pieces.length > 1 ? `piece ${i + 1}` : 'the clean piece'
    const [w, h] = [num(p.length), num(p.width)]
    if (!w || !h) return `Type the ${!w && !h ? 'length and width' : !w ? 'length' : 'width'} of ${name}.`
    if (!((w <= L && h <= W) || (h <= L && w <= W))) return `${w} × ${h} is bigger than the plate (${L} × ${W}).`
  }
  return pieces.length ? null : 'Add a clean piece.'
}

/** Clean rectangles back as typed pieces, to change them. */
export const asTyped = (rects: Piece[], L: number, W: number): TypedPiece[] =>
  rects.map((r) => ({
    length: String(+r.w.toFixed(1)),
    width: String(+r.h.toFixed(1)),
    x: r.x <= 0 ? 'start' : r.x + r.w >= L ? 'end' : r.x,
    y: r.y <= 0 ? 'start' : r.y + r.h >= W ? 'end' : r.y,
  }))
