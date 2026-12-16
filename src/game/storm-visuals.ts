// Harmony Storm looks (MASTER_PLAN 9.6): the bubble of wind round the Harmonist, the bands of air
// racing round it, and the orbit: rocks, fireballs and water orbs on three tilted rings. Every element
// is one instanced mesh, which also draws its pieces in flight, so the whole storm costs a handful of
// draw calls. The rules (where each piece is, when it fires) are in storm.ts; storm-run.ts says where.
import * as THREE from 'three'
import { rockGeometry, rockMaterial } from './earth-visuals.ts'
import { waterMaterial } from './water-visuals.ts'
import { ARCS, STORM, type OrbitEl } from './storm.ts'

/** Instances per element: the four in orbit plus pieces in flight or diving in the slam. */
export const SLOTS = 12

// The bubble: clear air you only see at its edge, where swirling streaks of wind catch the light and
// the four element colours drift round the rim. Additive and faint.
function bubbleMaterial(inner: boolean): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uLevel: { value: 0 }, uFlash: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec3 vN;
      varying vec3 vV;
      varying vec3 vP;
      void main() {
        vP = position;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal);
        vV = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uLevel;
      uniform float uFlash;
      varying vec3 vN;
      varying vec3 vV;
      varying vec3 vP;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
      }
      void main() {
        vec3 p = normalize(vP);
        float lon = atan(p.z, p.x);
        float lat = asin(clamp(p.y, -1.0, 1.0));
        float spin = uTime * ${inner ? '-1.7' : '1.15'};
        // streaks of wind wrapping round, leaning like a whirlwind
        vec2 q = vec2((lon + spin + lat * 0.9) * 2.6, lat * 7.0);
        float n = noise(q) * 0.65 + noise(q * 2.7 + 3.1) * 0.35;
        float streak = smoothstep(0.55, 0.9, n);
        float fres = pow(1.0 - abs(dot(vN, vV)), 2.4);
        // the four colours drift round the rim
        float h = lon / 6.2831853 + uTime * 0.05;
        vec3 earth = vec3(0.45, 1.0, 0.42);
        vec3 fire = vec3(1.0, 0.48, 0.18);
        vec3 water = vec3(0.3, 0.68, 1.0);
        vec3 air = vec3(0.92, 0.96, 1.0);
        float s = fract(h) * 4.0;
        vec3 tint = s < 1.0 ? mix(air, fire, s) : s < 2.0 ? mix(fire, earth, s - 1.0) : s < 3.0 ? mix(earth, water, s - 2.0) : mix(water, air, s - 3.0);
        vec3 c = mix(vec3(0.85, 0.93, 1.0), tint, 0.55 * fres);
        float a = (fres * ${inner ? '0.3' : '0.62'} + streak * (0.16 + 0.7 * fres)) * uLevel + uFlash * fres * 0.8;
        if (a < 0.004) discard;
        gl_FragColor = vec4(c * a, a);
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: inner ? THREE.BackSide : THREE.FrontSide,
  })
}

// Bands of moving air round the bubble: bright dashes that race along thin rings.
function bandMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uLevel: { value: 0 } },
    vertexShader: /* glsl */ `
      attribute float aBand;
      varying vec2 vUv;
      varying float vBand;
      void main() {
        vUv = uv;
        vBand = aBand;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uLevel;
      varying vec2 vUv;
      varying float vBand;
      void main() {
        float u = fract(vUv.x * (2.0 + vBand) - uTime * (0.9 + vBand * 0.35));
        float dash = smoothstep(0.0, 0.55, u) * (1.0 - smoothstep(0.55, 1.0, u));
        float across = 1.0 - abs(vUv.y - 0.5) * 2.0;
        float a = dash * dash * across * uLevel * 0.85;
        if (a < 0.004) discard;
        gl_FragColor = vec4(vec3(0.9, 0.96, 1.0) * a, a);
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  })
}

// The downdraught under him: a ring of dust and flattened grass spiralling in, normal-blended so it
// reads as dust, not light.
function groundMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uLevel: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec2 vP;
      void main() {
        vP = position.xz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uLevel;
      varying vec2 vP;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
      }
      void main() {
        float r = length(vP);
        float a = atan(vP.y, vP.x);
        // spiral arms of dust turning inward
        vec2 q = vec2(a * 3.0 + log(r + 0.3) * 4.0 - uTime * 2.4, r * 1.3);
        float n = noise(q * vec2(1.0, 2.0)) * 0.7 + noise(q * 3.1) * 0.3;
        float ring = smoothstep(0.9, 1.8, r) * (1.0 - smoothstep(3.0, 4.4, r));
        float alpha = smoothstep(0.45, 0.85, n) * ring * uLevel * 0.5;
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(vec3(0.74, 0.68, 0.56), alpha);
      }`,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  })
}

// A fireball: a white-hot core under a shell of licking flame.
function fireCoreMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    vertexShader: /* glsl */ `
      varying float vFace;
      varying vec3 vP;
      void main() {
        vP = position;
        vec4 w = instanceMatrix * vec4(position, 1.0);
        vec4 mv = modelViewMatrix * w;
        vFace = abs(dot(normalize(normalMatrix * mat3(instanceMatrix) * normal), normalize(-mv.xyz)));
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying float vFace;
      varying vec3 vP;
      void main() {
        float boil = 0.85 + 0.15 * sin(vP.x * 13.0 + uTime * 21.0) * sin(vP.y * 11.0 - uTime * 17.0);
        float k = pow(vFace, 1.4) * boil;
        vec3 c = mix(vec3(1.0, 0.35, 0.04), vec3(1.0, 0.85, 0.45), smoothstep(0.2, 0.7, k));
        c = mix(c, vec3(1.0, 0.98, 0.9), smoothstep(0.75, 1.0, k));
        gl_FragColor = vec4(c * 0.85, smoothstep(0.05, 0.55, k) * 0.85);
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  })
}

function fireShellMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec3 vP;
      varying float vFace;
      varying float vSeed;
      void main() {
        vP = position;
        vSeed = instanceMatrix[3].x * 0.37 + instanceMatrix[3].z * 0.21;
        vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        vFace = abs(dot(normalize(normalMatrix * mat3(instanceMatrix) * normal), normalize(-mv.xyz)));
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vP;
      varying float vFace;
      varying float vSeed;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
      }
      void main() {
        vec3 p = normalize(vP);
        vec2 q = vec2(atan(p.z, p.x) * 2.0 + vSeed, p.y * 3.0 - uTime * 4.5);
        float n = noise(q) * 0.6 + noise(q * 2.3 + 4.1) * 0.3 + noise(q * 5.1 - 1.7) * 0.1;
        float heat = clamp(n * 1.3 * (0.35 + 0.8 * vFace), 0.0, 1.0);
        vec3 c = mix(vec3(0.6, 0.08, 0.01), vec3(1.0, 0.45, 0.07), smoothstep(0.15, 0.55, heat));
        c = mix(c, vec3(1.0, 0.9, 0.6), smoothstep(0.65, 0.95, heat));
        float a = smoothstep(0.3, 0.7, heat) * 0.8;
        if (a < 0.01) discard;
        gl_FragColor = vec4(c * (0.5 + 0.5 * heat), a);
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  })
}

/** One piece drawn this frame: where, how big (0 hides it) and a spin. */
export interface PieceView {
  x: number
  y: number
  z: number
  s: number
  spin: number
}

export class StormVisuals {
  readonly group = new THREE.Group()
  private readonly bubble: THREE.Mesh
  private readonly inner: THREE.Mesh
  private readonly bands: THREE.Mesh
  private readonly ground: THREE.Mesh
  private readonly groundMat = groundMaterial()
  private readonly rocks: THREE.InstancedMesh
  private readonly fireCore: THREE.InstancedMesh
  private readonly fireShell: THREE.InstancedMesh
  private readonly water: THREE.InstancedMesh
  private readonly bubbleMat = bubbleMaterial(false)
  private readonly innerMat = bubbleMaterial(true)
  private readonly bandMat = bandMaterial()
  private readonly coreMat = fireCoreMaterial()
  private readonly shellMat = fireShellMaterial()
  private readonly waterMat = waterMaterial('water', false, false, 0.88)
  private readonly m4 = new THREE.Matrix4()
  private readonly q = new THREE.Quaternion()
  private readonly e = new THREE.Euler()
  private readonly v = new THREE.Vector3()
  private readonly sc = new THREE.Vector3()
  private time = 0
  // crackling arcs between the rings' pieces (one camera-facing ribbon mesh, additive)
  private readonly arcs: THREE.Mesh
  private readonly aPos: THREE.BufferAttribute
  private readonly aTan: THREE.BufferAttribute
  private readonly aCol: THREE.BufferAttribute
  private readonly aLook: THREE.BufferAttribute
  private arcN = 0

  constructor(scene: THREE.Scene) {
    const R = STORM.bubble.r
    this.bubble = new THREE.Mesh(new THREE.SphereGeometry(R, 48, 32), this.bubbleMat)
    this.inner = new THREE.Mesh(new THREE.SphereGeometry(R * 0.96, 32, 20), this.innerMat)
    this.bubble.renderOrder = 5
    this.inner.renderOrder = 4
    // three thin rings of wind round the bubble at crossing tilts, merged into one mesh
    const parts: THREE.BufferGeometry[] = []
    const tilts: [number, number, number][] = [[0.25, 0, 0], [1.15, 0.6, 0], [-0.9, 2.1, 0.3]]
    tilts.forEach(([x, y, z], k) => {
      const g = new THREE.TorusGeometry(R * (1.08 + k * 0.07), 0.035 + k * 0.01, 4, 96)
      g.rotateX(Math.PI / 2 + x)
      g.rotateY(y)
      g.rotateZ(z)
      const n = g.attributes.position.count
      g.setAttribute('aBand', new THREE.BufferAttribute(new Float32Array(n).fill(k), 1))
      parts.push(g)
    })
    this.bands = new THREE.Mesh(mergeGeos(parts), this.bandMat)
    this.bands.renderOrder = 5
    const ring = new THREE.RingGeometry(0.8, 4.5, 64, 4)
    ring.rotateX(-Math.PI / 2)
    this.ground = new THREE.Mesh(ring, this.groundMat)
    this.ground.renderOrder = 2
    this.ground.frustumCulled = false
    this.group.add(this.ground)
    // the orbit pieces
    this.rocks = new THREE.InstancedMesh(rockGeometry(1, 31), rockMaterial(), SLOTS)
    this.rocks.castShadow = true
    const ball = new THREE.SphereGeometry(1, 18, 12)
    this.fireCore = new THREE.InstancedMesh(ball, this.coreMat, SLOTS)
    this.fireShell = new THREE.InstancedMesh(new THREE.SphereGeometry(1.15, 18, 12), this.shellMat, SLOTS)
    this.water = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 20, 14), this.waterMat, SLOTS)
    for (const m of [this.rocks, this.fireCore, this.fireShell, this.water]) {
      m.count = 0
      m.frustumCulled = false
      m.renderOrder = 3
      this.group.add(m)
    }
    this.group.add(this.bubble, this.inner, this.bands)
    this.bubble.frustumCulled = false
    this.inner.frustumCulled = false
    this.bands.frustumCulled = false
    // the arcs: ARCS.max ribbons of ARCS.points pairs of vertices each
    const np = ARCS.points
    const nv = ARCS.max * np * 2
    const ag = new THREE.BufferGeometry()
    this.aPos = new THREE.BufferAttribute(new Float32Array(nv * 3), 3)
    this.aTan = new THREE.BufferAttribute(new Float32Array(nv * 3), 3)
    this.aCol = new THREE.BufferAttribute(new Float32Array(nv * 3), 3)
    this.aLook = new THREE.BufferAttribute(new Float32Array(nv * 2), 2)
    for (const a of [this.aPos, this.aTan, this.aCol, this.aLook]) a.setUsage(THREE.DynamicDrawUsage)
    const idx: number[] = []
    for (let l = 0; l < ARCS.max; l++) {
      for (let i = 0; i < np - 1; i++) {
        const a = (l * np + i) * 2
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
      }
    }
    ag.setAttribute('position', this.aPos)
    ag.setAttribute('aTan', this.aTan)
    ag.setAttribute('aCol', this.aCol)
    ag.setAttribute('aLook', this.aLook)
    ag.setIndex(idx)
    ag.setDrawRange(0, 0)
    this.arcs = new THREE.Mesh(ag, arcMaterial())
    this.arcs.frustumCulled = false
    this.arcs.renderOrder = 6
    this.arcs.visible = false
    this.group.add(this.arcs)
    this.setLevel(0)
    scene.add(this.group)
  }

  /** Start this frame's arcs. */
  beginArcs(): void {
    this.arcN = 0
  }

  /** One crackling arc along `pts` (x y z per point, ARCS.points of them) from colour `ca` to `cb`, brightness `k`. */
  addArc(pts: readonly number[], ca: number, cb: number, k: number): void {
    if (this.arcN >= ARCS.max) return
    const np = ARCS.points
    const n = pts.length / 3
    if (n !== np) return
    const pos = this.aPos.array as Float32Array
    const tan = this.aTan.array as Float32Array
    const col = this.aCol.array as Float32Array
    const look = this.aLook.array as Float32Array
    const r0 = ((ca >> 16) & 255) / 255, g0 = ((ca >> 8) & 255) / 255, b0 = (ca & 255) / 255
    const r1 = ((cb >> 16) & 255) / 255, g1 = ((cb >> 8) & 255) / 255, b1 = (cb & 255) / 255
    const base = this.arcN * np
    for (let i = 0; i < np; i++) {
      const p = i * 3
      const q = Math.min(i + 1, np - 1) * 3
      const o = Math.max(i - 1, 0) * 3
      let tx = pts[q] - pts[o], ty = pts[q + 1] - pts[o + 1], tz = pts[q + 2] - pts[o + 2]
      const tl = Math.hypot(tx, ty, tz) || 1
      tx /= tl; ty /= tl; tz /= tl
      const u = i / (np - 1)
      // a hot white core in the middle, the elements' colours at the ends
      const mid = Math.sin(u * Math.PI)
      const r = (r0 + (r1 - r0) * u) * (1 - mid * 0.5) + mid * 0.5
      const g = (g0 + (g1 - g0) * u) * (1 - mid * 0.5) + mid * 0.5
      const b = (b0 + (b1 - b0) * u) * (1 - mid * 0.5) + mid * 0.5
      const w = ARCS.width * (0.35 + 0.65 * mid)
      for (let e = 0; e < 2; e++) {
        const v = (base + i) * 2 + e
        pos[v * 3] = pts[p]; pos[v * 3 + 1] = pts[p + 1]; pos[v * 3 + 2] = pts[p + 2]
        tan[v * 3] = tx; tan[v * 3 + 1] = ty; tan[v * 3 + 2] = tz
        col[v * 3] = r; col[v * 3 + 1] = g; col[v * 3 + 2] = b
        look[v * 2] = e === 0 ? -w : w
        look[v * 2 + 1] = k * ARCS.alpha
      }
    }
    this.arcN++
  }

  /** Finish this frame's arcs. */
  endArcs(): void {
    this.arcs.visible = this.arcN > 0
    this.arcs.geometry.setDrawRange(0, this.arcN * (ARCS.points - 1) * 6)
    if (!this.arcN) return
    this.aPos.needsUpdate = true
    this.aTan.needsUpdate = true
    this.aCol.needsUpdate = true
    this.aLook.needsUpdate = true
  }

  /** How much of the bubble shows (0 hides the bubble and bands). */
  setLevel(k: number, flash = 0): void {
    const on = k > 0.003 || flash > 0.003
    this.bubble.visible = on
    this.inner.visible = on
    this.bands.visible = on
    this.bubbleMat.uniforms.uLevel.value = k
    this.innerMat.uniforms.uLevel.value = k
    this.bandMat.uniforms.uLevel.value = k
    this.bubbleMat.uniforms.uFlash.value = flash
    this.ground.visible = on
    this.groundMat.uniforms.uLevel.value = k
  }

  /** The downdraught ring on the ground under him; it fades as he climbs. */
  placeGround(x: number, y: number, z: number, height: number): void {
    this.ground.position.set(x, y + 0.06, z)
    this.groundMat.uniforms.uLevel.value *= Math.max(0.25, 1 - Math.max(0, height - 3) / 8)
  }

  /** The bubble's middle (the Harmonist's chest) and its size (1 = full; it swells on a blast). */
  placeBubble(x: number, y: number, z: number, scale: number): void {
    this.bubble.position.set(x, y, z)
    this.inner.position.set(x, y, z)
    this.bands.position.set(x, y, z)
    this.bubble.scale.setScalar(scale)
    this.inner.scale.setScalar(scale)
    this.bands.scale.setScalar(scale)
    this.bands.rotation.y = this.time * STORM.bubble.swirl * 1.6
  }

  /** Draw this frame's pieces of one element (orbit and flying alike). */
  setPieces(el: OrbitEl, views: readonly PieceView[]): void {
    const meshes = el === 'earth' ? [this.rocks] : el === 'fire' ? [this.fireCore, this.fireShell] : [this.water]
    let n = 0
    for (const p of views) {
      if (p.s <= 0.001 || n >= SLOTS) continue
      this.v.set(p.x, p.y, p.z)
      if (el === 'earth') {
        this.e.set(p.spin, p.spin * 0.7, p.spin * 0.3)
        this.q.setFromEuler(this.e)
        this.sc.setScalar(p.s)
      } else if (el === 'water') {
        // a wobbling orb: squash and stretch on two axes, out of step
        const w = Math.sin(this.time * 9 + p.spin * 3) * 0.12
        const u = Math.sin(this.time * 7.3 + p.spin * 5) * 0.1
        this.q.identity()
        this.sc.set(p.s * (1 + w), p.s * (1 - w * 0.6 + u), p.s * (1 - u))
      } else {
        this.q.identity()
        this.sc.setScalar(p.s * (1 + Math.sin(this.time * 23 + p.spin * 7) * 0.06))
      }
      if (el === 'fire') {
        // a small white-hot core inside a larger shell of flame
        this.m4.compose(this.v, this.q, this.sc)
        this.fireShell.setMatrixAt(n, this.m4)
        this.sc.multiplyScalar(0.5)
        this.m4.compose(this.v, this.q, this.sc)
        this.fireCore.setMatrixAt(n, this.m4)
      } else {
        this.m4.compose(this.v, this.q, this.sc)
        for (const m of meshes) m.setMatrixAt(n, this.m4)
      }
      n++
    }
    for (const m of meshes) {
      m.count = n
      m.instanceMatrix.needsUpdate = true
    }
  }

  update(dt: number): void {
    this.time += dt
    for (const m of [this.bubbleMat, this.innerMat, this.bandMat, this.coreMat, this.shellMat, this.waterMat, this.groundMat]) m.uniforms.uTime.value = this.time
  }

  hide(): void {
    this.setLevel(0)
    for (const m of [this.rocks, this.fireCore, this.fireShell, this.water]) m.count = 0
    this.beginArcs()
    this.endArcs()
  }

  /** Compile every storm shader during the menu warm-up so the first storm does not stall a phone. */
  async warm(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): Promise<void> {
    this.setLevel(1)
    for (const m of [this.rocks, this.fireCore, this.fireShell, this.water]) m.count = 1
    this.arcs.visible = true
    await renderer.compileAsync(scene, camera)
    this.hide()
  }

  info(): { bubble: boolean; rocks: number; fire: number; water: number; arcs: number } {
    return { bubble: this.bubble.visible, rocks: this.rocks.count, fire: this.fireCore.count, water: this.water.count, arcs: this.arcN }
  }
}

/** Merge geometries with the same attributes (position, normal, uv, aBand) into one. */
function mergeGeos(list: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const names = ['position', 'normal', 'uv', 'aBand']
  const out = new THREE.BufferGeometry()
  let verts = 0
  let idx = 0
  for (const g of list) {
    verts += g.attributes.position.count
    idx += g.index ? g.index.count : g.attributes.position.count
  }
  for (const name of names) {
    const size = (list[0].attributes[name] as THREE.BufferAttribute).itemSize
    const arr = new Float32Array(verts * size)
    let o = 0
    for (const g of list) {
      const a = g.attributes[name] as THREE.BufferAttribute
      arr.set(a.array as Float32Array, o)
      o += a.array.length
    }
    out.setAttribute(name, new THREE.BufferAttribute(arr, size))
  }
  const index = new Uint32Array(idx)
  let base = 0
  let o = 0
  for (const g of list) {
    const n = g.attributes.position.count
    if (g.index) for (let i = 0; i < g.index.count; i++) index[o++] = g.index.getX(i) + base
    else for (let i = 0; i < n; i++) index[o++] = i + base
    base += n
  }
  out.setIndex(new THREE.BufferAttribute(index, 1))
  return out
}

/** The arcs' material: each ribbon turned to the camera in the vertex shader, soft across, additive. */
function arcMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: /* glsl */ `
      attribute vec3 aTan;
      attribute vec3 aCol;
      attribute vec2 aLook;
      varying vec3 vCol;
      varying float vA;
      varying float vS;
      void main() {
        vec3 p = position;
        vec3 v = normalize(cameraPosition - p);
        vec3 s = cross(aTan, v);
        float l = length(s);
        s = l > 1e-4 ? s / l : vec3(0.0, 1.0, 0.0);
        float w = abs(aLook.x) * max(1.0, distance(cameraPosition, p) * 0.01);
        p += s * sign(aLook.x) * w;
        vCol = aCol;
        vA = aLook.y;
        vS = sign(aLook.x);
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vCol;
      varying float vA;
      varying float vS;
      void main() {
        float c = 1.0 - abs(vS);
        float a = vA * smoothstep(0.0, 0.7, c);
        // the core burns whiter than the glow round it
        vec3 col = mix(vCol, vec3(1.0), smoothstep(0.55, 1.0, c) * 0.6);
        gl_FragColor = vec4(col * a * 1.6, a);
      }`,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  })
}
