// One raid's volley: watches its cannons, throws them back, and draws the flash, the smoke and the shock front of every
// shot that is fired under a defensive order. Loaded with the first visit to the city (register.ts).
import * as THREE from 'three'
import { makeRng } from '../../bases/core/index.ts'
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import type { Impact, WallCannon, muzzleOf } from '../../bases/city-expansion/wall-defense/index.ts'
import { Puffs, type Puff } from '../../bases/city-expansion/wall-defense/puffs.ts'
import { getSettings } from '../../game/settings.ts'
import { WIND } from '../../game/wind.ts'
import { Bursts } from './bursts.ts'
import { Recoil, type Guns } from './recoil.ts'
import { HIGH, SMOKE, STYLES, type Style, type Tier } from './rules.ts'
import { Watch } from './watch.ts'

export type Raided = Pick<CityDefense, 'walls' | 'group'>

export class CannonVolley {
  readonly raid: Raided
  readonly group = new THREE.Group()
  readonly bursts: Bursts
  readonly smoke: Puffs
  shots = 0
  fronts = 0
  private readonly watch: Watch
  private readonly recoil: Recoil | null = null
  private readonly style: Style
  private readonly share: number
  private readonly rng = makeRng(9041)
  private readonly puff: Puff
  private clock = -1

  constructor(raid: Raided, tier: Tier) {
    this.raid = raid
    const { walls } = raid
    const style = (this.style = STYLES[walls.faction])
    this.share = SMOKE[tier].share
    this.bursts = new Bursts(walls.faction)
    this.smoke = new Puffs(SMOKE[tier].most)
    this.smoke.mesh.name = 'cannon-volley-smoke'
    this.puff = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, size: 1, grow: 2, life: 1, color: new THREE.Color(style.smoke), glow: 0, alpha: 0.4, lift: style.lift, delay: 0 }
    this.group.name = 'elemental-cannon-volley'
    this.group.add(this.smoke.mesh, this.bursts.mesh)
    this.watch = new Watch(walls, { fired: (c, m) => this.fired(c, m), landed: (i) => this.landed(i) })
    // (private to the ramparts: should they draw their cannons in another way one day, only the kick is missing)
    const { guns } = walls as unknown as { guns?: Guns }
    if (typeof guns?.update === 'function') this.recoil = new Recoil(guns, walls.cannons.list, this.watch.ours, style.nod, () => this.watch.look())
    else console.warn('elemental-cannon-volley: the ramparts draw their cannons in another way now; no kick.')
    raid.group.add(this.group)
  }

  private any(w: number): number {
    return (this.rng() - 0.5) * w
  }

  private card(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, grow: number, life: number, alpha: number, delay: number): void {
    const p = this.puff
    p.x = x
    p.y = y
    p.z = z
    p.vx = vx
    p.vy = vy
    p.vz = vz
    p.size = size
    p.grow = grow
    p.life = life
    p.alpha = alpha
    p.delay = delay
    this.smoke.add(p)
  }

  private fired(c: WallCannon, { from, v }: ReturnType<typeof muzzleOf>): void {
    this.shots++
    const l = Math.hypot(v.x, v.y, v.z) || 1
    const [dx, dy, dz] = [v.x / l, v.y / l, v.z / l]
    // the player looks along their own barrel and has to see past it
    const mine = c.gunner === 'player'
    const calm = getSettings().reduceMotion
    const k = mine ? 0.55 : 1
    const power = (mine ? 0.7 : 1) * (calm ? 0.4 : 1)
    this.bursts.add('star', from.x + dx * 0.15, from.y + dy * 0.15, from.z + dz * 0.15, 0, 0, 0, 1.9 * k, 0, 0.1, power)
    this.bursts.add('tongue', from.x, from.y, from.z, dx, dy, dz, 3.2 * k, 0.6 * k, 0.14, power)

    // a ring of smoke that rolls off the mouth: two ways across the barrel, one level and one up
    const flat = Math.hypot(dx, dz) || 1
    const [sx, sz] = [dz / flat, -dx / flat]
    const [ux, uy, uz] = [-dy * (dx / flat), flat, -dy * (dz / flat)]
    const ring = Math.max(4, Math.round(10 * this.share * k))
    for (let i = 0; i < ring; i++) {
      const a = (i / ring) * Math.PI * 2 + this.any(0.4)
      const [s, u] = [Math.cos(a), Math.sin(a)]
      const [ox, oy, oz] = [sx * s + ux * u, uy * u, sz * s + uz * u]
      const out = 2.4 * k + this.any(0.6)
      const on = 4.5 + this.any(1)
      this.card(from.x + ox * 0.3, from.y + oy * 0.3, from.z + oz * 0.3, dx * on + ox * out, dy * on + oy * out, dz * on + oz * out, 0.65 * k, 3, 1.2 + this.rng() * 0.7, 0.6, 0.02)
    }
    // the plume that stays, and goes with the wind
    const plume = mine ? 1 : Math.max(2, Math.round(6 * this.share))
    for (let i = 0; i < plume; i++) {
      const on = 2 + (i / plume) * 5
      this.card(from.x + dx * 0.5, from.y + dy * 0.5, from.z + dz * 0.5, dx * on + WIND.dirX * 2.2 + this.any(1.2), 0.7 + this.any(0.6), dz * on + WIND.dirZ * 2.2 + this.any(1.2), 1.15 * k, 3.4, 2.8 + this.rng() * 1.4, mine ? 0.35 : 0.6, 0.06 + i * 0.03)
    }
    // the barrel goes on smoking
    const wisps = Math.max(2, Math.round(5 * this.share))
    for (let i = 0; i < wisps; i++) this.card(from.x, from.y + 0.1, from.z, WIND.dirX * 0.7 + this.any(0.3), 0.9, WIND.dirZ * 0.7 + this.any(0.3), 0.26, 3.4, 1.4, 0.45 * k, 0.3 + i * 0.22)
  }

  private landed({ x, y, z, spec }: Impact): void {
    const { style } = this
    const floor = this.raid.walls.space.floorAt(x, z, y)
    if (y - floor > HIGH) return
    this.fronts++
    const r = spec.radius * style.reach
    this.bursts.add('front', x, floor + 0.08, z, 0, 0, 0, r, 0, style.time, 0.9)
    this.bursts.add('wall', x, floor + 0.02, z, 0, 0, 0, r, style.tall, style.time * 0.8, 0.75)
  }

  /** Once a frame, after the raid's own. `dt`: real seconds. */
  update(dt: number): void {
    // the raid's own time: it stands still while another screen is open
    const now = this.raid.walls.cannons.list[0]?.since ?? 0
    const ran = now !== this.clock
    this.clock = now
    if (this.recoil) {
      this.recoil.nods = !getSettings().reduceMotion
      this.recoil.lay()
    }
    this.watch.look()
    if (!ran) return
    this.bursts.update(dt)
    this.smoke.update(dt)
  }

  dispose(): void {
    this.recoil?.dispose()
    this.bursts.dispose()
    this.smoke.dispose()
    this.group.removeFromParent()
  }
}
