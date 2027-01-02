import type { CaptainState } from '../../game/captain.ts'
import { KitRunner, type KitHost, type KitUnit } from '../../game/kit-run.ts'
import { DRIVE } from '../../game/motion-drive.ts'
import { clamp, ramp } from '../../game/motion-math.ts'
import { getSettings, onSettingsChange } from '../../game/settings.ts'
import { heightAt } from '../../game/terrain.ts'
import { swap } from '../arena-combat-balance/listen.ts'
import { HeroFace } from '../hero-facial-expressions/hero-face.ts'
import { FACE, FaceClock } from '../hero-facial-expressions/mood.ts'
import type { FeaturePlugin } from '../types.ts'

type Fighter = KitUnit & { drawYaw: number; hipYaw: number; figure?: { anim?: { root: HeroFace['root'] } } }
type Look = { root: HeroFace['root']; wearer?: Fighter; pitch: number }

const fields = new Set(['siege', 'conquest', 'stand', 'assault', 'depth'])

function elevation(host: KitHost, roster: readonly Fighter[], me: Fighter, s: CaptainState): number {
  if (!(s.foeDist < FACE.foe && Math.abs(s.lookYaw) < DRIVE.behind[1])) return 0
  // The distance in the pose belongs to the nearest foe, but the head
  // may be following a different one. Undo the chest turn to recover
  // the chosen world direction, including while strafing.
  const yaw = me.drawYaw + me.hipYaw + s.twist + s.lookYaw
  const x = Math.sin(yaw), z = Math.cos(yaw)
  let target: Fighter | undefined, distance = 0
  for (let i = 0; i < roster.length; i++) {
    const other = roster[i]
    // Fortress appends the horde after the fighters. Neither lock-on nor
    // the head's nearest-foe search can select one of those stand-ins.
    if ('hordeI' in other) break
    if (!other.alive || other === me) continue
    const dx = other.x - me.x, dz = other.z - me.z
    const along = dx * x + dz * z
    if (!(along > 0) || Math.abs(dx * z - dz * x) > 0.0001) continue
    if (!host.foe(other.faction, me.faction)) continue
    // Two opponents on the same ray are ambiguous. Ease back to level.
    if (target) return 0
    target = other
    distance = along
  }
  if (!target || distance >= FACE.foe) return 0
  const rise = heightAt(target.x, target.z) + target.mv.y - s.baseY - s.height
  const fade = 1 - ramp(Math.abs(s.lookYaw), DRIVE.behind[0], DRIVE.behind[1])
  return clamp(Math.atan2(rise, Math.max(0.6, distance)), -0.12, 0.10) * fade
}

const plugin: FeaturePlugin = {
  id: 'team-eye-elevation',
  label: 'Follow an opponent’s height in team duels and open battles',
  mount(ctx) {
    let live = true, quiet = getSettings().reduceMotion
    let host: KitHost | undefined
    const looks = new WeakMap<FaceClock, Look>()
    const off = onSettingsChange(s => { quiet = s.reduceMotion })
    const clear = swap(KitRunner.prototype, 'clear', own => function (this: KitRunner) {
      own.call(this)
      if (live) host = this['host']
    })
    const find = swap(HeroFace, 'find', own => (root, seed) => {
      const face = own(root, seed)
      if (live && face) looks.set(face.clock, { root, pitch: 0 })
      return face
    })
    const step = swap(FaceClock.prototype, 'step', own => function (this: FaceClock, dt, state, cue) {
      const w = own.call(this, dt, state, cue)
      if (!live || !host || !(dt > 0)) return w
      const look = looks.get(this)
      if (!look) return w
      const s = state as CaptainState
      const duel = ctx.mode === 'duel'
      if (quiet || (!duel && !fields.has(ctx.mode)) || ctx.phase !== 'play' || ctx.paused || this.mood !== 'focus'
        || s.calm || s.dodging || s.flying) {
        look.pitch = 0
        return w
      }

      // Avoid scanning a whole army when no one is close. Keep easing
      // back to level if the target has just moved out of range.
      if (!(s.foeDist < FACE.foe) && Math.abs(look.pitch) < 0.0001) return w
      // Only a two-fighter duel has a separate gaze layer. An open
      // battle can also be down to its last pair of fighters.
      const roster = host.units() as readonly Fighter[]
      let me: Fighter | undefined
      if (!duel || roster.length > 2) {
        for (let i = 0; i < roster.length; i++) {
          const f = roster[i]
          if ('hordeI' in f) break
          if (f.alive && f.figure?.anim?.root === look.root) {
            me = f
            break
          }
        }
      }
      if (me !== look.wearer) {
        look.wearer = me
        look.pitch = 0
      }
      if (!me) return w
      const target = elevation(host, roster, me, s)
      look.pitch += (target - look.pitch) * (1 - Math.exp(-dt / 0.055))
      if (Math.abs(look.pitch) < 0.0001) return w

      // Match the duel iris limits. Scale only the remaining opening so
      // neither a blink nor a hit reaction is forced open.
      const pitch = clamp(w.pitch + look.pitch, -0.13, 0.11)
      const open = 1 - w.lid
      if (open > 0) {
        const next = Math.min(1, open * (1 + 1.5 * (pitch - w.pitch)))
        w.lower *= next / open
        w.lid = 1 - next
      }
      w.pitch = pitch
      return w
    })
    return () => {
      live = false
      host = undefined
      off()
      step()
      find()
      clear()
    }
  },
}

export default plugin
