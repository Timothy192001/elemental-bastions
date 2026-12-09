// Weather drawing (MASTER_PLAN 3.7; rules and numbers in weather.ts):
//  - rain: thin streaks falling in a box that follows the camera, slanted by the world wind and
//    thicker in the gust bands (one instanced draw, all motion on the GPU);
//  - splashes: small rings opening on the ground near the camera (one instanced draw, positions
//    picked on the CPU so they sit on the drawn ground and never on the lagoon, which gets its own
//    raindrop dimples in the water shader);
//  - wet world: the shared WET value makes the ground darker, glossier and puddled (nature.ts) and
//    the lagoon dimpled (surfaces.ts); plain lit materials (walls, stone, armour, props) get darker
//    and glossier here and are put back when it is dry; STORM (wind.ts) strengthens the gusts;
//  - ash: grey flakes and a few glowing specks drifting down around the Fire base, in any weather.
import * as THREE from 'three'
import type { ConcreteTier } from './perf.ts'
import { STORM, WIND_GLSL } from './wind.ts'
import { ASH, RAIN, WET, type Weather } from './weather.ts'
import { surfaceAt } from './terrain.ts'

function quadInstances(count: number, attrs: Record<string, THREE.InstancedBufferAttribute>): THREE.InstancedBufferGeometry {
  const plane = new THREE.PlaneGeometry(1, 1)
  const g = new THREE.InstancedBufferGeometry()
  g.index = plane.index
  g.setAttribute('position', plane.getAttribute('position'))
  g.setAttribute('uv', plane.getAttribute('uv'))
  for (const [k, a] of Object.entries(attrs)) g.setAttribute(k, a)
  g.instanceCount = count
  return g
}

function seeds(count: number): THREE.InstancedBufferAttribute {
  const a = new Float32Array(count * 4)
  for (let i = 0; i < a.length; i++) a[i] = Math.random()
  return new THREE.InstancedBufferAttribute(a, 4)
}

function ringTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const g = c.getContext('2d') as CanvasRenderingContext2D
  g.strokeStyle = 'rgba(255,255,255,1)'
  g.lineWidth = 5
  g.beginPath()
  g.arc(32, 32, 24, 0, Math.PI * 2)
  g.stroke()
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.3
    g.beginPath()
    g.arc(32 + Math.cos(a) * 28, 32 + Math.sin(a) * 28, 2.5, 0, Math.PI * 2)
    g.fillStyle = 'rgba(255,255,255,0.9)'
    g.fill()
  }
  const t = new THREE.CanvasTexture(c)
  t.generateMipmaps = false
  t.minFilter = THREE.LinearFilter
  return t
}

export class WeatherFX {
  private weather: Weather = 'clear'
  private tier: ConcreteTier = 'medium'
  private readonly time = { value: 0 }
  private readonly cam = { value: new THREE.Vector3() }
  private readonly ashAt = { value: new THREE.Vector4(ASH.x, ASH.z, ASH.full, ASH.reach) }
  private readonly rain: THREE.Mesh
  private readonly rainGeo: THREE.InstancedBufferGeometry
  private readonly splash: THREE.Mesh
  private readonly splashGeo: THREE.InstancedBufferGeometry
  private readonly splashData: Float32Array
  private readonly ash: THREE.Mesh
  private readonly ashGeo: THREE.InstancedBufferGeometry
  private last = -1
  private scanT = 0
  private readonly dry = new Map<THREE.MeshStandardMaterial, { roughness: number; color: THREE.Color }>()

  constructor(
    private readonly scene: THREE.Scene,
    private readonly wetAt: (x: number, z: number) => boolean,
  ) {
    // ---- rain streaks ----
    this.rainGeo = quadInstances(RAIN.drops.high, { aSeed: seeds(RAIN.drops.high) })
    const rainMat = new THREE.ShaderMaterial({
      uniforms: { uTime: this.time, uCam: this.cam, uStorm: STORM },
      vertexShader: `
        uniform float uTime;
        uniform vec3 uCam;
        attribute vec4 aSeed;
        varying float vA;
        varying vec2 vUv;
        ${WIND_GLSL}
        void main() {
          float B = ${RAIN.box.toFixed(1)};
          float H = ${RAIN.height.toFixed(1)};
          vec3 p;
          p.xz = uCam.xz + mod(aSeed.xy * B - uCam.xz + B * 0.5, B) - B * 0.5;
          float y = mod(-uTime * ${RAIN.fall.toFixed(1)} * (0.85 + aSeed.w * 0.3) + aSeed.z * H, H);
          p.y = uCam.y - H * 0.4 + y;
          float g = ebGust(p.xz, uTime);
          vec2 slant = EB_WIND_DIR * (0.16 + g * 0.3);
          p.xz -= slant * y;
          vec3 v = normalize(vec3(slant.x, -1.0, slant.y));
          vec3 side = normalize(cross(v, normalize(p - cameraPosition)));
          p += v * position.y * (0.55 + aSeed.w * 0.3) + side * position.x * 0.02;
          float edge = 1.0 - smoothstep(B * 0.3, B * 0.5, length(p.xz - uCam.xz));
          // drops right at the lens would be huge streaks: fade them out
          float nearCam = smoothstep(1.5, 4.0, distance(p, cameraPosition));
          vA = 0.32 * (0.5 + g * 0.9) * edge * nearCam;
          vUv = uv;
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: `
        varying float vA;
        varying vec2 vUv;
        void main() {
          float a = vA * (1.0 - abs(vUv.x * 2.0 - 1.0)) * smoothstep(0.0, 0.4, vUv.y);
          if (a < 0.004) discard;
          gl_FragColor = vec4(0.78, 0.83, 0.9, a);
        }`,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
    rainMat.customProgramCacheKey = () => 'eb-rain'
    this.rain = new THREE.Mesh(this.rainGeo, rainMat)
    this.rain.frustumCulled = false
    this.rain.visible = false
    this.rain.userData.onTerrain = true
    this.rain.userData.noAO = true
    this.rain.renderOrder = 3
    scene.add(this.rain)

    // ---- splashes ----
    const n = RAIN.splashes.high
    this.splashData = new Float32Array(n * 4)
    for (let i = 0; i < n; i++) this.splashData[i * 4 + 3] = Math.random() // stagger the first ones
    const splashAttr = new THREE.InstancedBufferAttribute(this.splashData, 4)
    splashAttr.setUsage(THREE.DynamicDrawUsage)
    this.splashGeo = quadInstances(n, { aSplash: splashAttr })
    const splashMat = new THREE.ShaderMaterial({
      uniforms: { uMap: { value: ringTexture() } },
      vertexShader: `
        attribute vec4 aSplash;
        varying float vA;
        varying vec2 vUv;
        void main() {
          float age = aSplash.w;
          float s = 0.06 + age * 0.32;
          vec3 p = aSplash.xyz + vec3(position.x, 0.0, -position.y) * s;
          vA = (1.0 - age) * step(age, 0.999) * 0.38;
          vUv = uv;
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: `
        uniform sampler2D uMap;
        varying float vA;
        varying vec2 vUv;
        void main() {
          float a = texture2D(uMap, vUv).a * vA;
          if (a < 0.01) discard;
          gl_FragColor = vec4(0.85, 0.9, 0.95, a);
        }`,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
    splashMat.customProgramCacheKey = () => 'eb-splash'
    this.splash = new THREE.Mesh(this.splashGeo, splashMat)
    this.splash.frustumCulled = false
    this.splash.visible = false
    this.splash.userData.onTerrain = true
    this.splash.userData.noAO = true
    scene.add(this.splash)

    // ---- ash near the Fire base ----
    this.ashGeo = quadInstances(ASH.count.high, { aSeed: seeds(ASH.count.high) })
    const ashMat = new THREE.ShaderMaterial({
      uniforms: { uTime: this.time, uCam: this.cam, uStorm: STORM, uAsh: this.ashAt },
      vertexShader: `
        uniform float uTime;
        uniform vec3 uCam;
        uniform vec4 uAsh;
        attribute vec4 aSeed;
        varying float vA;
        varying float vHot;
        varying vec2 vUv;
        ${WIND_GLSL}
        void main() {
          float B = 44.0;
          float H = 16.0;
          vec3 p;
          p.xz = uCam.xz + mod(aSeed.xy * B - uCam.xz + B * 0.5, B) - B * 0.5;
          float y = mod(-uTime * (0.45 + aSeed.w * 0.5) + aSeed.z * H, H);
          p.y = uCam.y - H * 0.35 + y;
          float g = ebGust(p.xz, uTime);
          // drifting with the wind and swirling
          p.xz += EB_WIND_DIR * (H - y) * (0.25 + g * 0.5);
          p.x += sin(uTime * (0.7 + aSeed.y) + aSeed.z * 30.0) * 0.6;
          p.z += cos(uTime * (0.6 + aSeed.x) + aSeed.w * 30.0) * 0.6;
          float d = length(p.xz - uAsh.xy);
          float dens = 1.0 - smoothstep(uAsh.z, uAsh.w, d);
          vHot = step(0.86, aSeed.w);
          float size = mix(0.07 + aSeed.x * 0.06, 0.04, vHot);
          // flakes tumble: the quad turns as it falls
          float rot = uTime * (1.0 + aSeed.y * 2.0) + aSeed.x * 6.28;
          vec2 q = mat2(cos(rot), -sin(rot), sin(rot), cos(rot)) * position.xy * size;
          vec4 mv = viewMatrix * vec4(p, 1.0);
          mv.xy += q;
          float edge = 1.0 - smoothstep(B * 0.3, B * 0.5, length(p.xz - uCam.xz));
          vA = dens * edge * (0.65 + 0.35 * sin(uTime * 3.0 + aSeed.z * 20.0) * vHot);
          vUv = uv;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        varying float vA;
        varying float vHot;
        varying vec2 vUv;
        void main() {
          float d = length(vUv - 0.5);
          float a = smoothstep(0.5, 0.15, d) * vA;
          if (a < 0.01) discard;
          vec3 c = mix(vec3(0.32, 0.3, 0.29), vec3(3.0, 1.1, 0.3), vHot);
          gl_FragColor = vec4(c, a);
        }`,
      transparent: true,
      depthWrite: false,
    })
    ashMat.customProgramCacheKey = () => 'eb-ash'
    this.ash = new THREE.Mesh(this.ashGeo, ashMat)
    this.ash.frustumCulled = false
    this.ash.userData.onTerrain = true
    this.ash.userData.noAO = true
    scene.add(this.ash)
    this.setTier('medium')
  }

  get current(): Weather {
    return this.weather
  }

  setWeather(w: Weather): void {
    this.weather = w
    const wet = w === 'rain'
    STORM.value = wet ? RAIN.storm : 0
    WET.value = wet ? 1 : 0
    this.rain.visible = wet
    this.splash.visible = wet
    this.wetMaterials(wet)
  }

  setTier(tier: ConcreteTier): void {
    this.tier = tier
    this.rainGeo.instanceCount = RAIN.drops[tier]
    this.splashGeo.instanceCount = RAIN.splashes[tier]
    this.ashGeo.instanceCount = ASH.count[tier]
  }

  update(time: number, cam: THREE.Vector3): void {
    const dt = this.last < 0 ? 0 : Math.min(0.05, Math.max(0, time - this.last))
    this.last = time
    this.time.value += dt
    this.cam.value.copy(cam)
    // ash only near the Fire base (it follows the Fire city on a map switch)
    this.ashAt.value.set(ASH.x, ASH.z, ASH.full, ASH.reach)
    this.ash.visible = Math.hypot(cam.x - ASH.x, cam.z - ASH.z) < ASH.reach + 30
    if (this.weather !== 'rain') return
    // splashes: age each one; a finished one starts again somewhere near the camera
    const n = RAIN.splashes[this.tier]
    const d = this.splashData
    for (let i = 0; i < n; i++) {
      const k = i * 4
      d[k + 3] += dt / (RAIN.splashLife * (0.8 + (i % 5) * 0.1))
      if (d[k + 3] < 1) continue
      const a = Math.random() * Math.PI * 2
      const r = Math.sqrt(Math.random()) * RAIN.splashNear
      const x = cam.x + Math.sin(a) * r
      const z = cam.z + Math.cos(a) * r
      d[k] = x
      d[k + 1] = surfaceAt(x, z) + 0.03
      d[k + 2] = z
      // the lagoon has its own raindrops; keep this one waiting
      d[k + 3] = this.wetAt(x, z) ? 0.999 : 0
    }
    ;(this.splashGeo.getAttribute('aSplash') as THREE.InstancedBufferAttribute).needsUpdate = true
    // things built during the match get wet too
    this.scanT -= dt
    if (this.scanT <= 0) {
      this.scanT = 2
      this.wetMaterials(true)
    }
  }

  /** Plain lit materials darker and glossier in the rain; put back when dry. Materials with their
   *  own shader code (ground, plants, water, captains' skin) handle wetness themselves or not at all. */
  private wetMaterials(wet: boolean): void {
    if (!wet) {
      for (const [m, o] of this.dry) {
        m.roughness = o.roughness
        m.color.copy(o.color)
      }
      this.dry.clear()
      return
    }
    this.scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh
      if (!mesh.isMesh || mesh.userData.noAO) return
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
      for (const mat of mats) {
        const m = mat as THREE.MeshStandardMaterial
        if (!m.isMeshStandardMaterial || m.transparent || this.dry.has(m)) continue
        if (Object.prototype.hasOwnProperty.call(m, 'onBeforeCompile')) continue
        this.dry.set(m, { roughness: m.roughness, color: m.color.clone() })
        m.roughness = Math.max(0.12, m.roughness * 0.55)
        m.color.multiplyScalar(0.8)
      }
    })
  }
}
