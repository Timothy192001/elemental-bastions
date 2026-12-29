import { getSettings, onSettingsChange } from '../../game/settings.ts'
import { MoveRunner } from '../charged-techniques/seam.ts'
import { HeroFace } from '../hero-facial-expressions/hero-face.ts'
import type { FeaturePlugin } from '../types.ts'

type Actor = Parameters<MoveRunner['drive']>[0] & { figure?: { anim?: { root: HeroFace['root'] } } }

type Move = NonNullable<ReturnType<MoveRunner['state']>>
type Mark = NonNullable<Move['plan']>['marks'][number][0]
const shots: Partial<Record<NonNullable<Move['id']>, readonly Mark[]>> = {
  'slab-shot': ['launch'],
  'water-jet': ['jet'],
  'fire-ball': ['b1'],
  'fire-lightning': ['b1'],
  'air-blade': ['b1'],
  'air-push': ['b1'],
  'air-tunnel': ['b1'],
  'air-volley': ['b1', 'b2', 'b3'],
}

// A paired blink takes 250 ms between starts and 140 ms to reopen.
// Earlier in a long wind-up there is time to finish both.
const PAIR = 0.39
const FPS = 30

function aiming(runner: MoveRunner, root: HeroFace['root']): boolean {
  // Only look up the plan when a blink falls due. The pose input is
  // shared, and a replacement clip can have different release frames.
  const sides = runner['sides']
  for (let i = 0; i < sides.length; i++) {
    const side = sides[i]
    if ((side.actor as Actor).figure?.anim?.root !== root) continue
    const { id, frame, plan, serial } = side.f.state
    if (!id || !plan || side.left === serial) return false
    const releases = shots[id]
    if (!releases) return false
    for (let j = 0; j < plan.marks.length; j++) {
      const mark = plan.marks[j]
      if (!releases.includes(mark[0])) continue
      const left = mark[1] - frame
      if (left >= 0 && left <= PAIR * FPS * plan.rate) return true
    }
    return false
  }
  return false
}

const plugin: FeaturePlugin = {
  id: 'cast-blink-timing',
  label: 'Keep eyes open through aimed releases',
  mount(ctx) {
    let live = true, quiet = getSettings().reduceMotion
    const off = onSettingsChange(s => { quiet = s.reduceMotion })
    let runner: MoveRunner | null = null
    const drive = MoveRunner.prototype.drive
    const watch = MoveRunner.prototype.drive = function (this: MoveRunner, actor, stick, active, dt) {
      if (live) runner = this
      return drive.call(this, actor, stick, active, dt)
    }

    const update = HeroFace.prototype.update
    const pose = HeroFace.prototype.update = function (this: HeroFace, dt, s, cue, show) {
      const clock = this.clock
      if (runner && !quiet && dt > 0 && clock['blinkT'] < 0 && clock['nextBlink'] <= dt
        && ctx.phase === 'play' && s.alive && !s.stunned && !s.staggered && s.downT < 0
        && !cue?.won && aiming(runner, this.root)) {
        // Leave the blink due next step. A fresh hit can still trigger
        // the normal startle inside the clock on this very frame.
        clock['nextBlink'] = dt + Number.EPSILON
      }
      update.call(this, dt, s, cue, show)
    }
    return () => {
      live = false
      runner = null
      off()
      if (MoveRunner.prototype.drive === watch) MoveRunner.prototype.drive = drive
      if (HeroFace.prototype.update === pose) HeroFace.prototype.update = update
    }
  },
}

export default plugin
