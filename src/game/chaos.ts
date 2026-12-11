// Pure Chaos Siege rules (Tim, 11 Dec: "a mode called Chaos Siege ... a map where it's just like a battlefield and
// it's all out warfare where hundreds of troops on each side meet each other in the middle and they just battle it
// out and leave the dead bodies on the ground ... call it Chaos at Mars Hill"). Two sides of two elements each: a
// few element-bending captains lead a mass of plain soldiers who fight hand to hand. Both armies march at each
// other from their camps; reinforcements keep coming until a side's troops run out (the rout). The fallen stay
// where they fell, with dark blood pooling under them. No DOM, no Three: game.ts and battlefield-visuals.ts use it.

export const CHAOS = {
  /** soldiers alive at once per bastion (two bastions a side: 200 a side) and the troops behind them */
  cap: 100,
  pool: 320,
  /** the opening army per bastion, drawn up in a battle line before its camp */
  start: 70,
  /** a reinforcement per bastion this often (s) while under the cap */
  every: 0.9,
  /** element-bending captains per bastion (full captains with the whole move kit); everyone else is a plain soldier */
  benders: 3,
  /** on a touch phone: fewer bending captains (each is a full animated captain) and fewer soldiers alive at once */
  phoneBenders: 2,
  phoneCap: 70,
  /** the battle line: soldiers in a rank, metres between them and between ranks, how far before the camp it starts */
  line: { perRank: 18, gap: 2.3, rankGap: 2.6, out: 14, inward: 12 },
  /** the fallen: bodies kept on the field (oldest go first), and blood pools */
  bodies: { desktop: 480, phone: 200 },
  blood: { desktop: 420, phone: 170, size: [1.9, 3.4] as const, grow: 7, darken: 0.95 },
  /** plain soldiers of every element are alike (one army against another; the bending captains carry the
   *  elements): a 10% edge in health or reach snowballs in a melee of hundreds */
  soldier: { hp: 80, damage: 12, period: 1.05, speed: 5.2, knock: 2 },
  /** the bending captains are alike too (Earth's 150 health against Air's 100 decided the battle); their kits differ */
  captain: { hp: 120, damage: 22, period: 0.57, speed: 7.5 },
  /** how wide the front is (m) a soldier with nobody in sight advances along, each keeping its own lane */
  front: 110,
  /** match length (s); the side with more troops left wins when time runs out */
  time: 15 * 60,
} as const

/**
 * The opening battle line: where soldier `i` of a bastion stands, from its camp's spawn facing `yaw` (0 = +z).
 * `side` is +1 when the bastion's camp lies on the +right of its partner's (right = (cos yaw, -sin yaw)), else -1:
 * each block closes in toward its partner so the two make one long line.
 */
export function lineSpot(i: number, sx: number, sz: number, yaw: number, side: -1 | 1): { x: number; z: number } {
  const L = CHAOS.line
  const rank = Math.floor(i / L.perRank)
  const file = (i % L.perRank) - (L.perRank - 1) / 2
  // the two bastions of a side stand shoulder to shoulder: each shifts its block in toward the other
  const across = file * L.gap - side * L.inward
  const fwd = L.out - rank * L.rankGap
  const fx = Math.sin(yaw)
  const fz = Math.cos(yaw)
  const rx = Math.cos(yaw)
  const rz = -Math.sin(yaw)
  return { x: sx + fx * fwd + rx * across, z: sz + fz * fwd + rz * across }
}

/** Bending captains per bastion on this device. */
export function bendersFor(phone: boolean): number {
  return phone ? CHAOS.phoneBenders : CHAOS.benders
}

/** Soldiers alive at once per bastion on this device. */
export function chaosCap(phone: boolean): number {
  return phone ? CHAOS.phoneCap : CHAOS.cap
}

/** Is the next soldier of a bastion one of its bending captains? (`bending` of them alive now, `most` allowed) */
export function nextIsBender(bending: number, most: number = CHAOS.benders): boolean {
  return bending < most
}

/** How many bodies / blood pools the field keeps on this device. */
export function fallenCap(phone: boolean): { bodies: number; blood: number } {
  return { bodies: phone ? CHAOS.bodies.phone : CHAOS.bodies.desktop, blood: phone ? CHAOS.blood.phone : CHAOS.blood.desktop }
}

/** A blood pool's size share as it spreads (0 at the fall, 1 after `grow` s, eased). */
export function bloodSpread(age: number): number {
  if (age <= 0) return 0
  const t = Math.min(1, age / CHAOS.blood.grow)
  return 1 - (1 - t) * (1 - t) * (1 - t)
}

/** A pool's full size (m) from a 0..1 roll. */
export function bloodSize(roll: number): number {
  const [a, b] = CHAOS.blood.size
  return a + (b - a) * roll
}

/** Troops a side has left: reinforcements plus soldiers standing. */
export function sideStrength(troops: number[], fielded: number[]): number {
  let n = 0
  for (let i = 0; i < troops.length; i++) n += Math.max(0, troops[i]) + Math.max(0, fielded[i])
  return n
}

/** The objective line: both sides' strength. */
export function chaosLine(mine: number, theirs: number): string {
  if (theirs <= 0) return 'They break and run. Mars Hill is yours.'
  if (mine <= 0) return 'Your army is broken.'
  return `Hold the hill. Rout them: ${mine} of yours to their ${theirs}.`
}

/** A ring buffer slot for the n-th item kept, `cap` at most (the oldest is overwritten). */
export function ringSlot(n: number, cap: number): number {
  return cap > 0 ? n % cap : 0
}

/** A soldier's lane across the front, 0..1, spread evenly by id (golden-ratio steps). */
export function chaosLane(id: number): number {
  return (id * 0.6180339887) % 1
}

/** Multipliers that turn an element's soldier into Chaos Siege's common plain soldier (the class still applies on top). */
export function evenSoldier(el: { soldierHp: number; soldierDamage: number; soldierPeriod: number; soldierSpeed: number }): { hp: number; damage: number; period: number; speed: number } {
  const c = CHAOS.soldier
  return { hp: c.hp / el.soldierHp, damage: c.damage / el.soldierDamage, period: c.period / el.soldierPeriod, speed: c.speed / el.soldierSpeed }
}

/** Multipliers that turn an element's captain into Chaos Siege's common bending captain. */
export function evenCaptain(el: { playerHp: number; playerDamage: number; attackPeriod: number; playerSpeed: number }): { hp: number; damage: number; period: number; speed: number } {
  const c = CHAOS.captain
  return { hp: c.hp / el.playerHp, damage: c.damage / el.playerDamage, period: c.period / el.attackPeriod, speed: c.speed / el.playerSpeed }
}
