// Trial rope lashings: on the Drowned Field (Trial), every place the sacred rope meets one of its 20 timber posts is bound
// with straw cord: two crossed loops that hold the rope against the post from above and below on both of its spans and
// cross in an X on the post's outer and inner faces (woven, one over the other), two tight turns round the post under
// them, and a short tail tucked under the turns and hanging out below, each junction's at its own seeded lean and curl.
// One InstancedMesh (one draw call), placed from ropePosts(), heightAt() and ropeDrop(0) and fitted to each junction's
// rope and post; not on Trial 2's Tide Meadow (no ring there), and gone when the match is left. Nothing in the way, no
// light, nothing on the page; the rope, its paper strips and the ring are left as they are. See README.md.
import * as THREE from 'three'
import { currentMap } from '../../game/maps.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { buildLashing } from './cord.ts'
import { junctionMatrix, placeJunctions, type Placed } from './junctions.ts'
import { strawMaterial } from './material.ts'
import { tierOf, wanted, type Tier } from './rules.ts'

/** The world's group for the Drowned Field (trial-visuals.ts `buildTrialField`). */
const FIELD = 'trial-field'
export const MESH = 'atl-lashings'
/** seconds between two looks at the quality tier, and between two looks for the field while it is not there yet */
const LOOK = 2
const SEEK = 0.25

class Lashings {
  readonly mesh: THREE.InstancedMesh
  readonly field: THREE.Object3D
  readonly map: string
  private readonly placed: Placed
  private readonly material = strawMaterial()
  private ready = false
  private gone = false
  tier: Tier
  triangles = 0

  constructor(ctx: FeatureContext, field: THREE.Object3D, map: string, tier: Tier) {
    this.field = field
    this.map = map
    this.tier = tier
    this.placed = placeJunctions()
    const n = this.placed.junctions.length
    this.mesh = new THREE.InstancedMesh(this.geometry(tier), this.material, n)
    const m = new THREE.Matrix4()
    this.placed.junctions.forEach((j, i) => this.mesh.setMatrixAt(i, junctionMatrix(j, m)))
    this.mesh.instanceMatrix.needsUpdate = true
    this.mesh.computeBoundingSphere()
    this.mesh.name = MESH
    // far too fine to cast a shadow the sun's map could show; it takes the post's and the rope's
    this.mesh.castShadow = false
    this.mesh.receiveShadow = true
    // (the AO pass draws with one material for all: it would show every junction's tails on every post)
    this.mesh.userData.noAO = true
    this.mesh.matrixAutoUpdate = false
    this.mesh.updateMatrix()
    this.mesh.raycast = () => undefined
    this.mesh.visible = false
    ctx.scene.add(this.mesh)
    this.warm(ctx)
  }

  /** The shared lashing on a tier, with each instance's post (its angle and index) for the shader. */
  private geometry(tier: Tier): THREE.BufferGeometry {
    const built = buildLashing(this.placed.seat, this.placed.junctions.length, tier)
    const post = new Float32Array(this.placed.junctions.length * 2)
    this.placed.junctions.forEach((j, i) => {
      post[i * 2] = j.yaw
      post[i * 2 + 1] = i
    })
    built.geometry.setAttribute('aPost', new THREE.InstancedBufferAttribute(post, 2))
    this.triangles = built.triangles
    return built.geometry
  }

  /** Make its program before it is first drawn, for the picture the game draws its field into (no hitch when it shows). */
  private warm(ctx: FeatureContext): void {
    const r = ctx.renderer as Partial<THREE.WebGLRenderer>
    if (typeof r.compileAsync !== 'function' || typeof r.setRenderTarget !== 'function' || typeof r.getRenderTarget !== 'function') {
      this.ready = true
      return
    }
    const target = new THREE.WebGLRenderTarget(1, 1)
    const was = r.getRenderTarget()
    let made: Promise<unknown> = Promise.resolve()
    try {
      r.setRenderTarget(target)
      made = r.compileAsync(this.mesh, ctx.camera, ctx.scene)
    } catch {
      // drawn and compiled as anything else is, then
    } finally {
      r.setRenderTarget(was)
    }
    made.catch(() => undefined).then(() => {
      target.dispose()
      if (!this.gone) this.ready = true
    })
  }

  setTier(tier: Tier): void {
    if (tier === this.tier) return
    this.tier = tier
    const old = this.mesh.geometry
    this.mesh.geometry = this.geometry(tier)
    old.dispose()
  }

  /** Shown exactly while the field is, once its program is made. */
  show(): void {
    const v = this.ready && this.field.visible
    if (this.mesh.visible !== v) this.mesh.visible = v
  }

  dispose(): void {
    this.gone = true
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.material.dispose()
    this.mesh.dispose()
  }
}

let lashings: Lashings | null = null
let live = false
let seek = 0
let look = LOOK

function end(): void {
  lashings?.dispose()
  lashings = null
  seek = 0
}

/** The Drowned Field's group among the scene's own children (where world.ts puts it), or null. */
function findField(scene: THREE.Scene): THREE.Object3D | null {
  const list = scene.children
  for (let i = 0; i < list.length; i++) if (list[i].name === FIELD) return list[i]
  return null
}

const tierNow = (ctx: FeatureContext): Tier => {
  try {
    return tierOf(ctx.hook<{ tier?: string } | null>('perfInfo')?.tier)
  } catch {
    return 'medium'
  }
}

const plugin: FeaturePlugin = {
  id: 'astra-trial-rope-lashings',
  label: 'Trial rope lashings',

  mount() {
    live = true
    return () => {
      live = false
      end()
    }
  },

  update(ctx, dt) {
    if (!live) return
    const map = currentMap()
    if (!wanted(ctx.mode, ctx.phase, map)) {
      if (lashings) end()
      return
    }
    // the field it stands on went (a new world, another map): take it away with it
    if (lashings && (lashings.field.parent !== ctx.scene || lashings.map !== map.id)) end()
    if (!lashings) {
      if ((seek -= dt) > 0) return
      seek = SEEK
      const field = findField(ctx.scene)
      if (!field) return
      lashings = new Lashings(ctx, field, map.id, tierNow(ctx))
      look = LOOK
    }
    if ((look -= dt) <= 0) {
      look = LOOK
      lashings.setTier(tierNow(ctx))
    }
    lashings.show()
  },

  onModeChange(ctx) {
    if (lashings && !wanted(ctx.mode, ctx.phase, currentMap())) end()
  },
}

export default plugin

/** For the tests: what stands now. */
export const _now = (): { mesh: THREE.InstancedMesh; tier: Tier; triangles: number } | null =>
  lashings ? { mesh: lashings.mesh, tier: lashings.tier, triangles: lashings.triangles } : null
