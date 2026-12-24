declare module 'earcut' {
  /** Triangles as indexes into the points; `holes` holds each hole's first point. */
  export default function earcut(data: ArrayLike<number>, holes?: number[], dim?: number): number[]
}
