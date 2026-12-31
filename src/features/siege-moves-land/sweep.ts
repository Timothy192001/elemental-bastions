// Whom of the ranks do the hero's moves meet? The game's own rules of every move are asked, with the ranks in the place of the
// foes, in a way the game itself never notices:
//   - what goes off at once (a slam, a kick, a fan of fire) runs over the list of bodies. While it does, that is a list of ours
//     with the ranks at its end, and what was written down for them is taken out again.
//   - what flies, runs or stands (a fireball, a wave, a wall of flame) is stepped once more by itself, in a field where only the
//     ranks are, and then has every number back. So a shot that meets a rank flies on: they are not counted by the siege, and
//     must not be a shield for those who are.
import { FIRST, type Extras } from './ranks.ts'
import { SEEN } from './rules.ts'
import { makeField, stepField, type Body, type Field, type Happening, type Hit, type Inside, type Thing } from './seam.ts'

/** Numbers a thing changes as it goes (`Thing`), and those it may not have at all. */
const NUMBERS = ['on', 'x', 'z', 'y', 'yaw', 'vx', 'vz', 'half', 'deep', 'high', 'r', 'pt', 't', 'hp', 'maxHp', 'len', 'n', 'power'] as const
const MAYBE = ['up', 'run', 'chill', 'tx', 'tz'] as const
const WIDTH = NUMBERS.length + MAYBE.length

export class Sweep {
  private readonly side: Field = makeField(7)
  private readonly near: Body[] = []
  private numbers = new Float64Array(WIDTH * 16)
  private readonly phases: Thing['phase'][] = []
  private readonly hits: number[][] = []
  /** whom a thing has met in this one step; nobody is met twice, for they are down */
  private readonly scratch: number[][] = []
  /** the game's bodies and the ranks after them; it keeps its length, for a list that grows anew each tick leaves its old self behind */
  private readonly all: Body[] = []
  private own: Body[] | null = null
  /** how many more may be seen to be struck now */
  private left: number = SEEN.most
  private hit0 = 0
  private fx0 = 0

  constructor() {
    this.side.open = { mark: -1, solid: () => false }
  }

  /** Time goes by. */
  tick(dt: number): void {
    this.left = Math.min(SEEN.most, this.left + SEEN.again * dt)
  }

  /** The ranks join the bodies for something that goes off at once ... */
  join(r: Inside, extras: Extras): void {
    const { all } = this
    const { bodies, world } = r
    const n = bodies.length
    for (let i = 0; i < n; i++) all[i] = bodies[i]
    for (let i = 0; i < extras.count; i++) all[n + i] = extras.bodies[i]
    if (all.length !== n + extras.count) all.length = n + extras.count
    this.hit0 = world.hits.length
    this.fx0 = world.fx.length
    this.own = bodies
    r.bodies = all
  }

  /** ... and leave again. */
  leave(r: Inside, extras: Extras): void {
    if (!this.own) return
    r.bodies = this.own
    this.own = null
    const field = r.world
    // (some moves write down at once whom they are done with)
    for (let k = 0; k < field.things.length; k++) {
      const { hit } = field.things[k]
      for (let i = hit.length - 1; i >= 0; i--) if (hit[i] >= FIRST) hit.splice(i, 1)
    }
    this.take(field, this.hit0, this.fx0, extras, null)
  }

  /** Is anything of theirs under way? */
  under(field: Field, by: number): boolean {
    const { things } = field
    for (let i = 0; i < things.length; i++) if (things[i].by === by && things[i].phase !== 'end') return true
    return false
  }

  /** What is under way, stepped once more for the ranks alone, before the game's own step. */
  pass(field: Field, me: Body, dt: number, extras: Extras): void {
    const { side, near } = this
    const { things } = field
    near[0] = me
    for (let i = 0; i < extras.count; i++) near[i + 1] = extras.bodies[i]
    near.length = extras.count + 1
    const n = things.length
    if (this.numbers.length < n * WIDTH) this.numbers = new Float64Array(n * WIDTH * 2)
    side.things.length = 0
    for (let i = 0; i < n; i++) {
      this.keep(things[i], i)
      side.things.push(things[i])
    }
    side.time = field.time
    side.open!.wide = field.open?.wide
    try {
      stepField(side, dt, near)
    } finally {
      for (let i = 0; i < n; i++) this.giveBack(things[i], i)
      side.things.length = 0
    }
    this.take(side, 0, 0, extras, field)
    side.hits.length = side.fx.length = 0
  }

  private keep(t: Thing, i: number): void {
    const { numbers } = this
    let o = i * WIDTH
    for (const k of NUMBERS) numbers[o++] = t[k]
    for (const k of MAYBE) numbers[o++] = t[k] ?? NaN
    this.phases[i] = t.phase
    this.hits[i] = t.hit
    const s = (this.scratch[i] ??= [])
    s.length = 0
    t.hit = s
  }

  private giveBack(t: Thing, i: number): void {
    const { numbers } = this
    let o = i * WIDTH
    for (const k of NUMBERS) t[k] = numbers[o++]
    for (const k of MAYBE) {
      const v = numbers[o++]
      if (v === v) t[k] = v
      else if (t[k] !== undefined) t[k] = undefined
    }
    t.phase = this.phases[i]
    t.hit = this.hits[i]
  }

  /**
   * What `field` has written down for the ranks since `h0` / `f0`: they go down, and it is struck out. Each blow has one 'hit'
   * among the happenings, in the same order; a few stay to be seen and heard, small and without a shake of the ground. `to`: the
   * field they are to be seen in, if that is another one.
   */
  private take(field: Field, h0: number, f0: number, extras: Extras, to: Field | null): void {
    const { hits, fx } = field
    if (hits.length === h0) return
    let f = f0
    let keptF = f0
    let keptH = h0
    const pass = (e: Happening): void => { fx[keptF++] = e }
    for (let i = h0; i < hits.length; i++) {
      const h: Hit = hits[i]
      while (f < fx.length && fx[f].type !== 'hit') pass(fx[f++])
      const e: Happening | undefined = fx[f++]
      if (h.to < FIRST) {
        hits[keptH++] = h
        if (e) pass(e)
        continue
      }
      // (air drawn in before a clap pulls at them, and is no blow)
      if (!(h.damage > 0) || !extras.fell(h.to, h.dirX, h.dirZ, h.knock, h.launch) || !e || this.left < 1) continue
      this.left--
      e.shake = 0
      e.size *= SEEN.size
      if (to) to.fx.push(e)
      else pass(e)
    }
    while (f < fx.length) pass(fx[f++])
    fx.length = keptF
    hits.length = keptH
  }
}
