// Look plan Step 30.2: the tall banners officers and squad leaders carry (rules in squad-banners.ts).
// Two instanced meshes, always in the scene (count 0 when none), one shader each, so nothing compiles mid-match:
// a dark pole with a crossbar, and the flag in the side's colour, rippled by the world wind and streaming back
// with the carrier's speed in the vertex shader.
import * as THREE from 'three'
import { STORM, WIND_GLSL } from './wind.ts'
import { SQUAD_BANNER } from './squad-banners.ts'

const B = SQUAD_BANNER

export class SquadBanners {
  readonly poles: THREE.InstancedMesh
  readonly flags: THREE.InstancedMesh
  private readonly stream: THREE.InstancedBufferAttribute
  private readonly wind = { value: 0 }
  private n = 0
  private readonly m = new THREE.Matrix4()
  private readonly q = new THREE.Quaternion()
  private readonly p = new THREE.Vector3()
  private readonly s = new THREE.Vector3()
  private readonly c = new THREE.Color()
  private static readonly UP = new THREE.Vector3(0, 1, 0)

  constructor(scene: THREE.Scene) {
    // pole: unit height (scaled per banner), with a crossbar at the top reaching over the flag
    const pole = new THREE.CylinderGeometry(0.022, 0.028, 1, 5, 1, true)
    pole.translate(0, 0.5, 0)
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x2e2419, roughness: 0.7 })
    poleMat.customProgramCacheKey = () => 'eb-squad-pole'
    this.poles = new THREE.InstancedMesh(pole, poleMat, B.max)

    const flag = new THREE.PlaneGeometry(B.w, B.h, 4, 5)
    flag.translate(B.w / 2 + 0.02, -B.h / 2 - 0.04, 0)
    const bar = new THREE.BoxGeometry(B.w + 0.08, 0.035, 0.035)
    bar.translate(B.w / 2, 0, 0)
    // the bar's uv.x is 0 so it never ripples (it still turns with the flag)
    const buv = bar.getAttribute('uv') as THREE.BufferAttribute
    for (let i = 0; i < buv.count; i++) buv.setXY(i, 0, 1)
    const flagGeo = mergeTwo(flag, bar)
    this.stream = new THREE.InstancedBufferAttribute(new Float32Array(B.max), 1)
    flagGeo.setAttribute('aStream', this.stream)
    const flagMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82, side: THREE.DoubleSide })
    const wind = this.wind
    flagMat.onBeforeCompile = (sh) => {
      sh.uniforms.uWind = wind
      sh.uniforms.uStorm = STORM
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>\nuniform float uWind;\nattribute float aStream;\n${WIND_GLSL}`)
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          {
            vec2 at = vec2(instanceMatrix[3].x, instanceMatrix[3].z);
            float g = ebGust(at, uWind);
            float c = uv.x;
            float ph = uWind * 5.5 + at.x * 0.7 + at.y * 0.53;
            // swing round the pole towards the back as the carrier runs, then the ripple
            float a = aStream * 1.3 + (0.12 + g * 0.25) * sin(ph * 0.31);
            vec2 xz = vec2(transformed.x * cos(a), -transformed.x * sin(a));
            transformed.x = xz.x;
            transformed.z += xz.y + sin(ph - c * 6.0) * c * (0.05 + g * 0.07 + aStream * 0.05);
          }`,
        )
    }
    flagMat.customProgramCacheKey = () => 'eb-squad-flag'
    this.flags = new THREE.InstancedMesh(flagGeo, flagMat, B.max)
    // instance colours exist from the start (the program never changes)
    for (let i = 0; i < B.max; i++) this.flags.setColorAt(i, this.c.setHex(0xffffff))
    for (const mesh of [this.poles, this.flags]) {
      mesh.count = 0
      mesh.frustumCulled = false
      mesh.castShadow = false
      mesh.receiveShadow = true
      mesh.name = mesh === this.poles ? 'squad-banner-poles' : 'squad-banner-flags'
      scene.add(mesh)
    }
  }

  begin(): void {
    this.n = 0
  }

  /** A banner on a soldier's back: ground point (x, y, z), body yaw, body scale, pole height, colour, stream 0..1. */
  add(x: number, y: number, z: number, yaw: number, scale: number, pole: number, color: number, stream: number): void {
    if (this.n >= B.max) return
    const i = this.n++
    const sn = Math.sin(yaw)
    const cs = Math.cos(yaw)
    // body-local (side, back) to world: forward is (sin yaw, cos yaw), right is (cos yaw, -sin yaw)
    const lx = B.side * scale
    const lz = -B.back * scale
    const wx = x + lx * cs + lz * sn
    const wz = z - lx * sn + lz * cs
    this.q.setFromAxisAngle(SquadBanners.UP, yaw)
    this.m.compose(this.p.set(wx, y, wz), this.q, this.s.set(scale, pole * scale, scale))
    this.poles.setMatrixAt(i, this.m)
    this.m.compose(this.p.set(wx, y + pole * scale, wz), this.q, this.s.set(scale, scale, scale))
    this.flags.setMatrixAt(i, this.m)
    this.flags.setColorAt(i, this.c.setHex(color))
    this.stream.setX(i, stream)
  }

  end(time: number): void {
    this.wind.value = time
    this.poles.count = this.n
    this.flags.count = this.n
    if (!this.n) return
    this.poles.instanceMatrix.needsUpdate = true
    this.flags.instanceMatrix.needsUpdate = true
    if (this.flags.instanceColor) this.flags.instanceColor.needsUpdate = true
    this.stream.needsUpdate = true
  }

  clear(): void {
    this.n = 0
    this.poles.count = 0
    this.flags.count = 0
  }

  get count(): number {
    return this.n
  }
}

/** Two geometries (position, normal, uv) joined into one. */
function mergeTwo(a: THREE.BufferGeometry, b: THREE.BufferGeometry): THREE.BufferGeometry {
  const A = a.index ? a.toNonIndexed() : a
  const Bg = b.index ? b.toNonIndexed() : b
  const out = new THREE.BufferGeometry()
  for (const name of ['position', 'normal', 'uv']) {
    const x = A.getAttribute(name) as THREE.BufferAttribute
    const y = Bg.getAttribute(name) as THREE.BufferAttribute
    const arr = new Float32Array(x.array.length + y.array.length)
    arr.set(x.array as Float32Array, 0)
    arr.set(y.array as Float32Array, x.array.length)
    out.setAttribute(name, new THREE.BufferAttribute(arr, x.itemSize))
  }
  return out
}
