// Whoever rides Stone's slab stands on it, boots on the stone and knees over them, instead of in it up to the shins. Every full
// fighter, in every match. No button, nothing on the page, nothing drawn: how high, how far and how fast is the game's. See README.md.
import { BendEarthVisuals } from '../../game/bending-earth-visuals.ts'
import type { BendThing } from '../../game/bending-world.ts'
import { MotionDrive } from '../../game/motion-drive.ts'
import type { FullGraph } from '../../game/motion-graph.ts'
import { Legs } from '../../game/motion-legs.ts'
import { smooth } from '../../game/motion-math.ts'
import type { FeaturePlugin } from '../types.ts'
import { carry, Deck, deckUnder, Footing, type Stance } from './deck.ts'
import { setDown } from './soles.ts'

/** What is used of the drawn earth: the slabs of Stone Ride, one instance each. */
interface Drawn {
  sync(things: readonly BendThing[], bodies: unknown, dt: number, time: number): void
  ride(view: { readonly g: number }, t: BendThing, dt: number): void
  readonly board: { n: number; readonly mesh: { readonly instanceMatrix: { readonly array: ArrayLike<number> } } }
}

/** the clips of the ride: getting on, standing on it (the leans are the drive's own), the leap off */
const RIDING = /stone_?ride/i
/** ... standing on it */
const STANDS = /surf/i

/** as many slabs as are ever drawn at once */
const MOST = 4

const plugin: FeaturePlugin = {
  id: 'slab-ride-footing',
  label: 'Footing on the slab',
  mount() {
    let live = true
    const decks = Array.from({ length: MOST }, () => new Deck())
    let n = 0
    const riders = new WeakMap<MotionDrive, Footing>()

    // ---- where the slabs are: read off what is drawn, so a boot is on the stone that is seen
    const earth = BendEarthVisuals.prototype as unknown as Drawn
    const { sync, ride } = earth
    const synced: Drawn['sync'] = function (this: Drawn, things, bodies, dt, time) {
      n = 0
      sync.call(this, things, bodies, dt, time)
    }
    const ridden: Drawn['ride'] = function (this: Drawn, view, t, dt) {
      const { board } = this
      const at = board.n
      ride.call(this, view, t, dt)
      if (live && n < MOST && board.n > at && t.phase !== 'end') decks[n++].read(board.mesh.instanceMatrix.array, at * 16, view.g + t.y)
    }

    // ---- what the legs are told
    const legs = Legs.prototype
    const { update: stand } = legs
    /** whose slab moves under them, while they are posed */
    let aboard: Legs | null = null
    let down = 0
    const stood: Legs['update'] = function (this: Legs, pose, dt, place, want) {
      if (this === aboard) {
        carry(this as unknown as Stance, place.x, place.z, place.yaw)
        if (down > 0) {
          setDown(pose, this['rest'], down)
          want.down[0] = Math.max(want.down[0], down)
          want.down[1] = Math.max(want.down[1], down)
        }
      }
      stand.call(this, pose, dt, place, want)
    }
    const drive = MotionDrive.prototype
    const { update, reset } = drive
    const posed: MotionDrive['update'] = function (this: MotionDrive, dt, s) {
      let foot = riders.get(this)
      const rides = !!s.bend && s.alive && s.downT < 0 && RIDING.test(s.bend.clip)
      if (!live || !(dt > 0) || (!rides && !foot?.on)) {
        foot?.clear()
        return update.call(this, dt, s)
      }
      if (!foot) riders.set(this, (foot = new Footing()))
      const { groundAt, baseY } = s
      // (a figure drawn larger has longer metres of its own)
      const x = this.place.x * this['size']
      const z = this.place.z * this['size']
      foot.tell(dt, deckUnder(decks, n, x, z), x, z, s.height, groundAt, baseY, rides && STANDS.test(s.bend!.clip))
      if (!foot.on) return update.call(this, dt, s)
      s.groundAt = foot.at
      if (foot.carried) {
        aboard = (this.body.graph as FullGraph).legs
        down = smooth(foot.down)
      }
      try {
        update.call(this, dt, s)
      } finally {
        s.groundAt = groundAt
        aboard = null
      }
      this.body.root.position.y += foot.falls / this['size']
    }
    const restarted: MotionDrive['reset'] = function (this: MotionDrive) {
      riders.get(this)?.clear()
      reset.call(this)
    }
    earth.sync = synced
    earth.ride = ridden
    legs.update = stood
    drive.update = posed
    drive.reset = restarted
    return () => {
      live = false
      if (earth.sync === synced) earth.sync = sync
      if (earth.ride === ridden) earth.ride = ride
      if (legs.update === stood) legs.update = stand
      if (drive.update === posed) drive.update = update
      if (drive.reset === restarted) drive.reset = reset
    }
  },
}

export default plugin
