import * as THREE from 'three'
import { makeRng } from '../../bases/core/index.ts'
import type { Tier } from '../../bases/integration/stage3/siege-world.ts'
import { rockDetail } from '../../game/nature.ts'
import { noise, smooth } from './plan.ts'

// Use the hour's fog colour but bring the haze forward on the landscape
// alone. Towers and troops keep the host's contrast and sight range.
function air(m: THREE.MeshLambertMaterial, forest: boolean) {
  m.customProgramCacheKey = () => forest ? 'march-pines' : 'march-hills'
  m.onBeforeCompile = shader => {
    if (!forest) {
      shader.uniforms.hillGrain = rockDetail().tPatch
      shader.vertexShader = 'varying vec2 vSlope;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvSlope=position.xz;')
      shader.fragmentShader = 'varying vec2 vSlope; uniform sampler2D hillGrain;\n' + shader.fragmentShader.replace('#include <color_fragment>', `
        #include <color_fragment>
        float grass = texture2D(hillGrain,vSlope*0.038).r;
        float scrub = texture2D(hillGrain,vSlope*0.011+0.19).r;
        diffuseColor.rgb *= 0.56 + grass*0.42 + scrub*0.46;
      `)
    }
    shader.fragmentShader = shader.fragmentShader.replace('#include <fog_fragment>', `
      #include <fog_fragment>
      #ifdef USE_FOG
        float mist = 0.26*smoothstep(45.,145.,vFogDepth) + 0.51*smoothstep(122.,345.,vFogDepth);
        gl_FragColor.rgb = mix(gl_FragColor.rgb,fogColor,mist);
      #endif
    `)
  }
}

// A flat, branched crown in two tones with a dark foot. No alpha sorting,
// transparent fringes or moving cards. Every cluster faces into the valley.
function pine() {
  const pos: number[] = [], col: number[] = []
  const rng = makeRng(873)
  function leaf(x: number, y: number, light: number) {
    pos.push(x, y, 0)
    col.push(light * 0.78, light, light * 0.84)
  }
  leaf(-0.026, -0.06, 0.2)
  leaf(0.026, -0.06, 0.2)
  leaf(0, 0.14, 0.35)
  // Each fan shares a full edge with the next one. Overlapping coplanar
  // branches would flicker as the camera moves.
  for (const side of [-1, 1]) {
    let inner = 0
    for (let i = 0; i < 6; i++) {
      const y = 0.14 + i * 0.14
      const w = side * (0.26 - i * 0.036) * (rng() * 0.36 + 0.82)
      const tip = y + 0.06 * rng() - 0.042
      const neck = i === 5 ? 0 : w * (0.34 + rng() * 0.26)
      const light = 0.28 + i * 0.084 + (side === 1 ? 0.18 : 0)
      if (inner) {
        leaf(0, y, light * 0.63)
        leaf(inner, y, light)
        leaf(0, y + 0.14, light + 0.08)
      }
      leaf(inner, y, light * 0.74)
      leaf(w, tip, light)
      leaf(0, y + 0.14, light + 0.17)
      if (neck) {
        leaf(0, y + 0.14, light + 0.17)
        leaf(w, tip, light)
        leaf(neck, y + 0.14, light + 0.12)
      }
      inner = neck
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  g.computeVertexNormals()
  return g
}

export const TREES = { low: 470, medium: 920, high: 1380 }
export function rings(seed: number, floor: (x: number, z: number) => number, tier: Tier) {
  const rng = makeRng(seed + 11), hill = noise(seed + 8)
  const pos: number[] = [], col: number[] = [], index: number[] = []
  const grass = new THREE.Color(0x898444), pinewood = new THREE.Color(0x344d37)
  const rock = new THREE.Color(0x71675c), tint = new THREE.Color()
  const segments = tier === 'low' ? 36 : tier === 'medium' ? 54 : 72
  const stride = segments * 4
  const bands = [0, 3, 6, 10, 14, 19, 24, 30, 37, 45, 54, 65, 78, 93, 111, 133, 159, 190, 225, 265]
  // Nested rectangles around the actual playable strip. Share every corner
  // and grow cell widths as well as depths. Sink the first ring under the
  // host ground, well outside the limits on hero and squad movement.
  for (let j = 0; j < bands.length; j++) {
    const d = bands[j], wide = 61 + d, long = 111 + d
    for (let k = 0; k < stride; k++) {
      const side = Math.floor(k / segments), u = (k % segments) * 2 / segments - 1
      const x = wide * (side === 0 ? u : side === 1 ? 1 : side === 2 ? -u : -1)
      const z = long * (side === 0 ? -1 : side === 1 ? u : side === 2 ? 1 : -u) - 64
      const ripple = hill(x * 0.084, z * 0.084), roll = hill(x / 31, z / 31), peak = hill(x / 74, z / 74)
      const head = smooth((z + 65) / 90)
      const above = smooth(d / 27) * (5 + head * 5 + ripple * 2.5 + roll * 10)
        + smooth((d - 26) / 60) * (13 + roll * 13 + peak * 20)
        + smooth((d - 92) / 103) * (21 + peak * 45 + roll * 22)
      const base = floor(x, z)
      const y = (base - 0.75) * (1 - smooth(d / 52)) + above
      pos.push(x, y, z)
      tint.copy(grass).lerp(pinewood, smooth(0.42 + roll + ripple * 0.5 + d / 260))
        .lerp(rock, smooth((y - 16) / 35 + ripple * 0.65)).multiplyScalar(0.94 + 0.26 * ripple + 0.32 * peak)
      // Let the host grass show through the first metres of lift. The
      // back rim must be fully opaque before the original map runs out.
      const seam = smooth((y - base - 0.12) / 2.6)
      col.push(tint.r, tint.g, tint.b, Math.max(seam, smooth((Math.max(Math.abs(x), Math.abs(z)) - 176) / 10)))
      if (!j) continue
      const a = j * stride + k, b = j * stride + (k + 1) % stride
      index.push(a - stride, b - stride, a, a, b - stride, b)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4))
  g.setIndex(index)
  g.computeVertexNormals()
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, depthWrite: true })
  air(mat, false)
  const hills = new THREE.Mesh(g, mat)
  hills.name = 'Outer slopes'
  hills.renderOrder = -10
  const leaves = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })
  air(leaves, true)
  const trees = new THREE.InstancedMesh(pine(), leaves, TREES[tier])
  trees.name = 'Wood line'
  // Barycentric roots on the actual triangles, with gaps between groves.
  const root = new THREE.Vector3(), matrix = new THREE.Matrix4()
  for (let i = 0; i < TREES[tier];) {
    const k = Math.floor(rng() * stride), j = 4 + Math.floor(rng() * 11)
    const count = 4 + Math.floor(12 * rng())
    for (let b = 0; b < count && i < TREES[tier]; b++, i++) {
      const t = ((j + Math.floor(rng() * 2)) * stride + (k + Math.floor(rng() * 4)) % stride) * 6 + (rng() < 0.5 ? 0 : 3)
      let u = rng(), v = rng()
      if (u + v > 1) { u = 1 - u; v = 1 - v }
      root.set(0, 0, 0)
      for (let l = 0; l < 3; l++) {
        const p = index[t + l] * 3, weight = l === 0 ? u : l === 1 ? v : 1 - u - v
        root.x += pos[p] * weight
        root.y += pos[p + 1] * weight
        root.z += pos[p + 2] * weight
      }
      const h = 4 + rng() * 9
      matrix.makeRotationY(Math.atan2(-root.x, -64 - root.z) + rng() * 0.6 - 0.3)
      matrix.scale(new THREE.Vector3(h * (0.54 + rng() * 0.53), h, 1)).setPosition(root)
      trees.setMatrixAt(i, matrix)
      trees.setColorAt(i, tint.setHex(rng() < 0.72 ? 0x394e38 : 0x606635).multiplyScalar(0.65 + rng() * 0.64))
    }
  }
  return { hills, trees }
}
