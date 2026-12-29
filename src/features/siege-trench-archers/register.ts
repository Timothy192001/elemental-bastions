// The trenches of an Attack siege are manned by the two armies' own soldiers, who rise, draw, loose and duck behind the bags
// (siege-bf-trench-lines digs the trenches and put jointed dolls in them). Looks only: no buttons, nothing on the page, and
// not a number of the siege is changed. README.md.
import type { Group, Scene } from 'three'
import { toElement } from '../../bases/core/index.ts'
import { Stage3, type SiegeMatch, type Stage3Host } from '../../bases/integration/stage3/index.ts'
import { SiegeWorld } from '../../bases/integration/stage3/siege-world.ts'
import type { Crowd } from '../../game/crowd.ts'
import type { ElementId } from '../../game/elements.ts'
import { bakedOf, gaitsOf, type Baked } from '../ai-soldier-realism-armies/refit.ts'
import { trenchSegments } from '../siege-bf-trench-lines/register.ts'
import type { FeaturePlugin } from '../types.ts'
import { bowmanFor, takeShot, type Bowman, type Shooting } from './bake.ts'
import { dress } from './earth.ts'
import { Trench } from './trench.ts'

type Host = Pick<Stage3Host, 'crowd' | 'heightAt' | 'reduceMotion'> & { scene: Scene }
const hostOf = (s: Stage3): Host => (s as unknown as { h: Host }).h
const matchOf = (w: SiegeWorld): SiegeMatch => (w as unknown as { match: SiegeMatch }).match

const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))
/** How often (ms) it is looked whether the soldiers have their stride, and how many times: a minute. */
const STRIDE = { every: 250, looks: 240 } as const
/** Lets the page draw whenever it has been kept waiting for more than a moment (ms). */
function breather(moment = 6): () => Promise<void> {
  let from = performance.now()
  return async () => {
    if (performance.now() - from < moment) return
    await wait(0)
    from = performance.now()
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

export function man(who: (el: ElementId) => Promise<Bowman | null> = bowmanFor): { undo: () => void; trench: (m: SiegeMatch) => Trench | undefined } {
  const known = new WeakMap<Baked, Promise<Shooting | null>>()
  const sieges = new Map<SiegeMatch, { trench: Trench; h: Host; undress?: () => void; dolls: (on: boolean) => void }>()
  let live = true

  const learn = async (crowd: Crowd, el: ElementId): Promise<{ baked: Baked; shot: Shooting } | null> => {
    if (!(await crowd.prepare(el))) return null
    const baked = bakedOf(crowd, el)
    if (!baked) return null
    // (their stride comes first: it puts the texture together anew, and on a slow phone it may be on its way still)
    for (let i = 0; live && !gaitsOf(baked); i++) {
      if (i >= STRIDE.looks) return null
      await wait(STRIDE.every)
    }
    if (!live) return null
    let p = known.get(baked)
    if (!p) known.set(baked, (p = who(el).then((b) => (b && live ? takeShot(baked, b, breather()) : null))))
    const shot = await p
    return shot && { baked, shot }
  }

  const end = (m: SiegeMatch): void => {
    const s = sieges.get(m)
    if (!s) return
    sieges.delete(m)
    s.undress?.()
    s.dolls(true)
    s.trench.dispose()
  }

  const undo = [
    take(Stage3.prototype, 'ready', (own) => async function (this: Stage3) {
      await own.call(this)
      const m = this.match
      const cuts = trenchSegments(m)
      const h = hostOf(this)
      const root = h.scene.getObjectByName('siege-bf-trench-lines') as Group | undefined
      if (!live || !cuts.length || !root || sieges.has(m)) return
      const dolls = (on: boolean): void => {
        for (const n of ['Trench archers', 'Distant archers']) {
          const o = root.getObjectByName(n)
          if (o) o.visible = on
        }
      }
      const trench = new Trench(cuts, m.o.seed, h.crowd)
      const s: { trench: Trench; h: Host; undress?: () => void; dolls: (on: boolean) => void } = { trench, h, dolls }
      sieges.set(m, s)
      h.scene.add(trench.gear.group)
      s.undress = dress(h.scene, root)
      dolls(false)
      const sides = [toElement(m.o.attacker), toElement(m.o.defender)] as const
      void Promise.all(sides.map((el) => learn(h.crowd, el))).then(([a, d]) => {
        if (sieges.get(m) !== s) return
        if (a && d) trench.arm([{ el: sides[0], ...a }, { el: sides[1], ...d }])
        else dolls(true)
      }).catch((e) => {
        console.warn('siege-trench-archers: the trenches keep their dolls', e)
        dolls(true)
      })
    }),
    // (called once a picture, while the crowd takes its soldiers in: `Stage3.draw`)
    take(SiegeWorld.prototype, 'update', (own) => function (this: SiegeWorld, dt, camera, sallied) {
      own.call(this, dt, camera, sallied)
      const m = matchOf(this)
      const s = sieges.get(m)
      if (s) s.trench.draw(dt, m.hero ?? null, s.h.heightAt, s.h.reduceMotion() || m.stage !== 'outer' || !!m.result)
    }),
    // a punch or kick of the hero's fells the archers it meets
    take(Stage3.prototype, 'blow', (own) => function (this: Stage3, x, z, yaw, reach, minDot, damage, knock, most) {
      sieges.get(this.match)?.trench.struck(x, z, yaw, reach, minDot)
      return own.call(this, x, z, yaw, reach, minDot, damage, knock, most)
    }),
    // (before the trenches themselves go: what was theirs is given back first)
    take(SiegeWorld.prototype, 'dispose', (own) => function (this: SiegeWorld) {
      end(matchOf(this))
      own.call(this)
    }),
  ]
  return {
    trench: (m) => sieges.get(m)?.trench,
    undo: () => {
      live = false
      for (const f of undo.reverse()) f()
      for (const m of [...sieges.keys()]) end(m)
    },
  }
}

const plugin: FeaturePlugin = {
  id: 'siege-trench-archers',
  label: 'Archers in the trenches',
  modes: ['siege'],
  mount: () => man().undo,
}

export default plugin
