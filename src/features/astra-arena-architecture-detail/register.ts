// Arena architecture detail: the one-on-one arenas' far surroundings in stone and wood. Round the Drowned Field (the Trial)
// and the Tide Meadow (Trial 2) a ruined two-storey arcade of carved masonry past everything that is fought among: piers
// with fluted pilasters, round arches of voussoirs, a carved frieze and dentilled cornice, windows above, battlements where
// it still stands whole, monumental fluted pillars at the broken ends, rubble under it. On the Ruined Plain's coliseum
// (the Duel) a crenellated parapet and a carved band along its crown. Behind every arena, two bands of wooded mountains,
// and on the field day's green hills, woods. All built once a match, behind the loading screen; nothing moves, so nothing is
// done a frame but one look at whether the field day's hills are shown. See README.md.
import * as THREE from 'three'
import type { MapDef } from '../../game/map-defs.ts'
import { currentMap } from '../../game/maps.ts'
import { ruinAt } from '../../game/ruins.ts'
import { heightAt, surfaceAt } from '../../game/terrain.ts'
import { TRIAL, trialLayout } from '../../game/trial-field.ts'
import { arenaPools, arenaProps, meadowSolids, propCircles, toriiPosts } from '../../game/arena-set.ts'
import { ARENAS, GATE, gateSites } from '../ov85-faction-gate-arches/plan.ts'
import { HILLS } from '../ref-vibrant-arena-atmosphere/rules.ts'
import { skyOf } from '../city-skyline-vistas/vista.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { buildArcade } from './arcade.ts'
import { buildCrown } from './crown.ts'
import { findHills, Woods } from './forest.ts'
import { masonryMaterial } from './material.ts'
import { Ridges } from './ridges.ts'
import { CROWN, RINGS, tierOf, wanted, type Circle, type Opening, type Stone, type Tier } from './rules.ts'

/** seconds between two looks at the quality tier, and for the field day's hills while they are not there */
const LOOK = 2
/** how deep the carving reads on each tier (a uniform) */
const CARVE: Readonly<Record<Tier, number>> = { low: 0.55, medium: 0.85, high: 1 }
/** the coliseum's crown: its weather */
const CROWN_STONE: Stone = { wall: CROWN.stone, dressed: CROWN.worn, moss: 0.4, streaks: 0.85 }

/** Where the arcade leaves a way open: behind each of the four gate arches (so sky shows through them) and each torii. */
export function openings(def: MapDef, r: number): Opening[] {
  const out: Opening[] = []
  const arena = ARENAS[def.id]
  // (as wide as the gate with its landmarks looks from the middle, and a little more)
  if (arena) for (const s of gateSites(def)) out.push({ a: s.a, half: Math.atan(((GATE.pier + 2.4) * arena.scale) / s.out) + 0.05 })
  if (def.trial && !def.meadow) for (const t of TRIAL.torii) out.push({ a: Math.atan2(t.x, t.z), half: Math.atan(9 / r) })
  return out
}

/** What already stands on the ground the arcade could reach: props, pools, outcrops, the trial's ruins and fences. */
export function takenOf(def: MapDef): Circle[] {
  return [
    ...arenaProps(def).flatMap(propCircles),
    ...(def.meadow ? meadowSolids() : def.trial ? [...toriiPosts(), ...trialLayout().props.map((p) => ({ x: p.x, z: p.z, r: p.kind === 'fence' ? 2.4 : 1.4 }))] : []),
    ...arenaPools(def).map((p) => ({ x: p.x, z: p.z, r: p.r + 1.5 })),
  ]
}

class Arena {
  readonly map: string
  readonly group = new THREE.Group()
  private readonly looks: { carve: { value: number } }[] = []
  private readonly disposers: (() => void)[] = []
  private readonly ridges: Ridges | null = null
  private woods: Woods | null = null
  private backdrop: THREE.Object3D | null = null
  private tier: Tier
  private crowned: boolean
  private wait = LOOK
  private age = 0
  triangles = 0

  constructor(ctx: FeatureContext, def: MapDef, tier: Tier) {
    this.map = def.id
    this.tier = tier
    this.group.name = 'aad-arena'
    this.group.matrixAutoUpdate = false
    const ring = RINGS[def.id]
    if (ring) {
      const built = buildArcade(ring, openings(def, ring.r), takenOf(def), { heightAt }, tier)
      const { material, look, dispose } = masonryMaterial(ring.stone)
      this.looks.push(look)
      this.disposers.push(dispose)
      for (let s = 0; s < built.sectors.length; s++) {
        const g = built.sectors[s]
        if (g) this.add(new THREE.Mesh(g, material), `aad-arcade-${s}`)
      }
      this.triangles += built.triangles
    }
    this.crowned = !(ctx.mode === 'duel' && def.dressing === 'columns')
    this.crown(ctx.scene)
    const sky = skyOf(ctx.scene)
    if (sky && ctx.scene.fog) {
      this.ridges = new Ridges(sky, { value: ctx.scene.fog.color }, tier)
      this.group.add(this.ridges.group)
    }
    this.group.updateMatrixWorld(true)
    ctx.scene.add(this.group)
    this.carve()
  }

  /** The coliseum's crown, once the coliseum stands (it is built by its own feature, maybe a frame after this). */
  private crown(scene: THREE.Scene): void {
    if (this.crowned || !scene.getObjectByName('coliseum-stone')) return
    this.crowned = true
    const crown = buildCrown({ surfaceAt, ruined: (x, z, r) => ruinAt(x, z, r) !== null }, this.tier)
    const { material, look, dispose } = masonryMaterial(CROWN_STONE)
    this.looks.push(look)
    this.disposers.push(dispose)
    this.add(new THREE.Mesh(crown.geometry, material), 'aad-crown')
    this.triangles += (crown.geometry.index?.count ?? 0) / 3
    this.carve()
  }

  private add(mesh: THREE.Mesh, name: string): void {
    mesh.name = name
    // far outside the sun's shadow box: their own shade is carved into them
    mesh.castShadow = false
    mesh.receiveShadow = false
    mesh.matrixAutoUpdate = false
    mesh.raycast = () => undefined
    mesh.updateMatrixWorld(true)
    this.group.add(mesh)
    this.disposers.push(() => mesh.geometry.dispose())
  }

  private carve(): void {
    for (const l of this.looks) l.carve.value = CARVE[this.tier]
  }

  /** The field day's hills, once they are there: woods on them, shown while they are. */
  private readonly seekHills = (scene: THREE.Scene): void => {
    const hills = findHills(scene, HILLS.from, HILLS.to, [HILLS.rings.low, HILLS.rings.medium, HILLS.rings.high], [HILLS.round.low, HILLS.round.medium, HILLS.round.high])
    if (!hills) return
    this.backdrop = hills.mesh.parent
    this.woods = new Woods(hills, 31)
    this.woods.tier(this.tier)
    this.woods.mesh.visible = false
    this.group.add(this.woods.mesh)
  }

  update(ctx: FeatureContext, dt: number): void {
    if ((this.wait -= dt) <= 0) {
      this.wait = LOOK
      const tier = tierOf(ctx.hook<{ tier: string } | null>('perfInfo')?.tier)
      if (tier !== this.tier) {
        this.tier = tier
        this.carve()
        this.woods?.tier(tier)
        this.ridges?.tier(tier)
      }
      if (!this.woods) this.seekHills(ctx.scene)
      if (!this.crowned) this.crown(ctx.scene)
    }
    // (every frame for the first moments, so it is never seen to come; then with the other looks)
    if (!this.crowned && (this.age += dt) < 3) this.crown(ctx.scene)
    // the woods stand on the hills: shown exactly while they are
    if (this.woods) this.woods.mesh.visible = this.backdrop !== null && this.backdrop.visible && this.backdrop.parent !== null
  }

  dispose(): void {
    this.group.removeFromParent()
    this.ridges?.dispose()
    this.woods?.dispose()
    for (const d of this.disposers) d()
    this.disposers.length = 0
  }
}

let arena: Arena | null = null
let live = false

function end(): void {
  arena?.dispose()
  arena = null
}

const plugin: FeaturePlugin = {
  id: 'astra-arena-architecture-detail',
  label: 'Arena architecture detail',

  mount() {
    live = true
    return () => {
      live = false
      end()
    }
  },

  update(ctx, dt) {
    if (!live) return
    if (!wanted(ctx.mode, ctx.phase)) return end()
    const map = currentMap().id
    if (arena && arena.map !== map) end()
    arena ??= new Arena(ctx, currentMap(), tierOf(ctx.hook<{ tier: string } | null>('perfInfo')?.tier))
    arena.update(ctx, dt)
  },

  onModeChange: end,
}

export default plugin

/** For the tests: what stands now. */
export const _now = (): { group: THREE.Group; triangles: number } | null => (arena ? { group: arena.group, triangles: arena.triangles } : null)
