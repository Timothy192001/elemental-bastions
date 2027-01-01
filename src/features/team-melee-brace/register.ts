import type { CaptainState } from '../../game/captain.ts'
import { COMBOS, type ComboState } from '../../game/combo.ts'
import { DRIVE } from '../../game/motion-drive.ts'
import { ramp } from '../../game/motion-math.ts'
import { getSettings, onSettingsChange } from '../../game/settings.ts'
import { heightAt } from '../../game/terrain.ts'
import { swap } from '../arena-combat-balance/listen.ts'
import arena from '../arena-team-modes/register.ts'
import type { Member } from '../arena-team-modes/roster.ts'
import { landsAt, type Body } from '../combat-dodge-counter/incoming.ts'
import { HeroFace } from '../hero-facial-expressions/hero-face.ts'
import { FaceClock } from '../hero-facial-expressions/mood.ts'
import type { FeaturePlugin } from '../types.ts'

type Fighter = Member['body'] & Body & {
  hipYaw: number
  radius: number
  combo: ComboState
  figure?: { anim?: { root: HeroFace['root'] } }
}
type Brace = { root: HeroFace['root']; wearer?: Fighter; amount: number }

function wearer(side: Member[], root: HeroFace['root']): Fighter | undefined {
  for (let i = 0; i < side.length; i++) {
    const f = side[i].body as Fighter
    if (f.alive && f.figure?.anim?.root === root) return f
  }
}

// The nearest opponent, the one being watched and the one striking can
// all be different. Use each swing's own distance and the receiver's gaze.
function danger(me: Fighter, opponents: Member[], s: CaptainState): number {
  const turn = 1 - ramp(Math.abs(s.lookYaw), DRIVE.behind[0], DRIVE.behind[1])
  const yaw = me.drawYaw + me.hipYaw + s.twist + s.lookYaw * turn
  const x = Math.sin(yaw), z = Math.cos(yaw)
  let strongest = 0
  for (let i = 0; i < opponents.length; i++) {
    const f = opponents[i].body as Fighter
    if (!f.alive || f.swing < 0 || f.stunT > 0) continue
    const player = f.role === 'player'
    const hit = player ? COMBOS[f.faction][f.combo.step] : undefined
    if (player && !hit) continue
    const time = player ? f.combo.t : f.swing
    const left = (hit ? hit.hitAt : landsAt(f)) - time
    if (time < 0 || left <= 0 || left >= 0.16) continue

    const dx = f.x - me.x, dz = f.z - me.z
    const d2 = dx * dx + dz * dz
    const reach = f.reach + me.radius + (hit?.reach ?? 0)
    if (d2 < 0.000001 || d2 > reach * reach) continue
    const d = Math.sqrt(d2)
    const seen = ramp((dx * x + dz * z) / d, 0.1, 0.65)
    if (!seen || Math.abs(heightAt(f.x, f.z) + f.mv.y - s.baseY - s.height) > 1.1) continue
    const toward = -(dx * Math.sin(f.yaw) + dz * Math.cos(f.yaw)) / d
    const aimed = ramp(toward, hit?.minDot ?? 0, 0.8)
    strongest = Math.max(strongest, seen * aimed * (1 - ramp(left, 0.04, 0.16)))
  }
  return strongest
}

const plugin: FeaturePlugin = {
  id: 'team-melee-brace',
  label: 'Brace for visible strikes in team duels',
  mount(ctx) {
    let live = true, quiet = getSettings().reduceMotion
    const off = onSettingsChange(s => { quiet = s.reduceMotion })
    const faces = new WeakMap<FaceClock, Brace>()
    const find = swap(HeroFace, 'find', own => (root, seed) => {
      const face = own(root, seed)
      if (live && face) faces.set(face.clock, { root, amount: 0 })
      return face
    })
    const step = swap(FaceClock.prototype, 'step', own => function (this: FaceClock, dt, state, cue) {
      const w = own.call(this, dt, state, cue)
      if (!live || !(dt > 0)) return w
      const brace = faces.get(this)
      if (!brace) return w
      const fight = arena.fight
      const s = state as CaptainState
      if (!fight || fight.result || quiet || ctx.mode !== 'duel' || ctx.phase !== 'play' || ctx.paused
        || this.mood !== 'focus' || !s.grounded || s.calm || s.dodging || s.flying
        || s.blocking || s.comboStep >= 0 || s.charging || s.cast) {
        brace.amount = 0
        return w
      }

      // Captains can change hands. Never carry the old wearer's reaction
      // into a new face or add simultaneous blows together.
      const teams = fight.teams
      const ally = wearer(teams.mine, brace.root)
      const me = ally ?? wearer(teams.theirs, brace.root)
      if (me !== brace.wearer) {
        brace.wearer = me
        brace.amount = 0
      }
      if (!me) return w
      const target = danger(me, ally ? teams.theirs : teams.mine, s)
      const tau = target > brace.amount ? 0.025 : 0.075
      brace.amount += (target - brace.amount) * (1 - Math.exp(-dt / tau))
      if (brace.amount > 0.001) {
        // Match the solo expression without opening a blink or moving the iris.
        const close = 0.23 * brace.amount
        w.lid += (1 - w.lid) * close
        w.lower *= 1 - close
        w.inner -= close
        w.press += (1 - w.press) * 0.8 * brace.amount
      }
      return w
    })
    return () => {
      live = false
      step()
      find()
      off()
    }
  },
}

export default plugin
