// Footprints and drag marks on the ground (MASTER_PLAN 3.4). One instanced mesh of flat quads laid on
// the terrain; each mark remembers when it was made and the shader fades it (tracks.ts). Marks are
// reused oldest-first, so there is never more than TRACKS.maxMarks and nothing is created in play.
// The fade is worked out here each frame (one number per mark) and handed to the shader.
import * as THREE from 'three'
import { TRACKS, markAlpha, type Mark } from './tracks.ts'
import { HAZARDS, inMoat, surfaceAt } from './terrain.ts'
import { decalCap, nextSlot, type DecalTier } from './decals.ts'

function markAtlas(): THREE.CanvasTexture {
  // left half: a boot print (sole and heel); right half: a soft scuffed streak
  const c = document.createElement('canvas')
  c.width = 128
  c.height = 64
  const g = c.getContext('2d') as CanvasRenderingContext2D
  g.clearRect(0, 0, 128, 64)
  const blur = (x: number, y: number, rx: number, ry: number, a: number) => {
    const grd = g.createRadialGradient(x, y, 0, x, y, Math.max(rx, ry))
    grd.addColorStop(0, `rgba(255,255,255,${a})`)
    grd.addColorStop(0.78, `rgba(255,255,255,${a})`)
    grd.addColorStop(1, 'rgba(255,255,255,0)')
    g.save()
    g.translate(x, y)
    g.scale(rx / Math.max(rx, ry), ry / Math.max(rx, ry))
    g.translate(-x, -y)
    g.fillStyle = grd
    g.beginPath()
    g.arc(x, y, Math.max(rx, ry), 0, Math.PI * 2)
    g.fill()
    g.restore()
  }
  // sole toward the top (direction of travel), heel at the bottom
  // (the shapes fill most of their half so they keep their strength when the texture is shrunk)
  blur(32, 22, 22, 22, 1)
  blur(32, 51, 17, 13, 1)
  // streak: a few parallel scrapes
  blur(96, 32, 28, 31, 0.6)
  for (let i = 0; i < 7; i++) {
    const x = 70 + i * 7 + Math.random() * 3
    g.fillStyle = `rgba(255,255,255,${0.6 + Math.random() * 0.4})`
    g.fillRect(x, 3 + Math.random() * 5, 3 + Math.random() * 3, 54 + Math.random() * 5)
  }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  // no blurred smaller copies: seen at a low angle they average each small print away to nothing
  t.generateMipmaps = false
  t.minFilter = THREE.LinearFilter
  return t
}

export class GroundMarks {
  private readonly mesh: THREE.InstancedMesh
  private readonly birth = new Float32Array(TRACKS.maxMarks).fill(-1000)
  private readonly alpha: THREE.InstancedBufferAttribute
  private readonly kind: THREE.InstancedBufferAttribute
  private next = 0
  // Step 63: slots used on this tier
  private cap = TRACKS.maxMarks
  /** Marks laid since the last clear (for tests). */
  laid = { foot: 0, drag: 0, skipped: 0 }
  private readonly m = new THREE.Matrix4()
  private readonly q = new THREE.Quaternion()
  private readonly qYaw = new THREE.Quaternion()
  private readonly n = new THREE.Vector3()
  private readonly up = new THREE.Vector3(0, 1, 0)
  private readonly p = new THREE.Vector3()
  private readonly s = new THREE.Vector3()

  constructor(scene: THREE.Scene) {
    const n = TRACKS.maxMarks
    const geo = new THREE.PlaneGeometry(1, 1)
    geo.rotateX(-Math.PI / 2)
    // the plane's top edge (v = 1) faces -z after the turn; flip so the sole points along +z (travel)
    geo.rotateY(Math.PI)
    this.alpha = new THREE.InstancedBufferAttribute(new Float32Array(n), 1)
    this.kind = new THREE.InstancedBufferAttribute(new Float32Array(n), 1)
    this.alpha.setUsage(THREE.DynamicDrawUsage)
    this.kind.setUsage(THREE.DynamicDrawUsage)
    geo.setAttribute('aAlpha', this.alpha)
    geo.setAttribute('aKind', this.kind)
    // A mark only darkens the ground under it (result = ground x (1 - strength)), so it reads the
    // same in any light; a lit dark material picked up the sky's reflection and vanished.
    const mat = new THREE.MeshBasicMaterial({
      map: markAtlas(),
      transparent: true,
      depthWrite: false,
      fog: false,
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.ZeroFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -4,
    })
    mat.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aAlpha;\nattribute float aKind;\nvarying float vMarkA;\nvarying float vKind;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMarkA = aAlpha;\nvKind = aKind;')
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vMarkA;\nvarying float vKind;')
        .replace(
          '#include <map_fragment>',
          `vec2 muv = vec2(vMapUv.x * 0.5 + vKind * 0.5, vMapUv.y);
          float shape = texture2D(map, muv).a;
          diffuseColor.a *= shape * vMarkA * mix(0.55, 0.45, vKind);`,
        )
    }
    this.mesh = new THREE.InstancedMesh(geo, mat, n)
    this.m.makeScale(0, 0, 0)
    for (let i = 0; i < n; i++) this.mesh.setMatrixAt(i, this.m)
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 1
    scene.add(this.mesh)
  }

  /** Lay a mark (skipped in water and on lava / ice pools). */
  add(mark: Mark, time: number): void {
    if (inMoat(mark.x, mark.z, 3) || HAZARDS.some((h) => Math.hypot(mark.x - h.x, mark.z - h.z) < h.r + 0.5)) {
      this.laid.skipped++
      return
    }
    this.laid[mark.kind]++
    const y = surfaceAt(mark.x, mark.z)
    // lie on the slope: normal from the height either side
    const e = 0.4
    this.n.set(surfaceAt(mark.x - e, mark.z) - surfaceAt(mark.x + e, mark.z), 2 * e, surfaceAt(mark.x, mark.z - e) - surfaceAt(mark.x, mark.z + e)).normalize()
    this.q.setFromUnitVectors(this.up, this.n)
    this.qYaw.setFromAxisAngle(this.up, mark.yaw)
    this.q.multiply(this.qYaw)
    const foot = mark.kind === 'foot'
    this.p.set(mark.x, y + 0.03, mark.z)
    this.s.set(foot ? 0.2 : 0.45, 1, foot ? 0.36 : mark.len + 0.25)
    this.m.compose(this.p, this.q, this.s)
    const i = this.next % this.cap
    this.next = nextSlot(i, this.cap)
    this.mesh.setMatrixAt(i, this.m)
    this.birth[i] = time
    this.kind.setX(i, foot ? 0 : 1)
    this.mesh.instanceMatrix.needsUpdate = true
    this.kind.needsUpdate = true
  }

  /** Step 63: use a tier's share of the pool. */
  setTier(tier: DecalTier): void {
    this.cap = decalCap(TRACKS.maxMarks, tier)
  }

  update(time: number): void {
    const a = this.alpha.array as Float32Array
    let changed = false
    for (let i = 0; i < a.length; i++) {
      const v = markAlpha(time - this.birth[i])
      if (v !== a[i]) {
        a[i] = v
        changed = true
      }
    }
    if (changed) this.alpha.needsUpdate = true
  }

  /** Clear every mark (new match). */
  clear(): void {
    this.laid = { foot: 0, drag: 0, skipped: 0 }
    this.birth.fill(-1000)
  }
}
