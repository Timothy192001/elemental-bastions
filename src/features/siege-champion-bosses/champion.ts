// A champion as it is seen: the siege bosses' armoured body and marked ground in a smaller size, and its crest on a
// standard over its back, with a bar under it for each rank. One body serves all waves of a raid.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { SIEGE_BOSSES, SiegeBoss, type BossDetail, type BossEvent, type BossSetup, type BossTarget } from '../../bases/city-expansion/faction-siege-bosses/index.ts'
import { FACTION_COLORS } from '../../bases/core/index.ts'
import { crestGeometry } from './crest.ts'
import { ChampionFight } from './fight.ts'
import { CHAMPIONS, type Rank } from './rules.ts'

/** The standard, in the body's own metres (a body is about 5 high), from the chest bone. */
const STANDARD = { back: -1.05, foot: -0.4, top: 2.75, size: 0.95 } as const

export class Champion extends SiegeBoss {
  override fight: ChampionFight
  readonly parts: THREE.Mesh[]
  private readonly bars: THREE.Mesh
  private readonly standard = new THREE.Group()

  constructor(scene: THREE.Object3D, detail: BossDetail, setup: BossSetup) {
    super({ ...setup, scene, detail, hud: null })
    this.fight = new ChampionFight(1, setup)
    const { faction } = setup
    const metal = new THREE.MeshStandardMaterial({ name: 'champion-standard', color: 0x5d5346, metalness: 0.75, roughness: 0.42 })
    const lit = new THREE.MeshStandardMaterial({ name: 'champion-crest', color: FACTION_COLORS[faction].main, emissive: SIEGE_BOSSES[faction].glow, emissiveIntensity: 0.55, metalness: 0.3, roughness: 0.45 })
    const { foot, top, size } = STANDARD
    const mid = top - size * 1.5
    const pole = new THREE.CylinderGeometry(0.05, 0.065, mid + 0.35 - foot, 7).translate(0, (mid + 0.35 + foot) / 2, 0)
    const yoke = new THREE.TorusGeometry(size * 1.16, 0.055, 6, 28).translate(0, top, 0)
    const cross = new THREE.CylinderGeometry(0.045, 0.045, 1.3, 6).rotateZ(Math.PI / 2).translate(0, mid + 0.2, 0)
    const crest = crestGeometry(faction).scale(size, size, 1).translate(0, top, 0)
    const bars = mergeGeometries([0, 1, 2].map((i) => new THREE.BoxGeometry(1 - i * 0.22, 0.13, 0.1).translate(0, mid - 0.02 - i * 0.24, 0.08)))
    this.bars = new THREE.Mesh(bars, lit)
    this.parts = [new THREE.Mesh(mergeGeometries([pole, yoke, cross])!, metal), new THREE.Mesh(crest, lit), this.bars]
    for (const g of [pole, yoke, cross]) g.dispose()
    for (const m of this.parts) m.castShadow = m !== this.bars
    this.standard.name = 'champion-standard'
    this.standard.position.z = STANDARD.back
    this.standard.rotation.x = -0.1
    this.standard.add(...this.parts)
    this.model.root.getObjectByName('chest')!.add(this.standard)
    this.show(false)
  }

  /** Metres from the ground to over its crest. */
  get top(): number {
    const { rest } = this.model.rig
    return (rest[2].y + STANDARD.top + STANDARD.size * 1.3) * CHAMPIONS.ranks[this.fight.rank].scale
  }

  /** The next one steps into the armour. */
  enter(rank: Rank, setup: BossSetup): void {
    this.fight = new ChampionFight(rank, setup)
    this.model.root.scale.setScalar(CHAMPIONS.ranks[rank].scale)
    this.model.crumble(0)
    this.standard.scale.setScalar(1)
    this.bars.geometry.setDrawRange(0, rank * 36)
    this.show(true)
  }

  show(on: boolean): void {
    this.model.root.visible = this.fx.root.visible = on
  }

  override update(dt: number, targets: readonly BossTarget[] = []): readonly BossEvent[] {
    const events = super.update(dt, targets)
    // (the body crumbles in its shader; the standard goes down with it)
    const f = this.fight
    if (!f.alive) this.standard.scale.setScalar(f.state === 'gone' ? 1e-3 : Math.max(1e-3, 1 - Math.max(0, f.t - 3) / 1.6))
    return events
  }

  override dispose(): void {
    super.dispose()
    for (const m of this.parts) {
      m.geometry.dispose()
      ;(m.material as THREE.Material).dispose()
    }
  }
}
