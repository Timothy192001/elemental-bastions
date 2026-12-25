// Where a building has its eaves, ridges, gables, openings and wall heads. The city's houses are drawn by a builder that
// keeps none of this, so the same builder is run once more with a kit that draws nothing and only listens. What it hears
// is exact for every prefab, height and variant. `city-architectural-trim.test.ts` fails if the builder's pieces change.
import { makeRng } from '../../bases/core/index.ts'
import { MeshKit, type BarOptions, type BoxOptions, type Slot, type V2, type V3 } from '../../bases/city-details/modular-buildings/mesh-kit.ts'
import { BUILDERS } from '../../bases/city-details/modular-buildings/prefabs.ts'
import { PREFAB_IDS, type BuildingSpec } from '../../bases/city-details/modular-buildings/spec.ts'
import type { Works } from '../../bases/city-details/modular-buildings/storeys.ts'

/** A run to lay pieces along, in the building's own frame (metres, before its scale). */
export interface Run {
  points: V3[]
  /** The way its face looks, level. */
  out: V3
}

/** A spot for one piece, or for a short row of them `width` wide. */
export interface Spot {
  at: V3
  out: V3
  width: number
}

export interface Survey {
  /** along the roof's edge: the top of the board under the tiles */
  eaves: Run[]
  /** along the top of a stacked ridge */
  ridges: Run[]
  /** up the edge of a gable, foot to peak: the middle of the barge board's face */
  barges: Run[]
  /** under the beam at the head of a storey's wall: the foot of that beam's face */
  heads: Run[]
  /** the horn at the end of a hip */
  corners: Spot[]
  /** the middle of an opening's top edge, on the wall's face */
  openings: Spot[]
  /** the wall under a window's sill, on the wall's face */
  aprons: Spot[]
}

/** How finely an eave is measured. */
const STEPS = 48
const near = (a: number, b: number): boolean => Math.abs(a - b) < 1e-6
const apart = (a: V3, b: V3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])

class Surveyor extends MeshKit {
  readonly found: Survey = { eaves: [], ridges: [], barges: [], heads: [], corners: [], openings: [], aprons: [] }
  private readonly doors: Spot[] = []
  private readonly portals: V3[] = []
  /** the top edges of the roofs drawn so far: an eave that starts there is tucked under the tiles */
  private readonly tops: V3[] = []
  private pane0: { spot: Spot; apron: Spot | null } | null = null

  private way(x: number, y: number, z: number): V3 {
    const a = this.toBuilding(0, 0, 0)
    const b = this.toBuilding(x, y, z)
    const l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1
    return [(b[0] - a[0]) / l, 0, (b[2] - a[2]) / l]
  }

  private run(points: readonly V3[], out: V3): Run {
    return { points: points.map((p) => this.toBuilding(...p)), out }
  }

  private keepWindow(): void {
    if (!this.pane0) return
    this.found.openings.push(this.pane0.spot)
    if (this.pane0.apron) this.found.aprons.push(this.pane0.apron)
    this.pane0 = null
  }

  override grid(slot: Slot, _nu: number, nv: number, f: (u: number, v: number) => V3, _uv: unknown, out: V3): void {
    if (slot === 'roof') this.tops.push(this.toBuilding(...f(0.5, 1)))
    // the board along the eave: one strip that stands upright
    if (slot !== 'wood' || nv !== 1 || out[1] !== 0) return
    const middle = this.toBuilding(...f(0.5, 0))
    if (this.tops.some((p) => apart(p, middle) < 0.4)) return
    this.found.eaves.push(this.run(Array.from({ length: STEPS + 1 }, (_, i) => f(i / STEPS, 0)), this.way(out[0], 0, out[2])))
  }

  override bar(slot: Slot, pts: readonly V3[], w: number, h: number, _tint: number, o: BarOptions = {}): void {
    if (slot === 'roof' && near(w, 0.34) && near(h, 0.13)) {
      this.found.ridges.push(this.run(pts.map((p): V3 => [p[0], p[1] + h / 2, p[2]]), this.way(0, 0, 1)))
    } else if (slot === 'roof' && near(w, 0.24) && near(h, 0.2) && pts.length === 8 && o.bevel) {
      const at = this.toBuilding(...pts[7])
      const from = this.toBuilding(...pts[5])
      const l = Math.hypot(at[0] - from[0], at[2] - from[2]) || 1
      this.found.corners.push({ at, out: [(at[0] - from[0]) / l, 0, (at[2] - from[2]) / l], width: w })
    } else if (slot === 'wood' && near(w, 0.09) && near(h, 0.34)) {
      this.found.barges.push(this.run(pts.map((p): V3 => [p[0] + w / 2, p[1], p[2]]), this.way(1, 0, 0)))
    }
  }

  override box(slot: Slot, x: number, y: number, z: number, w: number, h: number, d: number, _tint: number, o: BoxOptions = {}): void {
    if (slot === 'stone' && near(w, 0.42) && near(h, 0.34) && near(d, 0.4)) this.portals.push(this.toBuilding(x, y, z))
    if (!o.flat || !o.under) return
    const out = this.way(0, 0, 1)
    if (slot === 'wood' && near(h, 0.22) && near(d, 0.28)) this.doors.push({ at: this.toBuilding(x, y, 0), out, width: w - 0.62 })
    if (this.shade && near(h, 0.24) && (near(d, 0.16) || near(d, 0.22)) && near(o.bevel ?? 0, 0.035)) {
      const face = z + d / 2
      this.found.heads.push(this.run([[x - w / 2, y, face], [x + w / 2, y, face]], out))
    }
  }

  /** Windows show themselves by their glass. Only a storey's walls are shaded, so dormers do not count. */
  override pane(_outline: readonly V2[], cx: number, cy: number, w: number, h: number, z: number): void {
    this.keepWindow()
    if (!this.shade || !near(z, -0.18)) return
    const out = this.way(0, 0, 1)
    const foot = cy - h / 2
    this.pane0 = {
      spot: { at: this.toBuilding(cx, cy + h / 2, 0), out, width: w },
      apron: foot > 0.8 && w > 0.8 ? { at: this.toBuilding(cx, foot - 0.17, 0), out, width: w } : null,
    }
  }

  override face(slot: Slot, pts: readonly V3[]): void {
    // a little roof of its own over the window: no room for a lintel
    if (slot === 'roof' && pts.length === 4 && this.pane0) {
      if (this.pane0.apron) this.found.aprons.push(this.pane0.apron)
      this.pane0 = null
    }
  }

  override lathe(): void {}
  override plate(): void {}

  done(): Survey {
    this.keepWindow()
    // (a door between carved columns has its cornice already)
    this.found.openings.push(...this.doors.filter((d) => !this.portals.some((p) => Math.hypot(p[0] - d.at[0], p[2] - d.at[2]) < 1.8)))
    return this.found
  }
}

/** The same building as `spec` draws, measured. */
export function survey(spec: BuildingSpec): Survey {
  const k = new Surveyor(0)
  const works: Works = {
    k, t: spec.theme, r: makeRng(spec.seed ^ (PREFAB_IDS.indexOf(spec.prefab) * 7919)),
    spec, flip: spec.variant === 1 ? -1 : 1, solids: [], smoke: [], door: null,
  }
  BUILDERS[spec.prefab](works)
  return k.done()
}
