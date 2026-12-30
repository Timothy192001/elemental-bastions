// One attack siege's line around the player's hero. Pure (no page, no Three): it reads the match after each of its steps and
// leans on where soldiers want to go through the match's own steering (`adjust`, called for every soldier on their feet
// each sub-step). Nobody is moved by it except out of the hero's body; health, blows and orders are the siege's own.
//
// - Allies whose own place is near the hero fill ten places beside and behind them, facing the front or whoever comes at the
//   hero's flank, keeping level as the hero advances (never pulled back toward the camp), closing up when the hero holds.
// - Allies in the way of a hero on the move step aside; nobody stands inside the hero.
// - An enemy elemental fighter beaten by the hero: the allies near cheer, then the line surges past the hero.
// - A hero out ahead of their line: foes near go for them, so do enemy elemental fighters and the champion, and allies from
//   further off come running.
// Everything is made at the start; a step makes nothing new.
import { FACE } from '../../bases/integration/stage3/ground.ts'
import type { Figure, Followers, SiegeMatch } from '../../bases/integration/stage3/index.ts'
import { isFit, type Soldier } from '../../bases/siege/squads/index.ts'
import { HeroPace, LINE, SAY, slotOf, spotOf, stillAlone, turnToward, wrap, type Slot } from './rules.ts'

type Band = SiegeMatch['bands'] extends Map<string, infer B> ? B : never

/** What is read of a sibling's enemy elemental fighter (`siege-bf-enemy-elemental-fighters`), if it is there. */
export interface FighterLike {
  readonly id: number
  readonly elite: boolean
  kind: string
  x: number
  z: number
  lift: number
  up: boolean
  present: boolean
  state: string
  goalX: number
  goalZ: number
  lookIn: number
}
export interface CadreLike {
  readonly match: SiegeMatch
  readonly fighters: readonly FighterLike[]
}

/** The ids a hero's blow carries: the defending champion's, and the sibling's fighters'. */
export const CHAMPION_ID = 320_001
export const FIGHTER_ID = 340_000
const FIGHTERS = 16

/** What a soldier is to the line. */
const NONE = 0
const SLOT = 1
const FOE = 2
const ASIDE = 3
/** what a soldier's squad is, this step */
const ALLY = 1
const BUSY = 2
const FOLLOW = 3
const ENEMY = 4
const WALL = 5

/** How a soldier is drawn: as the crowd has it, cheering, or braced in the guard. */
export type Look = 0 | 1 | 2

export interface LineOptions {
  /** the sibling's fighters of this siege, if any */
  cadre?: () => CadreLike | null
}

export class Line implements Followers {
  readonly figures: readonly Figure[] = []
  readonly m: SiegeMatch
  /** set by the stage: the announcer, and Reduce Motion */
  say: ((text: string) => void) | null = null
  calm: () => boolean = () => false

  readonly pace = new HeroPace()
  /** where the line faces (rad, as a soldier's yaw) */
  facing = 0
  braced = false
  alone = false
  /** s left of the surge after a beaten fighter; s since it */
  press = 0
  sinceBeat = 99
  t = 0
  readonly tally = { beats: 0, cheered: 0, alone: 0, braced: 0, most: 0, foesOn: 0, aside: 0, roomed: 0 }

  private readonly o: LineOptions
  private scanIn = 0
  private sayAlone = -99
  private sayBeat = -99
  // the hero's surroundings this step
  private company = 0
  private front = -1e9
  private foeD = 1e9
  private foeX = 0
  private foeZ = 0
  private foesNear = 0
  private cx = 0
  private cz = 0
  // per soldier, by id
  private cap = 0
  private role = new Uint8Array(0)
  private slot = new Int8Array(0)
  private kind = new Uint8Array(0)
  private w = new Float32Array(0)
  private gx = new Float32Array(0)
  private gz = new Float32Array(0)
  private ax = new Float32Array(0)
  private az = new Float32Array(0)
  private run = new Float32Array(0)
  private cheerT = new Float32Array(0)
  // the places, and who has them
  private readonly holder = new Int32Array(LINE.slots)
  private readonly sx = new Float32Array(LINE.slots)
  private readonly sz = new Float32Array(LINE.slots)
  private readonly hunters = new Int32Array(LINE.foes.most)
  private readonly s: Slot = { right: 0, back: 0 }
  private readonly p = { x: 0, z: 0 }
  // enemy elemental fighters: were they up, and when did the hero last strike them (0..3 champions, 4.. the sibling's)
  private readonly upWas = new Uint8Array(4 + FIGHTERS)
  private readonly struckAt = new Float64Array(4 + FIGHTERS).fill(-99)
  /** where a champion is sent when it goes for the hero */
  readonly chase = { x: 0, z: 0 }

  constructor(m: SiegeMatch, o: LineOptions = {}) {
    this.m = m
    this.o = o
    this.grow(512)
  }

  // ---- what the others call ----

  /** In the match's steering, for every soldier on their feet, each sub-step: lean their target toward the line's. */
  adjust(mv: { mode: 'seek' | 'arrive'; x: number; z: number; tx: number; tz: number; speed: number }, id: number): void {
    if (id >= this.cap) return
    const w = this.w[id]
    if (w <= 0.002) return
    // (where their squad wants them, before the line leans on it)
    const seek = mv.mode === 'seek'
    this.ax[id] = seek ? mv.x : mv.tx
    this.az[id] = seek ? mv.z : mv.tz
    mv.tx += (this.gx[id] - mv.tx) * w
    mv.tz += (this.gz[id] - mv.tz) * w
    if (w > 0.4) mv.mode = 'arrive'
    const run = this.run[id]
    // (one slowed by a trap or chill stays slowed)
    if (run > mv.speed && mv.speed > 1.5) mv.speed += (run - mv.speed) * w
    else if (run === 0 && this.cheerT[id] > 0) mv.speed *= 1 - w * 0.9
  }

  /** The hero's blow met `id` (one of `heroTargets`'). */
  struck(id: number): void {
    const k = this.fighterIndex(id)
    if (k >= 0) this.struckAt[k] = this.t
  }

  /** How soldier `f` is drawn this picture. */
  look(f: Figure): Look {
    const s = f.soldier
    if (!s || !f.alive || f.side !== 'attacker') return 0
    const id = s.id
    if (id >= this.cap) return 0
    if (this.cheerT[id] > 0 && this.w[id] > 0.5) return 1
    return this.braced && this.role[id] === SLOT && this.w[id] > 0.5 ? 2 : 0
  }

  /** Soldiers standing with the hero now. */
  escorts(): number {
    let n = 0
    for (let i = 0; i < LINE.slots; i++) if (this.holder[i]) n++
    return n
  }

  /** Foes sent at the hero now. */
  foesOnHero(): number {
    let n = 0
    for (let i = 0; i < LINE.foes.most; i++) if (this.hunters[i]) n++
    return n
  }

  info(): Record<string, unknown> {
    return {
      id: 'siege-bf-player-in-line', escorts: this.escorts(), foes: this.foesOnHero(), alone: this.alone, braced: this.braced,
      press: +this.press.toFixed(2), foesNear: this.foesNear, facing: +this.facing.toFixed(2), tally: { ...this.tally },
    }
  }

  // ---- a step ----

  step(dt: number): void {
    if (!(dt > 0)) return
    this.t += dt
    const m = this.m
    const h = m.hero
    if (m.phase !== 'stage1_outer_siege' || m.result || !h || !h.up || h.z > FACE) {
      this.letGo(dt)
      if (!h || !h.up) this.pace.reset()
      return
    }
    this.pace.step(h.x, h.z, dt)
    this.sortOut()
    this.survey(h.x, h.z)
    this.watch(h.x, h.z)
    this.face(h.x, h.z, dt)
    const wasAlone = this.alone
    this.alone = stillAlone(wasAlone, this.company, h.z - this.front, this.foeD < LINE.alone.foes)
    if (this.alone && !wasAlone) {
      this.tally.alone++
      if (this.t - this.sayAlone > LINE.say.alone) {
        this.sayAlone = this.t
        this.say?.(SAY.alone)
      }
      this.scanIn = 0
    }
    const braced = this.pace.still > LINE.hold.after && this.foeD < LINE.hold.foes && this.press <= 0
    if (braced && !this.braced) this.tally.braced++
    this.braced = braced
    this.press = Math.max(0, this.press - dt)
    this.sinceBeat += dt
    this.places(h.x, h.z)
    if ((this.scanIn -= dt) <= 0) {
      this.scanIn = LINE.scan
      this.choose(h.x, h.z)
    }
    this.goals(h.x, h.z, dt)
    this.room(h.x, h.z)
    this.hunt(h.x, h.z)
    const n = this.escorts()
    if (n > this.tally.most) this.tally.most = n
    const f = this.foesOnHero()
    if (f > this.tally.foesOn) this.tally.foesOn = f
  }

  // ---- reading the field ----

  /** What each soldier's squad is this step. */
  private sortOut(): void {
    const list = this.m.army.soldiers
    for (let i = 0; i < list.length; i++) {
      const id = list[i].id
      if (id >= this.cap) this.grow(id + 1)
      this.kind[id] = 0
    }
    this.m.bands.forEach(this.band)
  }

  private readonly band = (b: Band): void => {
    const ally = b.q.side === 'attack'
    let k: number
    if (!ally) k = b.onWall ? WALL : ENEMY
    else if (b.march.up || b.channel !== null || b.q.broken || b.onWall) k = BUSY
    else k = this.m.commander.orders.get(b.id)?.task === 'follow' ? FOLLOW : ALLY
    const list = b.q.members
    for (let i = 0; i < list.length; i++) {
      const id = list[i].id
      if (id < this.cap) this.kind[id] = k
    }
  }

  /** Who is near the hero: company, the front of their own line, the nearest foe. */
  private survey(hx: number, hz: number): void {
    const A = LINE.alone
    const list = this.m.army.soldiers
    let company = 0
    let front = -1e9
    let best = 1e18
    let near = 0
    const c2 = A.company * A.company
    const h2 = LINE.hold.foes * LINE.hold.foes
    for (let i = 0; i < list.length; i++) {
      const s = list[i]
      if (!isFit(s)) continue
      const k = this.kind[s.id]
      const dx = s.x - hx
      const dz = s.z - hz
      const d = dx * dx + dz * dz
      if (k === ALLY || k === BUSY || k === FOLLOW) {
        if (d < c2) company++
        if (dx < A.lateral && dx > -A.lateral && dz > -A.depth && dz < A.depth && s.z > front) front = s.z
      } else if (k === ENEMY) {
        if ((s.z > FACE) !== (hz > FACE)) continue
        if (d < h2) near++
        if (d < best) {
          best = d
          this.foeX = s.x
          this.foeZ = s.z
        }
      }
    }
    // (the champion counts as a foe as well)
    const cs = this.m.champions
    for (let i = 0; i < cs.length; i++) {
      const c = cs[i]
      if (c.side !== 'defender' || !c.up) continue
      const dx = c.x - hx
      const dz = c.z - hz
      const d = dx * dx + dz * dz
      if (d < h2) near++
      if (d < best) {
        best = d
        this.foeX = c.x
        this.foeZ = c.z
      }
    }
    this.company = company
    this.front = front
    this.foeD = Math.sqrt(best)
    this.foesNear = near
  }

  /** The way the line faces: a foe at the hero's flank, else the front leaned toward the nearest foe. */
  private face(hx: number, hz: number, dt: number): void {
    let want = 0
    if (this.foeD < LINE.threat) want = Math.atan2(this.foeX - hx, this.foeZ - hz)
    else if (this.foeD < LINE.facing) {
      const d = this.foeD
      want = Math.atan2((this.foeX - hx) / d, (this.foeZ - hz) / d + 0.6)
    }
    this.facing = turnToward(this.facing, want, LINE.turn * dt)
  }

  /** Where the ten places are now. */
  private places(hx: number, hz: number): void {
    const P = this.pace
    const fx = Math.sin(this.facing)
    const fz = Math.cos(this.facing)
    let lx = P.vx * LINE.lead
    let lz = P.vz * LINE.lead
    const l = Math.sqrt(lx * lx + lz * lz)
    if (l > LINE.leadMost) {
      lx *= LINE.leadMost / l
      lz *= LINE.leadMost / l
    }
    this.cx = hx + lx
    this.cz = hz + lz
    // (the surge comes in once the cheer is over)
    const press = this.press > 0 ? Math.min(1, this.sinceBeat > LINE.cheer.take ? (this.sinceBeat - LINE.cheer.take) * 2 : 0) * Math.min(1, this.press) : 0
    for (let i = 0; i < LINE.slots; i++) {
      slotOf(i, this.braced, press, this.s)
      spotOf(this.cx, this.cz, fx, fz, this.s, this.p)
      this.sx[i] = this.p.x
      this.sz[i] = Math.min(this.p.z, FACE - 0.6)
    }
  }

  // ---- who goes where ----

  private anchorX(s: Soldier): number {
    return this.w[s.id] > 0.002 ? this.ax[s.id] : s.mode === 'seek' ? s.x : s.tx
  }
  private anchorZ(s: Soldier): number {
    return this.w[s.id] > 0.002 ? this.az[s.id] : s.mode === 'seek' ? s.z : s.tz
  }

  private reachOf(k: number): number {
    if (k === FOLLOW) return LINE.follow
    return this.alone || this.press > 0 ? LINE.help : LINE.reach
  }

  /** May `s` stand in the line now, at a place this far up the field (z)? */
  private fits(s: Soldier, hx: number, hz: number, z: number, keep: number): boolean {
    const k = this.kind[s.id]
    if ((k !== ALLY && k !== FOLLOW) || !s.alive || s.z > FACE) return false
    const ax = this.anchorX(s)
    const az = this.anchorZ(s)
    const r = this.reachOf(k) + keep
    const dx = ax - hx
    const dz = az - hz
    if (dx * dx + dz * dz > r * r) return false
    return z >= az - LINE.back - keep
  }

  private choose(hx: number, hz: number): void {
    const army = this.m.army
    const list = army.soldiers
    // those who have a place keep it while they may
    for (let i = 0; i < LINE.slots; i++) {
      const id = this.holder[i]
      if (!id) continue
      const s = army.soldier(id)
      if (s && this.fits(s, hx, hz, this.sz[i], 2)) continue
      this.holder[i] = 0
      if (id < this.cap && this.role[id] === SLOT) this.role[id] = NONE
    }
    // the empty places, nearest first
    for (let i = 0; i < LINE.slots; i++) {
      if (this.holder[i]) continue
      let best = 1e18
      let who: Soldier | null = null
      for (let j = 0; j < list.length; j++) {
        const s = list[j]
        if (this.role[s.id] === SLOT || !isFit(s) || !this.fits(s, hx, hz, this.sz[i], 0)) continue
        const dx = s.x - this.sx[i]
        const dz = s.z - this.sz[i]
        // (those told to follow come first)
        const d = (dx * dx + dz * dz) * (this.kind[s.id] === FOLLOW ? 0.5 : 1)
        if (d < best) {
          best = d
          who = s
        }
      }
      if (!who) continue
      this.take(who, SLOT)
      this.slot[who.id] = i
      this.holder[i] = who.id
    }
    this.chooseFoes(hx, hz)
  }

  private take(s: Soldier, role: number): void {
    const id = s.id
    if (this.w[id] <= 0.002) {
      this.ax[id] = s.mode === 'seek' ? s.x : s.tx
      this.az[id] = s.mode === 'seek' ? s.z : s.tz
    }
    this.role[id] = role
  }

  /** A hero out ahead: the nearest foes, `most` of them, go for them. */
  private chooseFoes(hx: number, hz: number): void {
    const F = LINE.foes
    const army = this.m.army
    for (let i = 0; i < F.most; i++) {
      const id = this.hunters[i]
      if (!id) continue
      const s = army.soldier(id)
      if (this.alone && s && s.alive && this.kind[id] === ENEMY && this.hunts(s, hx, hz, 3)) continue
      this.hunters[i] = 0
      if (id < this.cap && this.role[id] === FOE) this.role[id] = NONE
    }
    if (!this.alone) return
    const list = army.soldiers
    for (let i = 0; i < F.most; i++) {
      if (this.hunters[i]) continue
      let best = F.reach * F.reach
      let who: Soldier | null = null
      for (let j = 0; j < list.length; j++) {
        const s = list[j]
        if (this.kind[s.id] !== ENEMY || this.role[s.id] === FOE || !isFit(s) || !this.hunts(s, hx, hz, 0)) continue
        const dx = s.x - hx
        const dz = s.z - hz
        const d = dx * dx + dz * dz
        if (d < best) {
          best = d
          who = s
        }
      }
      if (!who) return
      this.take(who, FOE)
      this.hunters[i] = who.id
    }
  }

  private hunts(s: Soldier, hx: number, hz: number, keep: number): boolean {
    if ((s.z > FACE) !== (hz > FACE)) return false
    const dx = s.x - hx
    const dz = s.z - hz
    const r = LINE.foes.reach + keep
    if (dx * dx + dz * dz > r * r) return false
    const ax = this.anchorX(s) - hx
    const az = this.anchorZ(s) - hz
    const l = LINE.foes.leash + keep
    return ax * ax + az * az < l * l
  }

  /** Each soldier's goal and pull this step. */
  private goals(hx: number, hz: number, dt: number): void {
    const P = this.pace
    const list = this.m.army.soldiers
    const path = P.speed > LINE.path.speed
    const ux = path ? P.vx / P.speed : 0
    const uz = path ? P.vz / P.speed : 0
    for (let i = 0; i < list.length; i++) {
      const s = list[i]
      const id = s.id
      let r = this.role[id]
      let want = 0
      if (r === ASIDE) r = this.role[id] = NONE
      const cheering = this.cheerT[id] > 0
      if (cheering) this.cheerT[id] = Math.max(0, this.cheerT[id] - dt)
      if (cheering && isFit(s)) {
        // (they stop where they are and cheer)
        this.gx[id] = s.x
        this.gz[id] = s.z
        this.run[id] = 0
        want = 1
      } else if (r === SLOT) {
        const k = this.slot[id]
        const x = this.sx[k]
        const z = this.sz[k]
        this.gx[id] = x
        this.gz[id] = z
        const dx = x - s.x
        const dz = z - s.z
        const d = Math.sqrt(dx * dx + dz * dz)
        const run = P.speed * 1.15 + 0.6 + d * 1.4
        this.run[id] = run > LINE.run ? LINE.run : run
        want = this.engaged(s) ? LINE.fighting : 1
      } else if (r === FOE) {
        const dx = s.x - hx
        const dz = s.z - hz
        const d = Math.sqrt(dx * dx + dz * dz) || 1
        this.gx[id] = hx + (dx / d) * LINE.foes.ring
        this.gz[id] = hz + (dz / d) * LINE.foes.ring
        this.run[id] = LINE.foes.run
        want = 1
      } else if (path && isFit(s)) {
        const k = this.kind[id]
        if (k === ALLY || k === BUSY || k === FOLLOW) {
          const dx = s.x - hx
          const dz = s.z - hz
          const ahead = dx * ux + dz * uz
          const side = dx * uz - dz * ux
          if (ahead > 0 && ahead < LINE.path.ahead && side < LINE.path.wide && side > -LINE.path.wide && k !== BUSY) {
            // (to the side they are on already)
            const away = side >= 0 ? 1 : -1
            this.gx[id] = s.x + uz * away * LINE.path.aside
            this.gz[id] = s.z - ux * away * LINE.path.aside
            this.run[id] = 3.6
            this.role[id] = ASIDE
            this.tally.aside++
            want = 1
          }
        }
      }
      const w = this.w[id]
      const d = want - w
      this.w[id] = d > 0 ? Math.min(want, w + LINE.rise * dt) : Math.max(want, w - LINE.fall * dt)
      // (a soldier in the line who stands faces where the line faces, unless in a fight)
      if (r === SLOT && this.w[id] > 0.6 && s.pace < 0.7 && isFit(s) && this.foeD > 4 && !cheering) {
        s.yaw = turnToward(s.yaw, this.facing, Math.abs(wrap(this.facing - s.yaw)) * Math.min(1, 7 * dt))
      }
    }
  }

  /** Has a foe within reach of a blow. */
  private engaged(s: Soldier): boolean {
    const near = s.near
    const m2 = LINE.melee * LINE.melee
    for (let i = 0; i < near.length; i++) {
      const o = near[i] as Soldier
      const k = o.squad === s.squad ? 0 : this.kind[(o as Soldier).id]
      if (k !== ENEMY) continue
      const dx = o.x - s.x
      const dz = o.z - s.z
      if (dx * dx + dz * dz < m2) return true
    }
    return false
  }

  /** Nobody stands inside the hero. */
  private room(hx: number, hz: number): void {
    const list = this.m.army.soldiers
    const R = LINE.room
    for (let i = 0; i < list.length; i++) {
      const s = list[i]
      const dx = s.x - hx
      const dz = s.z - hz
      const dd = dx * dx + dz * dz
      if (dd >= R * R) continue
      const d = Math.sqrt(dd)
      const nx = d > 1e-4 ? dx / d : Math.sin(s.id)
      const nz = d > 1e-4 ? dz / d : Math.cos(s.id)
      s.x = hx + nx * R
      s.z = hz + nz * R
      this.m.collide(s, s.radius, this.kind[s.id] !== ENEMY && this.kind[s.id] !== WALL)
      this.tally.roomed++
    }
  }

  // ---- enemy elemental fighters ----

  private fighterIndex(id: number): number {
    if (id >= CHAMPION_ID - 1 && id < CHAMPION_ID + 3) return id - (CHAMPION_ID - 1)
    if (id >= FIGHTER_ID && id < FIGHTER_ID + FIGHTERS) return 4 + id - FIGHTER_ID
    return -1
  }

  private cadre(): CadreLike | null {
    const c = this.o.cadre?.() ?? null
    return c && c.match === this.m && Array.isArray(c.fighters) ? c : null
  }

  /** Has an enemy elemental fighter fallen to the hero? */
  private watch(hx: number, hz: number): void {
    const cs = this.m.champions
    for (let i = 0; i < cs.length && i < 4; i++) {
      const c = cs[i]
      if (c.side !== 'defender') continue
      const k = this.fighterIndex(CHAMPION_ID)
      const up = c.up ? 1 : 0
      if (this.upWas[k] && !up) this.fell(k, c.x, c.z, hx, hz)
      this.upWas[k] = up
    }
    const cadre = this.cadre()
    if (!cadre) return
    const fs = cadre.fighters
    for (let i = 0; i < fs.length; i++) {
      const f = fs[i]
      const k = this.fighterIndex(f.id)
      if (k < 0) continue
      const up = f.up && f.present !== false ? 1 : 0
      if (this.upWas[k] && !up && f.present !== false) this.fell(k, f.x, f.z, hx, hz)
      this.upWas[k] = up
    }
  }

  private fell(k: number, x: number, z: number, hx: number, hz: number): void {
    const C = LINE.cheer
    const dx = x - hx
    const dz = z - hz
    if (this.t - this.struckAt[k] > C.credit && dx * dx + dz * dz > C.close * C.close) return
    this.tally.beats++
    this.sinceBeat = 0
    const calm = this.calm()
    // (under Reduce Motion nobody throws their fists up: the line only surges)
    this.press = C.press + (calm ? 0 : C.take)
    if (calm) this.sinceBeat = C.take
    if (this.t - this.sayBeat > LINE.say.beat) {
      this.sayBeat = this.t
      this.say?.(SAY.beat)
    }
    this.scanIn = 0
    if (calm) return
    const list = this.m.army.soldiers
    const n2 = C.near * C.near
    for (let i = 0; i < list.length; i++) {
      const s = list[i]
      const kd = this.kind[s.id]
      if ((kd !== ALLY && kd !== FOLLOW) || !isFit(s) || this.engaged(s)) continue
      const ex = s.x - hx
      const ez = s.z - hz
      if (ex * ex + ez * ez > n2) continue
      this.cheerT[s.id] = C.take
      this.tally.cheered++
    }
  }

  /** A hero out ahead draws the enemy's elemental fighters. */
  private hunt(hx: number, hz: number): void {
    if (!this.alone) return
    const c = this.cadre()
    if (!c) return
    const F = LINE.fighters
    const fs = c.fighters
    for (let i = 0; i < fs.length; i++) {
      const f = fs[i]
      if (!f.up || f.present === false || f.lift > 0 || f.state !== 'hold' || (f.kind !== 'line' && !f.elite)) continue
      if ((f.z > FACE) !== (hz > FACE)) continue
      const dx = f.x - hx
      const dz = f.z - hz
      const d = Math.sqrt(dx * dx + dz * dz)
      if (d > F.reach || d < 1e-3) continue
      if (f.lookIn > F.look) f.lookIn = F.look
      if (d > F.keep) {
        f.goalX = hx + (dx / d) * F.keep
        f.goalZ = Math.min(hz + (dz / d) * F.keep, FACE - 1)
      }
    }
  }

  /** May the champion of the defence go for the hero now? Writes `chase`. */
  champion(c: { side: string; x: number; z: number; up: boolean }): boolean {
    const h = this.m.hero
    if (!this.alone || c.side !== 'defender' || !c.up || !h?.up || (c.z > FACE) !== (h.z > FACE)) return false
    const dx = c.x - h.x
    const dz = c.z - h.z
    const r = LINE.champion.reach
    if (dx * dx + dz * dz > r * r) return false
    this.chase.x = h.x
    this.chase.z = h.z
    return true
  }

  // ---- the end ----

  /** Outside the outer siege the line lets go. */
  private letGo(dt: number): void {
    this.alone = this.braced = false
    this.press = 0
    for (let i = 0; i < LINE.slots; i++) this.holder[i] = 0
    for (let i = 0; i < LINE.foes.most; i++) this.hunters[i] = 0
    const list = this.m.army.soldiers
    for (let i = 0; i < list.length; i++) {
      const id = list[i].id
      if (id >= this.cap) continue
      this.role[id] = NONE
      this.cheerT[id] = 0
      this.w[id] = Math.max(0, this.w[id] - LINE.fall * 2 * dt)
    }
  }

  private grow(n: number): void {
    if (n <= this.cap) return
    const cap = Math.max(n, this.cap * 2)
    const u8 = (a: Uint8Array) => { const b = new Uint8Array(cap); b.set(a); return b }
    const f32 = (a: Float32Array) => { const b = new Float32Array(cap); b.set(a); return b }
    this.role = u8(this.role)
    this.kind = u8(this.kind)
    const slot = new Int8Array(cap)
    slot.set(this.slot)
    this.slot = slot
    this.w = f32(this.w)
    this.gx = f32(this.gx)
    this.gz = f32(this.gz)
    this.ax = f32(this.ax)
    this.az = f32(this.az)
    this.run = f32(this.run)
    this.cheerT = f32(this.cheerT)
    this.cap = cap
  }
}
