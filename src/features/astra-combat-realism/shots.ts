import * as THREE from 'three'
import type { FactionId } from '../../bases/core/index.ts'
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import { surfaceAt } from '../../game/terrain.ts'
import { Effects, shell } from './effects.ts'
import type { Surfaces } from './surfaces.ts'

// ImpactVisuals' uEl, in shader order.
const impacts: readonly FactionId[] = ['flame','tide','stone','gale']
function slot() {
  return {
    root: null as THREE.Object3D | null, mesh: null as THREE.Mesh | null,
    original: null as THREE.Material | null, faction: 'stone' as FactionId,
    active: false, size: .45, seed: null as THREE.IUniform<number> | null, last: -1,
    direction: new THREE.Vector3(), previous: new THREE.Vector3(),
  }
}

export class Shots {
  private readonly slots = Array.from({length: 128}, slot)
  private readonly fx: Effects
  private readonly surfaces: Surfaces
  private readonly molten: THREE.ShaderMaterial
  private readonly ice: THREE.ShaderMaterial
  private readonly wind: THREE.ShaderMaterial
  private readonly swaps = new Map<THREE.Mesh, THREE.Mesh['material']>()
  private readonly point = new THREE.Vector3()
  private readonly forward = new THREE.Vector3(0,0,1)
  private readonly direction = new THREE.Vector3()
  private readonly shards: THREE.InstancedMesh[] = []
  private rounds?: THREE.Object3D
  private lastImpact: unknown
  private elapsed = 0

  constructor(fx: Effects, surfaces: Surfaces) {
    this.fx = fx
    this.surfaces = surfaces
    this.molten = shell(fx.time,'flame')
    this.ice = shell(fx.time,'tide')
    this.wind = shell(fx.time,'gale')
  }

  private swap(mesh: THREE.Mesh, m: THREE.Material) {
    this.swaps.set(mesh,mesh.material)
    mesh.material = m
  }

  // ShotVisuals removes the group before disposing the material on each
  // batch. Return those materials synchronously, even between two frames.
  private restoreRounds = () => {
    this.rounds?.removeEventListener('removed',this.restoreRounds)
    this.rounds = undefined
    for (const [mesh,m] of this.swaps) mesh.material = m
    this.swaps.clear()
  }

  city(o: THREE.Mesh, f: FactionId) {
    if (o.name === 'raid-pots') {
      this.swap(o,this.molten)
    } else if (o.parent?.name === 'wall-defense-shots' && o instanceof THREE.InstancedMesh) {
      if (!this.rounds) {
        this.rounds = o.parent
        this.rounds.addEventListener('removed',this.restoreRounds)
      }
      // Bright and solid are separate batches. Leave ground patches, arrows
      // and smoke alone. Tide's lances share the solid batch with arrows.
      if (o.material instanceof THREE.MeshBasicMaterial) {
        if (f === 'flame' || f === 'gale') this.swap(o,f === 'flame' ? this.molten : this.wind)
      } else if (o.material instanceof THREE.MeshStandardMaterial) {
        if (f === 'tide') this.swap(o,this.ice)
        if (f === 'stone') this.surfaces.apply(o.material,'rock',f)
      }
    }
  }

  // Match shots are added directly to the scene, sometimes wrapped in one
  // or two groups. Identify the actual core uniforms and construct tags.
  add(root: THREE.Object3D) {
    let core = root
    if (core instanceof THREE.Group) core = core.children[0]
    if (core instanceof THREE.Group) core = core.children[0]
    if (!(core instanceof THREE.Mesh)) return
    const m = core.material
    const u = m instanceof THREE.ShaderMaterial ? m.uniforms : null
    if (core instanceof THREE.InstancedMesh) {
      if (!core.userData.construct && core.geometry instanceof THREE.OctahedronGeometry && u?.uFoam) this.shards.push(core)
      return
    }
    let faction: FactionId
    const tag = core.userData.construct
    if (tag === 'bend-rock' || tag === 'rock-shot' ||
      (root === core && !root.frustumCulled && core.geometry.attributes.aRock && m.customProgramCacheKey?.().startsWith('eb-rock'))) {
      faction = 'stone'
      if (m instanceof THREE.MeshStandardMaterial) this.surfaces.apply(m,'rock',faction)
    } else if (u?.uEl && u.uPart?.value === 0 && u.uSeed) faction = impacts[u.uEl.value]
    else if (u?.uShell?.value === 0 && core.geometry instanceof THREE.SphereGeometry) faction = 'flame'
    else if (u?.uBlade && root !== core) {
      // The stationary guard and travel orb use the same shader.
      const radius = core.geometry.parameters?.radius
      if (!root.frustumCulled && (radius === 2.4 || radius === .55)) return
      faction = 'gale'
    }
    else if (u?.uFoam && u.uBody && root !== core &&
      (core.geometry instanceof THREE.SphereGeometry || core.geometry instanceof THREE.OctahedronGeometry ||
        core.geometry instanceof THREE.CylinderGeometry)) faction = 'tide'
    else return
    for (let i=0;i<this.slots.length;i++) {
      const s = this.slots[i]
      if (s.root) continue
      s.root = root
      s.mesh = core
      s.faction = faction
      s.seed = u?.uPart ? u.uSeed : null
      s.last = -1
      s.size = core.geometry.parameters?.radius ?? .46
      if (s.seed) return
      // Keep the moving water surface and its scene refraction. Replace
      // only the solid ice tips and the inner flame, never the host shell.
      if (faction === 'flame' || faction === 'tide' && core.geometry instanceof THREE.OctahedronGeometry) {
        s.original = m
        core.material = faction === 'flame' ? this.molten : this.ice
      }
      return
    }
  }

  // Flame, Tide and Gale usually burst through the plume renderer and
  // leave no ring mesh. Their last live position survives the removal.
  private finish(s: ReturnType<typeof slot>) {
    if (s.active && !s.seed && s.faction !== 'stone' && s.root) {
      const p = s.root.position.y > -100 ? s.root.position : s.previous
      this.point.set(p.x, surfaceAt(p.x,p.z), p.z)
      this.fx.impact(s.faction,this.point,2.2)
    }
    s.active = false
  }

  remove(root: THREE.Object3D) {
    for (let i=0;i<this.slots.length;i++) {
      const s = this.slots[i]
      if (s.root !== root) continue
      if (s.original && s.mesh) s.mesh.material = s.original
      this.finish(s)
      s.root = s.mesh = s.seed = s.original = null
      return
    }
  }

  update(dt: number, raid: CityDefense | null) {
    this.elapsed += dt
    const scatter = this.elapsed >= .032
    if (scatter) this.elapsed %= .032
    if (raid) {
      const { flying, impacts } = raid.walls.shots
      for (let i=0;i<flying.length;i++) {
        const { p, v, spec } = flying[i]
        if (spec.look === 'arrow' || spec.look === 'shard') continue
        this.fx.flight(spec.faction,p,v,spec.size,scatter)
      }
      if (impacts.length && impacts[0] !== this.lastImpact) {
        this.lastImpact = impacts[0]
        for (let i=0;i<impacts.length;i++) {
          const hit = impacts[i]
          if (hit.spec.look !== 'arrow' && hit.spec.look !== 'shard') this.fx.impact(hit.spec.faction,hit,hit.spec.radius)
        }
      }
      return
    }
    for (let i=0;i<this.shards.length;i++) {
      const mesh = this.shards[i]
      if (!mesh.visible) continue
      for (let k=0;k<mesh.count;k++) {
        this.point.fromArray(mesh.instanceMatrix.array,k*16+12)
        this.fx.flight('tide',this.point,this.forward,.19,scatter)
      }
    }
    for (let i=0;i<this.slots.length;i++) {
      const s = this.slots[i], o = s.root
      if (!o || !o.visible || o.position.y < -100) {
        if (s.active) this.finish(s)
        continue
      }
      if (s.seed) {
        if (s.last !== s.seed.value) {
          s.last = s.seed.value
          this.fx.impact(s.faction,s.mesh!.position,2.65)
        }
        continue
      }
      const p = o.position
      if (!s.active) {
        if (s.faction === 'stone') this.fx.impact('stone',this.point.set(p.x,surfaceAt(p.x,p.z),p.z),1.85)
        s.direction.copy(this.forward).applyQuaternion(o.quaternion)
      } else {
        this.direction.subVectors(p,s.previous)
        if (this.direction.lengthSq() > .00001) s.direction.copy(this.direction)
      }
      s.active = true
      s.previous.copy(p)
      this.fx.flight(s.faction,p,s.direction,Math.min(1.2,s.size * o.scale.x),scatter)
    }
  }

  dispose() {
    for (const s of this.slots) if (s.original && s.mesh) s.mesh.material = s.original
    this.restoreRounds()
    this.molten.dispose()
    this.ice.dispose()
    this.wind.dispose()
  }
}
