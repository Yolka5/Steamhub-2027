// How changes come together (src/beaver/model.ts):  node scripts/beaver/model.test.mjs
import assert from 'node:assert/strict'
import { cursorEvery, lines, merge, opsOf, revert, stamp } from '../../src/beaver/model.ts'
import { shows } from '../../src/beaver/sheet.ts'

const apply = (ops) => {
  const m = new Map()
  for (const o of ops) m.set(o.id, merge(m.get(o.id), o))
  return JSON.stringify([...m].sort().map(([id, t]) => [id, Object.entries(t.f).sort()]))
}
// 300 random boards: any order, any repeats, same result
for (let n = 0; n < 300; n++) {
  const ops = Array.from({ length: 40 }, () => ({ id: `c${(Math.random() * 4) | 0}`, kind: 'note', f: { [['x', 'y', 'text', 'gone'][(Math.random() * 4) | 0]]: (Math.random() * 9) | 0 }, at: stamp(['ann', 'ben', 'cy'][(Math.random() * 3) | 0]) }))
  const want = apply(ops)
  const mixed = [...ops, ...ops.slice(0, 15)].sort(() => Math.random() - 0.5)
  assert.equal(apply(mixed), want)
}
const a = merge(undefined, { id: 'c', kind: 'todo', f: { x: 1, 't:1': 'Buy', 'o:1': 1, 't:2': 'Cut', 'o:2': 0 }, at: stamp('ann') })
const b = merge(merge(a, { id: 'c', kind: 'todo', f: { 'd:1': true }, at: stamp('ann') }), { id: 'c', kind: 'todo', f: { 'd:2': true }, at: stamp('ben') })
assert.deepEqual(lines(b.f).map((l) => [l.text, l.done]), [['Cut', true], ['Buy', true]], 'two people tick two lines')
assert.equal(opsOf(b).reduce(merge, undefined).f.x, 1, 'a board handed over whole is the same board')
assert.equal(merge(b, opsOf(b)[0]), b, 'known changes change nothing')
assert.deepEqual(revert(b, { x: 1 }, { x: 0 }), { x: 0 }, 'undo puts mine back')
assert.deepEqual(revert(merge(b, { id: 'c', kind: 'todo', f: { x: 9 }, at: stamp('ben') }), { x: 1 }, { x: 0 }), {}, "undo leaves someone else's change")
const s1 = stamp('ann', 5000), s2 = stamp('ann', 10)
assert.ok(s2 > s1, 'a clock that jumps back still makes newer stamps')
assert.equal(cursorEvery(1), Infinity, 'alone, nothing is sent')
for (const n of [2, 3, 4, 6, 8, 15]) {
  const perSecond = (1000 / cursorEvery(n)) * n * n
  assert.ok(perSecond <= 60, `${n} people: ${perSecond}`)
  console.log(`${n} people all moving: each sends every ${cursorEvery(n)} ms, ${Math.round(perSecond)} messages a second counted`)
}
const table = (rows) => Object.fromEntries([...rows.map((_, i) => [`r:${i}`, i]), ...rows[0].map((_, j) => [`k:${j}`, j]), ...rows.flatMap((r, i) => r.map((v, j) => [`c:${i}:${j}`, v]))])
const sheet = table([['1,200', '=A1*2', '=C1'], ['x', '=SUM(A1:B1)', '=A2+1'], ['=2^3-10%', '=(1+2)*3/0', '=alert(1)'], ['=-2^2', '=AVERAGE(A1:A2)', '=ROUND(10/3, 2)']])
const at = (r, c) => shows(sheet, r, c)
assert.deepEqual([at(0, 1), at(0, 2), at(1, 1), at(1, 2), at(2, 0), at(2, 1), at(2, 2), at(3, 0), at(3, 1), at(3, 2)], ['2400', 'Loop', '3600', 'Not a number', '7.9', 'Divided by 0', 'Check it', '-4', '1200', '3.33'], 'sums in a table')
console.log('model: all good')
