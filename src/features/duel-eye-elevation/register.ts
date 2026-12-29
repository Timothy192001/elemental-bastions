import type { CaptainState } from '../../game/captain.ts'
import { KitRunner, type KitHost, type KitUnit } from '../../game/kit-run.ts'
import { DRIVE } from '../../game/motion-drive.ts'
import { clamp, ramp } from '../../game/motion-math.ts'
import { getSettings, onSettingsChange } from '../../game/settings.ts'
import { heightAt } from '../../game/terrain.ts'
import { HeroFace } from '../hero-facial-expressions/hero-face.ts'
import { FACE, FaceClock } from '../hero-facial-expressions/mood.ts'
import type { FeaturePlugin } from '../types.ts'

type Fighter = KitUnit & { figure?: { anim?: { root: HeroFace['root'] } } }
type Look = { root: HeroFace['root']; pitch: number }

// A captain can change hands. Match the current wearer by root each time,
// and only infer the target when there's exactly one possible opponent.
function elevation(host: KitHost, look: Look, s: CaptainState): number {
  const pair: readonly Fighter[] = host.units()
  if (pair.length !== 2) return 0
  const a = pair[0], b = pair[1]
  const foe = a.figure?.anim?.root === look.root ? b : b.figure?.anim?.root === look.root ? a : null
  if (!foe?.alive) return 0
  const rise = heightAt(foe.x, foe.z) + foe.mv.y - (s.baseY + s.height)
  const angle = Math.atan2(rise, Math.max(0.6, s.foeDist))
  const fade = 1 - ramp(Math.abs(s.lookYaw), DRIVE.behind[0], DRIVE.behind[1])
  return clamp(angle, -0.12, 0.10) * fade
}

const plugin: FeaturePlugin = {
  id: 'duel-eye-elevation',
  label: 'Follow an opponent above or below eye level',
  mount(ctx) {
    let live = true, quiet = getSettings().reduceMotion
    const off = onSettingsChange(s => { quiet = s.reduceMotion })
    const looks = new WeakMap<FaceClock, Look>()
    let host: KitHost | undefined
    // Borrow the same live roster as the arena team setup. Reading it
    // avoids copies of both fighters and a nearest-target search per face.
    const clear = KitRunner.prototype.clear
    const capture = KitRunner.prototype.clear = function (this: KitRunner) {
      clear.call(this)
      if (live) host = (this as unknown as { host: KitHost }).host
    }
    const find = HeroFace.find
    const bind: typeof find = HeroFace.find = (root, seed) => {
      const face = find(root, seed)
      if (live && face) looks.set(face.clock, { root, pitch: 0 })
      return face
    }
    const step = FaceClock.prototype.step
    const track: typeof step = FaceClock.prototype.step = function (this: FaceClock, dt, state, cue) {
      const w = step.call(this, dt, state, cue)
      if (!live || !host || !(dt > 0)) return w
      const look = looks.get(this)
      if (!look) return w
      const s = state as CaptainState
      const mode = ctx.mode
      if (quiet || ctx.phase !== 'play' || (mode !== 'duel' && mode !== 'trial' && mode !== 'trial2')
        || this.mood !== 'focus' || s.calm || s.dodging || s.flying) {
        look.pitch = 0
        return w
      }
      const target = s.foeDist < FACE.foe ? elevation(host, look, s) : 0
      look.pitch += (target - look.pitch) * (1 - Math.exp(-dt / 0.055))
      if (Math.abs(look.pitch) < 0.0001) return w
      const pitch = clamp(w.pitch + look.pitch, -0.13, 0.11)
      // Move the lids with the iris, scaling only the remaining aperture.
      // Even a maximum upward look cannot pry open a closed blink.
      const open = 1 - w.lid
      if (open > 0) {
        const next = Math.min(1, open * (1 + 1.5 * (pitch - w.pitch)))
        w.lid = 1 - next
        w.lower *= next / open
      }
      w.pitch = pitch
      return w
    }
    return () => {
      live = false
      host = undefined
      off()
      if (FaceClock.prototype.step === track) FaceClock.prototype.step = step
      if (HeroFace.find === bind) HeroFace.find = find
      if (KitRunner.prototype.clear === capture) KitRunner.prototype.clear = clear
    }
  },
}

export default plugin
