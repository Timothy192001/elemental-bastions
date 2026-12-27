// One walkable base, felt: which plot and structure the Build panel is on and how its ghost gets there, how what is built
// comes up, and what then waves and drifts round it. It hears of the panel and of building only when something happens;
// in a frame it moves what is on its way and nothing else.
import * as THREE from 'three'
import { architectureTheme } from '../../bases/integration/city-details/faction-architecture.ts'
import { plots, type Building, type Structure } from '../../bases/integration/city-details/construction.ts'
import type { CityWorld } from '../../bases/integration/city-details/city.ts'
import { WALKER, pushOut } from '../../bases/walker/index.ts'
import { airOf } from './air.ts'
import { Flags, dyesOf } from './flags.ts'
import { Ghost, type Entrance } from './ghost.ts'
import { PlotMark } from './mark.ts'
import { Motes } from './motes.ts'
import { Rising } from './rise.ts'
import { BUZZ, CALM, GHOST_HUE, SNAP, footOf, nextOf, type Room } from './rules.ts'

/** What the person at the screen has asked for; read each time it matters. */
export interface Wishes {
  calm(): boolean
  buzz(pattern: readonly number[]): void
}

interface Walker {
  x: number
  z: number
}

export class BuildFeel {
  readonly world: CityWorld
  /** all that is added to the city's scene */
  readonly group = new THREE.Group()
  readonly ghost: Ghost
  readonly mark: PlotMark
  readonly motes: Motes
  readonly flags: Flags
  readonly rising = new Rising(plots)
  private readonly wishes: Wishes
  /** how high the building on each plot is (m), 0 for one that has not been measured */
  private readonly tops = plots.map(() => 0)
  /** the room each took up the last time it was asked: of one that is taken away too */
  private readonly rooms: Room[] = []
  private readonly box = new THREE.Box3()
  private camera: THREE.Camera | null = null
  /** the plot the panel is on; -1: it is shut */
  private aimed = -1
  private kind: Structure = 'tower'
  /** seconds until the ghost of the next level comes */
  private wait = 0
  private look = 0
  private blocked = false

  constructor(world: CityWorld, wishes: Wishes) {
    this.world = world
    this.wishes = wishes
    const { faction, seed } = world.plan
    const calm = wishes.calm()
    const air = airOf(world.scene)
    this.motes = new Motes(air, faction, world.quality, seed, calm)
    this.flags = new Flags(air, dyesOf(faction, architectureTheme(faction, seed).palette))
    this.flags.still(calm ? CALM.pace : 1)
    this.ghost = new Ghost(world, GHOST_HUE[faction], air.uTime)
    this.ghost.still(calm)
    this.mark = new PlotMark(GHOST_HUE[faction])
    this.group.name = 'base-build-feel'
    this.group.add(this.motes.idle.mesh, this.motes.pool.mesh, this.flags.mesh, this.mark.mesh, this.ghost.group)
    for (let i = 0; i < plots.length; i++) this.dress(i, false)
    this.turned()
    world.scene.add(this.group)
  }

  private at(plot: number): Building | null {
    return this.world.settlement.buildings[plot] ?? null
  }

  private root(plot: number): THREE.Object3D | undefined {
    return this.world['built'].get(plot)?.root
  }

  /** How high a building is, as it is drawn. */
  private top(plot: number): number {
    const root = this.root(plot)
    if (!root) return 0
    return (this.tops[plot] ||= this.box.setFromObject(root).max.y)
  }

  private room(plot: number): Room {
    const b = this.at(plot)
    return (this.rooms[plot] = { ...plots[plot], ...(b ? footOf(b) : { wide: 1.8, deep: 1.8 }), top: this.top(plot) })
  }

  /** Its flags and what drifts round it; `fresh`: it has just come up. */
  private dress(plot: number, fresh: boolean): void {
    const b = this.at(plot)
    this.motes.dress(plot, b, this.room(plot), fresh)
    this.flags.dress(plot, b, fresh)
    this.show()
  }

  // ---- the panel

  /** The panel is open and on this plot, with this structure chosen. Told again whenever the panel is painted. */
  aim(plot: number, kind: Structure): void {
    const { ghost, mark, aimed } = this
    const moved = plot !== aimed
    this.aimed = plot
    this.kind = kind
    if (moved) {
      this.wait = 0
      this.look = 0
      mark.to(plots[plot].x, plots[plot].z, !this.wishes.calm())
    }
    // what comes up is shown first, then what could come next
    if (this.rising.going(plot)) {
      if (moved) ghost.hide()
      this.wait = SNAP.rest
    } else if (this.wait <= 0) this.preview(moved ? 'snap' : 'swap', moved && aimed >= 0 ? aimed : -1)
  }

  /** The panel is shut. */
  leave(): void {
    this.aimed = -1
    this.wait = 0
    this.ghost.hide()
    this.mark.hide()
  }

  private preview(how: Entrance, from = -1): void {
    const { ghost, aimed, kind } = this
    const next = nextOf(this.at(aimed), kind)
    if (!next) return ghost.hide()
    ghost.show(aimed, plots[aimed], next, this.wishes.calm() ? 'fade' : how, plots[from])
    this.look = 0
  }

  // ---- building

  /** Before a plot is changed: how high what stands there reaches at this moment (0: nothing). */
  reach(plot: number): number {
    return this.root(plot) ? this.rising.height(plot, this.top(plot)) : 0
  }

  /** `b` stands in its place now. `was`: what `reach` said before. */
  built(plot: number, b: Building, was: number): void {
    const { ghost, mark, motes, wishes } = this
    const calm = wishes.calm()
    this.tops[plot] = 0
    const top = this.top(plot)
    const room = this.room(plot)
    // its flags go up and its air fills when it has come to rest
    motes.dress(plot, null, room, false)
    this.flags.dress(plot, null, false)
    wishes.buzz(BUZZ.up)
    if (calm) {
      this.rising.end(plot)
      this.dress(plot, true)
      ghost.hide()
      this.wait = SNAP.rest
      return
    }
    const seconds = this.rising.raise(plot, this.root(plot)!, b, top, was)
    motes.throwUp(false, room, seconds * 0.7)
    if (ghost.is(plot, b)) {
      ghost.light()
      ghost.fill(this.rising.height(plot, top))
    } else ghost.hide()
    mark.ring(1)
    this.wait = SNAP.rest
  }

  /** What stood there has been taken away. `was`: how high it reached. */
  cleared(plot: number, was: number): void {
    const { rising, motes, flags, wishes } = this
    const room = this.rooms[plot]
    rising.end(plot)
    this.tops[plot] = 0
    this.wait = 0
    motes.dress(plot, null, room, false)
    flags.dress(plot, null, false)
    this.show()
    if (was > 0 && !wishes.calm()) motes.throwUp(false, room, 0.12)
  }

  /** Nothing was built: somebody stands in the way. */
  refused(): void {
    const e = this.camera?.matrixWorld.elements
    // (to the camera's own left and right, so it is seen from wherever one looks)
    const l = e && !this.wishes.calm() ? Math.sqrt(e[0] * e[0] + e[2] * e[2]) || 1 : 0
    this.ghost.refuse(l ? e![0] / l : 0, l ? e![2] / l : 0)
    this.look = 0
    this.wishes.buzz(BUZZ.no)
  }

  // ---- the city

  /** Another view of the base: the Giant City has none of these buildings; while the walls are held nothing drifts. */
  turned(): void {
    const { view } = this.world
    for (let i = 0; i < plots.length; i++) if (this.rising.going(i)) this.stood(i)
    if (view !== 'outpost') this.motes.pool.mesh.visible = false
    this.show()
  }

  /** Nothing is drawn for a base with nothing built in it. */
  private show(): void {
    const { view, settlement } = this.world
    const any = settlement.buildings.some(Boolean)
    this.motes.idle.mesh.visible = any && view === 'outpost'
    this.flags.mesh.visible = any && view !== 'city'
  }

  /** Reduce Motion was switched. */
  wished(): void {
    const calm = this.wishes.calm()
    this.motes.still(calm)
    this.flags.still(calm ? CALM.pace : 1)
    this.ghost.still(calm)
  }

  private stood(plot: number): void {
    this.rising.end(plot)
    this.dress(plot, true)
  }

  /** Each frame of the city, after it has moved. */
  update(dt: number, player: Walker, camera: THREE.Camera): void {
    this.camera = camera
    const { rising, ghost, mark, motes } = this
    if (rising.count) this.climb(rising.update(dt))
    motes.update()
    if (this.aimed >= 0) {
      if (this.wait > 0 && !rising.going(this.aimed)) {
        this.wait -= dt
        if (this.wait <= 0) this.preview('fade')
      }
      this.look -= dt
      if (this.look <= 0) {
        this.look = SNAP.look
        this.blocked = this.inTheWay(player)
      }
    }
    ghost.update(dt, this.blocked)
    if (ghost.clicked) {
      mark.ring(0.7)
      this.wishes.buzz(BUZZ.snap)
    }
    mark.update(dt, ghost.red)
  }

  /** What is on its way fills its mould; `stood`: the plots that have come to rest, as bits. */
  private climb(stood: number): void {
    const { rising, ghost, aimed } = this
    if (aimed >= 0 && rising.going(aimed)) ghost.fill(rising.height(aimed, this.tops[aimed]))
    if (!stood) return
    for (let i = 0; i < plots.length; i++) {
      if (!(stood & (1 << i))) continue
      this.dress(i, true)
      if (i === aimed) ghost.hide()
      this.motes.throwUp(true, this.room(i), 0.06)
    }
  }

  /** The game's own rule (`replace` in city.ts), asked before the button is. */
  private inTheWay(player: Walker): boolean {
    if (!this.ghost.out || this.rising.going(this.aimed)) return false
    const { x, z } = plots[this.aimed]
    const { solids } = this.ghost
    const stands = (p: Walker, radius: number): boolean => {
      const at = pushOut(solids, p.x - x, p.z - z, radius)
      return at.x !== p.x - x || at.z !== p.z - z
    }
    return stands(player, WALKER.radius) || this.world.people().some((p) => stands(p, p.radius))
  }

  /** For checks. */
  info() {
    return {
      view: this.world.view, aimed: this.aimed, rising: this.rising.count, blocked: this.blocked, ghost: this.ghost.info(),
      thrown: this.motes.pool.mesh.visible, flags: this.flags.count,
    }
  }

  dispose(): void {
    for (let i = 0; i < plots.length; i++) this.rising.end(i)
    this.group.removeFromParent()
    this.ghost.dispose()
    this.mark.dispose()
    this.motes.dispose()
    this.flags.dispose()
  }
}
