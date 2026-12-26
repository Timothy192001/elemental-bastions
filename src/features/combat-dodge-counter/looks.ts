// The open counter as it looks: a ring of light at the hero's feet that runs out like a clock, and a soft shine rising off
// it. One mesh, one draw call while it shows, no light; its program is made behind the first seconds of a match (`warm`).
// The dust is the game's own (`plumes`).
import * as THREE from 'three'
import { plumes } from '../../game/plumes.ts'

const VERT = /* glsl */ `
attribute float aWall;
varying vec2 vAt;
varying float vUp;
varying float vWall;
varying float vFace;
uniform float uSpread;
void main() {
  vAt = position.xz;
  vUp = position.y;
  vWall = aWall;
  vec3 p = position;
  p.xz *= uSpread;
  vec4 at = modelViewMatrix * vec4(p, 1.0);
  // (how squarely the shine faces the eye: it fades towards its sides, or it would look like a tube of glass)
  vFace = abs(dot(normalize(normalMatrix * vec3(position.x, 0.0, position.z + 1e-4)), normalize(at.xyz)));
  gl_Position = projectionMatrix * at;
}`

const FRAG = /* glsl */ `
uniform vec3 uColor;
uniform float uShare;
uniform float uGlow;
varying vec2 vAt;
varying float vUp;
varying float vWall;
varying float vFace;
void main() {
  float a;
  // (0 behind the hero, both ways round to 1 in front: the ring closes evenly)
  float round_ = abs(atan(vAt.x, -vAt.y)) / 3.14159265;
  float lit = 1.0 - smoothstep(uShare - 0.02, uShare + 0.02, round_);
  if (vWall > 0.5) {
    float h = 1.0 - clamp(vUp / 1.3, 0.0, 1.0);
    a = h * h * vFace * vFace * 0.3 * (0.35 + 0.65 * lit);
  } else {
    float r = length(vAt);
    float line = 1.0 - smoothstep(0.0, 0.05, abs(r - 1.12));
    float soft = 1.0 - smoothstep(0.0, 0.3, abs(r - 1.12));
    a = line * (0.12 + 0.88 * lit) + soft * soft * 0.3 * lit;
  }
  a = clamp(a * uGlow, 0.0, 1.0);
  if (a < 0.004) discard;
  // (premultiplied: it covers a little and shines on top, so it is seen by day too)
  gl_FragColor = vec4(mix(uColor, vec3(1.0), 0.15) * a * 2.0, a * 0.5);
}`

/** seconds the ring takes to fly apart once the counter is spent, or to fade when it was not */
const END = 0.22

/** What the dust is made of. */
const DUST = { puffs: 7, calm: 3, colour: 0xa8967a } as const

function shape(): THREE.BufferGeometry {
  const flat = new THREE.PlaneGeometry(3, 3).rotateX(-Math.PI / 2).toNonIndexed()
  const wall = new THREE.CylinderGeometry(0.95, 1.1, 1.3, 28, 1, true).translate(0, 0.65, 0).toNonIndexed()
  const join = (name: string): Float32Array => new Float32Array([...flat.getAttribute(name).array, ...wall.getAttribute(name).array])
  const geo = new THREE.BufferGeometry()
  const n = flat.getAttribute('position').count
  geo.setAttribute('position', new THREE.BufferAttribute(join('position'), 3))
  geo.setAttribute('aWall', new THREE.BufferAttribute(new Float32Array(n + wall.getAttribute('position').count).fill(1, n), 1))
  flat.dispose()
  wall.dispose()
  return geo
}

export class CounterLooks {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>
  private readonly ground: (x: number, z: number) => number
  private readonly normal = new THREE.Vector3()
  private ending = 0
  private spent = false
  private t = 0
  /** where the slope was last looked at: again only after a step (the ground is dear to ask, and this runs every frame) */
  private slopeX = Infinity
  private slopeZ = 0

  constructor(scene: THREE.Object3D, ground: (x: number, z: number) => number) {
    this.ground = ground
    this.mesh = new THREE.Mesh(shape(), new THREE.ShaderMaterial({
      name: 'combat-dodge-counter', vertexShader: VERT, fragmentShader: FRAG,
      uniforms: { uColor: { value: new THREE.Color() }, uShare: { value: 1 }, uGlow: { value: 0 }, uSpread: { value: 1 } },
      transparent: true, premultipliedAlpha: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
      polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
    }))
    this.mesh.name = 'combat-dodge-counter'
    this.mesh.frustumCulled = false
    this.mesh.visible = false
    scene.add(this.mesh)
  }

  /** The program made ahead of time, as for the picture the game draws its field into. */
  async warm(renderer: THREE.WebGLRenderer, camera: THREE.Camera, scene: THREE.Scene): Promise<void> {
    const target = new THREE.WebGLRenderTarget(1, 1)
    const was = renderer.getRenderTarget()
    let made: Promise<unknown> | null = null
    try {
      renderer.setRenderTarget(target)
      made = renderer.compileAsync(this.mesh, camera, scene)
    } finally {
      renderer.setRenderTarget(was)
    }
    await made
    target.dispose()
  }

  open(colour: number): void {
    this.mesh.material.uniforms.uColor.value.setHex(colour)
    this.mesh.visible = true
    this.ending = 0
    this.t = 0
    this.slopeX = Infinity
  }

  close(spent: boolean): void {
    if (!this.mesh.visible || this.ending > 0) return
    this.spent = spent
    this.ending = END
  }

  /** Dust thrown from the feet at (x, z), back against the way (dirX, dirZ) the dodge goes. */
  dust(x: number, z: number, dirX: number, dirZ: number, calm: boolean): void {
    const p = plumes()
    if (!p) return
    const y = this.ground(x, z)
    const n = p.count(calm ? DUST.calm : DUST.puffs)
    for (let i = 0; i < n; i++) {
      // a fan of about 50 degrees to each side, quickest in the middle
      const s = n > 1 ? (i / (n - 1)) * 2 - 1 : 0
      const a = Math.atan2(-dirX, -dirZ) + s * 0.85
      const v = 3.4 - 1.3 * Math.abs(s)
      p.smoke(x + dirX * 0.2, y + 0.14, z + dirZ * 0.2, Math.sin(a) * v, 0.45 + 0.25 * (i % 2), Math.cos(a) * v, 0.55, 0.62, y, DUST.colour, 0.42, 0.25)
    }
  }

  /** Once a frame. (x, y, z): the hero's feet. */
  update(dt: number, share: number, x: number, y: number, z: number, yaw: number, calm: boolean): void {
    const { mesh, ground } = this
    if (!mesh.visible) return
    const u = mesh.material.uniforms
    this.t += dt
    if (this.ending > 0) {
      this.ending -= dt
      if (this.ending <= 0) return this.clear()
      const k = this.ending / END
      u.uGlow.value = k * (this.spent ? 1.5 : 0.5)
      if (this.spent) {
        u.uShare.value = 1.1
        u.uSpread.value = calm ? 1 : 1 + (1 - k) * 0.9
      }
    } else {
      u.uShare.value = share * 1.04
      u.uSpread.value = calm ? 1 : 1 + 0.5 * Math.max(0, 1 - this.t / 0.14)
      u.uGlow.value = Math.min(1, this.t / 0.07) * (calm ? 0.8 : 0.9 + 0.1 * Math.sin(this.t * 14))
    }
    // laid along the slope it stands on
    if (Math.abs(x - this.slopeX) + Math.abs(z - this.slopeZ) > 0.4) {
      this.slopeX = x
      this.slopeZ = z
      this.normal.set(ground(x - 0.8, z) - ground(x + 0.8, z), 1.6, ground(x, z - 0.8) - ground(x, z + 0.8)).normalize()
    }
    mesh.quaternion.setFromUnitVectors(UP, this.normal)
    mesh.rotateY(yaw)
    mesh.position.set(x, y + 0.05, z)
  }

  clear(): void {
    this.mesh.visible = false
    this.ending = 0
  }

  dispose(): void {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
  }
}

const UP = new THREE.Vector3(0, 1, 0)
