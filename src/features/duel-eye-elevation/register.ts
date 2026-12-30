import type { CaptainState } from '../../game/captain.ts'
import { COMBOS, type ComboState } from '../../game/combo.ts'
import { KitRunner, type KitHost, type KitUnit } from '../../game/kit-run.ts'
import { DRIVE } from '../../game/motion-drive.ts'
import { clamp, ramp } from '../../game/motion-math.ts'
import { downTilt } from '../../game/react.ts'
import { getSettings, onSettingsChange } from '../../game/settings.ts'
import { heightAt } from '../../game/terrain.ts'
import { landsAt, type Body } from '../combat-dodge-counter/incoming.ts'
import { HeroFace } from '../hero-facial-expressions/hero-face.ts'
import { FACE, FaceClock } from '../hero-facial-expressions/mood.ts'
import type { FeaturePlugin } from '../types.ts'

type Fighter = KitUnit & Body & { combo: ComboState; downT: number; figure?: { anim?: { root: HeroFace['root'] } } }
type Look = { root: HeroFace['root']; pitch: number; brace: number; threat: number }

// The head drops about 1.2 m from guard to the ground across the five rigs.
// Scale the fall and rise curve in metres so pose update order doesn't matter.
function headDrop(f: Fighter): number {
  return f.downT >= 0 ? downTilt(f.downT, 1.2) : 0
}

// Read the attacker's own clock. A duel can slow a wind-up, and a player's
// first strike has its own timing even when the bot's opening blow does not.
function windup(me: Fighter, foe: Fighter, s: CaptainState, rise: number): number {
  if (!(foe.swing >= 0) || foe.stunT > 0 || foe.downT >= 0 || Math.abs(rise) > 1.1 || s.foeDist > foe.reach + me.radius) return 0
  const player = foe.role === 'player'
  const time = player ? foe.combo.t : foe.swing
  const at = player ? COMBOS[foe.faction][foe.combo.step]?.hitAt : landsAt(foe)
  if (!(time >= 0 && time < at)) return 0
  const toward = (me.x - foe.x) * Math.sin(foe.yaw) + (me.z - foe.z) * Math.cos(foe.yaw)
  const aimed = ramp(toward / Math.max(0.1, s.foeDist), 0.35, 0.8)
  const seen = 1 - ramp(Math.abs(s.lookYaw), 0.8, 1.5)
  return aimed * seen * (1 - ramp(at - time, 0.04, 0.16))
}

// A captain can change hands. Match the current wearer by root each time,
// and only infer the target when there's exactly one possible opponent.
function observe(host: KitHost, look: Look, s: CaptainState): number {
  look.threat = 0
  if (!(s.foeDist < FACE.foe)) return 0
  const pair = host.units() as readonly Fighter[]
  if (pair.length !== 2) return 0
  const a = pair[0], b = pair[1]
  const me = a.figure?.anim?.root === look.root ? a : b.figure?.anim?.root === look.root ? b : null
  if (!me) return 0
  const foe = me === a ? b : a
  if (!foe.alive) return 0
  const rise = heightAt(foe.x, foe.z) + foe.mv.y - (s.baseY + s.height)
  look.threat = windup(me, foe, s, rise)
  const angle = Math.atan2(rise + headDrop(me) - headDrop(foe), Math.max(0.6, s.foeDist))
  const fade = 1 - ramp(Math.abs(s.lookYaw), DRIVE.behind[0], DRIVE.behind[1])
  return clamp(angle, -0.12, 0.10) * fade
}

const plugin: FeaturePlugin = {
  id: 'duel-eye-elevation',
  label: 'Follow an opponent and brace for incoming strikes',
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
      if (live && face) looks.set(face.clock, { root, pitch: 0, brace: 0, threat: 0 })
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
        look.pitch = look.brace = 0
        return w
      }
      const target = observe(host, look, s)
      // Leave contact and exertion to their own expressions. A miss eases
      // away more slowly than the initial squeeze, without changing gaze.
      if (s.blocking || s.comboStep >= 0 || s.charging || s.cast || !s.grounded) look.brace = 0
      else {
        const tau = look.threat > look.brace ? 0.025 : 0.075
        look.brace += (look.threat - look.brace) * (1 - Math.exp(-dt / tau))
        if (look.brace > 0.001) {
          const close = 0.23 * look.brace
          w.lid += (1 - w.lid) * close
          w.lower *= 1 - close
          w.inner -= 0.23 * look.brace
          w.press += (1 - w.press) * 0.8 * look.brace
        }
      }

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
