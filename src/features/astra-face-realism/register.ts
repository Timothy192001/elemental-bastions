import { CaptainLod, makeCaptainState, type Captain } from '../../game/captain.ts'
import { getSettings, onSettingsChange, type Settings } from '../../game/settings.ts'
import { Finishes } from '../../hub/finish.ts'
import { Standing } from '../../hub/standing.ts'
import { Expression } from '../astra-character-realism/expression.ts'
import { HeroFace, rememberParts } from '../hero-facial-expressions/hero-face.ts'
import { FaceClock } from '../hero-facial-expressions/mood.ts'
import type { FeaturePlugin } from '../types.ts'
import { Surfaces } from './materials.ts'
import { Eyes } from './motion.ts'
import { soldiers } from './soldiers.ts'

let active: Surfaces | undefined
const plugin: FeaturePlugin = {
  id: 'astra-face-realism',
  label: 'Eyes, skin and hair',
  mount() {
    const surfaces = active = new Surfaces()
    let live = true, quiet = false, seed = 137
    const settings = (s: Settings) => {
      quiet = s.reduceMotion
      surfaces.detail.value = s.quality === 'low' ? 0 : 1
    }
    settings(getSettings())
    const unsubscribe = onSettingsChange(settings)

    // Wardrobe and arena warm-up ask for the parts before drawing. A
    // plain hero may instead go straight to its first level selection.
    const seen = new WeakSet<CaptainLod>()
    const lod = CaptainLod.prototype
    const { parts, set } = lod
    const read = lod.parts = function (this: CaptainLod) {
      const all = parts.call(this)
      if (live && !seen.has(this)) {
        seen.add(this)
        surfaces.apply(all)
      }
      return all
    }
    const level = lod.set = function (this: CaptainLod, n) {
      if (live && !seen.has(this)) read.call(this)
      set.call(this, n)
    }

    // Both nearby opponents and players use this clock. Keep the original
    // morph writer, including hit reactions, smiles and closed eyes on defeat.
    const clocks = new WeakMap<FaceClock, Eyes>()
    const find = HeroFace.find
    const fit: typeof find = HeroFace.find = (root, id = 1) => {
      const face = find(root, id)
      if (live && face) {
        const rig = root.getObjectByName('Eyes')?.parent?.name ?? ''
        clocks.set(face.clock, new Eyes(id, rig))
      }
      return face
    }
    const step = FaceClock.prototype.step
    const pose = FaceClock.prototype.step = function (this: FaceClock, dt, state, cue) {
      const weights = step.call(this, dt, state, cue)
      if (live && dt > 0) clocks.get(this)?.step(this, dt, quiet)
      return weights
    }
    // The city also moves the iris in its material. The actual lids and
    // eyeballs now do that work. Keep its focus and victory channel.
    const express = Expression.prototype.step
    const city = Expression.prototype.step = function (this: Expression, dt, combat, victory, yaw) {
      express.call(this, dt, combat, victory, yaw)
      if (live) this.eyes.set(0, 0, 0, this.eyes.w)
    }

    // The idle showcase bypasses the captain animator. Give just that
    // portrait the same measured, private morphs as the walkable hero.
    const previews = new Map<Captain['root'], HeroFace>()
    const idle = makeCaptainState()
    const remove = ({ target }: { target: Captain['root'] }) => {
      target.removeEventListener('removed', remove)
      previews.get(target)?.dispose()
      previews.delete(target)
    }
    const apply = Finishes.prototype.apply
    const prepare = Finishes.prototype.apply = function (this: Finishes, cap, el) {
      apply.call(this, cap, el)
      if (!live || previews.has(cap.root)) return
      for (const p of cap.lod.parts()) rememberParts(p.geo)
      const face = HeroFace.find(cap.root, seed++)
      if (!face) return
      previews.set(cap.root, face)
      cap.root.addEventListener('removed', remove)
    }
    const stand = Standing.prototype.update
    const preview = Standing.prototype.update = function (this: Standing, t, dt) {
      stand.call(this, t, dt)
      if (!live || dt <= 0) return
      const cap = (this as unknown as { cap: Captain }).cap
      previews.get(cap.root)?.update(dt, idle)
    }

    // The instanced wall soldiers live in a lazy module.
    let release: (() => void) | undefined
    import('../realistic-ai-characters/muster.ts').then(({ Muster }) => {
      if (live) release = soldiers(Muster.prototype, surfaces)
    })
    return () => {
      live = false
      active = undefined
      unsubscribe()
      release?.()
      for (const [root, face] of previews) {
        root.removeEventListener('removed', remove)
        face.dispose()
      }
      previews.clear()
      surfaces.dispose()
      if (lod.parts === read) lod.parts = parts
      if (lod.set === level) lod.set = set
      if (HeroFace.find === fit) HeroFace.find = find
      if (FaceClock.prototype.step === pose) FaceClock.prototype.step = step
      if (Expression.prototype.step === city) Expression.prototype.step = express
      if (Finishes.prototype.apply === prepare) Finishes.prototype.apply = apply
      if (Standing.prototype.update === preview) Standing.prototype.update = stand
    }
  },
  update(ctx, dt) {
    // Integer tenths of a millisecond keep the shared uniform unboxed on Node 22.
    if (active && !ctx.paused && ctx.mode === 'city') active.time.value += Math.round(dt * 10000)
  },
}

export default plugin
