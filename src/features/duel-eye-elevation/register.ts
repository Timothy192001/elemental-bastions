import type { CaptainState } from '../../game/captain.ts'
import { COMBOS, type ComboState } from '../../game/combo.ts'
import { KIT, jabRadius, wallDeep, wallHalf } from '../../game/kit.ts'
import { KitRunner, type KitUnit } from '../../game/kit-run.ts'
import { DRIVE } from '../../game/motion-drive.ts'
import { clamp, ramp } from '../../game/motion-math.ts'
import { getSettings, onSettingsChange } from '../../game/settings.ts'
import type { MoveState } from '../../game/move.ts'
import { heightAt } from '../../game/terrain.ts'
import { landsAt, type Body } from '../combat-dodge-counter/incoming.ts'
import { HeroFace } from '../hero-facial-expressions/hero-face.ts'
import { FACE, FaceClock } from '../hero-facial-expressions/mood.ts'
import type { FeaturePlugin } from '../types.ts'

type Fighter = KitUnit & Body & { combo: ComboState; figure?: { anim?: { root: HeroFace['root'] } } }
type Look = { root: HeroFace['root']; pitch: number; brace: number; threat: number; shot: number }

// Read the attacker's own clock. A duel can slow a wind-up, and a player's
// first strike has its own timing even when the bot's opening blow does not.
function windup(me: Fighter, foe: Fighter, s: CaptainState, rise: number): number {
  if (!(foe.swing >= 0) || foe.stunT > 0 || Math.abs(rise) > 1.1 || s.foeDist > foe.reach + me.radius) return 0
  const player = foe.role === 'player'
  const time = player ? foe.combo.t : foe.swing
  const at = player ? COMBOS[foe.faction][foe.combo.step]?.hitAt : landsAt(foe)
  if (!(time >= 0 && time < at)) return 0
  const toward = (me.x - foe.x) * Math.sin(foe.yaw) + (me.z - foe.z) * Math.cos(foe.yaw)
  const aimed = ramp(toward / Math.max(0.1, s.foeDist), 0.35, 0.8)
  const seen = 1 - ramp(Math.abs(s.lookYaw), 0.8, 1.5)
  return aimed * seen * (1 - ramp(at - time, 0.04, 0.16))
}

type Duelist = Fighter & { drawYaw?: number; mv: MoveState }

function hasProjectile(kit: KitRunner): boolean {
  return !!kit['jabs']?.length || !!kit['walls']?.some(launched)
}

function launched(wall: KitRunner['walls'][number]): boolean {
  return !!wall.go && !!wall.obj?.visible
}

// Predict first contact over the same short window as a melee wind-up.
// Work in the receiver's frame so a sidestep can clear the shot. The kit
// keeps shot lift and fighter height relative to the ground.
function incoming(kit: KitRunner, me: Duelist, foe: Fighter): number {
  const shots = kit['jabs']
  if (!hasProjectile(kit)) return 0
  const mv = me.mv
  const yaw = me.drawYaw ?? me.yaw
  const fx = Math.sin(yaw), fz = Math.cos(yaw)
  let threat = 0
  for (let i = 0; i < (shots?.length ?? 0); i++) {
    const j = shots[i]
    if (j.c !== foe) continue
    const r = jabRadius(j.el, j.power)
    if (j.lift < mv.y - r - 0.2 || j.lift > mv.y + 2.1 + r) continue
    const x = j.x - me.x, z = j.z - me.z
    const ahead = x * fx + z * fz
    if (ahead <= 0) continue

    // Solve |offset + velocity * t| = combined radius. Reject shots
    // already passing, missing to either side or expiring short.
    const tune = KIT.jab[j.el]
    const speed = tune.speed * (1 - 0.25 * j.power)
    const vx = j.dx * speed - mv.vx, vz = j.dz * speed - mv.vz
    const closing = -(x * vx + z * vz)
    if (!(closing > 0)) continue
    const v2 = vx * vx + vz * vz
    const d2 = x * x + z * z
    const radius = me.radius + r
    const disc = closing * closing - v2 * (d2 - radius * radius)
    if (disc < 0) continue
    const time = Math.max(0, (closing - Math.sqrt(disc)) / v2)
    if (time >= 0.16 || j.went + speed * time > tune.range * (1 + 0.3 * j.power)) continue
    const seen = ramp(ahead / Math.sqrt(d2), 0.1, 0.65)
    threat = Math.max(threat, seen * (1 - ramp(time, 0.04, 0.16)))
  }
  return Math.max(threat, incomingWall(kit, me, foe, fx, fz))
}

// Project into the launched wall's frame. Match wallTouches, including
// the wider duel dimensions and the receiver's radius. A fighter can step
// clear of an end or run into it after the front edge arrives.
function incomingWall(kit: KitRunner, me: Duelist, foe: Fighter, fx: number, fz: number): number {
  const walls = kit['walls'], mv = me.mv
  if (!walls?.length || mv.y > 2) return 0
  let threat = 0
  for (let i = 0; i < walls.length; i++) {
    const w = walls[i], go = w.go
    if (!go || w.c !== foe || !w.obj?.visible || w.touched.has(me.id)) continue
    const seen = ramp(-fx * go.dx - fz * go.dz, 0.1, 0.65)
    if (!seen) continue
    const x = me.x - go.x, z = me.z - go.z
    const ahead = x * go.dx + z * go.dz
    const closing = KIT.launch.speed - (mv.vx * go.dx + mv.vz * go.dz)
    if (ahead <= 0 || closing <= 0) continue
    const depth = wallDeep() + me.radius
    let time = Math.max(0, (ahead - depth) / closing)
    const side = x * go.dz - z * go.dx
    const drift = mv.vx * go.dz - mv.vz * go.dx
    const atFront = side + drift * time
    const outside = Math.abs(atFront) - wallHalf() - me.radius
    if (outside > 0) {
      if (atFront * drift >= 0) continue
      time += outside / Math.abs(drift)
      if (time * closing > ahead + depth) continue
    }
    if (time >= 0.16 || go.went + KIT.launch.speed * time > KIT.launch.range) continue
    threat = Math.max(threat, seen * (1 - ramp(time, 0.04, 0.16)))
  }
  return threat
}

// A captain can change hands. Match the current wearer by root each time,
// and only infer the target when there's exactly one possible opponent.
function observe(kit: KitRunner, look: Look, s: CaptainState): number {
  look.shot = look.threat = 0
  const nearby = s.foeDist < FACE.foe
  if (!nearby && !hasProjectile(kit)) return 0
  const pair = kit['host'].units() as readonly Duelist[]
  if (pair.length !== 2) return 0
  const a = pair[0], b = pair[1]
  const me = a.figure?.anim?.root === look.root ? a : b.figure?.anim?.root === look.root ? b : null
  if (!me) return 0
  const foe = me === a ? b : a
  if (!foe.alive) return 0
  // A shot can still reach us after the caster leaves gaze range.
  const pitch = nearby ? closeLook(me, foe, look, s) : 0
  look.shot = incoming(kit, me, foe)
  look.threat = Math.max(look.threat, look.shot)
  return pitch
}

function closeLook(me: Fighter, foe: Fighter, look: Look, s: CaptainState): number {
  const rise = heightAt(foe.x, foe.z) + foe.mv.y - (s.baseY + s.height)
  look.threat = windup(me, foe, s, rise)
  const angle = Math.atan2(rise, Math.max(0.6, s.foeDist))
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
    let kit: KitRunner | undefined
    // Borrow the same live roster as the arena team setup. Reading it
    // avoids copies of both fighters and a nearest-target search per face.
    const clear = KitRunner.prototype.clear
    const capture = KitRunner.prototype.clear = function (this: KitRunner) {
      clear.call(this)
      if (live) kit = this
    }
    const find = HeroFace.find
    const bind: typeof find = HeroFace.find = (root, seed) => {
      const face = find(root, seed)
      if (live && face) looks.set(face.clock, { root, pitch: 0, brace: 0, threat: 0, shot: 0 })
      return face
    }
    const step = FaceClock.prototype.step
    const track: typeof step = FaceClock.prototype.step = function (this: FaceClock, dt, state, cue) {
      const look = live && dt > 0 && kit ? looks.get(this) : undefined
      if (!look || !kit) return step.call(this, dt, state, cue)
      const s = state as CaptainState
      const mode = ctx.mode
      if (quiet || ctx.phase !== 'play' || (mode !== 'duel' && mode !== 'trial' && mode !== 'trial2')
        || s.calm || s.dodging || s.flying) {
        look.pitch = look.brace = 0
        return step.call(this, dt, state, cue)
      }

      // When a natural blink is due, read the shot before the clock starts
      // closing the lids. Reuse this frame's prediction for the brace below.
      const ready = s.grounded && !s.blocking && s.comboStep < 0 && !s.charging && !s.cast
      let target: number | undefined
      if (ready && this['blinkT'] < 0 && this['nextBlink'] <= dt && hasProjectile(kit)
        && !ctx.paused && s.alive && !s.stunned && !s.staggered && s.downT < 0 && !cue?.won) {
        target = observe(kit, look, s)
        // One positive remainder survives this step. A fresh hit can still
        // startle immediately, and the first clear frame spends the blink.
        if (look.shot > 0) this['nextBlink'] = dt + Number.EPSILON
      }
      const w = step.call(this, dt, state, cue)
      const watchingShot = this.mood === 'calm' && (look.brace >= 0.001 || hasProjectile(kit))
      if (this.mood !== 'focus' && !watchingShot) {
        look.pitch = look.brace = 0
        return w
      }
      target ??= observe(kit, look, s)
      // Leave contact and exertion to their own expressions. A miss eases
      // away more slowly than the initial squeeze, without changing gaze.
      if (!ready) look.brace = 0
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
      kit = undefined
      off()
      if (FaceClock.prototype.step === track) FaceClock.prototype.step = step
      if (HeroFace.find === bind) HeroFace.find = find
      if (KitRunner.prototype.clear === capture) KitRunner.prototype.clear = clear
    }
  },
}

export default plugin
