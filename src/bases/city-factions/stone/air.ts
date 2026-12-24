// Warm dust hanging in the light, and the kilns' smoke. Two draw calls, moved on the graphics card.
import * as THREE from 'three'
import { makeRng } from '../../core/index.ts'
import type { StoneTheme } from './theme.ts'

export interface StoneAir {
  group: THREE.Group
  update(time: number): void
  dispose(): void
}

const PIXELS = `
  uniform float uHeight;
  float pixels( float size, float dist ) { return size * projectionMatrix[1][1] * uHeight * 0.5 / max( dist, 0.5 ); }`

const DUST_VERT = `
  attribute vec4 aSeed;
  uniform float uTime;
  uniform vec3 uBox;
  varying float vK;
  ${PIXELS}
  void main() {
    vec3 p = position;
    p.x += uTime * ( 0.12 + aSeed.x * 0.2 ) + sin( uTime * 0.31 + aSeed.y * 6.3 ) * 0.8;
    p.y += sin( uTime * 0.23 + aSeed.z * 6.3 ) * 0.7;
    p.z += cos( uTime * 0.27 + aSeed.x * 6.3 ) * 0.8;
    p.x = mod( p.x + uBox.x * 0.5, uBox.x ) - uBox.x * 0.5;
    vec4 mv = modelViewMatrix * vec4( p, 1.0 );
    float size = pixels( 0.045 + aSeed.w * 0.06, -mv.z );
    // Too small to draw as itself: one pixel, fainter. Right at the lens: gone.
    vK = min( size / 1.6, 1.0 ) * smoothstep( 0.6, 2.5, -mv.z ) * ( 0.45 + 0.55 * sin( uTime * ( 0.6 + aSeed.y ) + aSeed.z * 20.0 ) );
    gl_PointSize = clamp( size, 1.6, 16.0 );
    gl_Position = projectionMatrix * mv;
  }`
const DUST_FRAG = `
  uniform vec3 uColor;
  varying float vK;
  void main() {
    float d = length( gl_PointCoord - 0.5 ) * 2.0;
    gl_FragColor = vec4( uColor, max( 0.0, 1.0 - d * d ) * max( vK, 0.0 ) * 0.85 );
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`

const SMOKE_VERT = `
  attribute vec4 aSeed;
  uniform float uTime;
  varying float vK;
  varying float vTurn;
  ${PIXELS}
  void main() {
    float t = fract( aSeed.x + uTime * 0.085 );
    vec3 p = position;
    p.y += t * 5.5;
    p.x += t * t * 2.6 + sin( t * 7.0 + aSeed.y * 6.3 ) * 0.25 * t;
    p.z += t * t * 1.1 + cos( t * 6.0 + aSeed.z * 6.3 ) * 0.25 * t;
    vec4 mv = modelViewMatrix * vec4( p, 1.0 );
    gl_PointSize = min( pixels( 0.7 + t * 2.3, -mv.z ), 180.0 );
    vK = smoothstep( 0.0, 0.12, t ) * ( 1.0 - t ) * ( 1.0 - t ) * smoothstep( 1.0, 4.0, -mv.z );
    vTurn = aSeed.w * 6.3 + t * 1.5;
    gl_Position = projectionMatrix * mv;
  }`
const SMOKE_FRAG = `
  uniform vec3 uColor;
  uniform float uK;
  varying float vK;
  varying float vTurn;
  void main() {
    vec2 q = gl_PointCoord - 0.5;
    q = mat2( cos( vTurn ), sin( vTurn ), -sin( vTurn ), cos( vTurn ) ) * q;
    float d = length( q ) * 2.0 + sin( q.x * 13.0 + vTurn ) * cos( q.y * 11.0 ) * 0.16;
    gl_FragColor = vec4( uColor * ( 0.85 - q.y * 0.3 ), smoothstep( 1.0, 0.1, d ) * vK * uK );
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`

/** `flues`: where smoke comes out. `box`: the air the dust hangs in, its floor at y = 0. */
export function makeStoneAir(theme: StoneTheme, seed: number, motes: number, box: readonly [number, number, number], flues: readonly THREE.Vector3[]): StoneAir {
  const rnd = makeRng(seed + 77)
  const group = new THREE.Group()
  const time = { value: 0 }
  const height = { value: 800 }
  const gone: { dispose(): void }[] = []

  const add = (name: string, at: Float32Array, box3: THREE.Box3, mat: THREE.ShaderMaterial): void => {
    const n = at.length / 3
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(at, 3))
    geo.setAttribute('aSeed', new THREE.BufferAttribute(Float32Array.from({ length: n * 4 }, rnd), 4))
    geo.boundingBox = box3
    geo.boundingSphere = box3.getBoundingSphere(new THREE.Sphere())
    const points = new THREE.Points(geo, mat)
    points.name = name
    points.onBeforeRender = (renderer) => {
      height.value = renderer.getRenderTarget()?.height ?? renderer.domElement.height
      mat.uniformsNeedUpdate = true
    }
    group.add(points)
    gone.push(geo, mat)
  }

  const n = Math.round(motes * theme.motes)
  if (n > 0) {
    const at = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) {
      at[i * 3] = (rnd() - 0.5) * box[0]
      // Most of it low, where feet stir it up.
      at[i * 3 + 1] = 0.3 + rnd() ** 1.7 * box[1]
      at[i * 3 + 2] = (rnd() - 0.5) * box[2]
    }
    const mat = new THREE.ShaderMaterial({
      uniforms: { uTime: time, uHeight: height, uBox: { value: new THREE.Vector3(...box) }, uColor: { value: new THREE.Color(theme.dust) } },
      vertexShader: DUST_VERT,
      fragmentShader: DUST_FRAG,
      transparent: true,
      depthWrite: false,
    })
    add('stone-motes', at, new THREE.Box3(new THREE.Vector3(-box[0] / 2, -1, -box[2] / 2 - 1), new THREE.Vector3(box[0] / 2, box[1] + 1, box[2] / 2 + 1)), mat)
  }
  if (flues.length > 0) {
    const puffs = 11
    const at = new Float32Array(flues.length * puffs * 3)
    flues.forEach((f, i) => {
      for (let k = 0; k < puffs; k++) f.toArray(at, (i * puffs + k) * 3)
    })
    const mat = new THREE.ShaderMaterial({
      uniforms: { uTime: time, uHeight: height, uColor: { value: new THREE.Color(0x9c9084) }, uK: { value: 0.4 } },
      vertexShader: SMOKE_VERT,
      fragmentShader: SMOKE_FRAG,
      transparent: true,
      depthWrite: false,
    })
    add('stone-smoke', at, new THREE.Box3().setFromPoints([...flues]).expandByScalar(7), mat)
  }
  return {
    group,
    update(t) {
      time.value = t
    },
    dispose() {
      for (const g of gone) g.dispose()
      gone.length = 0
    },
  }
}
