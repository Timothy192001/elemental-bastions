// Siege Champion Bosses: the attackers' champion walks at the head of the last wave. The raid only knows raiders, so the
// champion has a stand-in among them: cannons, throws, drops, fists and the garrison find it there, and whatever they take
// off its health is handed on to the real one. The stand-in itself never walks, strikes or is drawn.
import { RAIDERS } from '../../../bases/integration/city-defense/index.ts'
import { RAID, type Raider } from '../../../bases/integration/city-defense/raid.ts'
import { SIEGE_BOSSES, createSiegeBoss, isBossWave, type BossTarget, type SiegeBoss } from '../../../bases/city-expansion/faction-siege-bosses/index.ts'
import type { DefenseArena } from '../arena-defense.ts'
import { HERO_ID } from '../arena-defense.ts'
import type { Adapter, Stage } from '../types.ts'

export const CHAMPION = {
  /** Its number among the raiders: far from any the raid gives out. */
  id: 900001,
  level: 1,
  /** Share of its damage that reaches the gate, and the hero: the module's scale is a siege with stronger walls. */
  gate: 0.35,
  hero: 0.7,
  /** where it comes from, and how near the gate it goes (z) */
  from: RAID.from - 2,
  stop: RAID.gate + 2.4,
} as const
/** Health the stand-in shows while the champion stands: nothing takes this much at once. */
const PLENTY = 1e6

/** A raider whose place and health are the champion's own. */
export function standIn(boss: SiegeBoss): Raider {
  const { fight } = boss
  const rest = {
    id: CHAMPION.id, kind: 'ram' as const, role: 'guard' as const, post: null, breacher: true,
    r: SIEGE_BOSSES[fight.faction].radius, most: PLENTY, slow: 0, drag: 0, burn: 0, wait: 9, since: 9, dead: 0, stride: 0, lane: 0, arrived: false,
  }
  return Object.defineProperties(rest, {
    x: { get: () => fight.x, set: () => undefined, enumerable: true },
    y: { get: () => fight.y, set: () => undefined, enumerable: true },
    z: { get: () => fight.z, set: () => undefined, enumerable: true },
    yaw: { get: () => fight.yaw, set: () => undefined, enumerable: true },
    vx: { get: () => 0, set: () => undefined, enumerable: true },
    vz: { get: () => 0, set: () => undefined, enumerable: true },
    vy: { get: () => 0, set: () => undefined, enumerable: true },
    // (the raid's rules leave a stunned raider standing: it never acts by them)
    stun: { get: () => 9, set: () => undefined, enumerable: true },
    hp: {
      get: () => (fight.alive ? PLENTY : 0),
      set: (hp: number) => void boss.hurt(PLENTY - hp),
      enumerable: true,
    },
  }) as unknown as Raider
}

export class ChampionAdapter implements Adapter {
  readonly id = 'siege-champion'
  boss: SiegeBoss | null = null
  private readonly stage: Stage
  private readonly arena: DefenseArena
  private proxy: Raider | null = null
  private done = false

  constructor(stage: Stage, arena: DefenseArena) {
    this.stage = stage
    this.arena = arena
  }

  /** Built in the quiet before its wave, out of sight, so that its entrance costs nothing. */
  private make(): void {
    const { stage, arena } = this
    this.boss = createSiegeBoss({
      scene: stage.root, hud: arena.hud, faction: RAIDERS[arena.faction], level: CHAMPION.level, seed: arena.seed,
      x: 0, z: CHAMPION.from, yaw: Math.PI, goal: { x: 0, z: CHAMPION.stop }, ground: () => 0,
      detail: stage.tier === 'high' ? 'medium' : 'low',
      collide: (p) => {
        p.x = Math.max(-36, Math.min(36, p.x))
        p.z = Math.max(CHAMPION.stop - 0.6, Math.min(RAID.from + 6, p.z))
      },
      onDefeat: () => stage.say(`${SIEGE_BOSSES[RAIDERS[arena.faction]].name} has fallen!`),
    })
    // (between the city's top row and the raid's own notes)
    this.boss.hud?.root.style.setProperty('--ebsb-top', 'max(64px, calc(env(safe-area-inset-top) + 58px))')
    // (its last line counts out a payout, and this raid pays none)
    const paid = this.boss.hud?.root.querySelector<HTMLElement>('.ebsb-end')
    if (paid) paid.style.display = 'none'
    this.show(false)
  }

  private show(on: boolean): void {
    if (!this.boss) return
    this.boss.model.root.visible = on
    if (this.boss.hud) this.boss.hud.root.style.display = on ? '' : 'none'
  }

  update(dt: number): void {
    const { raid } = this.arena.defense
    if (!this.done && !this.boss && raid.phase === 'rest' && isBossWave(raid.wave + 1, RAID.waves)) this.make()
    if (!this.done && !this.proxy && raid.phase === 'wave' && isBossWave(raid.wave, RAID.waves)) {
      if (!this.boss) this.make()
      this.show(true)
      this.proxy = standIn(this.boss!)
      this.arena.unseen.add(this.proxy)
      raid.raiders.push(this.proxy)
      this.stage.say(`${SIEGE_BOSSES[this.boss!.fight.faction].name} leads them!`)
    }
    const { boss } = this
    if (!boss || !this.proxy) return
    // (the gate is down: it has done what it came for)
    if (raid.phase === 'lost' && boss.fight.alive) return
    for (const e of boss.update(dt, this.targets())) {
      if (e.type === 'hit') this.deal(e.target, e.damage, e.fromX, e.fromZ)
      else if (e.type === 'impact' && e.first) {
        this.stage.links.impact?.('slam', { x: e.zone.x, y: 0.4, z: e.zone.z, faction: boss.fight.faction })
        this.arena.sound('quake', 1.2, e.zone)
      } else if (e.type === 'footfall') this.arena.sound('thump', 0.7, e)
    }
    if (boss.gone) this.leave()
  }

  private targets(): BossTarget[] {
    const { arena } = this
    const { space, garrison } = arena.defense.walls
    const list: BossTarget[] = [{ id: 'gate', kind: 'wall', x: 0, z: arena.gateFace, r: 4 }]
    const out = (s: { y: number; z: number }): boolean => s.z > arena.gateFace && !space.isUp(s.y)
    const { me } = arena
    if (me && out(me)) list.push({ id: HERO_ID, kind: 'hero', x: me.x, z: me.z, r: me.r, airborne: me.y > 0.5 })
    for (const s of garrison.living) if (out(s)) list.push({ id: s.id, kind: 'guard', x: s.x, z: s.z, r: 0.45 })
    return list
  }

  private deal(t: BossTarget, damage: number, fromX: number, fromZ: number): void {
    if (t.kind === 'wall') this.arena.strikeGate(damage * CHAMPION.gate, this.proxy!)
    else if (t.kind === 'hero') this.arena.strikeHero({ damage: damage * CHAMPION.hero, fromX, fromZ, unblockable: true })
    else this.arena.defense.walls.garrison.hurt(Number(t.id), damage)
  }

  private leave(): void {
    if (this.proxy) {
      this.arena.unseen.delete(this.proxy)
      const { raiders } = this.arena.defense.raid
      const i = raiders.indexOf(this.proxy)
      if (i >= 0) raiders.splice(i, 1)
    }
    this.boss?.dispose()
    this.boss = this.proxy = null
    this.done = true
  }

  dispose(): void {
    this.leave()
  }
}
