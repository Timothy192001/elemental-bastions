// The enemy hero of a base siege (War Gate, Attack and Defend) as a fighter and not as a soldier of the crowd: up close they
// have the body a duel's foe has. Looks only, and nothing on the page. See README.md.
import type * as THREE from 'three'
import { toElement, type FactionId } from '../../bases/core/index.ts'
import type { Champion } from '../../bases/integration/stage3/champion.ts'
import { Stage3, type Figure } from '../../bases/integration/stage3/index.ts'
import { CharacterFlair } from '../../character/flair.ts'
import type { ElementId } from '../../game/elements.ts'
import { MotionStage } from '../../game/motion-stage.ts'
import type { FeaturePlugin } from '../types.ts'
import { HeroBody, type Place, type View } from './body.ts'
import type { Tier } from './rules.ts'

/** What is read of a siege (private there; the test says so if it changes). */
interface Siege {
  h: { scene: THREE.Scene; tier(): Tier }
  match: { o: Record<'attacker' | 'defender', FactionId>; champions: readonly Champion[]; hero: { x: number; z: number; up: boolean } | null }
  cut: object | null
  leader: { x: number; z: number; yaw: number; mv: { vx: number; vz: number } } | null
  figure(f: Figure, dt: number): void
}

/** (stage3.ts: a body lies this long, then goes down this fast) */
const LIES = 3.8
const SINKS = 1.1

let body: HeroBody | null = null
/** the siege it stands in */
let now: object | null = null

function clear(): void {
  body?.dispose()
  body = null
  now = null
}

/** Puts `make`'s answer in the place of `of[name]`; the function it returns puts the old one back. */
function take<T extends object, K extends keyof T>(of: T, name: K, make: (was: T[K]) => T[K]): () => void {
  const was = of[name]
  const mine = (of[name] = make(was))
  return () => {
    if (of[name] === mine) of[name] = was
  }
}

/** (not a picture's wait: a siege's first ones take long, and the loading screen moves without them) */
const breath = (): Promise<void> => new Promise((r) => setTimeout(r, 0))

/** Null when there is no such fighter: then they stay the crowd's. */
async function make(stage: MotionStage, el: ElementId): Promise<HeroBody | null> {
  const id = stage.character(el, 'trial')
  if (id === null) return null
  await stage.ready([id], breath)
  const cap = stage.body(id, el)
  if (!cap || !(await stage.posed(cap))) return null
  return new HeroBody(cap, el)
}

const plugin: FeaturePlugin = {
  id: 'siege-enemy-hero',
  label: "The enemy hero's own body",
  mount(ctx) {
    let live = true
    let stage: MotionStage | null = null
    let flair: CharacterFlair | null = null
    let drawnNow = false
    const place: Place = { x: 0, z: 0, yaw: 0, scale: 1 }
    const view: View = { camera: ctx.camera, pixels: 1, tier: 'medium', coarse: matchMedia('(pointer: coarse)').matches }

    const dress = async (siege: Siege): Promise<void> => {
      now = siege
      const c = siege.match.champions[0]
      if (!stage || !c) return
      const el = toElement(siege.match.o[c.side])
      if (body?.element !== el) {
        body?.dispose()
        body = null
        const made = await make(stage, el)
        if (!live || now !== siege || !made) return made?.dispose()
        body = made
      }
      body.hide()
      siege.h.scene.add(body.holder)
    }

    // the game's own two helpers, met where it uses them
    const undo = [
      take(MotionStage.prototype, 'ready', (own) => function (this: MotionStage, ids, wait, budget) {
        stage = this
        return own.call(this, ids, wait, budget)
      }),
      take(CharacterFlair.prototype, 'body', (own) => function (this: CharacterFlair, cap, element, dt, s, yaw) {
        flair = this
        own.call(this, cap, element, dt, s, yaw)
      }),
    ]

    const proto = Stage3.prototype as unknown as Siege & Pick<Stage3, 'init' | 'ready' | 'draw' | 'dispose'>
    const coming = new WeakMap<object, Promise<void>>()
    undo.push(
      take(proto, 'init', (own) => function (this: Stage3) {
        own.call(this)
        coming.set(this, dress(this as unknown as Siege).catch((e) => console.warn('siege-enemy-hero: they stay as they were.', e)))
      }),
      take(proto, 'ready', (own) => async function (this: Stage3) {
        await Promise.all([own.call(this), coming.get(this)])
      }),
      take(proto, 'draw', (own) => function (this: Stage3, dt, camera, playing, shadow) {
        drawnNow = false
        if (body) {
          view.camera = camera as THREE.PerspectiveCamera
          view.pixels = ctx.renderer.domElement.height
          view.tier = (this as unknown as Siege).h.tier()
        }
        own.call(this, dt, camera, playing, shadow)
        if (!drawnNow) body?.hide()
      }),
      take(proto, 'figure', (own) => function (this: Siege, f, dt) {
        if (f.key >= 0 || !body || now !== this || !stage) return own.call(this, f, dt)
        const c = this.match.champions[0]
        if (c.side !== f.side) return own.call(this, f, dt)
        drawnNow = true
        // (in the walk-up of a defense they come at the head of their army)
        const l = this.cut && f.side === 'attacker' ? this.leader : null
        const from = l ?? f
        place.x = from.x
        place.z = from.z
        place.yaw = from.yaw
        place.scale = f.scale
        const sink = f.alive ? 0 : Math.max(0, f.deadT - LIES) * SINKS
        const { pace } = c
        if (l) c.pace = Math.hypot(l.mv.vx, l.mv.vz)
        try {
          if (body.draw(c, place, this.cut ? null : this.match.hero, sink, dt, view, flair, stage)) return
        } catch (e) {
          console.warn('siege-enemy-hero: they go on as a soldier.', e)
          clear()
        } finally {
          c.pace = pace
        }
        own.call(this, f, dt)
      }),
      take(proto, 'dispose', (own) => function (this: Stage3) {
        // (kept for a rematch, which has no loading screen)
        if (now === this) {
          now = null
          body?.holder.removeFromParent()
        }
        own.call(this)
      }),
    )

    return () => {
      live = false
      for (const f of undo.reverse()) f()
      clear()
    }
  },
  onModeChange(_ctx, mode) {
    // (the game changes pages while a siege is being set up: one that has begun keeps its body until it is left)
    if (mode !== 'siege' && !now) clear()
  },
}

/** For the checks: the body, while there is one. */
export const enemyHero = (): HeroBody | null => body

export default plugin
