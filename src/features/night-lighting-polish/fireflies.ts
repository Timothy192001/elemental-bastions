// Fireflies, and embers that rise from fires: one instanced draw call whose motion is worked out on the graphics card.
import * as THREE from 'three'
import type { Speck } from './rules.ts'

export interface FliesOptions {
  /** what the fireflies and the embers glow in (0xrrggbb) */
  color: number
  ember: number
  /** Metres: the fireflies' square lies round the camera again and again. 0: they are where they were put. */
  wrap: number
  /** less motion: they glow where they are and no ember rises */
  calm: boolean
}

export class Fireflies {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>
  private readonly u: { uTime: { value: number }; uShow: { value: number }; uCam: { value: THREE.Vector3 }; uFloor: { value: number } }

  constructor(specks: readonly Speck[], o: FliesOptions) {
    const list = o.calm ? specks.filter((s) => !s.ember) : specks
    const g = new THREE.InstancedBufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3))
    g.setIndex([0, 1, 2, 0, 2, 3])
    g.setAttribute('aSpot', new THREE.InstancedBufferAttribute(Float32Array.from(list.flatMap((s) => [s.x, s.y, s.z, s.phase])), 4))
    g.setAttribute('aWay', new THREE.InstancedBufferAttribute(Float32Array.from(list.flatMap((s) => [s.ember ? 1 : 0, s.pace, s.roam])), 3))
    g.instanceCount = list.length
    this.u = { uTime: { value: 0 }, uShow: { value: 0 }, uCam: { value: new THREE.Vector3() }, uFloor: { value: 0 } }
    const m = new THREE.ShaderMaterial({
      name: 'fireflies',
      uniforms: { ...this.u, uFly: { value: new THREE.Color(o.color) }, uEmber: { value: new THREE.Color(o.ember) }, uWrap: { value: o.wrap }, uMove: { value: o.calm ? 0.12 : 1 } },
      transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        attribute vec4 aSpot;
        attribute vec3 aWay; // ember or not, pace, how far it roams
        uniform float uTime, uShow, uWrap, uMove, uFloor;
        uniform vec3 uCam;
        varying vec2 vAt;
        varying vec2 vK; // light, ember or not
        void main() {
          vAt = position.xy;
          float a = aSpot.w * 6.2832;
          float t = uTime * aWay.y * uMove;
          vec3 at = aSpot.xyz;
          float light;
          float size;
          if (aWay.x > 0.5) {
            // up from its fire, drifting off and going out
            float life = fract(uTime * aWay.y * 0.55 + aSpot.w);
            at.y += life * 3.4;
            at.x += (sin(a + life * 4.0 + uTime * 0.7) * 0.5 + sin(a * 3.0) * 0.35) * aWay.z * (0.3 + life * 1.6);
            at.z += (cos(a * 2.0 + life * 5.0) * 0.5 + cos(a * 5.0) * 0.35) * aWay.z * (0.3 + life * 1.6);
            light = smoothstep(0.0, 0.08, life) * (1.0 - life) * (0.7 + 0.3 * sin(uTime * 17.0 + a * 9.0));
            size = 0.035;
          } else {
            if (uWrap > 0.0) {
              at.xz = uCam.xz + mod(at.xz - uCam.xz + uWrap * 0.5, uWrap) - uWrap * 0.5;
              at.y += uFloor;
            }
            at += vec3(sin(t * 0.63 + a) + 0.5 * sin(t * 1.31 + a * 3.0), 0.32 * sin(t * 0.87 + a * 2.0), cos(t * 0.55 + a * 1.7) + 0.5 * cos(t * 1.17 + a)) * aWay.z;
            // it lights up, and is dark for longer
            float beat = max(0.0, sin(uTime * mix(0.55, 1.2, aSpot.w) + a * 7.0));
            light = beat * beat * beat;
            size = 0.05;
          }
          vec4 mv = viewMatrix * vec4(at, 1.0);
          float d = -mv.z;
          // never smaller than a pixel or two; gone before the square's edge, and not in one's eyes
          light *= smoothstep(1.0, 2.6, d);
          if (uWrap > 0.0 && aWay.x < 0.5) light *= 1.0 - smoothstep(uWrap * 0.36, uWrap * 0.49, length(at.xz - uCam.xz));
          size = max(size, d * 0.0024) * 4.0;
          vK = vec2(light * uShow, aWay.x);
          mv.xy += position.xy * size;
          gl_Position = vK.x > 0.004 ? projectionMatrix * mv : vec4(2.0, 2.0, 2.0, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uFly, uEmber;
        varying vec2 vAt;
        varying vec2 vK;
        void main() {
          float r = min(1.0, length(vAt));
          float soft = 1.0 - r;
          float heart = 1.0 - smoothstep(0.12, 0.34, r);
          vec3 c = mix(uFly, uEmber, vK.y);
          c = c * (soft * soft * soft * 0.5 + heart * 1.6) + vec3(heart * 0.5);
          gl_FragColor = vec4(c * vK.x, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    })
    this.mesh = new THREE.Mesh(g, m)
    this.mesh.name = 'fireflies'
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 4
  }

  step(dt: number, show: number, x: number, y: number, z: number, floor: number, shown: boolean): void {
    const { u } = this
    u.uTime.value += dt
    u.uShow.value = show
    u.uCam.value.set(x, y, z)
    u.uFloor.value = floor
    this.mesh.visible = shown || show > 0.01
  }

  dispose(): void {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
  }
}
