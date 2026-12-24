// Blue-flame braziers, the cold mist off the water and the ice motes in the air. All moved on the graphics card.
import * as THREE from 'three'
import { makeRng } from '../../core/index.ts'
import type { TideTheme } from './config.ts'
import { Builder, block, drum, placeCrystal, crystal, slab } from './geo.ts'
import type { TideClock, TideMaterials } from './materials.ts'
import type { TidePlan } from './plan.ts'

export interface Flame {
  x: number
  y: number
  z: number
  size: number
}

// A card that stands at the instance's place and turns to the camera; its size is the instance's scale.
const CARD = /* glsl */ `
vec4 origin = modelMatrix * instanceMatrix * vec4( 0.0, 0.0, 0.0, 1.0 );
vec2 size = vec2( length( instanceMatrix[0].xyz ), length( instanceMatrix[1].xyz ) );
vec3 toCam = cameraPosition - origin.xyz;
vec3 right = normalize( vec3( toCam.z, 0.0, - toCam.x ) + vec3( 1e-5, 0.0, 0.0 ) );
`
const END = /* glsl */ `
#include <tonemapping_fragment>
#include <colorspace_fragment>
`

function flameMaterial(theme: TideTheme, mats: TideMaterials): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name: 'tide-flame',
    uniforms: {
      uTime: mats.clock.uTideTime,
      uNoise: { value: mats.maps.snow.colour },
      uCore: { value: new THREE.Color(theme.palette.flameCore) },
      uEdge: { value: new THREE.Color(theme.palette.flameEdge) },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vUv;
      varying float vSeed;
      void main() {
        ${CARD}
        vUv = uv;
        vSeed = fract( origin.x * 3.17 + origin.z * 7.31 );
        float lift = uv.y * uv.y;
        vec3 p = origin.xyz + right * ( position.x * size.x + sin( uTime * 2.3 + vSeed * 40.0 ) * lift * 0.08 * size.y );
        p.y += uv.y * size.y;
        gl_Position = projectionMatrix * viewMatrix * vec4( p, 1.0 );
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform sampler2D uNoise;
      uniform vec3 uCore;
      uniform vec3 uEdge;
      varying vec2 vUv;
      varying float vSeed;
      void main() {
        float t = uTime + vSeed * 17.0;
        float n = texture2D( uNoise, vec2( vUv.x * 0.32 + vSeed, vUv.y * 0.3 - t * 0.42 ) ).a;
        float m = texture2D( uNoise, vec2( vUv.x * 0.75 - vSeed, vUv.y * 0.55 - t * 0.8 ) ).a;
        float lick = ( n * 0.65 + m * 0.35 ) - 0.5;
        float x = abs( vUv.x - 0.5 + lick * 0.62 * vUv.y ) * 2.0;
        // Wide just over the bowl, torn into tongues above.
        float wide = 0.6 * sqrt( clamp( vUv.y * 7.0, 0.0, 1.0 ) ) * pow( 1.0 - vUv.y, 0.62 );
        float d = wide - x + lick * 1.1 * vUv.y;
        float body = smoothstep( 0.0, 0.28, d );
        float hot = smoothstep( 0.24, 0.7, d ) * ( 1.0 - vUv.y * 0.75 );
        float fade = body * ( 1.0 - smoothstep( 0.72, 1.0, vUv.y ) );
        if ( fade < 0.004 ) discard;
        gl_FragColor = vec4( mix( uEdge, uCore, hot ) * fade * ( 0.55 + 0.75 * hot ), fade * 0.35 );
        ${END}
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    side: THREE.DoubleSide,
  })
}

function glowMaterial(theme: TideTheme, clock: TideClock): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name: 'tide-glow',
    uniforms: { uTime: clock.uTideTime, uDay: clock.uTideDay, uEdge: { value: new THREE.Color(theme.palette.flameEdge) } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying float vSeed;
      void main() {
        vec4 p = modelMatrix * instanceMatrix * vec4( position, 1.0 );
        vUv = uv - 0.5;
        vSeed = instanceMatrix[3].x * 5.0 + instanceMatrix[3].z;
        gl_Position = projectionMatrix * viewMatrix * p;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uDay;
      uniform vec3 uEdge;
      varying vec2 vUv;
      varying float vSeed;
      void main() {
        float k = max( 0.0, 1.0 - length( vUv ) * 2.0 );
        float beat = 0.88 + 0.08 * sin( uTime * 7.0 + vSeed ) + 0.06 * sin( uTime * 12.7 + vSeed * 2.0 );
        gl_FragColor = vec4( uEdge * k * k * beat * mix( 0.55, 0.16, uDay ), 1.0 );
        ${END}
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  })
}

function instanced(geo: THREE.BufferGeometry, mat: THREE.Material, name: string, places: THREE.Matrix4[]): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geo, mat, places.length)
  mesh.name = name
  places.forEach((m, i) => mesh.setMatrixAt(i, m))
  return mesh
}

/** The street braziers (pedestal, bowl, a nest of ice round the fire) and every flame in the city. */
export function buildBraziers(theme: TideTheme, plan: TidePlan, beacons: readonly Flame[], mats: TideMaterials): THREE.Object3D[] {
  const rnd = makeRng(theme.seed * 13 + 9)
  const b = new Builder(rnd)
  b.add('stone', block(0.72, 0.16, 0.72, 0.04))
  b.add('stone', drum(8, 0.27, 0.17, 0.5), 0, 0.16, 0)
  b.add('ice', drum(8, 0.21, 0.21, 0.08), 0, 0.64, 0, { tint: 0xe4f4ff })
  b.add('stone', drum(8, 0.16, 0.26, 0.24), 0, 0.72, 0)
  b.add('metal', drum(12, 0.2, 0.46, 0.27), 0, 0.96, 0)
  b.add('metal', drum(12, 0.49, 0.49, 0.06), 0, 1.21, 0)
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4
    b.at(Math.sin(a) * 0.3, 0, Math.cos(a) * 0.3, a, () => b.add('metal', slab(0.05, 1.02, 0.05), 0, 0.14, 0))
  }
  for (let i = 0; i < 7; i++) {
    const g = crystal(rnd)
    placeCrystal(g, i + 1, 8, 0.52, 0.3, rnd)
    b.add('ice', g, 0, 1.12, 0)
  }
  const at = plan.braziers.map((p) => new THREE.Matrix4().makeRotationY(rnd() * 6).setPosition(p.x, 0, p.z))
  const out: THREE.Object3D[] = b.meshes(mats.slots).map((m) => {
    const mesh = instanced(m.geometry, m.material as THREE.Material, `tide-brazier-${m.name.slice(5)}`, at)
    mesh.castShadow = mesh.receiveShadow = true
    return mesh
  })

  const flames: Flame[] = [...plan.braziers.map((p) => ({ x: p.x, y: 1.16, z: p.z, size: 1.15 })), ...beacons]
  const card = new THREE.PlaneGeometry(1, 1)
  const fire = instanced(card, flameMaterial(theme, mats), 'tide-flames', flames.map((f) => new THREE.Matrix4().makeScale(f.size * 0.86, f.size * 1.25, f.size).setPosition(f.x, f.y, f.z)))
  fire.renderOrder = 4
  out.push(fire)
  if (plan.braziers.length) {
    const pool = new THREE.PlaneGeometry(1, 1)
    pool.rotateX(-Math.PI / 2)
    const glow = instanced(pool, glowMaterial(theme, mats.clock), 'tide-glow', plan.braziers.map((p) => new THREE.Matrix4().makeScale(6.4, 1, 6.4).setPosition(p.x, 0.03, p.z)))
    glow.renderOrder = 2
    out.push(glow)
  }
  return out
}

/** Mist lying along the canals and in the corners, and fine ice drifting through the whole city. */
export function buildMist(theme: TideTheme, plan: TidePlan, mats: TideMaterials): THREE.Object3D[] {
  if (theme.mist <= 0) return []
  const rnd = makeRng(theme.seed * 29 + 3)
  const phone = theme.quality === 'phone'
  const most = Math.max(1, Math.round((phone ? 34 : 84) * theme.mist))
  const places: THREE.Matrix4[] = []
  for (let i = 0; i < most; i++) {
    const { rect: r } = plan.canals[i % plan.canals.length]
    let x = r.minX + rnd() * (r.maxX - r.minX) + (rnd() - 0.5) * 2
    let z = r.minZ + rnd() * (r.maxZ - r.minZ) + (rnd() - 0.5) * 2
    if (i % 4 === 3) {
      x = (rnd() * 2 - 1) * 35
      z = (rnd() * 2 - 1) * 38
    }
    const w = 5 + rnd() * 5
    places.push(new THREE.Matrix4().makeScale(w, 1.5 + rnd() * 1.6, 1).setPosition(x, -0.25, z))
  }
  const tint = { value: new THREE.Color(theme.palette.snow) }
  const mist = instanced(
    new THREE.PlaneGeometry(1, 1),
    new THREE.ShaderMaterial({
      name: 'tide-mist',
      uniforms: { uTime: mats.clock.uTideTime, uDay: mats.clock.uTideDay, uNoise: { value: mats.maps.snow.colour }, uTint: tint, uAmount: { value: 0.16 + 0.16 * theme.mist } },
      vertexShader: /* glsl */ `
        uniform float uTime;
        varying vec2 vUv;
        varying vec3 vSeed;
        void main() {
          ${CARD}
          vUv = uv;
          float seed = fract( origin.x * 1.31 + origin.z * 2.77 );
          // Each bank drifts over a few metres, thins out, and comes in again upwind.
          float t = fract( uTime * 0.018 + seed );
          vec3 p = origin.xyz + vec3( t - 0.5, 0.0, ( t - 0.5 ) * 0.45 ) * 9.0;
          p += right * position.x * size.x;
          p.y += uv.y * size.y * ( 0.7 + 0.5 * t );
          vec4 mv = viewMatrix * vec4( p, 1.0 );
          vSeed = vec3( seed, sin( t * 3.14159 ), smoothstep( 1.5, 6.0, - mv.z ) );
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uDay;
        uniform float uAmount;
        uniform vec3 uTint;
        uniform sampler2D uNoise;
        varying vec2 vUv;
        varying vec3 vSeed;
        void main() {
          float n = texture2D( uNoise, vUv * vec2( 0.55, 0.22 ) + vec2( vSeed.x - uTime * 0.012, vSeed.x * 3.0 ) ).a;
          vec2 e = vec2( abs( vUv.x - 0.5 ) * 2.0, vUv.y );
          float shape = ( 1.0 - smoothstep( 0.2, 1.0, e.x ) ) * smoothstep( 0.0, 0.3, e.y ) * ( 1.0 - smoothstep( 0.3, 1.0, e.y ) );
          float a = shape * smoothstep( 0.25, 0.8, n ) * vSeed.y * vSeed.z * uAmount * 2.0;
          if ( a < 0.003 ) discard;
          gl_FragColor = vec4( uTint * mix( vec3( 0.03, 0.055, 0.1 ), vec3( 0.92 ), uDay ), a );
          ${END}
        }`,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
    'tide-mist',
    places,
  )
  mist.renderOrder = 3
  mist.frustumCulled = false

  const count = Math.max(1, Math.round((phone ? 260 : 700) * theme.mist))
  const box = new THREE.Vector3(82, 14, 88)
  const pos = new Float32Array(count * 3)
  const seed = new Float32Array(count)
  for (let i = 0; i < count; i++) {
    pos.set([rnd() * box.x, rnd() * box.y, rnd() * box.z], i * 3)
    seed[i] = rnd()
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1))
  const motes = new THREE.Points(
    g,
    new THREE.ShaderMaterial({
      name: 'tide-motes',
      uniforms: { uTime: mats.clock.uTideTime, uDay: mats.clock.uTideDay, uBox: { value: box }, uTint: tint },
      vertexShader: /* glsl */ `
        attribute float aSeed;
        uniform float uTime;
        uniform vec3 uBox;
        varying float vLit;
        void main() {
          vec3 p = position + vec3( 0.5, - 0.32 - 0.25 * aSeed, 0.22 ) * uTime;
          p.xz += vec2( sin( uTime * 0.7 + aSeed * 50.0 ), cos( uTime * 0.6 + aSeed * 31.0 ) ) * 0.5;
          p = mod( p, uBox ) - vec3( uBox.x, 0.0, uBox.z ) * 0.5;
          vec4 mv = modelViewMatrix * vec4( p, 1.0 );
          // A flake turning in the light: a glint now and then.
          vLit = 0.4 + 0.6 * pow( 0.5 + 0.5 * sin( uTime * ( 1.5 + aSeed * 2.0 ) + aSeed * 90.0 ), 6.0 );
          vLit *= smoothstep( 0.6, 2.0, - mv.z ) * smoothstep( 0.0, 0.6, p.y );
          gl_PointSize = clamp( ( 26.0 + 22.0 * aSeed ) / max( 0.5, - mv.z ), 1.5, 9.0 );
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uTint;
        uniform float uDay;
        varying float vLit;
        void main() {
          float k = 1.0 - smoothstep( 0.1, 0.5, length( gl_PointCoord - 0.5 ) );
          gl_FragColor = vec4( uTint * mix( 0.45, 1.0, uDay ), k * vLit * 0.75 );
          ${END}
        }`,
      transparent: true,
      depthWrite: false,
    }),
  )
  motes.name = 'tide-motes'
  motes.renderOrder = 5
  // The shader moves the points, so the box made from where they start says little.
  motes.frustumCulled = false
  return [mist, motes]
}
