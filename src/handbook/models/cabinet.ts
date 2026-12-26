import { DARK, METAL, Shape, soften, rect, type P2 } from '../../lib/solid/shapes'
import { READY, clamp, ease, spring } from '../drawing'
import { AWAY, GRAPHITE, HOT, PALE, SILVER, bar, block, plate, type Spec, type Tag } from '../kit'
import type { Piece, V3 } from '../scene'

// The sources as a workshop's parts cabinet: a drawer for each part of the article, and in it one card
// for each link. Move the slider and the drawers open one after the other.

/** How many links each part of the article has, in its order. */
const LINKS = [7, 3, 2, 2, 4, 6, 5, 4, 3]
const [WIDE, HIGH, DEEP, GAP] = [340, 138, 300, 14]
const FEET = 34
const FULL = [WIDE * 3 + GAP * 4, HIGH * 3 + GAP * 4]
/** The middle of a drawer's front. The first is at the top left. */
const place = (i: number): P2 => [((i % 3) - 1) * (WIDE + GAP), FEET + FULL[1] - GAP - HIGH / 2 - Math.floor(i / 3) * (HIGH + GAP)]
const OUT = 235
const CARD = [WIDE - 74, 82]

export const cabinet: Spec = {
  view: { high: 600, wide: 1500, down: 40, reach: 1250, yaw: 0.44, pitch: 0.3 },
  card: { high: 640, wide: 1420, down: 70 },
  start: { drawer: 1 },
  play: { v: { drawer: 6 } },
  controls: [{ kind: 'slide', id: 'drawer', min: 1, max: 9, step: 1, show: (v, w) => w[`d${v}`] }],
  tags: LINKS.map((_, i) => `d${i + 1}`),
  line: ({ drawer }, w) => w[`line${drawer}`],
  words: {
    en: {
      drawer: 'Drawer', d1: 'Tools', d2: 'Community', d3: 'Design', d4: 'Mechanisms', d5: 'Pictures', d6: 'Teams', d7: 'Blogs', d8: 'Learning', d9: 'Video',
      line1: '7 links. Calculators, FeatureScripts and other teams’ CAD.',
      line2: '3 links. Results, the forum, and the group of the Israeli teams.',
      line3: '2 links. Our own design tools, and the big document by 118.',
      line4: '2 links. Robots sorted by the mechanism they did well.',
      line5: '4 links. Photos of robots and mechanisms, and CAD from the past.',
      line6: '6 links. Teams worth following, and their albums.',
      line7: '5 links. Build logs, during the season and after it.',
      line8: '4 links. Where to begin, and where to go on.',
      line9: '3 links. Interviews, playlists and who to follow.',
      note: 'A drawer for each part of the page, a card for each link.',
    },
    he: {
      drawer: 'מגירה', d1: 'כלים', d2: 'קהילה', d3: 'תכנון', d4: 'מכלולים', d5: 'תמונות', d6: 'קבוצות', d7: 'בלוגים', d8: 'לימוד', d9: 'וידאו',
      line1: '7 קישורים. מחשבונים, FeatureScripts ושרטוטים של קבוצות אחרות.',
      line2: '3 קישורים. תוצאות, הפורום, והקבוצה של הקבוצות הישראליות.',
      line3: '2 קישורים. כלי התכנון שלנו, והמסמך הגדול של 118.',
      line4: '2 קישורים. רובוטים מסודרים לפי המכלול שהם עשו טוב.',
      line5: '4 קישורים. תמונות של רובוטים ומכלולים, ושרטוטי עבר.',
      line6: '6 קישורים. קבוצות ששווה לעקוב אחריהן, והאלבומים שלהן.',
      line7: '5 קישורים. יומני בנייה, במהלך העונה ואחריה.',
      line8: '4 קישורים. איפה להתחיל, ואיך להמשיך.',
      line9: '3 קישורים. ראיונות, פלייליסטים ואחרי מי לעקוב.',
      note: 'מגירה לכל חלק בעמוד, כרטיס לכל קישור.',
    },
  },
  make: (scene) => {
    const body = new Shape()
    const half = FULL[0] / 2
    const mouths = LINKS.map((_, i) => {
      const [x, y] = place(i)
      return rect(x - WIDE / 2, y - HIGH / 2, x + WIDE / 2, y + HIGH / 2)
    })
    plate(body, soften(rect(-half, FEET, half, FEET + FULL[1]), 8), mouths, -DEEP - 12, DEEP + 12, GRAPHITE)
    block(body, -half + 4, FEET + 4, half - 4, FEET + FULL[1] - 4, -DEEP - 18, -DEEP - 12, DARK)
    for (const x of [-half + 60, half - 60]) for (const z of [-DEEP + 30, -50]) block(body, x - 24, 0, x + 24, FEET, z - 24, z + 24, DARK, 5)
    scene.add(body, [0, 0, DEEP / 2])

    const drawers = LINKS.map((n, i) => {
      const s = new Shape()
      const [w, h] = [WIDE / 2 - 3, HIGH / 2 - 3]
      block(s, -w, -h, w, h, -8, 0, SILVER, 5)
      block(s, -62, 14, 62, 46, 0, 3, PALE, 3)
      bar(s, -52, -20, 5, 0, 22, METAL)
      bar(s, 52, -20, 5, 0, 22, METAL)
      block(s, -64, -27, 64, -13, 20, 30, DARK, 5)
      // Its box, open at the top
      block(s, -w + 8, -h + 4, w - 8, -h + 8, -DEEP + 10, -8, GRAPHITE)
      for (const x of [-w + 8, w - 12]) block(s, x, -h + 8, x + 4, h - 26, -DEEP + 10, -8, GRAPHITE)
      block(s, -w + 8, -h + 8, w - 8, h - 26, -DEEP + 10, -DEEP + 14, GRAPHITE)
      const cards: Piece[] = Array.from({ length: n }, (_, k) => {
        const c = new Shape()
        const [cw, ch] = [CARD[0] / 2, CARD[1]]
        const tab = -cw + 14 + ((k * 3) % 4) * 58
        c.slab({ outer: [[-cw, 0], [cw, 0], [cw, ch], [tab + 50, ch], [tab + 46, ch + 13], [tab + 4, ch + 13], [tab, ch], [-cw, ch]], holes: [], from: -1.5, to: 1.5 }, PALE)
        block(c, tab + 6, ch + 1, tab + 44, ch + 12, 1.5, 2.1, HOT)
        for (const [y, long] of [[ch - 16, 170], [ch - 30, 120]]) c.slab({ outer: rect(-cw + 14, y, -cw + 14 + long, y + 5), holes: [], from: 1.5, to: 2, bare: true }, DARK)
        return scene.add(c, AWAY)
      })
      return { front: scene.add(s), cards, k: { x: 0, v: 0 }, i }
    })

    return ({ dt, time, still, v }) => {
      let busy = time < READY
      const tags: Tag[] = []
      for (const d of drawers) {
        const want = d.i === v.drawer - 1 && (still || time > READY - 0.5) ? 1 : 0
        if (still) d.k.x = want
        else spring(d.k, want, want ? 60 : 44, dt)
        busy ||= d.k.v !== 0 || d.k.x !== want
        const k = clamp(d.k.x, 0, 1)
        const [x, y] = place(d.i)
        const z = DEEP / 2 + k * OUT
        d.front.at = [x, y, z] as V3
        d.cards.forEach((c, j) => {
          // Room for the cards only once it's open; then they come up one after the other
          const up = ease(clamp((k - 0.55 - j * 0.03) / 0.27, 0, 1))
          c.at = k < 0.03 ? AWAY : [x, y - HIGH / 2 + 12 + up * 44, z - 40 - j * Math.min(34, 190 / d.cards.length)]
        })
        tags.push({ id: `d${d.i + 1}`, at: [x, y - HIGH / 2 - 34, z + 20], on: clamp((k - 0.6) / 0.3, 0, 1) })
      }
      return { busy, tags }
    }
  },
}
