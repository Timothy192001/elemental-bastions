// What an army order draws on the ground and what its standards do (pure: no page, no Three). The posts are the wall's own
// (`WallDefense.posts`), read anew each frame, for a charging line moves and a man may be sent elsewhere.
import type { RampartPlan, Soldier, SoldierOrder } from '../../bases/city-expansion/wall-defense/index.ts'

export type Call = 'charge' | 'hold'
export const callOf = (o: SoldierOrder | null): Call | null => (o === 'forward-sally' ? 'charge' : o === 'man-cannons' ? 'hold' : null)

export const DRILL = {
  /** s the marks take to come, from the gate outwards */
  rise: 0.3,
  spread: 0.5,
  /** s they go once the army is formed up, and the longest they wait for that */
  fade: 2.4,
  longest: 22,
  /** s before an army can be formed up (men who never left their posts): the call is heard out first */
  least: 3,
  /** share of the men that makes a formation */
  formed: 0.8,
  /** a man this near to his post (m) stands on it */
  near: 1.1,
  /** s the arrows (charge) or lines of fire (hold) run over the ground */
  sweep: 3.4,
  /** the road the cannons reach, m ahead of the gate, and half its width */
  fire: [12, 46, 12],
  /** m over the floor: the road outside is drawn up to 0.16 higher than it is walked on */
  liftOut: 0.2,
  lift: 0.07,
  /** s an order may be laid out anew by whoever steers the army, without being called again */
  settle: 1,
  men: 32,
} as const

/** What a mark is; the shader draws each by its number. */
export const MARK = { spear: 0, bow: 1, shield: 2, gun: 3, frame: 4, arrow: 5, line: 6 } as const

export interface Mark {
  kind: number
  x: number
  y: number
  z: number
  yaw: number
  /** m across and ahead */
  w: number
  d: number
  /** 0: awaited, 1: somebody stands there */
  fill: number
  light: number
}

export interface Standard {
  x: number
  y: number
  z: number
}

/** men, one frame for each of the squads on the ground, three sweeps and the field of fire */
export const MARKS = DRILL.men + 2 + 3 + 1
export const STANDARDS = 4

interface Bounds { n: number; minX: number; maxX: number; minZ: number; maxZ: number }
const wipe = (b: Bounds): void => {
  b.n = 0
  b.minX = b.minZ = Infinity
  b.maxX = b.maxZ = -Infinity
}
const smooth = (v: number): number => {
  const k = Math.max(0, Math.min(1, v))
  return k * k * (3 - 2 * k)
}

export type Man = Pick<Soldier, 'x' | 'y' | 'z' | 'hp' | 'post'>
type Ground = Pick<RampartPlan, 'gate' | 'height'>

/** One order from its call until its marks are gone. All of its lists are made once and written over. */
export class Drill {
  call: Call | null = null
  /** s since the call */
  t = 0
  /** men with a mark, and those who have reached it */
  men = 0
  there = 0
  formed = false
  readonly marks: Mark[] = Array.from({ length: MARKS }, () => ({ kind: 0, x: 0, y: 0, z: 0, yaw: 0, w: 1, d: 1, fill: 0, light: 0 }))
  count = 0
  readonly standards: Standard[] = Array.from({ length: STANDARDS }, () => ({ x: 0, y: 0, z: 0 }))
  /** how much of the marks is to be seen */
  light = 0
  private readonly been = new Uint8Array(DRILL.men)
  /** charge: spears and bows; hold: the shields at the gate */
  private readonly squads: readonly [Bounds, Bounds] = [{ n: 0, minX: 0, maxX: 0, minZ: 0, maxZ: 0 }, { n: 0, minX: 0, maxX: 0, minZ: 0, maxZ: 0 }]
  private left: number = DRILL.fade
  private going = false

  give(call: Call): void {
    this.call = call
    this.t = this.there = this.men = this.count = 0
    this.formed = this.going = false
    this.left = DRILL.fade
    this.been.fill(0)
  }

  /** The order stands no more, or the raid is over: what is there goes out. */
  end(): void {
    this.going = true
    this.left = Math.min(this.left, 0.5)
  }

  /** True once: the army has just formed up. `still`: the sweeps stand where they are. */
  step(dt: number, soldiers: readonly Man[], plan: Ground, still: boolean): boolean {
    if (!this.call) return false
    this.t += dt
    if (this.going && (this.left -= dt) <= 0) {
      this.call = null
      this.count = this.light = 0
      return false
    }
    this.light = this.going ? smooth(this.left / DRILL.fade) : 1
    this.count = this.men = this.there = 0
    const [a, b] = this.squads
    wipe(a)
    wipe(b)
    const n = Math.min(soldiers.length, DRILL.men)
    for (let i = 0; i < n; i++) this.man(i, soldiers[i], plan)
    this.frame(a)
    this.frame(b)
    this.sweeps(plan, still)
    this.plant(plan)
    const now = !this.formed && !this.going && this.t >= DRILL.least && this.men > 0 && this.there >= Math.ceil(this.men * DRILL.formed)
    if (now) this.formed = true
    if (now || this.t > DRILL.longest) this.going = true
    return now
  }

  private put(kind: number, x: number, y: number, z: number, yaw: number, w: number, d: number, fill: number, light: number): void {
    const m = this.marks[this.count++]
    m.kind = kind
    m.x = x
    m.y = y
    m.z = z
    m.yaw = yaw
    m.w = w
    m.d = d
    m.fill = fill
    m.light = light * this.light
  }

  private man(i: number, s: Man, plan: Ground): void {
    const p = s.post
    // (a wounded spear that is taken in behind the gate is no part of the line)
    if (s.hp <= 0 || !p || (this.call === 'charge' && p.z < plan.gate.maxZ)) return
    const floor = p.up ? plan.height : 0
    this.men++
    if ((s.x - p.x) ** 2 + (s.z - p.z) ** 2 < DRILL.near ** 2 && Math.abs(s.y - floor) < 1.5) this.been[i] = 1
    this.there += this.been[i]
    const kind = p.stance === 'gunner' ? MARK.gun : p.stance === 'shoot' ? MARK.bow : p.stance === 'charge' ? MARK.spear : MARK.shield
    const from = Math.min(1, Math.abs(p.z - plan.gate.maxZ) / 16 + Math.abs(p.x) / 40) * DRILL.spread
    const size = kind === MARK.gun ? 1.9 : 1.25
    this.put(kind, p.x, floor + (p.z > plan.gate.maxZ && !p.up ? DRILL.liftOut : DRILL.lift), p.z, p.yaw, size, size, this.been[i], smooth((this.t - from) / DRILL.rise))
    if (p.up) return
    const b = this.squads[p.stance === 'shoot' ? 1 : 0]
    b.n++
    b.minX = Math.min(b.minX, p.x)
    b.maxX = Math.max(b.maxX, p.x)
    b.minZ = Math.min(b.minZ, p.z)
    b.maxZ = Math.max(b.maxZ, p.z)
  }

  private frame(b: Bounds): void {
    if (b.n < 2) return
    const lift = this.call === 'charge' ? DRILL.liftOut : DRILL.lift
    this.put(MARK.frame, (b.minX + b.maxX) / 2, lift, (b.minZ + b.maxZ) / 2, 0, b.maxX - b.minX + 2.6, b.maxZ - b.minZ + 2.6, this.formed ? 1 : 0, smooth(this.t / DRILL.rise))
  }

  /** Charge: arrows out of the gate to the line. Hold: the field of fire, with lines that run out over it. */
  private sweeps(plan: Ground, still: boolean): void {
    const gate = plan.gate.maxZ
    const out = 1 - smooth((this.t - DRILL.sweep + 0.6) / 0.6)
    const charge = this.call === 'charge'
    const [near, far, half] = DRILL.fire
    if (!charge) this.put(MARK.frame, 0, DRILL.liftOut, gate + (near + far) / 2, 0, half * 2, far - near, 0, 0.75 * smooth(this.t / DRILL.rise))
    if (out <= 0) return
    const front = this.squads[0].n ? this.squads[0].maxZ - gate + 4 : 17
    for (let i = 0; i < 3; i++) {
      const u = still ? (i + 0.5) / 3 : (this.t * 0.75 + i / 3) % 1
      const light = out * (still ? 0.8 : Math.sin(u * Math.PI))
      if (charge) this.put(MARK.arrow, 0, DRILL.liftOut, gate + 1.5 + u * (front - 1.5), 0, 5, 2.6, 1, light)
      else this.put(MARK.line, 0, DRILL.liftOut, gate + near + u * (far - near), 0, half * 2 - 1, 1.1, 1, light)
    }
  }

  /** On both flanks of each squad on the ground; for a hold two of them on the wall, one to each side of the gate. */
  private plant(plan: Ground): void {
    const [a, b] = this.squads
    const { gate } = plan
    for (let i = 0; i < 2; i++) {
      const side = i ? 1 : -1
      const first = this.standards[i]
      const second = this.standards[i + 2]
      if (this.call === 'hold') {
        first.x = side * (gate.maxX + 2.2)
        first.y = plan.height
        first.z = gate.maxZ - 0.25
      } else this.flank(first, a, side, gate.maxZ + 8, DRILL.liftOut)
      if (this.call === 'hold') this.flank(second, a, side, gate.minZ - 4.8, 0)
      else this.flank(second, b, side, gate.maxZ + 3, DRILL.liftOut)
    }
  }

  private flank(s: Standard, b: Bounds, side: number, z0: number, y: number): void {
    s.x = b.n ? (side < 0 ? b.minX : b.maxX) + side * 1.5 : side * 6
    s.y = y
    s.z = b.n ? b.minZ : z0
  }
}

// ---- the standards ----

export interface Wave {
  /** 0 to 1: how much of it stands */
  size: number
  /** rad to the side, and forward */
  roll: number
  pitch: number
  /** m the end of the cloth beats */
  flap: number
}

/** s: when a charge's standards point at the enemy, and when a hold's are set down */
export const POINT = 1.5

/** Charge: three quick sweeps from side to side, then all point at the enemy. Hold: raised high, one slow sweep, set down. */
export function waveAt(call: Call, t: number, light: number, still: boolean, w: Wave): void {
  w.size = smooth(t / 0.35) * smooth(light * 2)
  w.roll = w.pitch = 0
  w.flap = 0.14
  if (still) return
  const going = smooth(1 - (t - POINT) / 0.3)
  if (call === 'charge') {
    const thrust = Math.max(0, t - POINT)
    w.roll = 0.6 * Math.sin((t / POINT) * Math.PI * 6) * going * smooth(t / 0.2)
    w.pitch = 0.62 * smooth(thrust / 0.18) * (1 - 0.75 * smooth((thrust - 0.7) / 0.5))
    w.flap = 0.14 + 0.24 * smooth(1 - (t - 2.4))
  } else {
    w.roll = 0.42 * Math.sin((t / POINT) * Math.PI * 2) * going
    w.flap = 0.12 + 0.14 * smooth(1 - (t - 1.6))
  }
}
