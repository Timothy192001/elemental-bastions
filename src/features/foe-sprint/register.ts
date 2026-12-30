// Your opponent, and everybody else who is a full fighter, sprints like you do: airborne between steps, knees and elbows
// driving, no boot skidding in. The player's body has had all this for long; nothing here touches it. Nothing on the page.
import { CaptainAnimator } from '../../game/captain.ts'
import { MotionBody } from '../../game/motion-body.ts'
import { MotionDrive } from '../../game/motion-drive.ts'
import { getSettings, onSettingsChange } from '../../game/settings.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { SPRINT } from './rules.ts'
import { Runner, type Look } from './runner.ts'

let join: (() => void) | undefined
let find: ((drive: MotionDrive) => Runner | undefined) | undefined

const plugin: FeaturePlugin & { runnerOf(drive: MotionDrive): Runner | undefined } = {
  id: 'foe-sprint',
  label: "Other fighters' sprint",
  onModeChange() { join?.() },
  mount(ctx) {
    let runners = new WeakMap<MotionDrive, Runner>()
    find = (drive) => runners.get(drive)
    const look: Look = { calm: false, low: false }
    const read = (s = getSettings()): void => {
      look.calm = s.reduceMotion
      look.low = s.quality === 'low'
    }
    read()
    const unsubscribe = onSettingsChange(read)
    let live = true
    let joined = false
    /** whose body is being posed: its first write is the pose fresh from the graph, later layers write it again */
    let now: Runner | null = null
    let seconds = 0
    const drives = MotionDrive.prototype
    const bodies = MotionBody.prototype
    const boots = CaptainAnimator.prototype
    let { update, reset } = drives
    let { write } = bodies
    let { groundBoots } = boots

    const fail = (e: unknown): void => {
      live = false
      now = null
      console.error('foe-sprint is switched off', e)
    }
    const moved: MotionDrive['update'] = function (this: MotionDrive, dt, s) {
      if (!live || !(dt > 0)) return update.call(this, dt, s)
      const { vx, vz } = this.place
      const v = Math.sqrt(vx * vx + vz * vz)
      let r = runners.get(this)
      if (v > SPRINT.speed[0]) {
        if (!r) runners.set(this, (r = new Runner(this)))
        if (!r.whose) r.whose = whose(ctx, this)
      } else if (r && r.whose > 0) r.whose = 0 // (asked again at the next run: a body may go to another fighter)
      if (!r || r.whose >= 0) return update.call(this, dt, s)
      r.before(dt, s, v)
      now = r
      seconds = dt
      try {
        update.call(this, dt, s)
      } finally {
        now = null
      }
      try {
        if (live) r.after(dt, s, v, look)
      } catch (e) {
        fail(e)
      }
    }
    const posed: MotionBody['write'] = function (this: MotionBody, pose, loose) {
      if (now && pose === this.graph.pose) {
        const r = now
        now = null
        try {
          r.lay(seconds, this, look)
        } catch (e) {
          fail(e)
        }
      }
      write.call(this, pose, loose)
    }
    const grounded: CaptainAnimator['groundBoots'] = function (this: CaptainAnimator, dt, s) {
      const r = live && this.motion ? runners.get(this.motion) : undefined
      if (!r || r.whose >= 0 || !(dt > 0)) return groundBoots.call(this, dt, s)
      if (this.lite) {
        r.far()
        return groundBoots.call(this, dt, s)
      }
      const { root } = this.motion!.body
      try {
        r.hold()
      } catch (e) {
        fail(e)
      }
      const y = root.position.y
      groundBoots.call(this, dt, s)
      try {
        r.ground(dt, y)
      } catch (e) {
        fail(e)
      }
    }
    const restarted: MotionDrive['reset'] = function (this: MotionDrive) {
      runners.get(this)?.reset()
      reset.call(this)
    }
    // At the first mode there is, once every other feature is mounted: what they do to the pose comes first.
    const start = (): void => {
      if (joined) return
      joined = true
      ;({ update, reset } = drives)
      ;({ write } = bodies)
      ;({ groundBoots } = boots)
      drives.update = moved
      drives.reset = restarted
      bodies.write = posed
      boots.groundBoots = grounded
    }
    join = start
    return () => {
      live = false
      now = null
      unsubscribe()
      runners = new WeakMap()
      if (join === start) join = undefined
      // (whoever wrapped them after us keeps an empty shell)
      if (drives.update === moved) drives.update = update
      if (drives.reset === restarted) drives.reset = reset
      if (bodies.write === posed) bodies.write = write
      if (boots.groundBoots === grounded) boots.groundBoots = groundBoots
    }
  },
  /** for checks */
  runnerOf: (drive) => find?.(drive),
}

/** 1 = the player's own body, -1 = somebody else's in a match, 0 = no telling now. */
function whose(ctx: FeatureContext, drive: MotionDrive): -1 | 0 | 1 {
  const { mode } = ctx
  const holder = drive.body.root.parent
  if (!holder || mode === 'menu' || mode === 'visit' || mode === 'base' || mode === 'city') return 0
  const at = ctx.player()
  if (!at) return 0
  const e = holder.matrixWorld.elements
  const x = Math.abs(e[12] - at.x)
  const z = Math.abs(e[14] - at.z)
  return x < SPRINT.mine && z < SPRINT.mine ? 1 : x > SPRINT.other || z > SPRINT.other ? -1 : 0
}

export default plugin
