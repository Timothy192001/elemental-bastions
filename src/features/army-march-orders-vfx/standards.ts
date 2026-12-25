// The squads' standards that answer an order: four poles with a swallow-tailed cloth and the order's sign on it, waved and
// then planted. One `InstancedMesh`, one draw call, in the scene from the raid's start with nothing in it.
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { FACTION_COLORS, type FactionId } from '../../bases/core/index.ts'
import { STANDARDS, waveAt, type Drill, type Wave } from './rules.ts'

/** m: the pole, and the cloth's width and height */
export const POLE = 4.4
const CLOTH = [2.1, 1.3] as const

const VERT = /* glsl */ `
  attribute float aPart; // 0 pole, 1 cloth
  uniform float uTime;
  uniform float uFlap;
  varying vec2 vAt;
  varying float vPart;
  varying float vShade;
  void main() {
    vAt = uv;
    vPart = aPart;
    vec3 p = position;
    float turn = float(gl_InstanceID) * 1.7;
    float k = aPart * uv.x;
    float a = uTime * 9.0 - uv.x * 6.0 + uv.y * 0.9 + turn;
    p.z += sin(a) * uFlap * k * 1.6;
    p.y -= k * k * 0.16;
    vShade = mix(1.0, 0.86 + 0.26 * cos(a), k);
    gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(p, 1.0);
  }
`

const FRAG = /* glsl */ `
  uniform vec3 uMain;
  uniform vec3 uDark;
  uniform vec3 uSign;
  uniform float uHold;
  varying vec2 vAt;
  varying float vPart;
  varying float vShade;
  void main() {
    vec3 c = uDark;
    if (vPart > 0.5) {
      vec2 p = vAt - vec2(0.0, 0.5);
      if (p.x > 0.74 + abs(p.y) * 0.52) discard;
      c = abs(p.y) > 0.43 || p.x < 0.05 ? uDark : uMain;
      // the order's sign: two chevrons that point on, or a wall
      p.x -= 0.4;
      float s = abs(p.x + abs(p.y) * 0.45 - 0.1);
      s = min(s, abs(p.x + abs(p.y) * 0.45 + 0.08));
      float charge = step(s, 0.045) * step(abs(p.y), 0.29);
      vec2 q = abs(p);
      float hold = step(q.x, 0.2) * step(q.y, 0.27) * step(0.05, abs(q.y - 0.1)) * step(0.02, abs(abs(p.x) - 0.1 * step(0.05, q.y)));
      c = mix(c, uSign, mix(charge, hold, uHold));
    }
    gl_FragColor = vec4(c * vShade, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

function shape(): THREE.BufferGeometry {
  const part = (g: THREE.BufferGeometry, v: number): THREE.BufferGeometry => {
    g.deleteAttribute('normal')
    return g.setAttribute('aPart', new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count).fill(v), 1))
  }
  const parts = [
    part(new THREE.CylinderGeometry(0.045, 0.065, POLE, 6).translate(0, POLE / 2, 0), 0),
    part(new THREE.ConeGeometry(0.11, 0.36, 6).translate(0, POLE + 0.16, 0), 0),
    part(new THREE.PlaneGeometry(CLOTH[0], CLOTH[1], 10, 2).translate(CLOTH[0] / 2 + 0.05, POLE - CLOTH[1] / 2 - 0.1, 0), 1),
  ]
  const all = mergeGeometries(parts)
  for (const p of parts) p.dispose()
  return all
}

export class Standards {
  readonly mesh: THREE.InstancedMesh<THREE.BufferGeometry, THREE.ShaderMaterial>
  readonly wave: Wave = { size: 0, roll: 0, pitch: 0, flap: 0 }
  private readonly m = new THREE.Matrix4()
  private readonly p = new THREE.Vector3()
  private readonly q = new THREE.Quaternion()
  private readonly e = new THREE.Euler()
  private readonly s = new THREE.Vector3()

  constructor(faction: FactionId) {
    const c = FACTION_COLORS[faction]
    const m = new THREE.ShaderMaterial({
      name: 'army-march-standards',
      uniforms: {
        uMain: { value: new THREE.Color(c.main) }, uDark: { value: new THREE.Color(c.dark) },
        // (Gale's own cloth is pale: its sign is dark)
        uSign: { value: new THREE.Color(faction === 'gale' ? c.dark : 0xfff3d6) }, uHold: { value: 0 }, uTime: { value: 0 }, uFlap: { value: 0 },
      },
      vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide,
    })
    this.mesh = new THREE.InstancedMesh(shape(), m, STANDARDS)
    this.mesh.name = 'army-march-standards'
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.mesh.count = 0
    this.mesh.frustumCulled = false
  }

  draw(drill: Drill, still: boolean): void {
    this.mesh.count = drill.call ? STANDARDS : 0
    if (!drill.call) return
    const { wave } = this
    const u = this.mesh.material.uniforms
    u.uTime.value = still ? 0 : drill.t
    u.uHold.value = drill.call === 'hold' ? 1 : 0
    for (let i = 0; i < STANDARDS; i++) {
      const s = drill.standards[i]
      waveAt(drill.call, Math.max(0, drill.t - (i >> 1) * 0.12), drill.light, still, wave)
      u.uFlap.value = wave.flap
      // (the two of a pair sweep towards each other and apart)
      this.q.setFromEuler(this.e.set(wave.pitch, 0, i & 1 ? wave.roll : -wave.roll))
      this.mesh.setMatrixAt(i, this.m.compose(this.p.set(s.x, s.y, s.z), this.q, this.s.setScalar(Math.max(1e-3, wave.size))))
    }
    this.mesh.instanceMatrix.needsUpdate = true
  }

  dispose(): void {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
    this.mesh.dispose()
  }
}
