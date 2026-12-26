// One hero's trails: finds the joints on the body, reads where they are once it has been posed, and has them drawn.
import * as THREE from 'three'
import type { FactionId } from '../../bases/core/index.ts'
import type { CaptainState } from '../../game/captain.ts'
import type { ChargeView } from '../../game/hold-charge.ts'
import { RibbonMesh } from './ribbon.ts'
import { SMOOTH, STYLES, StrikeWatch, WATCH, type Style, type Tier } from './rules.ts'
import { Trails } from './trails.ts'

export interface Look { tier: Tier; calm: boolean }

interface Limbs {
  /** elbow, wrist, knuckles; ankle, ball: left and right */
  readonly arms: readonly (readonly [THREE.Object3D, THREE.Object3D, THREE.Object3D])[]
  readonly legs: readonly (readonly [THREE.Object3D, THREE.Object3D])[]
}

function limbsOf(root: THREE.Object3D): Limbs | null {
  const chain = (...names: string[]): (THREE.Object3D | undefined)[] => names.map((n) => root.getObjectByName(n))
  const arms = ['l', 'r'].map((s) => chain(`lowerarm_${s}`, `hand_${s}`, `middle_01_${s}`))
  const legs = ['l', 'r'].map((s) => chain(`foot_${s}`, `ball_${s}`))
  return [...arms, ...legs].every((c) => c.every(Boolean)) ? ({ arms, legs } as unknown as Limbs) : null
}

const _a = new THREE.Vector3()
const _b = new THREE.Vector3()
const _c = new THREE.Vector3()

export class HeroTrails {
  readonly trails = new Trails()
  readonly watch = new StrikeWatch()
  readonly ribbon: RibbonMesh
  /** seconds since the body was posed */
  away = 0
  private root: THREE.Object3D | null = null
  private limbs: Limbs | null = null
  private readonly at = new THREE.Vector3()
  private readonly was = new THREE.Vector3()
  /** the look at hand, shorter with Reduce motion (made when it changes) */
  private style: Style = STYLES.flame
  private faction: FactionId | null = null
  private calm = false

  constructor(scene: THREE.Object3D, look: Look) {
    this.ribbon = new RibbonMesh(scene, SMOOTH[look.tier])
  }

  /** The body has just been posed. */
  posed(root: THREE.Object3D, faction: FactionId, dt: number, s: CaptainState, look: Look, held?: ChargeView): void {
    this.away = 0
    if (root !== this.root) {
      this.root = root
      this.limbs = limbsOf(root)
      this.rest()
    }
    const { limbs, trails, watch } = this
    if (!limbs) return
    if (faction !== this.faction || look.calm !== this.calm) {
      this.faction = faction
      this.calm = look.calm
      const own = STYLES[faction]
      this.style = look.calm ? { ...own, life: own.life * WATCH.calm.life } : own
    }
    this.ribbon.resolve(SMOOTH[look.tier])
    watch.update(dt, s, held)
    this.read(root, limbs)
    trails.step(dt, this.style, watch.strike, watch.evade, this.at.x - this.was.x, this.at.y - this.was.y, this.at.z - this.was.z)
    this.was.copy(this.at)
    if (trails.live) this.ribbon.draw(trails, this.style, dt, look.calm ? WATCH.calm.alpha : 1)
    else this.ribbon.hide()
  }

  private read(root: THREE.Object3D, { arms, legs }: Limbs): void {
    const { now } = this.trails
    for (let i = 0; i < 2; i++) {
      const elbow = arms[i][0]
      const wrist = arms[i][1]
      const knuckles = arms[i][2]
      knuckles.updateWorldMatrix(true, false)
      _a.setFromMatrixPosition(elbow.matrixWorld)
      _b.setFromMatrixPosition(wrist.matrixWorld)
      _c.setFromMatrixPosition(knuckles.matrixWorld)
      _c.toArray(now, i * 6)
      // the forearm: its middle, and from there to the wrist
      _c.addVectors(_a, _b).multiplyScalar(0.5).toArray(now, (2 + i) * 6)
      _b.sub(_c).toArray(now, (2 + i) * 6 + 3)
      const ankle = legs[i][0]
      const ball = legs[i][1]
      ball.updateWorldMatrix(true, false)
      _a.setFromMatrixPosition(ankle.matrixWorld)
      _b.setFromMatrixPosition(ball.matrixWorld).lerp(_a, 0.4).toArray(now, (4 + i) * 6)
    }
    this.at.setFromMatrixPosition(root.matrixWorld)
  }

  /** Nothing shows any more. */
  rest(): void {
    this.trails.clear()
    this.watch.reset()
    this.ribbon.hide()
  }

  dispose(): void {
    this.root = this.limbs = null
    this.ribbon.dispose()
  }
}
