import type { CaptainState } from '../../game/captain.ts'
import { ramp } from '../../game/motion-math.ts'
import { getSettings, onSettingsChange } from '../../game/settings.ts'
import teams from '../arena-team-modes/register.ts'
import { HeroFace } from '../hero-facial-expressions/hero-face.ts'
import { DUELS } from '../realistic-ai-characters/rules.ts'
import type { FeaturePlugin } from '../types.ts'

// The face clock gives both eyes a common direction. In a duel the
// distance to the nearest foe is also the distance to the gaze target.
function fit(face: HeroFace) {
  const part = face['worn'].find(p => p.morphs.yaw)
  if (!part) return null
  const { base, own, shown } = part
  const { verts, move } = part.morphs.yaw!
  const pos = own.position
  // A unit turn moves z by centreX - x. Recover the two fitted pivots
  // even on rigs that pack the eyes into the body mesh.
  let left = 0, right = 0
  for (let j = 0; j < verts.length; j++) {
    const x = base[3 * verts[j]] + move[3 * j + 2]
    if (x > 0) left = x
    else right = x
  }
  if (!(left > 0 && right < 0)) return null
  const half = (left - right) * 0.5
  const saved = new Float32Array(2 * verts.length)
  let angle = 0, applied = false
  // Keep the upload local even on a frame when only the distance changes.
  const range = { start: part.from, count: part.length }
  function dirty() {
    if (!pos.updateRanges.length) pos.updateRanges.push(range)
    pos.needsUpdate = true
  }

  // Restore the exact input before a pose. The face writer can skip a
  // still eye, and another part on a joined mesh can dirty the buffer.
  function restore() {
    if (!applied) return
    for (let j = 0; j < verts.length; j++) {
      const i = 3 * verts[j]
      pos.array[i] = saved[2 * j]
      pos.array[i + 2] = saved[2 * j + 1]
    }
    dirty()
    applied = false
  }

  function aim(dt: number, distance: number) {
    if (distance === Infinity) {
      angle = 0
      return
    }
    const target = Math.atan2(half, Math.max(0.75, distance)) * (1 - ramp(distance, 3, 6))
    angle += (target - angle) * (1 - Math.exp(-dt / 0.065))
    // Preserve the midpoint and the ten-degree travel limit on both sides.
    const turn = Math.min(angle, 0.17 - Math.abs(shown.yaw))
    if (turn <= 0) return
    const a = pos.array
    for (let j = 0; j < verts.length; j++) {
      const i = 3 * verts[j]
      saved[2 * j] = a[i]
      saved[2 * j + 1] = a[i + 2]
      const delta = base[i] < 0 ? turn : -turn
      a[i] += move[3 * j] * delta
      a[i + 2] += move[3 * j + 2] * delta
    }
    dirty()
    applied = true
  }
  return { restore, aim }
}

const plugin: FeaturePlugin = {
  id: 'duel-near-focus',
  label: 'Focus both eyes on a close opponent',
  mount(ctx) {
    const eyes = new Map<HeroFace, ReturnType<typeof fit>>()
    let live = true, quiet = getSettings().reduceMotion
    const off = onSettingsChange(s => { quiet = s.reduceMotion })
    const { update, dispose } = HeroFace.prototype
    const pose = HeroFace.prototype.update = function (this: HeroFace, dt, state, cue, show = true) {
      if (!live || !(dt > 0) || !show) return update.call(this, dt, state, cue, show)
      let pair = eyes.get(this)
      pair?.restore()
      update.call(this, dt, state, cue, show)
      const s = state as CaptainState
      const watch = !quiet && !teams.fight && DUELS.has(ctx.mode) && ctx.phase === 'play' && this.clock.mood === 'focus'
        && !s.calm && !s.dodging && !s.flying && Math.abs(s.lookYaw) < 1.3 && s.foeDist > 0 && s.foeDist < 6
      if (watch && pair === undefined) {
        pair = fit(this)
        eyes.set(this, pair)
      }
      pair?.aim(dt, watch ? s.foeDist : Infinity)
    }
    const drop = HeroFace.prototype.dispose = function (this: HeroFace) {
      eyes.delete(this)
      dispose.call(this)
    }
    return () => {
      live = false
      off()
      for (const pair of eyes.values()) pair?.restore()
      eyes.clear()
      if (HeroFace.prototype.update === pose) HeroFace.prototype.update = update
      if (HeroFace.prototype.dispose === drop) HeroFace.prototype.dispose = dispose
    }
  },
}

export default plugin
