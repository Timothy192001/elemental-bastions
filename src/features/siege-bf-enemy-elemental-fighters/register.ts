// Enemy elemental fighters among the defenders of the player's own attack on a base (War Gate, Attack): on the wall walk, over
// the gate, with the squads before the wall and in their trenches, each casting their element at the player's army and at the
// player, every art told first on the ground it will hit. From the third wave an elite fighter leads them, a person of the
// same height, whose health stands in the bar the match already has. No giant comes into this siege: the champion of
// `siege-champions` stays away from it, and the enemy hero is of a soldier's height. Nothing is added to the page but the
// announcer's lines. Defend, the walkable city's raids and every other mode are left as they were. See README.md.
import { toElement } from '../../bases/core/index.ts'
import { Stage3, joinSieges, type Figure, type SiegeMatch, type Stage3Host } from '../../bases/integration/stage3/index.ts'
import { CharacterFlair } from '../../character/flair.ts'
import type { ElementId } from '../../game/elements.ts'
import { MotionStage } from '../../game/motion-stage.ts'
import type { FeaturePlugin } from '../types.ts'
import { BODIES } from './bodies.ts'
import { Cadre } from './cadre.ts'
import type { Closeups, Looks } from './looks.ts'
import { ELITE } from './rules.ts'
import { siblings, type Siblings } from './siblings.ts'

/** What is read of a siege (private there; the test says so if it changes). */
interface Siege {
  h: Stage3Host
  match: SiegeMatch
  cut: object | null
}
type Proto = Siege & Pick<Stage3, 'init' | 'ready' | 'draw' | 'dispose'>

/** The bar across the top shows on phones only while somebody stands in it (`siege-champions`' class: `siege-champion-clearance`
 *  keeps it clear of the siege's orders); our own class shows it where neither feature is. */
const SHOWN = 'eb-siege-champion'
const OWN = 'ebef-elite'
const CSS = `
body.eb-phone.${OWN} #ebw-bar:not([hidden]) { display: block !important; top: calc(max(8px, env(safe-area-inset-top)) + 82px); width: min(300px, 40vw); }
@media (orientation: portrait) {
  body.eb-phone.${OWN} #ebw-bar:not([hidden]) { top: calc(max(8px, env(safe-area-inset-top)) + 182px); width: min(300px, 76vw); }
  body.eb-phone.${OWN} #ebw-bar .ebw-name { font-size: 11px; }
}
`
/** The elite's name comes with its wave for this long (s). */
const NAMED = 4

interface Live {
  cadre: Cadre
  looks: Looks | null
  loading: Promise<void> | null
  gone: boolean
}

/** Puts `make`'s answer in the place of `of[name]`; the function it returns puts the old one back. */
function take<T extends object, K extends keyof T>(of: T, name: K, make: (was: T[K]) => T[K]): () => void {
  const was = of[name]
  const mine = (of[name] = make(was))
  return () => {
    if (of[name] === mine) of[name] = was
  }
}

/** Each attack siege's fighters, by its match; the stage that draws them. */
const cadres = new WeakMap<SiegeMatch, Cadre>()
const lives = new WeakMap<object, Live>()
let live: object | null = null
/** bodies kept from the last siege, for a rematch (which has no loading screen) */
let spare: { el: ElementId; bodies: Closeups } | null = null

/** For the checks: the fighters of the siege being fought, and how they are drawn. */
export function cadreNow(): Cadre | null {
  return live ? lives.get(live)?.cadre ?? null : null
}
export function looksNow(): Looks | null {
  return live ? lives.get(live)?.looks ?? null : null
}

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

const plugin: FeaturePlugin = {
  id: 'siege-bf-enemy-elemental-fighters',
  label: 'Enemy elemental fighters among the defenders',
  modes: ['siege'],

  mount(ctx) {
    let on = true
    let sib: Siblings = {}
    let motion: MotionStage | null = null
    let flair: CharacterFlair | null = null
    /** the stage whose `init` is running: its followers are being asked for */
    let starting: Stage3 | null = null
    const undo: (() => void)[] = []
    const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches

    // the siblings, by path; the champion of the third wave stays out of an attack siege that has fighters
    const asked = siblings().then((s) => {
      if (!on) return
      sib = s
      const enc = s.encounter
      if (enc) undo.push(take(enc, 'step', (own) => function (this: { match: SiegeMatch }, dt: number) {
        if (!cadres.has(this.match)) own.call(this, dt)
      }))
    })

    // the game's own helpers for a fighter's body, met where it uses them (as `siege-enemy-hero` meets them)
    undo.push(
      take(MotionStage.prototype, 'ready', (own) => function (this: MotionStage, ids, wait, budget) {
        motion = this
        return own.call(this, ids, wait, budget)
      }),
      take(CharacterFlair.prototype, 'body', (own) => function (this: CharacterFlair, cap, element, dt, s, yaw) {
        flair = this
        own.call(this, cap, element, dt, s, yaw)
      }),
    )

    undo.push(joinSieges((m) => {
      if (!on || m.o.player !== 'attacker') return null
      const stage = starting
      const h = stage ? (stage as unknown as Siege).h : null
      const cadre = new Cadre(m, {
        airborne: () => (ctx.player()?.y ?? 0) > 0.5,
        bays: (q) => sib.bays?.(q) ?? [],
        say: (text) => h?.announce(text),
      })
      cadres.set(m, cadre)
      if (stage) {
        const l: Live = { cadre, looks: null, loading: null, gone: false }
        lives.set(stage, l)
        cadre.drawnBy = () => l.looks?.info() ?? null
      }
      return cadre
    }))

    const dress = async (stage: Stage3, l: Live): Promise<void> => {
      const h = (stage as unknown as Siege).h
      await asked
      const { Looks } = await import('./looks.ts')
      if (l.gone || !on) return
      const looks = new Looks(h, l.cadre.faction)
      l.looks = looks
      await looks.ready(ctx.renderer, ctx.camera, h.scene).catch((e) => console.warn('siege-bf-enemy-elemental-fighters: compiled when first drawn.', e))
      // the close-up bodies: kept from the last siege of the same element, else made now
      const el = toElement(l.cadre.faction)
      let bodies: Closeups | null = null
      if (spare?.el === el) {
        bodies = spare.bodies
        spare = null
      } else {
        spare?.bodies.dispose()
        spare = null
        if (sib.HeroBody && motion) {
          const { makeBodies } = await import('./bodies.ts')
          bodies = await makeBodies(motion, sib.HeroBody, el, BODIES.high, h.scene, () => flair, () => ctx.renderer.domElement.height, coarse).catch((e) => {
            console.warn('siege-bf-enemy-elemental-fighters: fighters stay the crowd’s figures.', e)
            return null
          })
        }
      }
      if (bodies) {
        bodies.join(h.scene)
        if (l.gone || !on) spare = { el, bodies }
        else looks.useCloseups(bodies)
      }
    }

    const proto = Stage3.prototype as unknown as Proto
    undo.push(
      take(proto, 'init', (own) => function (this: Stage3) {
        starting = this
        try {
          own.call(this)
        } finally {
          starting = null
        }
        const l = lives.get(this)
        if (!l) return
        live = this
        l.loading = dress(this, l).catch((e) => console.warn('siege-bf-enemy-elemental-fighters: the fighters are not drawn.', e))
      }),
      take(proto, 'ready', (own) => async function (this: Stage3) {
        const l = lives.get(this)
        // (the loading screen waits for the fighters' looks, never long)
        await Promise.all([own.call(this), l?.loading ? Promise.race([l.loading, sleep(6000)]) : null])
      }),
      take(proto, 'draw', (own) => function (this: Proto, dt, camera, playing, shadow) {
        const l = lives.get(this)
        // (the enemy hero is a person of a soldier's height here, as everybody is)
        const hero = l ? (this.match as unknown as { figs?: Map<number, Figure> }).figs?.get(-2) : undefined
        if (hero && hero.scale !== 1) hero.scale = 1
        own.call(this, dt, camera, playing, shadow)
        if (!l?.looks) return
        try {
          l.looks.draw(l.cadre, dt, camera as THREE_Camera, this.cut ? null : this.match.hero, shadow)
        } catch (e) {
          console.warn('siege-bf-enemy-elemental-fighters: the fighters are no longer drawn.', e)
          l.looks.dispose()
          l.looks = null
        }
      }),
      take(proto, 'dispose', (own) => function (this: Stage3) {
        const l = lives.get(this)
        if (l) {
          l.gone = true
          const bodies = l.looks?.keepCloseups() ?? null
          if (bodies) {
            spare?.bodies.dispose()
            spare = { el: toElement(l.cadre.faction), bodies }
          }
          l.looks?.dispose()
          l.looks = null
          l.cadre.dispose()
          lives.delete(this)
          if (live === this) live = null
        }
        own.call(this)
      }),
    )

    // the bar across the top: the elite, while it stands near the hero
    const bar = { hp: 1, maxHp: 1, el: 'fire' as ElementId, name: '' }
    const was = Object.getOwnPropertyDescriptor(Stage3.prototype, 'foe')
    if (was?.get) {
      const get = function (this: Proto): Stage3['foe'] {
        const c = lives.get(this)?.cadre
        const f = c && !this.cut ? c.foe : null
        const h = this.match.hero
        if (c && f && h?.up && near(c, h)) {
          bar.hp = f.hp
          bar.maxHp = f.maxHp
          bar.el = toElement(c.faction)
          bar.name = c.eliteT < NAMED ? `Wave 3 · ${f.name}` : f.name
          return bar
        }
        return was.get!.call(this)
      }
      Object.defineProperty(Stage3.prototype, 'foe', { ...was, get })
      undo.push(() => {
        if (Object.getOwnPropertyDescriptor(Stage3.prototype, 'foe')?.get === get) Object.defineProperty(Stage3.prototype, 'foe', was)
      })
    }

    const style = document.createElement('style')
    style.textContent = CSS
    document.head.append(style)
    return () => {
      on = false
      for (const f of undo.reverse()) f()
      style.remove()
      shown(false)
      spare?.bodies.dispose()
      spare = null
      live = null
    }
  },

  update(ctx) {
    const s = live as Proto | null
    const c = s ? lives.get(s)?.cadre : null
    const h = s?.match.hero
    shown(ctx.mode === 'siege' && !!c && !s!.cut && !!c.foe && !!h?.up && near(c, h))
  },

  onModeChange(_ctx, mode) {
    if (mode === 'siege') return
    shown(false)
    // (a siege that has begun keeps its fighters until it is left)
    if (!live) {
      spare?.bodies.dispose()
      spare = null
    }
  },
}

type THREE_Camera = Parameters<Looks['draw']>[2]

/** The classes are ours to take away only when we put them there (`siege-champions` shows its own champion with the same). */
let showing = false
function shown(on: boolean): void {
  if (typeof document === 'undefined') return
  const b = document.body.classList
  if (on) {
    if (!b.contains(OWN) || !b.contains(SHOWN)) b.add(OWN, SHOWN)
    showing = true
  } else if (showing) {
    b.remove(OWN, SHOWN)
    showing = false
  }
}

function near(c: Cadre, h: { x: number; z: number }): boolean {
  const dx = c.elite.x - h.x
  const dz = c.elite.z - h.z
  return dx * dx + dz * dz <= ELITE.bar * ELITE.bar
}

export default plugin

/** For the test. */
export const _forTest = { cadres, CSS, NAMED, OWN, SHOWN }
