import * as T from 'three'
import { makeRng } from '../../bases/core/index.ts'
import type { CutsceneOptions, Ground } from '../../bases/siege/cutscene/index.ts'
import { noiseUniform } from '../../game/element-glsl.ts'

// One pool of camera-facing smoke and heel dust. The third kind projects a
// feathered contact shadow onto the ground even without a phone shadow map.
export class Air {
  readonly mesh: T.InstancedMesh<T.PlaneGeometry, T.ShaderMaterial>
  private readonly time = { value: 0 }
  private readonly march = { value: 0 }
  private readonly alpha = { value: 1 }

  constructor(o: CutsceneOptions, spots: readonly Ground[], seed: number, low: boolean) {
    const rng = makeRng(seed + 882)
    const geo = new T.PlaneGeometry()
    const mat = new T.ShaderMaterial({
      name: 'march-air', transparent: true, depthWrite: false,
      uniforms: { clock: this.time, left: this.march, weight: this.alpha, cloud: noiseUniform() },
      vertexShader: `
        uniform float clock, left, weight;
        attribute vec3 mote;
        varying vec4 v;
        varying vec2 st;
        void main() {
          vec3 center = instanceMatrix[3].xyz;
          float kind = mote.x, seed = mote.y, size = mote.z;
          float age = fract(seed + clock * (kind < 0.5 ? 0.174 : 1.35));
          float a = weight * smoothstep(0.,0.19,age) * (1.-smoothstep(0.38,1.,age));
          vec4 p;
          if (kind > 1.5) {
            center.z -= left;
            center.x -= 0.46;
            center.xz += position.xy * vec2(2.65,-1.03);
            p = viewMatrix * vec4(center,1.);
            a = 0.51 * weight;
          } else {
            if (kind < 0.5) {
              center += vec3(-age*age*6.5 + sin(age*6.+seed)*0.46,age*10.,age*1.7)*size;
              size *= 2.4 + age*8.5;
              a *= 0.41;
            } else {
              center.z -= left + age*1.17;
              center.x += seed*0.6 - 0.3 - age*0.45;
              center.y += age*0.64;
              size *= 0.52 + age*2.;
              a *= 0.34 * smoothstep(0.,0.5,left);
            }
            p = viewMatrix * vec4(center,1.);
            p.xy += position.xy * size;
          }
          v = vec4(kind,seed,age,a * smoothstep(0.6,3.,-p.z));
          st = uv;
          gl_Position = projectionMatrix * p;
        }`,
      fragmentShader: `
        uniform sampler2D cloud;
        varying vec4 v;
        varying vec2 st;
        void main() {
          vec2 q = st*2.-1.;
          float r = dot(q,q);
          if (r>1.) discard;
          float opacity = v.w * (1.-smoothstep(0.,1.,r));
          vec3 col = vec3(0.027,0.015,0.009);
          if (v.x<1.5) {
            vec2 n = texture2D(cloud, st*0.5 + vec2(v.y,v.z*0.14)).rg;
            float w = 0.7*n.r + 0.3*texture2D(cloud,st+0.23*n.g+v.y).g;
            opacity *= smoothstep(0.14,0.82,w);
            col = v.x < 0.5 ? mix(vec3(0.065,0.056,0.052),vec3(0.54,0.44,0.32),w*st.y+0.19*v.z)
                           : vec3(0.83,0.54,0.29);
          }
          gl_FragColor = vec4(col,opacity);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    })
    const count = low ? 6 : 11
    const mesh = this.mesh = new T.InstancedMesh(geo, mat, spots.length * 2 + 10 * count)
    mesh.count = 0
    mesh.frustumCulled = false
    mesh.renderOrder = 2
    mesh.name = 'flyover-air'
    const data = new T.InstancedBufferAttribute(new Float32Array(mesh.instanceMatrix.count * 3), 3)
    geo.setAttribute('mote', data)
    const matrix = new T.Matrix4()
    const add = (x: number, y: number, z: number, kind: number, seed: number, size: number) => {
      mesh.setMatrixAt(mesh.count, matrix.makeTranslation(x, y, z))
      data.setXYZ(mesh.count++, kind, seed, size)
    }
    const start = o.stage.hero.z, span = o.stage.gate.z - start
    for (const side of [-1, 1]) {
      for (const p of [[14, -0.025], [26, 0.23], [21, 0.44], [29, 0.61], [17, 0.95]]) {
        const x = p[0] * side, z = start + span * p[1] + side * 1.5
        const size = 0.72 + rng() * 0.64
        for (let i = 0; i < count; i++) add(x, o.ground(x, z), z, 0, i / count, size)
      }
    }
    for (let i = 0; i < spots.length; i++) {
      const p = spots[i]
      const y = o.ground(p.x, p.z)
      add(p.x, y + 0.108, p.z, 2, 0, 1)
      if (i % (low ? 4 : 2) === 0) add(p.x, y + 0.15, p.z, 1, rng(), 1)
    }
  }

  step(t: number, left: number, weight: number): void {
    this.time.value = t
    this.march.value = left
    this.alpha.value = weight
  }

  dispose(): void {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
    this.mesh.dispose()
  }
}
