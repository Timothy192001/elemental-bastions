import * as THREE from 'three'
import { waterMaterial } from './water-visuals.ts'

// Capture the target once. Moving after the rings appear is a valid escape.
export function iceFan(x: number, z: number, yaw: number) {
  const fx = Math.sin(yaw), fz = Math.cos(yaw)
  return [0,-1,1,-2,2,-3,3].map(i => {
    const depth = Math.abs(i) * 0.42 - 0.45
    return { x: x + i * 1.08 * fz + depth * fx, z: z - i * 1.08 * fx + depth * fz,
      start: 0.82 + 0.065 * Math.abs(i), height: 6.4 - Math.abs(i) * 0.94, lean: i * 0.105 }
  })
}

export class TideIce {
  private age = 0
  private struck = false
  private sites: ReturnType<typeof iceFan> = []
  private readonly root = new THREE.Group()
  private readonly crystal = new THREE.OctahedronGeometry(1)
  private readonly frost = waterMaterial('ice', false, false, 0.8)
  private readonly circle = new THREE.RingGeometry(0.76, 0.89, 32)
  private readonly warning = new THREE.MeshBasicMaterial({ color: 0x8ceaff, side: THREE.DoubleSide, transparent: true, depthWrite: false })
  private readonly pieces = Array.from({length: 7}, () => {
    const shard = new THREE.Mesh(this.crystal, this.frost)
    const ring = new THREE.Mesh(this.circle, this.warning)
    shard.castShadow = true
    ring.rotation.x = -Math.PI / 2
    this.root.add(shard, ring)
    return { shard, ring }
  })
  begin(scene: THREE.Scene, x: number, z: number, yaw: number, ground: (x:number,z:number)=>number) {
    this.age = 0
    this.struck = false
    this.sites = iceFan(x,z,yaw)
    this.sites.forEach((s,i) => {
      const {shard, ring} = this.pieces[i]
      ring.position.set(s.x,ground(s.x,s.z)+0.09,s.z)
      ring.visible = true
      shard.position.copy(ring.position)
      shard.visible = false
      shard.rotation.set(0.12,yaw,-s.lean,'YXZ')
    })
    scene.add(this.root)
  }
  clear() {
    this.root.removeFromParent()
    this.sites = []
  }
  step(dt: number, target: {x:number,z:number,radius:number,mv:{y:number}}, burst: (x:number,z:number)=>void) {
    if (!this.sites.length) return false
    this.age += dt
    this.warning.opacity = 0.69 + Math.sin(this.age * 22) * 0.29
    let hit = false
    this.sites.forEach((s,i) => {
      const {shard,ring} = this.pieces[i]
      const t = this.age - s.start
      if (t < 0) return
      if (ring.visible) burst(s.x,s.z)
      ring.visible = false
      shard.visible = true
      const h = s.height * Math.min(1,t / 0.19) * Math.min(1,Math.max(0,(2.4-t)/0.48))
      shard.scale.set(0.98,h * 0.75,0.81)
      shard.position.y = ring.position.y + h * 0.25
      if (!this.struck && t <= 0.25 && target.mv.y < h &&
          Math.hypot(target.x-s.x,target.z-s.z) < 0.88 + target.radius) hit = this.struck = true
    })
    if (this.age > 3.5) this.clear()
    return hit
  }
}

// Static barricade with the same local X axis as the game's span collider.
export function iceBarricade() {
  const wall = new THREE.Group()
  const material = waterMaterial('ice', false, false, 0.82)
  const slab = new THREE.BoxGeometry(0.78,1,0.68)
  const tip = new THREE.ConeGeometry(0.53,1,4)
  for (let i=-5;i<=5;i++) {
    const h = 3.65 + 0.46 * Math.cos(i * 2.5)
    const block = new THREE.Mesh(slab,material)
    block.position.set(i*0.75,h/2,0)
    block.scale.y = h
    const peak = new THREE.Mesh(tip,material)
    peak.position.set(i*0.75,h+0.44,0)
    peak.rotation.y = Math.PI/4
    block.castShadow = peak.castShadow = true
    wall.add(block,peak)
  }
  return wall
}
