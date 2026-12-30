import { ORDER } from '../../game/elements.ts'
import { heavyMove } from '../../game/heavy.ts'
import { MotionDrive } from '../../game/motion-drive.ts'
import { getSettings, onSettingsChange } from '../../game/settings.ts'
import { HeroFace } from '../hero-facial-expressions/hero-face.ts'
import type { FeaturePlugin } from '../types.ts'

const kinds = ['neutral', 'rising', 'breaker', 'ender', 'surge'] as const
const heavies = ORDER.flatMap(el => kinds.map(kind => heavyMove(el, kind)))

// A second closure can start 250 ms after the first and last 140 ms.
const PAIR = 0.39

function nearContact(drive: MotionDrive | undefined, dt: number): boolean {
  const move = drive?.casting && drive['own']
  if (!move || move.kind !== 'cast' || !move.plan) return false
  // The drive advances its clock after sampling the displayed pose.
  const left = move.plan.lead - (move.t - dt)
  if (left < -1e-6 || left > PAIR) return false
  // Ordinary skills can use the same clip with a different startup.
  for (let i = 0; i < heavies.length; i++) {
    if (heavies[i].clip === move.key && heavies[i].startup === move.plan.lead) return true
  }
  return false
}

const plugin: FeaturePlugin = {
  id: 'heavy-blink-timing',
  label: 'Blink in heavy strike recovery',
  mount(ctx) {
    let live = true, quiet = getSettings().reduceMotion
    const off = onSettingsChange(s => { quiet = s.reduceMotion })
    // The input is shared between fighters and the cast cue lasts one tick.
    const drives = new WeakMap<HeroFace['root'], MotionDrive>()
    const update = MotionDrive.prototype.update
    const record = MotionDrive.prototype.update = function (this: MotionDrive, dt, s) {
      update.call(this, dt, s)
      if (live && s.cast) drives.set(this.body.root, this)
    }

    const draw = HeroFace.prototype.update
    const pose = HeroFace.prototype.update = function (this: HeroFace, dt, s, cue, show) {
      const clock = this.clock
      if (live && !quiet && dt > 0 && clock['blinkT'] < 0 && clock['nextBlink'] <= dt
        && ctx.phase === 'play' && !ctx.paused && !cue?.won && s.alive && !s.stunned
        && !s.staggered && s.downT < 0 && s.comboStep < 0 && !s.charging
        && nearContact(drives.get(this.root), dt)) {
        // Leave the blink due next frame. A fresh hit can still startle
        // immediately inside the clock, consuming that same blink.
        clock['nextBlink'] = dt + Number.EPSILON
      }
      draw.call(this, dt, s, cue, show)
    }
    return () => {
      live = false
      off()
      if (HeroFace.prototype.update === pose) HeroFace.prototype.update = draw
      if (MotionDrive.prototype.update === record) MotionDrive.prototype.update = update
    }
  },
}

export default plugin
