import * as THREE from 'three'
import { makeRng, type FactionId } from '../../bases/core/index.ts'
import { vertexShader, fragmentShader } from './shaders.ts'

export const ranks = 60, capacity = 18, lifetime = .78
const sizes = ranks + capacity * 5
const index: Record<FactionId, number> = { flame: 0, tide: 1, stone: 2, gale: 3 }

export class Field {
  readonly data = new Float32Array(sizes * 8)
  private readonly stream = new THREE.InstancedInterleavedBuffer(this.data, 8).setUsage(THREE.DynamicDrawUsage)
  private readonly geometry = new THREE.InstancedBufferGeometry()
  readonly mesh = new THREE.Mesh(this.geometry, new THREE.ShaderMaterial({
    vertexShader, fragmentShader, transparent: true, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  }))
  private readonly slots = new Float32Array(capacity * 7)
  private readonly random = makeRng(6321)
  private cursor = 0
  private count = 0
  private emitted = 0
  calm = false

  constructor() {
    const g = this.geometry
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1,-1,0, 1,-1,0, 1,1,0, -1,1,0], 3))
    g.setIndex([0,1,2, 0,2,3])
    g.setAttribute('anchor', new THREE.InterleavedBufferAttribute(this.stream, 4, 0))
    g.setAttribute('effect', new THREE.InterleavedBufferAttribute(this.stream, 4, 4))
    this.mesh.name = 'Battlefield backlight and impacts'
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 2
    this.clear()
  }

  clear() {
    this.cursor = this.count = this.emitted = this.geometry.instanceCount = 0
    this.slots.fill(0)
    this.mesh.visible = false
  }

  hit(f: FactionId, x: number, y: number, z: number, radius: number) {
    if (this.emitted >= 4) return
    const s = this.slots
    for (let i = 0; i < s.length; i += 7) {
      if (s[i+3] && s[i+4] < .12 && (x-s[i])**2 + (z-s[i+2])**2 < .64 && Math.abs(y-s[i+1]) < 1) return
    }
    const j = this.cursor * 7
    this.cursor = (this.cursor + 1) % capacity
    this.emitted++
    s[j] = x
    s[j+1] = y
    s[j+2] = z
    s[j+3] = Math.min(1.65, radius)
    s[j+4] = 0
    s[j+5] = index[f]
    s[j+6] = this.random() * 6.283
  }

  rank(f: FactionId, x: number, y: number, z: number, scale: number) {
    if (this.count < ranks) this.write(x,y,z,scale,0,index[f],-1,0)
  }

  private write(x: number,y: number,z: number,size: number,t: number,k: number,part: number,angle: number) {
    const d = this.data, i = this.count++ * 8
    d[i] = x
    d[i+1] = y
    d[i+2] = z
    d[i+3] = size
    d[i+4] = t
    d[i+5] = k
    d[i+6] = part
    d[i+7] = angle
  }

  flush(dt: number) {
    const s = this.slots
    for (let i = 0; i < s.length; i += 7) {
      if (!s[i+3]) continue
      const t = s[i+4] / lifetime
      if (t >= 1) {
        s[i+3] = 0
        continue
      }
      const parts = this.calm || t >= .56 ? 0 : 4
      for (let n = 0; n <= parts; n++) {
        this.write(s[i],s[i+1],s[i+2],s[i+3],this.calm ? .65+.35*t : t,s[i+5],n,s[i+6])
      }
      s[i+4] += dt
    }
    this.geometry.instanceCount = this.count
    this.mesh.visible = this.count > 0
    if (this.count) this.stream.needsUpdate = true
    this.count = this.emitted = 0
  }

  dispose() {
    this.mesh.removeFromParent()
    this.geometry.dispose()
    this.mesh.material.dispose()
  }
}
