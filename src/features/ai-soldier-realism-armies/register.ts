// AI soldiers on the hero's stride and with a look that reads from afar, for armies of 20 to 60. Nothing on the page and
// nothing to press. See README.md.
import type { BufferAttribute, Object3D } from 'three'
import { FACTION_IDS, toElement, type FactionId } from '../../bases/core/index.ts'
import { Stage3, type Figure } from '../../bases/integration/stage3/index.ts'
import { CROWD_GAIT, type CrowdClip } from '../../game/army.ts'
import { Crowd } from '../../game/crowd.ts'
import type { ElementId } from '../../game/elements.ts'
import type { FeaturePlugin } from '../types.ts'
import { SoldierLook } from './look.ts'
import { March } from './march.ts'
import { doneWalking, walkerFor } from './model.ts'
import { bakedOf, gaitsOf, refit, release, type Baked } from './refit.ts'
import { GAITS, STRIDE } from './rules.ts'

/** A struck soldier pales in their element (as stage3.ts has it). */
const FLASH: Readonly<Record<FactionId, readonly [number, number, number]>> = { stone: [0.55, 1, 0.45], tide: [0.4, 0.8, 1], flame: [1, 0.45, 0.2], gale: [1, 0.95, 0.75] }

/** What is read of a siege (private there; the test says so if it changes). */
interface Siege {
  h: { crowd: Crowd; heightAt(x: number, z: number): number }
  match: { o: Record<'attacker' | 'defender', FactionId> }
  time: number
  figure(f: Figure, dt: number): void
}
type Prepare = Crowd['prepare']

const march = new March()
const fitted = new Set<ElementId>()

/** The menu's warm-up waits this long for one soldier's stride (ms; clips may still be on their way). It comes in when it is ready. */
const PATIENCE = 5000
const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))
/** Lets the menu draw whenever it has been kept waiting for more than a moment. */
function breather(moment = 10): () => Promise<void> {
  let from = performance.now()
  return async () => {
    if (performance.now() - from < moment) return
    await wait(0)
    from = performance.now()
  }
}

/** `Crowd.end` with nothing left behind (its own makes a few arrays and a range for each number it sends, every picture). */
const RANGES = new WeakMap<BufferAttribute, { start: number; count: number }>()
function send(a: BufferAttribute, count: number): void {
  let r = RANGES.get(a)
  if (!r) RANGES.set(a, (r = { start: 0, count: 0 }))
  r.count = count * a.itemSize
  // (a fresh list of one is 50 bytes; one that is emptied and pushed to again makes room for 17)
  a.updateRanges = [r]
  a.needsUpdate = true
}
const sendAll = (b: Baked): void => {
  const { bands } = b
  for (let i = 0; i < bands.length; i++) {
    const band = bands[i]
    const { meshes, count } = band
    for (let k = 0; k < meshes.length; k++) {
      meshes[k].count = count
      meshes[k].visible = count > 0
    }
    if (!count) continue
    send(band.matrix, count)
    send(band.anim, count)
    send(band.glow, count)
    send(band.fade, count)
  }
}

/** Puts `make`'s answer in the place of `of[name]`; the function it returns puts the old one back. */
function take<T extends object, K extends keyof T>(of: T, name: K, make: (was: T[K]) => T[K]): () => void {
  const was = of[name]
  const mine = (of[name] = make(was))
  return () => {
    if (of[name] === mine) of[name] = was
  }
}

const plugin: FeaturePlugin = {
  id: 'ai-soldier-realism-armies',
  label: 'AI soldier realism',

  mount(ctx) {
    let live = true
    const undo: (() => void)[] = []

    // ---- the look: on every part of the crowd as it is made, before its shader is ----
    const look = new SoldierLook()
    const group = ctx.scene.getObjectByName('crowd')
    const dress = ({ child }: { child: Object3D }): void => look.dress(child)
    group?.children.forEach((child) => look.dress(child))
    group?.addEventListener('childadded', dress)
    undo.push(() => {
      group?.removeEventListener('childadded', dress)
      look.dispose()
    })

    // ---- the stride: baked anew right after the crowd's own bake, behind the menu ----
    const done = new WeakMap<Crowd, Map<ElementId, Promise<boolean>>>()
    const fit = async (crowd: Crowd, id: ElementId): Promise<void> => {
      const b = bakedOf(crowd, id)
      if (!live || !b || gaitsOf(b)) return
      const model = await walkerFor(id)
      if (live && model && (await refit(b, model, breather()))) fitted.add(id)
      else if (live) console.warn(`AI soldier realism: ${id} keeps its old stride`)
      if (fitted.size === FACTION_IDS.length) doneWalking()
    }
    undo.push(take(Crowd.prototype, 'prepare', (own): Prepare => function (this: Crowd, id) {
      const of = done.get(this) ?? new Map<ElementId, Promise<boolean>>()
      done.set(this, of)
      let p = of.get(id)
      if (!p) {
        p = own.call(this, id).then(async (ok) => {
          // (a soldier with his old stride is still a soldier)
          if (ok) await Promise.race([fit(this, id).catch((e) => console.warn(`AI soldier realism: ${id} keeps its old stride`, e)), wait(PATIENCE)])
          return ok
        })
        of.set(id, p)
      }
      return p
    }))

    // whoever else draws with the crowd plays the strides by its own clip names and seconds
    const gait = CROWD_GAIT as { walkBelow: number; sprintAbove: number; rate: readonly [number, number] }
    const { walkBelow, sprintAbove, rate } = gait
    gait.walkBelow = GAITS[0].below
    gait.sprintAbove = GAITS[2].below
    gait.rate = STRIDE.rate
    undo.push(() => void Object.assign(gait, { walkBelow, sprintAbove, rate }))
    const seconds = (crowd: Crowd, id: ElementId, clip: CrowdClip, t: number): number => {
      const b = bakedOf(crowd, id)
      return t * ((b && gaitsOf(b)?.scale[clip]) ?? 1)
    }
    undo.push(take(Crowd.prototype, 'add', (own) => function (this: Crowd, id, x, y, z, yaw, scale, clip, t, r, g, b, legion, seed, fade) {
      return own.call(this, id, x, y, z, yaw, scale, clip, seconds(this, id, clip, t), r, g, b, legion, seed, fade)
    }))
    undo.push(take(Crowd.prototype, 'gripAt', (own) => function (this: Crowd, id, clip, t, which) {
      return own.call(this, id, clip, seconds(this, id, clip, t), which)
    }))

    undo.push(take(Crowd.prototype, 'end', () => function (this: Crowd) {
      ;(this as unknown as { els: Map<ElementId, Baked> }).els.forEach(sendAll)
    }))

    // ---- a siege's soldiers, both sides ----
    const siege = Stage3.prototype as unknown as Siege & Pick<Stage3, 'draw' | 'dispose'>
    let ready = false
    undo.push(take(siege, 'draw', (own) => function (this: Stage3, dt, camera, playing, shadow) {
      march.begin(dt)
      ready = !this.cutscene
      own.call(this, dt, camera, playing, shadow)
    }))
    undo.push(take(siege, 'figure', (own) => function (this: Siege, f, dt) {
      const faction = f.side === 'attacker' ? this.match.o.attacker : this.match.o.defender
      if (ready && march.draw(this.h.crowd, toElement(faction), f, this.h.heightAt, FLASH[faction])) return
      own.call(this, f, dt)
    }))
    undo.push(take(siege, 'dispose', (own) => function (this: Stage3) {
      march.clear()
      own.call(this)
    }))

    return () => {
      live = false
      for (const f of undo.reverse()) f()
      march.clear()
      release()
      fitted.clear()
    }
  },
}

export default plugin
