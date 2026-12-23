// What hangs in an arena's air: cloud wisps drifting past, a sea of cloud under a mountain top, sparks off the
// fissures. One instanced mesh, one disc and one set of points, all moved on the card; no lights.
import * as THREE from 'three'
import { fbm2, saturate } from '../forge/assets/core/noise.ts'
import { createRng } from '../forge/assets/core/rng.ts'
import type { Heightfield } from '../forge/runtime/heightfield.ts'
import type { CloudDef, ProceduralArena, ProceduralHeightmap } from '../format.ts'

/** Tiling billows: R soft, G finer. */
function billows(size: number): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const [u, v] = [x / size, y / size]
      const o = (y * size + x) * 4
      data[o] = saturate(fbm2(u * 4, v * 4, 5, 3, 4) * 0.95 + 0.5) * 255
      data[o + 1] = saturate(fbm2(u * 9, v * 9, 4, 17, 9) * 1.05 + 0.5) * 255
      data[o + 3] = 255
    }
  }
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.magFilter = THREE.LinearFilter
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.needsUpdate = true
  return t
}

export interface Air {
  objects: THREE.Object3D[]
  time: { value: number }
  dispose(): void
}

export function buildClouds(def: CloudDef, sun: THREE.Vector3, light: { lit: THREE.Color; shade: THREE.Color }, seed: number, lean: boolean): Air {
  const map = billows(lean ? 128 : 256)
  const time = { value: 0 }
  const objects: THREE.Mesh[] = []
  const base = {
    uMap: { value: map },
    uTime: time,
    uSun: { value: sun },
    uLit: { value: light.lit },
    uShade: { value: light.shade },
    uColor: { value: new THREE.Color(def.color) },
  }
  if (def.wisps) {
    const w = def.wisps
    const rng = createRng(seed)
    const count = Math.round(w.count * (lean ? 0.5 : 1))
    const at = new Float32Array(count * 4)
    const look = new Float32Array(count * 4)
    for (let i = 0; i < count; i++) {
      const angle = ((i + rng.next() * 0.8) / count) * Math.PI * 2
      const r = rng.range(w.distance[0], w.distance[1])
      at.set([Math.sin(angle) * r, rng.range(w.height[0], w.height[1]), Math.cos(angle) * r, rng.range(w.size[0], w.size[1])], i * 4)
      look.set([rng.next(), rng.next(), rng.range(0.6, 1), rng.range(0.32, 0.55)], i * 4)
    }
    const g = new THREE.InstancedBufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3))
    g.setIndex([0, 1, 2, 0, 2, 3])
    g.setAttribute('aAt', new THREE.InstancedBufferAttribute(at, 4))
    g.setAttribute('aLook', new THREE.InstancedBufferAttribute(look, 4))
    g.instanceCount = count
    const m = new THREE.ShaderMaterial({
      name: 'arena-wisps', transparent: true, depthWrite: false, fog: true,
      uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...base, uOpacity: { value: w.opacity }, uSpeed: { value: w.speed } },
      vertexShader: /* glsl */ `
        attribute vec4 aAt;
        attribute vec4 aLook;
        uniform float uTime, uSpeed;
        varying vec2 vUv;
        varying vec4 vLook;
        varying vec3 vRight;
        varying float vNear;
        #include <common>
        #include <fog_pars_vertex>
        void main() {
          // slowly round the arena, each at its own pace, rising and sinking a little
          float a = uTime * uSpeed / max( 20.0, length( aAt.xz ) ) * ( 0.6 + aLook.x * 0.8 );
          vec3 c = aAt.xyz;
          c.xz = mat2( cos( a ), - sin( a ), sin( a ), cos( a ) ) * c.xz;
          c.y += sin( uTime * 0.06 + aLook.y * 6.28 ) * aAt.w * 0.12;
          vec4 mvPosition = modelViewMatrix * vec4( c, 1.0 );
          mvPosition.xy += position.xy * vec2( aAt.w, aAt.w * aLook.w );
          vUv = position.xy;
          vLook = aLook;
          vRight = vec3( viewMatrix[ 0 ][ 0 ], viewMatrix[ 1 ][ 0 ], viewMatrix[ 2 ][ 0 ] );
          vNear = smoothstep( aAt.w * 0.5, aAt.w * 1.6, - mvPosition.z );
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap;
        uniform float uTime, uOpacity;
        uniform vec3 uSun, uLit, uShade, uColor;
        varying vec2 vUv;
        varying vec4 vLook;
        varying vec3 vRight;
        varying float vNear;
        #include <common>
        #include <fog_pars_fragment>
        float puff( vec2 p ) {
          vec2 q = p * vec2( 0.34, 0.2 ) + vLook.xy * 7.0;
          float n = texture2D( uMap, q + uTime * 0.004 ).r * 0.65 + texture2D( uMap, q * 2.3 - uTime * 0.007 ).g * 0.35;
          float r = 1.0 - dot( p, p );
          return clamp( r, 0.0, 1.0 ) * smoothstep( 0.36, 0.72, n + r * 0.2 );
        }
        void main() {
          float d = puff( vUv );
          if ( d < 0.004 ) discard;
          // brighter on the side the sun is on, darker underneath
          float toward = d - puff( vUv + vec2( dot( vRight, uSun ), uSun.y ) * 0.2 );
          vec3 col = mix( uShade, uLit, clamp( 0.55 + toward * 1.2 + vUv.y * 0.25, 0.0, 1.0 ) ) * uColor;
          gl_FragColor = vec4( col, d * uOpacity * vLook.z * vNear );
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
    })
    const mesh = new THREE.Mesh(g, m)
    mesh.name = 'arena-wisps'
    mesh.frustumCulled = false
    mesh.renderOrder = 4
    objects.push(mesh)
  }
  if (def.sea) {
    const g = new THREE.RingGeometry(def.sea.from, 1500, 64, 10)
    g.rotateX(-Math.PI / 2)
    // rings closer together near the arena
    const p = g.getAttribute('position')
    for (let i = 0; i < p.count; i++) {
      const [x, z] = [p.getX(i), p.getZ(i)]
      const r = Math.hypot(x, z)
      const t = (r - def.sea.from) / (1500 - def.sea.from)
      const to = def.sea.from + (1500 - def.sea.from) * t * t
      p.setXYZ(i, (x / r) * to, 0, (z / r) * to)
    }
    const m = new THREE.ShaderMaterial({
      name: 'arena-cloud-sea', transparent: true, depthWrite: false, fog: true,
      uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...base, uFrom: { value: def.sea.from } },
      vertexShader: /* glsl */ `
        varying vec3 vP;
        #include <common>
        #include <fog_pars_vertex>
        void main() {
          vP = ( modelMatrix * vec4( position, 1.0 ) ).xyz;
          vec4 mvPosition = viewMatrix * vec4( vP, 1.0 );
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap;
        uniform float uTime, uFrom;
        uniform vec3 uSun, uLit, uShade, uColor;
        varying vec3 vP;
        #include <common>
        #include <fog_pars_fragment>
        float top( vec2 p ) {
          return texture2D( uMap, p * 0.0019 + uTime * 0.0006 ).r * 0.62 + texture2D( uMap, p * 0.0083 - uTime * 0.0011 ).r * 0.27 + texture2D( uMap, p * 0.027 + uTime * 0.002 ).g * 0.11;
        }
        void main() {
          // the tops stand up from the sheet: step along the view ray to where it meets them
          vec3 v = normalize( vP - cameraPosition );
          vec2 p = vP.xz;
          float h = top( p );
          p -= v.xz / max( 0.12, - v.y ) * ( h - 0.35 ) * 16.0;
          h = top( p );
          float lit = clamp( 0.5 + ( h - top( p + normalize( uSun.xz ) * 16.0 ) ) * 3.4 + ( h - 0.5 ) * 1.1, 0.0, 1.0 );
          float away = length( vP.xz );
          float a = smoothstep( 0.2, 0.5, h + smoothstep( uFrom, uFrom + 140.0, away ) * 0.42 ) * smoothstep( uFrom, uFrom + 26.0, away );
          gl_FragColor = vec4( mix( uShade, uLit, lit ) * uColor, a * 0.97 * smoothstep( 1150.0, 380.0, away ) );
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
    })
    const mesh = new THREE.Mesh(g, m)
    mesh.position.y = def.sea.level
    mesh.name = 'arena-cloud-sea'
    mesh.frustumCulled = false
    mesh.renderOrder = 2
    objects.push(mesh)
  }
  return {
    objects,
    time,
    dispose() {
      for (const o of objects) {
        o.geometry.dispose()
        ;(o.material as THREE.Material).dispose()
      }
      map.dispose()
    },
  }
}

/** Points along the glowing fissures, `every` metres apart, where the melt is hottest. */
export function emberSpots(recipe: ProceduralHeightmap, field: Heightfield, reach: number, every: number): { x: number; y: number; z: number }[] {
  const out: { x: number; y: number; z: number }[] = []
  for (const f of recipe.features) {
    if (f.type !== 'channel' || !f.ember) continue
    for (let i = 0; i + 1 < f.points.length; i++) {
      const [ax, az] = f.points[i]
      const [bx, bz] = f.points[i + 1]
      const n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / every))
      for (let k = 0; k < n; k++) {
        // the drawn line is broken up: find its lowest ground nearby
        const [mx, mz] = [ax + ((bx - ax) * (k + 0.5)) / n, az + ((bz - az) * (k + 0.5)) / n]
        let best = { x: mx, y: Infinity, z: mz }
        for (let dx = -3; dx <= 3; dx++) {
          for (let dz = -3; dz <= 3; dz++) {
            const y = field.heightAt(mx + dx, mz + dz)
            if (y < best.y) best = { x: mx + dx, y, z: mz + dz }
          }
        }
        if (Math.max(Math.abs(best.x), Math.abs(best.z)) < reach) out.push(best)
      }
    }
  }
  return out
}

export function buildEmbers(def: NonNullable<ProceduralArena['embers']>, spots: readonly { x: number; y: number; z: number }[], seed: number, lean: boolean): Air {
  const time = { value: 0 }
  const rng = createRng(seed)
  const n = Math.round(def.count * (lean ? 0.5 : 1))
  const pos = new Float32Array(n * 3)
  const look = new Float32Array(n * 4)
  for (let i = 0; i < n; i++) {
    const s = spots[rng.int(spots.length)]
    pos.set([s.x + rng.jitter(1.1), s.y + 0.2, s.z + rng.jitter(1.1)], i * 3)
    look.set([rng.next(), rng.range(2.6, 6.5), rng.range(2.5, 8), rng.range(0.5, 1.4)], i * 4)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('aLook', new THREE.BufferAttribute(look, 4))
  const m = new THREE.ShaderMaterial({
    name: 'arena-embers', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: time, uColor: { value: new THREE.Color(def.color) }, uHot: { value: new THREE.Color(def.hot) }, uScale: { value: 400 } },
    vertexShader: /* glsl */ `
      attribute vec4 aLook;
      uniform float uTime, uScale;
      varying float vLife;
      void main() {
        float t = fract( uTime / aLook.y + aLook.x );
        vLife = t;
        vec3 p = position;
        p.y += t * aLook.z;
        p.x += sin( t * 7.0 + aLook.x * 40.0 ) * 0.35 * t + t * t * 1.7;
        p.z += cos( t * 5.0 + aLook.x * 90.0 ) * 0.35 * t + t * t * 0.7;
        vec4 mv = modelViewMatrix * vec4( p, 1.0 );
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp( 0.055 * aLook.w * uScale / - mv.z, 1.0, 14.0 );
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor, uHot;
      varying float vLife;
      void main() {
        float d = length( gl_PointCoord - 0.5 ) * 2.0;
        float a = smoothstep( 1.0, 0.1, d ) * smoothstep( 0.0, 0.08, vLife ) * ( 1.0 - vLife ) * ( 0.6 + 0.4 * sin( vLife * 60.0 ) );
        gl_FragColor = vec4( mix( uHot, uColor, smoothstep( 0.0, 0.5, vLife ) ) * a * 3.0, 1.0 );
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
  const points = new THREE.Points(g, m)
  points.name = 'arena-embers'
  points.frustumCulled = false
  points.renderOrder = 5
  points.onBeforeRender = (r) => {
    m.uniforms.uScale.value = r.getDrawingBufferSize(size).y
  }
  return {
    objects: [points],
    time,
    dispose() {
      g.dispose()
      m.dispose()
    },
  }
}
const size = new THREE.Vector2()

