// ===== CLAUDE game.ts CHANGES (apply by hand) =====
// 1. IMPORT
import {
  BRAIN,
  assess,
  closeIn,
  gatherDecision,
  hash01,
  retreatDecision,
  retreatPoint,
  slotBase,
  slotOffset,
  type Attacker,
} from './brain.ts'

// 2. NEW TYPE next to Focus
interface BotMind {
  focus: Focus | null
  target: Fighter | null
  lastThink: number
  nextThink: number
  retreatUntil: number
  retreatCoolUntil: number
  retreatX: number
  retreatZ: number
  pushUntil: number
  waitT: number
  slot: { x: number; z: number } | null
  slotBase: number
  closing: boolean
  dest: { x: number; z: number }
}

// 3. CLASS MEMBERS
  // ---- NEW: class fields ----
  private minds = new WeakMap<Fighter, BotMind>()
  private attackers: ReadonlyMap<number, readonly Attacker[]> = new Map()
  private attackersAt = -1

  // ---- NEW helper ----
  private mindOf(f: Fighter): BotMind {
    let mind = this.minds.get(f)
    if (!mind) {
      mind = {
        focus: null,
        target: null,
        lastThink: -1,
        nextThink: 0,
        retreatUntil: 0,
        retreatCoolUntil: 0,
        retreatX: 0,
        retreatZ: 0,
        pushUntil: 0,
        waitT: 0,
        slot: null,
        slotBase: 0,
        closing: false,
        dest: { x: 0, z: 0 },
      }
      this.minds.set(f, mind)
    }
    return mind
  }

  // ---- NEW helper: target id -> attackers, rebuilt ~10x/s ----
  private refreshAttackers(now: number): void {
    if (now >= this.attackersAt - 0.1 && now < this.attackersAt) return
    this.attackersAt = now + 0.1
    const map = new Map<number, Attacker[]>()
    for (const o of this.fighters) {
      if (!o.alive || o.role === 'player') continue
      const mind = this.minds.get(o)
      const tgt = mind?.target
      if (!mind || !tgt || !tgt.alive) continue
      const entry = { id: o.id, base: mind.slotBase }
      const list = map.get(tgt.id)
      if (list) list.push(entry)
      else map.set(tgt.id, [entry])
    }
    this.attackers = map
  }

  // ---- REPLACES pickFocus(f: Fighter): Focus ----
  private pickFocus(f: Fighter): Focus {
    if (f.command && f.commandT > 0) {
      const held = this.minds.get(f)
      if (held) held.target = null
      return f.command
    }
    const mind = this.mindOf(f)
    const now = this.matchTime
    if (
      mind.focus &&
      now >= mind.lastThink &&
      now < mind.nextThink &&
      (!mind.target || mind.target.alive)
    ) {
      return mind.focus
    }
    const dt = clamp(now - mind.lastThink, 0, 0.5)
    mind.lastThink = now
    mind.nextThink = now + BRAIN.thinkEvery * (0.8 + 0.4 * hash01(f.id, Math.floor(now * 10)))
    mind.focus = this.think(f, mind, now, dt)
    return mind.focus
  }

  // ---- NEW helper: the decision itself ----
  private think(f: Fighter, mind: BotMind, now: number, dt: number): Focus {
    const home = LAYOUTS[f.faction]
    const woundedCore = this.coreState[f.faction].hp < STAT.coreHp * 0.55
    mind.slot = null
    this.refreshAttackers(now)
    const seen = assess(f, this.fighters, {
      currentId: mind.target && mind.target.alive ? mind.target.id : -1,
      attackers: this.attackers,
      seed: Math.floor(now),
    })

    // 1. Retreat
    if (now >= mind.retreatUntil) {
      const defending =
        f.role === 'defend' || (woundedCore && Math.hypot(f.x - home.x, f.z - home.z) < 24)
      const verdict = retreatDecision({
        hpFrac: f.hp / f.maxHp,
        defending,
        nearestEnemy: seen.nearestDist,
        cooling: now < mind.retreatCoolUntil,
        seed: f.id * 7 + Math.floor(now),
      })
      if (verdict.retreat) {
        const towers = this.structures.filter(
          (s) => s.alive && s.faction === f.faction && s.kind === 'tower',
        )
        const spot = retreatPoint(f, home.spawn, towers)
        mind.retreatUntil = now + verdict.duration
        mind.retreatCoolUntil = mind.retreatUntil + BRAIN.retreatCooldown
        mind.retreatX = spot.x
        mind.retreatZ = spot.z
      }
    }
    if (now < mind.retreatUntil) {
      mind.target = null
      return { kind: 'point', x: mind.retreatX, z: mind.retreatZ }
    }

    // 2. Scored target with a slot on a ring around it
    if (seen.target) {
      const t = seen.target
      if (mind.target !== t) {
        mind.slotBase = slotBase(f, t)
        mind.closing = false
      }
      mind.target = t
      mind.slot = slotOffset(f.id, mind.slotBase, this.attackers.get(t.id) ?? [])
      return { kind: 'unit', id: t.id }
    }
    mind.target = null

    // 3. Same fallbacks as before
    if (f.stuckT > 0.55) {
      const wall = this.nearestStruct(f, 3.2)
      if (wall) return { kind: 'struct', id: wall.id }
    }
    const intruder = this.nearestFighterNear(f.faction, home.x, home.z, 16)
    if (intruder && (f.role === 'defend' || woundedCore)) return { kind: 'unit', id: intruder.id }
    if (f.role === 'defend') return { kind: 'point', x: f.homeX, z: f.homeZ }
    if (f.role === 'skirmish' && Math.hypot(f.x, f.z) > 16) return { kind: 'point', x: 0, z: 0 }
    const rival = rivalTarget(f.faction, this.livingMap())
    if (!rival) return { kind: 'point', x: f.homeX, z: f.homeZ }

    // 4. Gather 2-3 allies at the staging point before pushing a rival bastion
    const gather = gatherDecision(
      f,
      this.fighters,
      LAYOUTS[rival],
      home,
      { committed: now < mind.pushUntil, waited: mind.waitT, seed: f.id },
    )
    if (gather.push) {
      if (gather.commit) mind.pushUntil = now + BRAIN.pushHold
      mind.waitT = 0
      return { kind: 'core', faction: rival }
    }
    mind.waitT += dt
    f.stuckT = 0
    return { kind: 'point', x: gather.x, z: gather.z }
  }

  // ---- NEW helper: walk to slot, then straight in ----
  private approachPoint(
    f: Fighter,
    focus: Focus,
    point: { x: number; z: number },
  ): { x: number; z: number } {
    if (focus.kind !== 'unit') return point
    const mind = this.minds.get(f)
    if (!mind || !mind.slot || !mind.target || mind.target.id !== focus.id) return point
    const sx = point.x + mind.slot.x
    const sz = point.z + mind.slot.z
    mind.closing = closeIn(
      mind.closing,
      Math.hypot(sx - f.x, sz - f.z),
      Math.hypot(point.x - f.x, point.z - f.z),
    )
    if (mind.closing) return point
    mind.dest.x = sx
    mind.dest.z = sz
    return mind.dest
  }

  // ---- REPLACES aiWantsSwing(f: Fighter): boolean ----
  private aiWantsSwing(f: Fighter): boolean {
    const mind = this.minds.get(f)
    if (mind && this.matchTime < mind.retreatUntil) return false
    const focus = this.pickFocus(f)
    if (focus.kind === 'point') return false
    const point = this.focusPoint(focus)
    if (!point) return false
    const extra = focus.kind === 'core' ? 1.7 : focus.kind === 'struct' ? 1.15 : 0.5
    return Math.hypot(point.x - f.x, point.z - f.z) <= f.reach + extra
  }

// 4. updateFighters(dt): EDIT ONLY THE AI (else) BRANCH OF THE REAL METHOD, 3 changes:
//   a) where it computes the destination from point:
//        let dest = point ? this.approachPoint(f, focus, point) : { x: f.homeX, z: f.homeZ }
//      (was: let dest = point ?? { x: f.homeX, z: f.homeZ } or similar)
//   b) the stop check must measure to the REAL target, not dest:
//        if (point && Math.hypot(point.x - f.x, point.z - f.z) < f.reach + extra) speed = 0
//   c) facing uses the real focus:
//        const aim = point ?? dest
//        const face = Math.atan2(aim.x - f.x, aim.z - f.z)
//   Everything else in updateFighters stays the same (lane offset on core/point focus when dist > 6, stuck sidestep, etc).

// CLAUDE NOTES
// - Names assumed from excerpts, verify against real game.ts: coreState[faction].hp, STAT.coreHp,
//   livingMap(), structures[].kind === 'tower', LAYOUTS[faction].spawn, nearestStruct, nearestFighterNear,
//   rivalTarget, matchTime. think() must sit in the class alongside pickFocus.
// - nearestFighter may become unused; delete it if noUnusedLocals complains.
// - aiWantsSwing returns false on a point focus (no swinging at air while waiting/retreating).
// - matchTime may reset between matches; a surviving fighter could hold a stale retreat/push timer briefly.
// - All tuning lives in the BRAIN object in brain.ts.
