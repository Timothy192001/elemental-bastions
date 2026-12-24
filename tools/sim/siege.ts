// One raid on a city, without a picture: the game's own raiders, ramparts, garrison, cannons, gate and repair crews
// (`src/bases/integration/city-defense/defense.ts` joins the same parts and draws them), then a Siege Champion.
// The raid in the game ends after wave 5; the champion's wave is a rehearsal, for no mode sends one at a city yet.
import { SiegeBossFight, type BossTarget } from '../../src/bases/city-expansion/faction-siege-bosses/index.ts'
import { CityDamage } from '../../src/bases/city-expansion/wall-damage-repair/index.ts'
import {
  Garrison, RAMPART, SiegeShots, WallCannons, planOrder, planRamparts, type RampartPlan, type SoldierOrder, type WallBlow, type WallFoe,
} from '../../src/bases/city-expansion/wall-defense/index.ts'
import {
  BRACES, PORTCULLIS, Portcullis, RampartDrop, TimberBraces, gateFrame, type DropBody, type DropHit, type GateFrame,
} from '../../src/bases/city-expansion/wall-gate-reinforcements/index.ts'
import type { FactionId } from '../../src/bases/core/index.ts'
import { RAID, RAIDERS, Raid, yardTimber, type FirePot } from '../../src/bases/integration/city-defense/index.ts'
import { starterBaseLayout } from '../../src/bases/layout/index.ts'
import { WIND } from '../../src/game/wind.ts'
import { FastSpace } from './fast-space.ts'

/** What the defenders use. `idle`: the garrison is left alone on the wall. */
export type Plan = 'full' | 'no-cannons' | 'no-gate' | 'idle'

export interface SiegeResult {
  faction: FactionId
  plan: Plan
  /** All five waves beaten; waves beaten. */
  held: boolean
  waves: number
  /** Gate health left when the raid ended, 0-1. */
  gate: number
  /** Damage the cannons did, shells fired, and seconds a wave was on. */
  cannonDamage: number
  shells: number
  fightTime: number
  /** Damage the gate was spared by the iron and the timber, and what it took. */
  warded: number
  gateTook: number
  /** Null: the raid was lost, so no champion came. */
  boss: null | { won: boolean; seconds: number; gate: number }
}

const GATE_ID = 'war-gate'
/** As in defense.ts: a wall part never falls below this share, for the ramparts over it cannot show a gap. */
const STANDS = 0.12
/** A slow phone's frame: two steps of the rules, each as long as the game ever lets one be (`WallDefense.update`). */
const STEP = 1 / 15
/** The champion is a boss of the base's own level. A champion still up after so many seconds counts as not beaten. */
const BOSS_LEVEL = 1
const BOSS_LIMIT = 240
const BOSS_ID = 1_000_000
const LIMIT = 900

/** The ramparts' gate as `gateFrame` reads it (as `rampart-gate.ts` hands it out). */
function frameOf(plan: RampartPlan): GateFrame {
  const { minX, maxX, minZ, maxZ } = plan.gate
  const mid = (minZ + maxZ) / 2
  const { clear, thickness } = RAMPART.gate
  const box = (id: string, kind: 'arch' | 'door', top: number, z0: number, z1: number) =>
    ({ id, kind, min: { x: minX, y: 0, z: z0 }, max: { x: maxX, y: top, z: z1 }, solid: true })
  // (1.05: the parapet over the deck, which `gateFrame` takes off again)
  return gateFrame([box('arch', 'arch', plan.height + 1.05, minZ, maxZ), box('doors', 'door', clear, mid - thickness / 2, mid + thickness / 2)])
}

export function runSiege(faction: FactionId, plan: Plan, seed: number): SiegeResult {
  const guns = plan === 'full' || plan === 'no-gate'
  const gateworks = plan === 'full' || plan === 'no-cannons'
  const layout = starterBaseLayout(faction, 1)
  const ramparts = planRamparts({ ...layout, solids: [] })
  const space = new FastSpace(ramparts)
  const frame = frameOf(ramparts)
  const res: SiegeResult = { faction, plan, held: false, waves: 0, gate: 1, cannonDamage: 0, shells: 0, fightTime: 0, warded: 0, gateTook: 0, boss: null }

  const buildings = yardTimber(layout)
  const city = new CityDamage({ faction, layout: { ...layout, solids: [] }, buildings, wallHp: RAID.wallHp, wind: { x: WIND.dirX, z: WIND.dirZ }, crews: { pace: 1.6 } })
  const gatePart = city.walls.parts.find((p) => p.id === GATE_ID)!
  const iron = new Portcullis()
  const timber = new TimberBraces()
  const strikeGate = (damage: number): void => {
    if (gatePart.hp <= 0) return
    // (`GateReinforcements.ward`)
    const ward = (iron.blocks ? PORTCULLIS.ward : 1) * (1 - BRACES.ward * timber.standing)
    const { dealt } = city.hitWall(GATE_ID, damage * ward)
    res.gateTook += dealt
    res.warded += damage * (1 - ward)
    timber.struck(dealt / gatePart.maxHp)
  }

  let boss: SiegeBossFight | null = null
  const hurtBoss = (damage: number): number => boss?.hurt(damage) ?? 0
  const struck = (b: WallBlow): void => {
    if (b.foe === BOSS_ID) {
      const took = hurtBoss(b.damage)
      if (b.source === 'cannon') res.cannonDamage += took
      return
    }
    const was = raid.raiders.find((r) => r.id === b.foe)
    if (was && was.hp > 0 && b.source === 'cannon') res.cannonDamage += Math.min(was.hp, b.damage)
    raid.hurt(b.foe, { damage: b.damage, knock: b.knock, launch: b.launch, burn: b.burn, slow: b.slow, drag: 0.55, stagger: Math.max(b.stagger ?? 0, b.freeze ?? 0), dirX: b.dirX, dirZ: b.dirZ })
  }
  let foes: readonly WallFoe[] = []
  const shots = new SiegeShots({ foes: () => foes, hit: struck }, space.ground, (x, y, z) => space.solidAt(x, y, z))
  const cannons = new WallCannons(faction, ramparts.bastions, shots, space.ground)
  const garrison = new Garrison({ faction, space, shots, cannons, hit: struck, count: 20 })
  const outside = () => garrison.living.filter((s) => s.z > ramparts.gate.maxZ && !space.isUp(s.y))

  const targets: ReturnType<ConstructorParameters<typeof Raid>[0]['targets']> = [
    ...city.walls.parts.filter((p) => p.id.startsWith('front-')).map((p) => ({ id: p.id, x: (p.box.minX + p.box.maxX) / 2, y: 4.5, z: p.box.maxZ })),
    ...buildings.map((b) => ({ id: b.id, x: b.x, y: b.height * 0.7, z: b.z })),
  ]
  const raid: Raid = new Raid({
    onGate: strikeGate,
    onPot: (p: FirePot) => {
      const wall = city.walls.parts.find((q) => q.id === p.at)
      if (!wall) return void city.fire.igniteAt(p.toX, p.toZ, 1.5, 0.8)
      const room = wall.hp - wall.maxHp * STANDS
      if (room > 0) city.hitWall(wall.id, Math.min(RAID.torch.wall, room), 'flame')
    },
    targets: () => targets,
    field: outside,
    onMan: (id, damage) => garrison.hurt(id, damage),
    onPhase: (phase, wave) => {
      if (phase === 'wave') city.beginWave(wave)
      else city.endWave()
      if (phase === 'rest') timber.repair()
    },
  }, seed)
  const drop = new RampartDrop<number>(faction, frame, {
    onDamage: (h: DropHit<number>) => {
      if (h.body === BOSS_ID) return void hurtBoss(h.damage)
      const r = raid.raiders.find((o) => o.id === h.body)
      if (!r) return
      const d = Math.hypot(r.x - h.fromX, r.z - h.fromZ) || 1
      raid.hurt(r.id, { damage: h.damage, knock: h.knock * 0.5, launch: h.launch, slow: h.slow?.time, drag: h.slow?.share, dirX: (r.x - h.fromX) / d, dirZ: (r.z - h.fromZ) / d })
    },
  })
  const give = (order: SoldierOrder): void => {
    const p = planOrder(order, garrison.living, ramparts, cannons.list, foes, 'defend')
    cannons.breachersFirst = p.breachersFirst
    garrison.carryOut(p)
  }
  give('hold-ramparts')
  if (guns) give('man-cannons')

  const step = (fighting: boolean): void => {
    if (gateworks) {
      if (timber.standing === 0 && timber.clear && !fighting) timber.order(true)
      if (iron.state === 'raised') iron.lower()
      if (foes.filter((f) => f.z < 48 || f.id === BOSS_ID && f.z < 52).length >= (boss ? 1 : 4)) drop.trigger()
    }
    // (nobody to shoot at: one step will do)
    const n = foes.length ? 2 : 1
    for (let i = 0; i < n; i++) {
      garrison.step(STEP / n, foes)
      cannons.step(STEP / n, foes)
      res.shells += cannons.fired.length
      shots.step(STEP / n)
    }
    iron.update(STEP)
    timber.update(STEP)
    const bodies: DropBody<number>[] = foes.map((f) => ({ id: f.id, x: f.x, z: f.z, radius: f.r ?? 0.45, hp: 1, lift: f.y }))
    drop.update(STEP, bodies, () => true)
    city.update(STEP)
    if (fighting) res.fightTime += STEP
  }

  for (let t = 0; t < LIMIT && !raid.over; t += STEP) {
    raid.update(STEP)
    foes = raid.living
    step(raid.phase === 'wave')
    if (gatePart.hp <= 0) raid.lose()
  }
  res.held = raid.phase === 'held'
  res.waves = res.held ? RAID.waves : raid.wave - 1
  res.gate = Math.max(0, gatePart.hp / gatePart.maxHp)
  if (!res.held) return res

  // ---- the champion, after the same rest as between two waves ----
  city.endWave()
  timber.repair()
  foes = []
  for (let t = 0; t < RAID.rest; t += STEP) step(false)
  city.beginWave(RAID.waves + 1)
  boss = new SiegeBossFight({
    faction: RAIDERS[faction], level: BOSS_LEVEL, x: 0, z: RAID.from, yaw: Math.PI, seed, goal: { x: 0, z: ramparts.gate.maxZ + 1 },
    collide: (p, r) => { p.z = Math.max(p.z, ramparts.gate.maxZ + r) },
  })
  const gate: BossTarget = { id: GATE_ID, kind: 'wall', x: 0, z: ramparts.gate.maxZ, r: 0.5 }
  const me: WallFoe & { x: number; z: number } = { id: BOSS_ID, x: boss.x, z: boss.z, y: 0, vx: 0, vz: 0, breacher: true, r: boss.radius }
  let time = 0
  while (time < BOSS_LIMIT && boss.alive && gatePart.hp > 0) {
    const men = outside().map((s): BossTarget => ({ id: s.id, kind: 'guard', x: s.x, z: s.z, r: 0.32 }))
    for (const e of boss.step(STEP, [gate, ...men])) {
      if (e.type !== 'hit') continue
      if (e.target.kind === 'wall') strikeGate(e.damage)
      else garrison.hurt(Number(e.target.id), e.damage)
    }
    Object.assign(me, { vx: (boss.x - me.x) / STEP, vz: (boss.z - me.z) / STEP, x: boss.x, z: boss.z, y: boss.y })
    foes = boss.alive ? [me] : []
    step(true)
    time += STEP
  }
  res.boss = { won: !boss.alive && gatePart.hp > 0, seconds: time, gate: Math.max(0, gatePart.hp / gatePart.maxHp) }
  return res
}
