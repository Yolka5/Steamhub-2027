// Small line drawings for the articles that aren't written yet. They draw themselves.

const LINES: Record<string, string[]> = {
  'how-we-design': ['M8 40 L28 8 L48 40 Z', 'M20 40 V31 H36 V40', 'M4 46 H52', 'M4 43 V49 M52 43 V49'],
  arms: ['M8 48 H28', 'M18 48 V32', 'M18 26 m-6 0 a6 6 0 1 0 12 0 a6 6 0 1 0 -12 0', 'M22 21 L44 8 M25 28 L48 14', 'M44 8 L52 6 M48 14 L54 14'],
  intakes: ['M6 14 H26 L38 26', 'M42 31 m-7 0 a7 7 0 1 0 14 0 a7 7 0 1 0 -14 0', 'M24 22 m-5 0 a5 5 0 1 0 10 0 a5 5 0 1 0 -10 0', 'M28 42 m-8 0 a8 8 0 1 0 16 0 a8 8 0 1 0 -16 0', 'M4 50 H52'],
  'end-effectors': ['M4 28 H18', 'M18 18 V38', 'M18 20 L34 10 L48 16', 'M18 36 L34 46 L48 40', 'M42 28 m-8 0 a8 8 0 1 0 16 0 a8 8 0 1 0 -16 0'],
  shooters: ['M22 34 m-14 0 a14 14 0 1 0 28 0 a14 14 0 1 0 -28 0', 'M22 34 m-4 0 a4 4 0 1 0 8 0 a4 4 0 1 0 -8 0', 'M4 34 A18 18 0 0 1 32 19', 'M44 12 m-6 0 a6 6 0 1 0 12 0 a6 6 0 1 0 -12 0', 'M4 50 H52'],
  conveyors: ['M12 36 m-6 0 a6 6 0 1 0 12 0 a6 6 0 1 0 -12 0', 'M44 36 m-6 0 a6 6 0 1 0 12 0 a6 6 0 1 0 -12 0', 'M12 30 H44 M12 42 H44', 'M20 22 m-7 0 a7 7 0 1 0 14 0 a7 7 0 1 0 -14 0', 'M37 22 m-7 0 a7 7 0 1 0 14 0 a7 7 0 1 0 -14 0'],
  climbers: ['M4 8 H52', 'M24 24 V12 A6 6 0 0 1 36 12 V15', 'M24 24 V34', 'M12 34 H44 V46 H12 Z', 'M18 50 H22 M34 50 H38'],
  robots: ['M10 40 H46 V48 H10 Z', 'M20 40 V12 H36 V40', 'M20 26 H36', 'M36 18 H48', 'M14 48 V52 M42 48 V52'],
  'comparing-games': ['M6 10 H26 V46 H6 Z', 'M30 10 H50 V46 H30 Z', 'M16 24 m-5 0 a5 5 0 1 0 10 0 a5 5 0 1 0 -10 0', 'M40 24 m-5 0 a5 5 0 1 0 10 0 a5 5 0 1 0 -10 0', 'M10 38 H22 M34 38 H46'],
  'prototype-to-part': ['M6 14 L20 10 L24 24 L10 28 Z', 'M28 28 H38 M34 24 L38 28 L34 32', 'M34 36 H52 V50 H34 Z', 'M39 43 m-2 0 a2 2 0 1 0 4 0 a2 2 0 1 0 -4 0', 'M47 43 m-2 0 a2 2 0 1 0 4 0 a2 2 0 1 0 -4 0'],
}

export function Glyph({ id }: { id: string }) {
  return (
    <svg className="hbx-glyph" viewBox="0 0 56 56" aria-hidden="true">
      {LINES[id]?.map((d, i) => <path key={i} d={d} pathLength={1} style={{ ['--i' as string]: i }} />)}
    </svg>
  )
}
