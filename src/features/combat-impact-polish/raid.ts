// The raid on the walkable city ("Defend"), read from its public state before and after its step: it tells nobody what
// happens in it. Whose health went down, which fire pot came to its end, which shell burst, whether a ram has just struck.
import type * as THREE from 'three'
import type { FactionId } from '../../bases/core/index.ts'
import { CityStand, RAID, RAIDERS, type FirePot } from '../../bases/integration/city-defense/index.ts'
import { chargeNow } from '../../game/hold-charge.ts'
import { CHEST, SKIN, type EarHost } from './match.ts'
import { Held, RAID_BLOW, newHit, sizeOf } from './rules.ts'
import { around } from './wrap.ts'

export interface RaidHost extends EarHost {
  /** a raid has begun: whatever is drawn goes into `scene` */
  raidBegins(stand: CityStand, scene: THREE.Object3D): void
  /** the seconds the raid may have of a frame of `dt` */
  take(dt: number): number
  /** the raid's camera has just been placed; `free`: nobody has pinned it */
  placed(camera: THREE.PerspectiveCamera, dt: number, free: boolean): void
}

/** More raiders than this are never on the road at once (45 in the last wave, and the fallen). */
const SLOTS = 256
/** Raiders struck in one frame that are told, the nearest hard one first. */
const TOLD = 3
const POTS = 4

export class RaidEar {
  private readonly host: RaidHost
  private readonly off: () => void
  private readonly at = newHit()
  private readonly held = new Held()
  private stand: CityStand | null = null
  private readonly ids = new Int32Array(SLOTS)
  private readonly hp = new Float32Array(SLOTS)
  private readonly since = new Float32Array(SLOTS)
  private readonly struck = new Int16Array(TOLD)
  private readonly due: (FirePot | null)[] = new Array<FirePot | null>(POTS).fill(null)
  private health = 0
  private shell: unknown = null

  constructor(host: RaidHost) {
    this.host = host
    const ear = this
    this.off = around(CityStand.prototype, 'step', (own, on) => function (this: CityStand, dt: number, hands: Parameters<CityStand['step']>[1], hero: Parameters<CityStand['step']>[2], camera: THREE.PerspectiveCamera, pinned: boolean) {
      if (!on()) return own.call(this, dt, hands, hero, camera, pinned)
      let given = dt
      try {
        given = ear.before(this, dt)
      } catch (e) {
        host.fail(e)
      }
      own.call(this, given, hands, hero, camera, pinned)
      try {
        ear.after(this)
        host.placed(camera, dt, !pinned)
      } catch (e) {
        host.fail(e)
      }
    })
  }

  private before(stand: CityStand, dt: number): number {
    if (stand !== this.stand) this.begin(stand)
    this.held.step(dt, chargeNow.wall)
    const given = this.host.take(dt)
    const { pots } = stand.defense.raid
    let n = 0
    for (let i = 0; i < pots.length && n < POTS; i++) if (pots[i].t + Math.min(0.1, given) >= RAID.torch.flight - 1e-6) this.due[n++] = pots[i]
    while (n < POTS) this.due[n++] = null
    return given
  }

  private begin(stand: CityStand): void {
    const scene = stand.defense.group.parent
    // (first: whoever draws puts the last raid away, and `clear` is a part of that)
    if (scene) this.host.raidBegins(stand, scene)
    this.stand = stand
    this.ids.fill(-1)
    this.health = stand.defense.health
    this.shell = null
  }

  private after(stand: CityStand): void {
    const { host, ids, hp, since, struck, at } = this
    const { defense } = stand
    const hero = stand.walker.state
    const foes = RAIDERS[host.mine]
    // (it mends all the time: only a drop is a blow)
    const lost = this.health - defense.health
    this.health = defense.health
    const list = defense.raid.raiders
    let near = -1
    let nearest = Infinity
    let hits = 0
    let best = -1
    let least = Infinity
    let ram = -1
    for (let k = 0; k < list.length; k++) {
      const r = list[k]
      const i = r.id % SLOTS
      const dx = r.x - hero.x
      const dz = r.z - hero.z
      const far = dx * dx + dz * dz
      if (r.hp > 0 && r.kind !== 'ram' && far < nearest) {
        near = k
        nearest = far
      }
      const known = ids[i] === r.id
      if (known && r.kind === 'ram' && r.hp > 0 && r.since < since[i]) ram = k
      const took = known ? hp[i] - r.hp : 0
      ids[i] = r.id
      hp[i] = r.hp
      since[i] = r.since
      if (took < RAID_BLOW.own) continue
      // (a hard one goes before any that is not)
      const rank = took >= RAID_BLOW.heavy ? far : far + 1e6
      if (rank < least) {
        least = rank
        best = hits < TOLD ? hits : TOLD - 1
        struck[best] = took >= RAID_BLOW.heavy ? -1 - k : k
      } else if (hits < TOLD) struck[hits] = took >= RAID_BLOW.heavy ? -1 - k : k
      hits++
    }
    hits = Math.min(hits, TOLD)
    if (best >= 0) this.blow(stand, struck[best])
    for (let i = 0; i < hits; i++) if (i !== best) this.blow(stand, struck[i])

    if (lost > RAID_BLOW.hurt) {
      const r = near >= 0 ? list[near] : null
      this.fill(hero.x, hero.y + CHEST, hero.z, r ? hero.x - r.x : 0, r ? hero.z - r.z : 1, SKIN, hero.y, 0)
      host.tell('taken', foes, at)
    }
    if (ram >= 0) this.lands(stand, 'ram', foes, list[ram].x, 1.6, RAID.gate, 1)
    for (let i = 0; i < POTS; i++) {
      const p = this.due[i]
      if (p && defense.raid.pots.indexOf(p) < 0) this.lands(stand, 'pot', foes, p.toX, p.toY, p.toZ, 1)
    }
    const { impacts } = defense.walls.shots
    // (the list stays as it is while the walls stand still)
    if (impacts.length && impacts[0] !== this.shell) {
      for (let i = 0; i < impacts.length; i++) {
        const s = impacts[i]
        if (s.spec.source === 'cannon' && s.spec.radius >= RAID_BLOW.shell) this.lands(stand, 'shot', s.spec.faction, s.x, s.y, s.z, 1)
      }
    }
    this.shell = impacts.length ? impacts[0] : null
  }

  /** `k`: which raider; below 0 a hard blow on -1 - k. */
  private blow(stand: CityStand, k: number): void {
    const { host, at } = this
    const heavy = k < 0
    const r = stand.defense.raid.raiders[heavy ? -1 - k : k]
    const hero = stand.walker.state
    const dx = r.x - hero.x
    const dz = r.z - hero.z
    const far = Math.sqrt(dx * dx + dz * dz)
    const charge = heavy ? this.held.now(chargeNow.wall) : 0
    this.fill(r.x, r.y + (r.kind === 'ram' ? 1 : CHEST), r.z, dx, dz, r.kind === 'ram' ? 1 : SKIN, 0, far <= RAID_BLOW.near ? 0 : far)
    host.tell(charge > 0 ? 'charged' : heavy ? 'heavy' : 'blow', host.mine, at, sizeOf(false, charge))
  }

  /** On the skin of something at (x, z), going along (dx, dz). */
  private fill(x: number, y: number, z: number, dx: number, dz: number, skin: number, floor: number, far: number): void {
    const { at } = this
    const d = Math.sqrt(dx * dx + dz * dz)
    at.nx = d > 0.01 ? dx / d : 0
    at.ny = 0
    at.nz = d > 0.01 ? dz / d : 1
    at.x = x - at.nx * skin
    at.y = y
    at.z = z - at.nz * skin
    at.floor = floor
    at.far = far
  }

  private lands(stand: CityStand, m: 'pot' | 'shot' | 'ram', f: FactionId, x: number, y: number, z: number, size: number): void {
    const { at, host } = this
    const hero = stand.walker.state
    at.x = x
    at.y = y
    at.z = z
    at.nx = at.nz = 0
    at.ny = 1
    // (what comes down on a parapet or a roof spreads there)
    at.floor = Math.max(0, y - 0.1)
    at.far = Math.sqrt((x - hero.x) * (x - hero.x) + (z - hero.z) * (z - hero.z))
    host.tell(m, f, at, size)
  }

  clear(): void {
    this.stand = null
    this.due.fill(null)
    this.held.clear()
  }

  dispose(): void {
    this.off()
    this.clear()
  }
}
