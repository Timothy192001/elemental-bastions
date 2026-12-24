// What the centrepieces are made of. The solid things are three.js's own physically based materials with weather
// painted in (so sun, sky, shadows and the game's fog work on them as on everything else); water, fire, air and
// light are here too. One scanned stone from `public/textures`, everything else worked out on the device.
import * as THREE from 'three'
import { makeRng } from '../../core/index.ts'

/** Shared by all materials of one centrepiece; `centerpiece.ts` moves them on. */
export interface Clock {
  uTime: { value: number }
  /** 0 night .. 1 day */
  uDay: { value: number }
  /** its own fire or glow, as light on its solid parts: where, how far it reaches (m), and what colour. Reckoned in the
   *  materials, unshadowed: a real lamp would change the scene's number of lights. */
  uLamp: { value: THREE.Vector4 }
  uLampCol: { value: THREE.Color }
}

type Uniforms = Record<string, THREE.IUniform>

// ---------- textures ----------

const SIZE = 128

/** Tiling noise: r broad clouds, g cell borders (0 on the border), b fine grain, a another cloud. */
export function noiseBytes(): Uint8Array<ArrayBuffer> {
  const rnd = makeRng(40417)
  const cloud = (first: number, octaves: number): Float32Array => {
    const sum = new Float32Array(SIZE * SIZE)
    for (let o = 0, n = first, amp = 1; o < octaves; o++, n *= 2, amp *= 0.55) {
      const grid = Float32Array.from({ length: n * n }, rnd)
      for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
        const [gx, gy] = [(x / SIZE) * n, (y / SIZE) * n]
        const [xi, yi] = [Math.floor(gx), Math.floor(gy)]
        const [fx, fy] = [gx - xi, gy - yi]
        const [u, v] = [fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy)]
        const [x1, y1] = [(xi + 1) % n, ((yi + 1) % n) * n]
        sum[y * SIZE + x] += amp * ((grid[yi * n + xi] * (1 - u) + grid[yi * n + x1] * u) * (1 - v) + (grid[y1 + xi] * (1 - u) + grid[y1 + x1] * u) * v)
      }
    }
    let [lo, hi] = [Infinity, -Infinity]
    for (const v of sum) { lo = Math.min(lo, v); hi = Math.max(hi, v) }
    return sum.map((v) => (v - lo) / (hi - lo))
  }
  const [a, b, c] = [cloud(4, 5), cloud(16, 3), cloud(4, 5)]
  const N = 6
  const pts = Float32Array.from({ length: N * N * 2 }, rnd)
  const out = new Uint8Array(SIZE * SIZE * 4)
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    const i = y * SIZE + x
    const [gx, gy] = [(x / SIZE) * N + (a[i] - 0.5) * 0.6, (y / SIZE) * N + (c[i] - 0.5) * 0.6]
    const [xi, yi] = [Math.floor(gx), Math.floor(gy)]
    let [f, s] = [9, 9]
    for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) {
      const q = (((yi + j + N) % N) * N + ((xi + k + N) % N)) * 2
      const d = Math.hypot(xi + k + pts[q] - gx, yi + j + pts[q + 1] - gy)
      if (d < f) { s = f; f = d } else if (d < s) s = d
    }
    out.set([a[i] * 255, Math.min(1, (s - f) * 2.2) * 255, b[i] * 255, c[i] * 255], i * 4)
  }
  return out
}

function noiseTexture(): THREE.DataTexture {
  const t = new THREE.DataTexture(noiseBytes(), SIZE, SIZE, THREE.RGBAFormat)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.magFilter = THREE.LinearFilter
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.needsUpdate = true
  return t
}

/** A picture of the game's; one plain pixel stands in until it is there (in node: nothing is fetched). */
function picture(url: string, plain: string, color: boolean, side: number, alive: () => boolean): { texture: THREE.Texture; ready: Promise<void> } {
  const t = new THREE.Texture()
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace
  t.anisotropy = 4
  if (typeof document === 'undefined') return { texture: t, ready: Promise.resolve() }
  const canvas = (w: number): [HTMLCanvasElement, CanvasRenderingContext2D | null] => {
    const c = document.createElement('canvas')
    c.width = c.height = w
    return [c, c.getContext('2d')]
  }
  const [dot, pen] = canvas(1)
  if (pen) { pen.fillStyle = plain; pen.fillRect(0, 0, 1, 1) }
  t.image = dot
  t.needsUpdate = true
  const ready = new THREE.ImageLoader().loadAsync(url).then((img) => {
    if (!alive()) return
    // another size needs a new place on the graphics card
    t.dispose()
    if (side < img.width) {
      const [small, brush] = canvas(side)
      brush?.drawImage(img, 0, 0, side, side)
      t.image = small
    } else t.image = img
    t.needsUpdate = true
  }, () => { /* the plain pixel stays */ })
  return { texture: t, ready }
}

// ---------- weather on the solid things ----------

interface Coat {
  key: string
  uniforms?: Uniforms
  /** declarations, for the fragment shader */
  pars?: string
  /** works on `diffuseColor`; may set `cpRough` (added to the roughness) and `cpGlow` (light of its own) */
  color: string
  vertexPars?: string
  /** works on `transformed` */
  vertex?: string
  /** sets `cpBend`, a slope (world axes) that tilts the normal */
  bend?: string
}

const NAMES = 'uniform sampler2D uNoise; uniform float uTime; uniform float uDay;'

export interface Palette {
  noise: THREE.DataTexture
  clock: Clock
  stoneMap: THREE.Texture
  stoneNormal: THREE.Texture
  /** the pictures have come (or will not) */
  ready: Promise<void>
  /** a solid thing with its coat */
  solid(params: THREE.MeshStandardMaterialParameters, coat: Coat): THREE.MeshStandardMaterial
  /** something that is only light, or only half there */
  thin(key: string, vertex: string, fragment: string, uniforms?: Uniforms, additive?: boolean): THREE.ShaderMaterial
  dispose(): void
}

export function makePalette(textures: string, low: boolean): Palette {
  const clock: Clock = { uTime: { value: 0 }, uDay: { value: 1 }, uLamp: { value: new THREE.Vector4(0, 0, 0, 1) }, uLampCol: { value: new THREE.Color(0, 0, 0) } }
  const noise = noiseTexture()
  let live = true
  const side = low ? 512 : 1024
  const map = picture(`${textures}rock_boulder_dry_col.jpg`, '#a79a8b', true, side, () => live)
  const nor = picture(`${textures}rock_boulder_dry_nor.jpg`, '#8080ff', false, side, () => live)
  const made: THREE.Material[] = []
  const shared: Uniforms = { uNoise: { value: noise }, uTime: clock.uTime, uDay: clock.uDay }
  return {
    noise, clock, stoneMap: map.texture, stoneNormal: nor.texture,
    ready: Promise.all([map.ready, nor.ready]).then(() => undefined),
    solid(params, coat) {
      const m = new THREE.MeshStandardMaterial({ vertexColors: true, ...params })
      m.onBeforeCompile = (sh) => {
        Object.assign(sh.uniforms, shared, { uLamp: clock.uLamp, uLampCol: clock.uLampCol }, coat.uniforms)
        sh.vertexShader = sh.vertexShader
          .replace('#include <common>', `#include <common>
            varying vec3 cpP; varying vec3 cpN; varying vec2 cpUv; varying vec3 cpL; ${NAMES} ${coat.vertexPars ?? ''}`)
          .replace('#include <begin_vertex>', `#include <begin_vertex>
            cpUv = uv; cpP = position; cpN = normal; cpL = position;
            #ifdef USE_INSTANCING
              cpL = (instanceMatrix * vec4(position, 1.0)).xyz; cpN = normalize(mat3(instanceMatrix) * normal);
              cpP += instanceMatrix[3].yzx * 0.37;
            #endif
            ${coat.vertex ?? ''}`)
        sh.fragmentShader = sh.fragmentShader
          .replace('#include <common>', `#include <common>
            varying vec3 cpP; varying vec3 cpN; varying vec2 cpUv; ${NAMES}
            uniform vec4 uLamp; uniform vec3 uLampCol; varying vec3 cpL;
            float cpRough = 0.0; float cpBare = 1.0; vec3 cpGlow = vec3(0.0); vec3 cpBend = vec3(0.0);
            ${coat.pars ?? ''}`)
          .replace('#include <color_fragment>', `#include <color_fragment>\n${coat.color}`)
          .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor + cpRough, 0.04, 1.0);')
          .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor *= cpBare;')
          .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
            ${coat.bend ? `${coat.bend}\nnormal = normalize(normal + mat3(viewMatrix) * cpBend);` : ''}`)
          .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
            {
              vec3 to = uLamp.xyz - cpL;
              float d = length(to);
              float fall = 1.0 - smoothstep(0.0, uLamp.w, d);
              float faces = max(0.0, (dot(normalize(cpN), to / max(d, 0.01)) + 0.25) / 1.25);
              float flick = 0.88 + 0.12 * sin(uTime * 7.3) * sin(uTime * 3.1 + 1.0);
              totalEmissiveRadiance += cpGlow + (diffuseColor.rgb + 0.02) * uLampCol * faces * fall * fall * flick * mix(1.0, 0.5, uDay);
            }`)
      }
      m.customProgramCacheKey = () => `eb-centerpiece-${coat.key}`
      made.push(m)
      return m
    },
    thin(key, vertex, fragment, uniforms = {}, additive = false) {
      const m = new THREE.ShaderMaterial({
        name: `eb-centerpiece-${key}`,
        uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...shared, ...uniforms },
        vertexShader: `${NAMES}\n#include <common>\n#include <fog_pars_vertex>\n${vertex}`,
        fragmentShader: `${NAMES}\n#include <common>\n#include <fog_pars_fragment>\n${fragment}`,
        transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: true,
        blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      })
      made.push(m)
      return m
    },
    dispose() {
      live = false
      for (const m of made) m.dispose()
      noise.dispose()
      map.texture.dispose()
      nor.texture.dispose()
    },
  }
}

/** The end of every `thin` fragment shader: `gl_FragColor` is linear light. Light fades out in fog, a veil takes its colour. */
export const OUT = `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>`
export const OUT_LIGHT = `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>`

// ---------- the solid ones ----------

/** Scanned stone: rain streaks, grime in the hollows, and what settles on top (`top`: moss, frost, ash). */
export function stone(p: Palette, o: { color: number; sat?: number; rough?: number; top?: number; topK?: number; grime?: number; tile?: number; bump?: number; wet?: number }): THREE.MeshStandardMaterial {
  const tile = o.tile ?? 0.42
  const m = p.solid({ color: o.color, roughness: o.rough ?? 0.9, metalness: 0, map: p.stoneMap, normalMap: p.stoneNormal, normalScale: new THREE.Vector2(o.bump ?? 1.3, o.bump ?? 1.3) }, {
    key: 'stone',
    uniforms: {
      uTile: { value: tile }, uSat: { value: o.sat ?? 0.4 }, uGrime: { value: o.grime ?? 0.6 },
      uTop: { value: new THREE.Color(o.top ?? 0xffffff) }, uTopK: { value: o.topK ?? 0 }, uWet: { value: o.wet ?? 0 },
    },
    vertexPars: 'uniform float uTile;',
    vertex: `
      #ifdef USE_MAP
        vMapUv = uv * uTile;
      #endif
      #ifdef USE_NORMALMAP
        vNormalMapUv = uv * uTile;
      #endif`,
    pars: 'uniform float uSat; uniform float uGrime; uniform vec3 uTop; uniform float uTopK; uniform float uWet;',
    color: `
      {
        // the scan's own colour, evened out to 1 on average, over the colour asked for
        #ifdef USE_MAP
          vec3 scan = sampledDiffuseColor.rgb / 0.33;
          float grey = dot(scan, vec3(0.3, 0.59, 0.11));
          diffuseColor.rgb = diffuse * vColor * mix(vec3(grey), scan, uSat);
        #else
          float grey = 1.0;
        #endif
        vec4 broad = texture2D(uNoise, cpP.xz * 0.061 + cpP.y * vec2(0.043, 0.029));
        vec4 fine = texture2D(uNoise, cpP.zy * 0.31 + cpP.x * vec2(0.27, 0.13));
        float side = 1.0 - abs(cpN.y);
        float run = texture2D(uNoise, vec2((cpP.x * 0.73 + cpP.z) * 0.33, cpP.y * 0.021)).b;
        diffuseColor.rgb *= mix(1.0, (0.74 + 0.55 * broad.r) * (1.0 - 0.42 * side * smoothstep(0.5, 0.85, run)), uGrime);
        float lies = smoothstep(0.1, 0.75, cpN.y) * 0.75 + 0.35 * smoothstep(0.55, 0.8, broad.a) * side;
        float top = uTopK * smoothstep(0.42, 0.62, lies * 0.62 + (broad.r - 0.5) * 0.9 + (fine.b - 0.5) * 0.5 + (0.9 - grey) * 0.25 + uTopK * 0.18);
        diffuseColor.rgb = mix(diffuseColor.rgb, uTop * (0.55 + 0.9 * fine.b) * mix(0.8, 1.15, broad.a), top * 0.92);
        cpRough = top * 0.1 - uWet * (0.35 + 0.4 * smoothstep(0.4, 0.7, broad.a));
        diffuseColor.rgb *= 1.0 - uWet * 0.3 * smoothstep(0.4, 0.7, broad.a);
      }`,
  })
  return m
}

/** Clear old ice, lit from inside: blue where it is thick, white where it is cracked, bright along its edges. */
export function ice(p: Palette): THREE.MeshStandardMaterial {
  return p.solid({ color: 0x9fd2ea, roughness: 0.12, metalness: 0, envMapIntensity: 1.5 }, {
    key: 'ice',
    color: `
      {
        vec3 eye = normalize(cameraPosition - cpWorld);
        float rim = pow(1.0 - abs(dot(eye, normalize(cpWorldN))), 3.0);
        vec3 deep = cpP - eye * 0.22;
        vec4 near = texture2D(uNoise, cpP.xy * 0.33 + cpP.z * vec2(0.29, 0.17));
        vec4 far = texture2D(uNoise, deep.zy * 0.27 + deep.x * vec2(0.21, 0.31));
        float crack = 1.0 - smoothstep(0.0, 0.09, near.g);
        float inner = 1.0 - smoothstep(0.0, 0.16, far.g);
        vec3 body = mix(vec3(0.07, 0.34, 0.6), vec3(0.45, 0.78, 0.95), smoothstep(0.25, 0.8, far.r));
        diffuseColor.rgb = vColor * mix(body, vec3(0.86, 0.95, 1.0), clamp(crack * 0.55 + inner * 0.3 + rim * 0.55 + 0.35 * smoothstep(0.55, 0.9, cpN.y), 0.0, 1.0));
        cpRough = 0.38 * smoothstep(0.55, 0.75, near.a) + crack * 0.3;
        cpGlow = vec3(0.12, 0.5, 0.85) * (0.10 + 0.5 * far.r * far.r + rim * 0.35) * mix(1.5, 0.75, uDay) * vColor;
      }`,
    pars: 'varying vec3 cpWorld; varying vec3 cpWorldN;',
    vertexPars: 'varying vec3 cpWorld; varying vec3 cpWorldN;',
    vertex: `
      {
        vec4 w = vec4(position, 1.0); vec3 n = normal;
        #ifdef USE_INSTANCING
          w = instanceMatrix * w; n = mat3(instanceMatrix) * n;
        #endif
        cpWorld = (modelMatrix * w).xyz; cpWorldN = mat3(modelMatrix) * n;
      }`,
  })
}

/** Still water in a bowl: ripples run out from the middle, glowing on their crests. `uv` is the place in metres. */
export function pool(p: Palette, glow: number, deep: number): THREE.MeshStandardMaterial {
  return p.solid({ color: deep, roughness: 0.06, metalness: 0, envMapIntensity: 1.6, transparent: true, opacity: 0.9 }, {
    key: 'pool',
    uniforms: { uGlow: { value: new THREE.Color(glow) } },
    pars: `uniform vec3 uGlow;
      float cpRing(float r) { return sin(r * 7.0 - uTime * 3.1) * exp(-r * 0.16); }`,
    color: `
      float cpR = length(cpUv);
      vec4 cpW = texture2D(uNoise, cpUv * 0.21 + uTime * vec2(0.03, 0.021));
      vec4 cpW2 = texture2D(uNoise, cpUv * 0.47 - uTime * vec2(0.041, 0.027));
      {
        float crest = smoothstep(0.55, 1.0, cpRing(cpR + (cpW.r - 0.5) * 0.35));
        float web = pow(1.0 - smoothstep(0.0, 0.34, texture2D(uNoise, cpUv * 0.4 + cpW.ra * 0.12 + uTime * 0.012).g), 2.0);
        diffuseColor.rgb = mix(diffuseColor.rgb, uGlow, 0.18 * web);
        cpGlow = uGlow * (crest * (0.25 + 0.5 * cpW2.r) + web * 0.16) * mix(1.5, 0.5, uDay);
      }`,
    bend: `
      {
        vec2 out2 = cpR > 0.001 ? cpUv / cpR : vec2(0.0);
        float slope = cos(cpR * 7.0 - uTime * 3.1) * exp(-cpR * 0.16) * 0.12;
        vec2 chop = vec2(cpW.r - 0.5, cpW2.a - 0.5) * 0.22;
        cpBend = vec3(out2.x * slope + chop.x, 0.0, out2.y * slope + chop.y);
      }`,
  })
}

/** Volcanic glass: black, sharp-edged, with shallow shell-shaped chips; embers glow in its deepest seams. */
export function obsidian(p: Palette): THREE.MeshStandardMaterial {
  return p.solid({ color: 0x24212c, roughness: 0.16, metalness: 0.25, envMapIntensity: 2.2 }, {
    key: 'obsidian',
    color: `
      vec4 cpA = texture2D(uNoise, cpUv * 0.36);
      vec4 cpB = texture2D(uNoise, cpUv * 0.93 + 0.37);
      {
        diffuseColor.rgb *= 0.7 + 0.9 * cpA.r;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2, 0.17, 0.155) * (0.6 + 0.6 * cpB.b), 0.75 * smoothstep(0.75, 1.0, cpN.y) * smoothstep(0.35, 0.65, cpA.a));
        cpRough = 0.5 * smoothstep(0.75, 1.0, cpN.y) * smoothstep(0.35, 0.65, cpA.a) + 0.16 * cpB.b * cpA.a;
        float seam = (1.0 - smoothstep(0.0, 0.05, cpA.g)) * smoothstep(0.5, 0.75, cpA.a) * (1.0 - smoothstep(0.7, 2.6, cpP.y));
        float beat = 0.7 + 0.3 * sin(uTime * 1.3 + cpA.r * 9.0);
        cpGlow = vec3(3.4, 0.62, 0.08) * seam * beat * mix(1.3, 0.85, uDay);
      }`,
    bend: `
      {
        // the slope of the chips, out of two reads a step apart
        float e = 0.02;
        float h = cpA.r + cpB.r * 0.35;
        vec2 q = cpUv * 0.36, r2 = cpUv * 0.93 + 0.37;
        float hx = texture2D(uNoise, q + vec2(e, 0.0)).r + texture2D(uNoise, r2 + vec2(e, 0.0)).r * 0.35 - h;
        float hy = texture2D(uNoise, q + vec2(0.0, e)).r + texture2D(uNoise, r2 + vec2(0.0, e)).r * 0.35 - h;
        cpBend = vec3(hx, hy, hx - hy) * 0.55;
      }`,
  })
}

/** Worked metal: hammer marks, tarnish (`tarnish`) in the hollows, bare where hands and weather rub it. */
export function metal(p: Palette, o: { color: number; rough: number; tarnish: number; tarnishK: number; hot?: number }): THREE.MeshStandardMaterial {
  return p.solid({ color: o.color, roughness: o.rough, metalness: 0.88, envMapIntensity: 1.35 }, {
    key: 'metal',
    uniforms: { uTar: { value: new THREE.Color(o.tarnish) }, uTarK: { value: o.tarnishK }, uHot: { value: o.hot ?? 0 } },
    pars: 'uniform vec3 uTar; uniform float uTarK; uniform float uHot; float cpTar = 0.0;',
    color: `
      vec4 cpA = texture2D(uNoise, cpUv * 0.41 + 0.13);
      vec4 cpB = texture2D(uNoise, cpUv * 1.7);
      {
        float run = texture2D(uNoise, vec2((cpP.x + cpP.z * 0.8) * 0.5, cpP.y * 0.06)).r;
        cpTar = uTarK * smoothstep(0.42, 0.68, cpA.r * 0.6 + run * 0.4 + (cpB.b - 0.5) * 0.25);
        diffuseColor.rgb = mix(diffuseColor.rgb * (0.75 + 0.5 * cpB.r), uTar * (0.7 + 0.6 * cpB.b), cpTar);
        cpBare = 1.0 - 0.8 * cpTar;
        cpRough = 0.45 * cpTar + 0.2 * (cpB.b - 0.4);
        // the lip of the cauldron stands in the fire
        cpGlow = vec3(1.6, 0.26, 0.03) * uHot * smoothstep(4.6, 5.6, cpP.y) * (0.5 + 0.7 * cpA.a) * (0.85 + 0.15 * sin(uTime * 2.3));
      }`,
    bend: 'cpBend = (cpB.rbr - 0.5) * vec3(0.16, 0.1, -0.16);',
  })
}

/** Oiled cedar: grain along `uv.x`, darker rings, silvered where the weather gets at it. */
export function cedar(p: Palette, color = 0xa57f58): THREE.MeshStandardMaterial {
  return p.solid({ color, roughness: 0.72, metalness: 0 }, {
    key: 'cedar',
    color: `
      vec4 cpA = texture2D(uNoise, vec2(cpUv.x * 0.09, cpUv.y * 1.5));
      vec4 cpB = texture2D(uNoise, vec2(cpUv.x * 0.31, cpUv.y * 5.1 + cpA.r * 0.4));
      {
        float ring = 0.5 + 0.5 * sin((cpUv.y * 30.0 + cpA.r * 9.0) * 2.0);
        diffuseColor.rgb *= mix(0.55, 1.25, cpB.r) * mix(0.82, 1.06, ring);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.4))) * vec3(1.25, 1.2, 1.12), 0.4 * smoothstep(0.45, 0.8, texture2D(uNoise, cpP.xz * 0.2 + cpP.y * 0.07).r));
        cpRough = 0.22 * (cpB.b - 0.5);
      }`,
    bend: 'cpBend = vec3(cpB.r - 0.5, 0.0, 0.5 - cpB.r) * 0.24;',
  })
}

/** Sailcloth: `uv` runs along the spar and out from it. It shivers where it hangs loose and lets the sun through. */
export function cloth(p: Palette, flutter: number): THREE.MeshStandardMaterial {
  return p.solid({ color: 0xffffff, roughness: 0.92, metalness: 0, side: THREE.DoubleSide }, {
    key: 'cloth',
    uniforms: { uFlutter: { value: flutter } },
    vertexPars: 'uniform float uFlutter;',
    vertex: `
      {
        float loose = uv.y * (1.15 - uv.y) * (0.4 + 2.4 * uv.x * (1.0 - uv.x));
        float ph = position.x * 1.3 + position.z * 1.7;
        transformed += normal * uFlutter * loose * (sin(uTime * 5.3 + uv.y * 7.0 + ph) + 0.5 * sin(uTime * 9.7 - uv.x * 11.0 + ph * 2.0));
      }`,
    color: `
      {
        float weave = texture2D(uNoise, cpP.xy * 2.3 + cpP.z * 1.9).b;
        float panel = abs(fract(cpUv.x * 5.0) - 0.5) * 2.0;
        float seam = smoothstep(0.93, 0.98, panel);
        float hem = max(smoothstep(0.955, 0.965, cpUv.x), 1.0 - smoothstep(0.035, 0.045, cpUv.x));
        diffuseColor.rgb *= (0.86 + 0.2 * weave) * (1.0 - 0.22 * seam) * (1.0 - 0.16 * hem);
        diffuseColor.rgb *= mix(vec3(0.86, 0.8, 0.7), vec3(1.0), smoothstep(0.15, 0.55, texture2D(uNoise, cpP.zy * 0.12).r));
        // day comes through it
        cpGlow = diffuseColor.rgb * 0.3 * uDay;
      }`,
  })
}

/** Something that shines by itself: runes, coals, lamps. `vary` 0 steady .. 1 breathing from place to place. */
export function glow(p: Palette, color: number, strength: number, vary = 0.5): THREE.MeshStandardMaterial {
  return p.solid({ color: 0x0b0d0c, roughness: 0.6, metalness: 0 }, {
    key: 'glow',
    uniforms: { uGlow: { value: new THREE.Color(color).multiplyScalar(strength) }, uVary: { value: vary } },
    pars: 'uniform vec3 uGlow; uniform float uVary;',
    color: `
      {
        float n = texture2D(uNoise, cpP.xy * 0.17 + cpP.z * 0.23 + vec2(uTime * 0.05, -uTime * 0.03)).r;
        cpGlow = uGlow * vColor * mix(1.0, 0.25 + 1.5 * smoothstep(0.2, 0.85, n), uVary) * mix(0.6, 1.0, uDay);
      }`,
  })
}
