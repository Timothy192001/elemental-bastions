// The words over a fighter's head (PARRY, GUARD BREAK, FLOW ...) can be read: one word for one moment, two different ones under each
// other, and none over the bars at the top. It moves the game's own words (`src/game/reaction-words.ts`); it adds none. README.md.
import { Vector3, type Camera } from 'three'
import { ReactionWords } from '../../game/reaction-words.ts'
import { around } from '../combat-impact-polish/wrap.ts'
import type { FeaturePlugin } from '../types.ts'
import { WORDS, givesWay, place, widthOf, type Said } from './rules.ts'

/** What is private to the words (the test says so if it changes). */
interface Slot { readonly el: HTMLElement; x: number; y: number; z: number; t: number; on: boolean }
interface Held { readonly slots: readonly Slot[] }
/** As `reaction-words.ts` has them: how long a word lasts (s), how far it rises (px), the size of its letters (a phone's: 0.8). */
export const GAME = { life: 1.1, rise: 60, size: 20, phone: 16 } as const

const at = new Vector3()
const said = new WeakMap<Slot, Said>()
const list: Said[] = []
const whose = new Map<Said, Slot>()

/** The foot of the Duel's bars (px from the top), or 0 where there are none. */
function bars(): number {
  const el = document.getElementById('ebd-hud')
  return el && !el.hidden ? Math.max(0, el.getBoundingClientRect().bottom) : 0
}

const plugin: FeaturePlugin = {
  id: 'one-word-at-a-time',
  label: 'Words over a fighter can be read',
  mount() {
    let top = 0
    let size: number = GAME.size
    const offs = [
      around(ReactionWords.prototype, 'show', (show, on) => function (this: ReactionWords, word, colour, x, y, z) {
        // (whoever else listens to a word hears each of them; it is what is seen that is one)
        show.call(this, word, colour, x, y, z)
        if (!on()) return
        const { slots } = this as unknown as Held
        const mine = slots.find((s) => s.on && s.t === 0 && s.x === x && s.y === y && s.z === z && s.el.textContent === word)
        if (!mine) return // (words are switched off)
        const phone = document.body.classList.contains('eb-phone')
        size = phone ? GAME.phone : GAME.size
        // (asked for as something is said, not in every picture)
        top = bars()
        const w = widthOf(word, size)
        const s = said.get(mine)
        if (s) Object.assign(s, { w, dx: 0, dy: 0, fresh: true })
        else said.set(mine, { x: 0, y: 0, w, age: 0, dx: 0, dy: 0, fresh: true })
        for (const o of slots) {
          if (o === mine || !o.on || o.t > WORDS.moment || (o.x - x) ** 2 + (o.z - z) ** 2 > WORDS.near ** 2) continue
          const way = givesWay(o.el.textContent ?? '', word)
          if (way === 0) continue
          const gone: Slot = way > 0 ? o : mine
          gone.on = false
          gone.el.style.display = 'none'
          if (gone === mine) break
        }
      }),
      around(ReactionWords.prototype, 'update', (update, on) => function (this: ReactionWords, dt: number, camera: Camera, w: number, h: number) {
        update.call(this, dt, camera, w, h)
        if (!on()) return
        const { slots } = this as unknown as Held
        let n = 0
        for (let i = 0; i < slots.length; i++) {
          const o = slots[i]
          const s = o.on ? said.get(o) : undefined
          if (!s) continue
          at.set(o.x, o.y, o.z).project(camera)
          // (the word of somebody who is out of the picture stays out of it)
          if (at.z < -1 || at.z > 1 || at.x < -1 || at.x > 1) continue
          s.x = (at.x * 0.5 + 0.5) * w
          s.y = (-at.y * 0.5 + 0.5) * h - (o.t / GAME.life) * GAME.rise
          s.age = o.t
          list[n++] = s
          whose.set(s, o)
        }
        if (!n) return
        place(list, n, size, top ? top + WORDS.clear : 0, w, dt)
        for (let i = 0; i < n; i++) {
          const s = list[i]
          if (Math.abs(s.dx) < 0.05 && Math.abs(s.dy) < 0.05) continue
          const o = whose.get(s)!
          // (as the game writes it, from another place)
          o.el.style.transform = `translate(${(s.x + s.dx).toFixed(1)}px, ${(s.y + s.dy).toFixed(1)}px) translate(-50%, -50%) scale(${(1 + 0.25 * Math.max(0, 0.2 - o.t) * 5).toFixed(2)})`
        }
        list.length = 0
        whose.clear()
      }),
    ]
    return () => offs.forEach((off) => off())
  },
}

export default plugin
