// Combat Trails & Sparks. The game already trails every blow and the player's flips and shakes the camera for a match: there
// only sparks for what this feature adds, and ribbons for a foe's flip. In the raid there was none of it.
import * as THREE from 'three'
import { CombatFeelJuice, trailMoveOf } from '../../../bases/city-expansion/combat-feel-juice/index.ts'
import type { Adapter, Links, Stage, Tier } from '../types.ts'

/** A finisher's sparks fly off whoever stands this near ahead (m). */
const NEAR = 3.4

export class FeelAdapter implements Adapter {
  readonly id = 'trails-and-sparks'
  juice: CombatFeelJuice | null = null
  private readonly stage: Stage
  private readonly at = new THREE.Vector3()
  private readonly flying = new Set<number>()

  constructor(stage: Stage) {
    this.stage = stage
    const { links } = stage
    links.impact = this.impact
    links.ribbon = (id, faction, move, limb) => {
      if (this.stage.lean || !this.juice) return
      if (this.juice.trails.start(id, faction, move, limb, id === this.stage.arena.me?.id)) this.flying.add(id)
    }
    links.ribbonEnd = (id) => {
      this.juice?.trails.end(id)
      this.flying.delete(id)
    }
    this.begin()
  }

  /** (the raid's camera is only known once a picture has been drawn with it) */
  private begin(): void {
    const { camera, root, tier } = this.stage
    if (!this.juice && camera) this.juice = new CombatFeelJuice(root as unknown as THREE.Scene, camera, { tier })
  }

  private readonly impact: NonNullable<Links['impact']> = (kind, { x, y, z, faction, mine }) => {
    if (this.stage.lean && kind !== 'slam') return
    this.juice?.impact(kind, { x, y, z, faction, mine, nz: kind === 'gate' ? 1 : 0, ny: kind === 'gate' ? 0.3 : 1, ground: this.stage.arena.ground(x, z) })
  }

  update(dt: number): void {
    this.begin()
    const { juice } = this
    if (!juice) return
    const { arena, links } = this.stage
    const { me } = arena
    for (const s of arena.signals) {
      if (s.type === 'gate') this.impact('gate', { x: s.x, y: s.y, z: s.z, faction: arena.faction })
      else if (s.type === 'finisher' && arena.kind === 'duel') {
        const f = s.who === me?.id ? me : arena.foes.find((o) => o.id === s.who)
        if (!f) continue
        const other = f === me ? arena.foes.find((o) => Math.hypot(o.x - f.x, o.z - f.z) < NEAR) : me && Math.hypot(me.x - f.x, me.z - f.z) < NEAR ? me : null
        if (other) this.impact('finisher', { x: (f.x + other.x) / 2, y: (f.y + other.y) / 2 + 1.2, z: (f.z + other.z) / 2, faction: f.faction, mine: f === me })
      } else if (s.type === 'flip' && s.who !== me?.id) {
        const f = arena.foes.find((o) => o.id === s.who)
        const move = trailMoveOf(s.dir)
        if (f && move) links.ribbon?.(f.id, f.faction, move)
      } else if (s.type === 'flip-landed') links.ribbonEnd?.(s.who)
    }
    for (const id of this.flying) for (let i = 0; i < 4; i++) {
      if (juice.trails.wants(id, i) && arena.limb(id, i, this.at)) juice.trails.feed(id, i, this.at.x, this.at.y, this.at.z)
    }
    juice.update(dt)
  }

  setTier(tier: Tier): void {
    this.juice?.setTier(tier)
  }

  dispose(): void {
    const { links } = this.stage
    delete links.impact
    delete links.ribbon
    delete links.ribbonEnd
    this.flying.clear()
    this.juice?.dispose()
    this.juice = null
  }
}
