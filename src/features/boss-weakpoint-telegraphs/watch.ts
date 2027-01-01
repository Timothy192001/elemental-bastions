// Every siege champion there is, wherever it comes from: the raid's (`siege-champion-bosses`), the last wave's
// (`combat-siege`) and the War Gate sieges' (`siege-champions`) all have the body `SiegeBoss` and the rules `SiegeBossFight`.
// So this stands beside those two classes and needs to know none of the three. All of it is undone in `dispose`.
import * as THREE from 'three'
import { SiegeBoss, SiegeBossFight, SIEGE_BOSSES } from '../../bases/city-expansion/faction-siege-bosses/index.ts'
import { BONE } from '../../bases/city-expansion/faction-siege-bosses/bossRig.ts'
import type { FactionId } from '../../bases/core/index.ts'
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import { Stage3 } from '../../bases/integration/stage3/index.ts'
import { DefenseArena } from '../combat-siege/arena-defense.ts'
import { WeakLooks } from './looks.ts'
import { WeakPoint } from './rules.ts'

type Fn = (this: unknown, ...args: unknown[]) => unknown
const UP = new THREE.Vector3(0, 1, 0)

/** One champion's body and its weak point; the body may be worn by several fights, one after the other. */
interface Seen {
  boss: SiegeBoss
  fight: SiegeBossFight
  point: WeakPoint
  looks: WeakLooks
  ground: (x: number, z: number) => number
  laid: boolean
  calm: boolean
}

/** Puts `make(own)` in the place of a function of a class or of one object; what it returns puts it back, unless wrapped
 *  again since. */
function lay(on: object, name: string, make: (own: Fn) => Fn): () => void {
  const target = on as Record<string, unknown>
  const had = Object.hasOwn(on, name)
  const own = target[name]
  if (typeof own !== 'function') return () => undefined
  const mine = make(own as Fn)
  target[name] = mine
  return () => {
    if (target[name] !== mine) return
    if (had) target[name] = own
    else delete target[name]
  }
}

export class WeakPointWatch {
  readonly seen: Seen[] = []
  private readonly undo: (() => void)[]
  /** the raid whose throws are listened to */
  private leave: (() => void) | null = null
  private readonly still: () => boolean
  /** a blow of the player's is being dealt right now */
  private mine = 0
  private on = true
  /** made and compiled ahead, for the next champion */
  private spare: WeakLooks | null = null

  /** `still`: Reduce motion. */
  constructor(still: () => boolean = () => false) {
    this.still = still
    const watch = this
    const always = (): boolean => true
    this.undo = [
      // the player's own blows: in a siege, and by hand in the raid (`raid` below: thrown from its walls)
      lay(Stage3.prototype, 'strike', this.players(always)),
      lay(DefenseArena.prototype, 'hurt', this.players(always)),
      lay(SiegeBossFight.prototype, 'hurt', (own) => function (damage) {
        const f = this as SiegeBossFight
        const point = watch.on && watch.mine > 0 ? watch.of(f)?.point : undefined
        return point ? point.strike(f, own as (this: SiegeBossFight, damage: number) => number, damage as number) : own.call(f, damage)
      }),
      lay(SiegeBoss.prototype, 'update', (own) => function (dt, targets) {
        const events = own.call(this, dt, targets)
        watch.guarded(this as SiegeBoss, dt as number)
        return events
      }),
      lay(SiegeBoss.prototype, 'dispose', (own) => function () {
        watch.drop(this as SiegeBoss)
        return own.call(this)
      }),
    ]
  }

  /** While a blow that `when` calls the player's is dealt, `mine` says so. */
  private players(when: (args: unknown[]) => boolean): (own: Fn) => Fn {
    const watch = this
    return (own) => function (...args) {
      if (!when(args)) return own.apply(this, args)
      watch.mine++
      try {
        return own.apply(this, args)
      } finally {
        watch.mine--
      }
    }
  }

  /** On this one raid, not on its class: `defend-cannons` lays its own over the same object, before or after us. */
  raid(defense: CityDefense): void {
    this.leave?.()
    this.leave = lay(defense, 'struck', this.players((a) => (a[0] as { source?: string } | undefined)?.source === 'player'))
  }

  /** A raid or siege with this enemy has begun: what will be drawn is compiled before anybody comes. */
  prime(parent: THREE.Object3D, faction: FactionId): void {
    if (this.spare?.faction !== faction) {
      this.spare?.dispose()
      this.spare = new WeakLooks(faction)
    }
    this.spare.prime(parent)
  }

  /** (the first frame has made its programs: it need not be drawn again) */
  rest(): void {
    if (this.spare?.primed && this.spare.root.visible) this.spare.root.visible = false
  }

  /** The raid or siege is over. */
  end(): void {
    this.leave?.()
    this.leave = null
    for (const s of this.seen) s.looks.dispose()
    this.seen.length = 0
    this.spare?.dispose()
    this.spare = null
  }

  private of(f: SiegeBossFight): Seen | undefined {
    for (const s of this.seen) if (s.fight === f) return s
    return undefined
  }

  private drop(boss: SiegeBoss): void {
    for (let i = this.seen.length - 1; i >= 0; i--) if (this.seen[i].boss === boss) this.seen.splice(i, 1)[0].looks.dispose()
  }

  /** Ours runs inside the champion's own tick: it must never stop that. */
  private guarded(boss: SiegeBoss, dt: number): void {
    if (!this.on) return
    try {
      this.step(boss, dt)
    } catch (e) {
      this.on = false
      this.end()
      console.error('boss-weakpoint-telegraphs is switched off', e)
    }
  }

  private step(boss: SiegeBoss, dt: number): void {
    const { root } = boss.model
    let s: Seen | undefined
    for (const q of this.seen) if (q.boss === boss) s = q
    if (!s) {
      if (!root.parent) return
      const { faction } = boss.fight
      const looks = this.spare?.faction === faction ? this.spare : new WeakLooks(faction)
      if (looks === this.spare) this.spare = null
      looks.prime(root.parent)
      const { ground } = boss as unknown as { ground?: Seen['ground'] }
      s = { boss, fight: boss.fight, point: new WeakPoint(), looks, ground: typeof ground === 'function' ? ground : () => 0, laid: false, calm: false }
      this.seen.push(s)
    }
    const f = boss.fight
    if (s.fight !== f) {
      s.fight = f
      s.point.clear()
      s.laid = false
    }
    const { point, looks } = s
    point.step(f, dt)
    if (point.show > 0) {
      if (!s.laid) {
        s.laid = true
        s.calm = this.still()
        looks.lay(f.x, f.z, f.yaw, f.radius, s.ground)
        // (its armour is as deep as its size: the glow stands clear of plates and arms)
        looks.pull(1.75 * root.scale.y * (f.faction === 'stone' ? 1.25 : 1))
      }
      const { rig } = boss.model
      // the breast, in the scene the body stands in
      looks.core.position.set(0, SIEGE_BOSSES[f.faction].height * 0.09, 0.3).applyQuaternion(rig.rot[BONE.chest]).add(rig.pos[BONE.chest])
        .multiply(root.scale).applyAxisAngle(UP, root.rotation.y).add(root.position)
    } else s.laid = false
    looks.update(dt, point, f.strain, s.calm)
  }

  /** For scripts and tests. */
  info(): { state: string; left: number; show: number; strain: number; broken: boolean; found: number; x: number; z: number; attack: string | null }[] {
    return this.seen.map(({ fight: f, point: p }) => ({
      state: f.state, left: p.left, show: p.show, strain: f.strain, broken: p.broken, found: p.found, x: f.x, z: f.z, attack: f.attack?.name ?? null,
    }))
  }

  dispose(): void {
    this.on = false
    for (const u of this.undo.reverse()) u()
    this.end()
  }
}
