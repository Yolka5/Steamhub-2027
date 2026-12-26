import { ltr, tr } from '../lib/i18n'
import { teeth } from './GearTrain'
import { partThumb } from '../lib/thumb'
import { DRAWER, labOn, OUT, SPRING, SPRING_MS } from './state'
import { sparks } from './sparks'

const MOST = 9

/**
 * A subsystem is assembled: its parts fly in, take their places round a gear, and it clicks
 * shut. A handful of times a season, so it may take its two seconds. Nothing waits for it, and the
 * page under it stays usable.
 */
export async function assemble(number: number, name: string, parts: { geometry_path: string | null; name: string }[]) {
  if (!labOn()) return
  // Pictures the list hasn't drawn yet get a moment; without any, the gear closes on its own
  const drawn = parts.filter((p) => p.geometry_path)
  const picks = drawn.filter((_, i) => i % Math.ceil(drawn.length / MOST) === 0)
  const late = new Promise<null>((done) => setTimeout(done, 500, null))
  const some = (await Promise.all(picks.map((p) => Promise.race([partThumb(p.geometry_path!, p.name), late])))).filter((s) => s != null)
  if (!labOn()) return
  document.querySelector('.lab-assemble')?.remove()

  const size = Math.min(380, innerWidth - 32, innerHeight - 160)
  const z = 30
  const box = document.createElement('div')
  box.className = 'lab-assemble'
  box.setAttribute('aria-hidden', 'true')
  box.innerHTML = `<div class="lab-assemble__gear"><svg viewBox="-150 -150 300 300"><path d="${teeth(z)}"/><circle r="122"/><circle r="50"/></svg></div>`
  const hub = document.createElement('div')
  hub.className = 'lab-assemble__hub num'
  hub.textContent = String(number)
  const label = document.createElement('div')
  label.className = 'lab-assemble__label'
  const title = document.createElement('strong')
  title.textContent = ltr(name)
  const word = document.createElement('span')
  word.textContent = tr('Assembled')
  label.append(title, word)
  const gear = box.firstElementChild as HTMLElement
  Object.assign(gear.style, { width: `${size}px`, height: `${size}px` })
  box.append(hub, label)
  document.body.append(box)

  const cx = innerWidth / 2
  const cy = innerHeight / 2 - 40
  const pic = size * 0.17
  box.animate({ opacity: [0, 1] }, { duration: 220, easing: 'ease' })
  gear.animate({ opacity: [0, 1], transform: ['translate(-50%, -50%) rotate(-50deg) scale(0.9)', 'translate(-50%, -50%)'] }, { duration: 700, easing: OUT })
  hub.animate({ opacity: [0, 1], transform: ['translate(-50%, -50%) scale(0.9)', 'translate(-50%, -50%)'] }, { duration: 400, delay: 120, easing: OUT, fill: 'backwards' })

  const each = Math.min(70, 480 / Math.max(1, some.length))
  const landed = 260 + some.length * each + 560
  some.forEach((svg, i) => {
    const el = document.createElement('div')
    el.className = 'lab-assemble__part'
    el.innerHTML = svg
    Object.assign(el.style, { width: `${pic}px`, height: `${pic}px` })
    box.append(el)
    const a = (i / some.length) * 2 * Math.PI - Math.PI / 2
    const at = (k: number, turn = 0) => `translate(${cx + Math.cos(a + turn) * size * k - pic / 2}px, ${cy + Math.sin(a + turn) * size * k - pic / 2}px)`
    // In from beyond the edge of the screen, each on its own side
    el.style.transform = at(0.292)
    el.animate([{ transform: at(1.6, -0.9), opacity: 0 }, { transform: at(0.36, -0.5), opacity: 1, offset: 0.7 }, { transform: at(0.36), opacity: 1 }], {
      duration: 640,
      delay: 180 + i * each,
      easing: DRAWER,
      fill: 'both',
    })
    // The click: all of them seat at once
    el.animate({ transform: [at(0.36), at(0.292)] }, { duration: SPRING_MS, delay: landed, easing: SPRING, fill: 'forwards' })
  })

  const step = 360 / z
  const click = gear.animate({ transform: ['translate(-50%, -50%)', `translate(-50%, -50%) rotate(${step}deg)`] }, { duration: SPRING_MS, delay: landed, easing: SPRING, fill: 'forwards' })
  label.animate({ opacity: [0, 1], transform: ['translate(-50%, 14px)', 'translate(-50%, 0)'] }, { duration: 420, delay: landed + 80, easing: OUT, fill: 'both' })
  const wait = () => {
    if (!box.isConnected) return
    if (((click.currentTime as number | null) ?? 0) < landed + 90) return void requestAnimationFrame(wait)
    box.dataset.shut = ''
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * 2 * Math.PI
      sparks(cx + Math.cos(a) * size * 0.46, cy + Math.sin(a) * size * 0.46, 11, { angle: a, spread: 0.9, speed: 380 })
    }
  }
  requestAnimationFrame(wait)
  box
    .animate({ opacity: [1, 0] }, { duration: 260, delay: landed + 1500, easing: 'ease', fill: 'forwards' })
    .finished.catch(() => {})
    .finally(() => box.remove())
}
