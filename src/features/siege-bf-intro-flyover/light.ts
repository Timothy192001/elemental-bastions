import * as T from 'three'
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js'
import type { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { PostFX } from '../../game/post.ts'
import { SKIES } from '../../game/sky.ts'
import type { Flight } from './flight.ts'

// Use the existing ambient occlusion depth buffer. Small circles of
// confusion only, in linear light before bloom and the host's film curve.
function lens(depth: T.Texture, camera: T.PerspectiveCamera): ShaderPass {
  const shader = new T.ShaderMaterial({
    name: 'march-focus',
    depthTest: false, depthWrite: false,
    uniforms: {
      tDiffuse: { value: null }, zBuffer: { value: depth },
      clip: { value: new T.Vector2(camera.near, camera.far) },
      focus: { value: 15 }, strength: { value: 1 },
    },
    vertexShader: 'varying vec2 st; void main(){ st=uv; gl_Position=vec4(position.xy,0.,1.); }',
    fragmentShader: `
      uniform sampler2D tDiffuse, zBuffer;
      uniform vec2 clip;
      uniform float focus, strength;
      varying vec2 st;
      void main() {
        float z = texture2D(zBuffer,st).r;
        float inv = mix(1./clip.x,1./clip.y,z);
        float radius = strength*clamp(abs(inv-1./focus)*8.-0.14,0.,1.55);
        vec4 c = texture2D(tDiffuse,st);
        if (radius>0.05) {
          vec2 d = radius/vec2(textureSize(tDiffuse,0));
          vec4 a = texture2D(tDiffuse,st+d*vec2(1.,0.));
          a += texture2D(tDiffuse,st-d*vec2(1.,0.));
          a += texture2D(tDiffuse,st+d*vec2(0.5,0.866));
          a += texture2D(tDiffuse,st-d*vec2(0.5,0.866));
          a += texture2D(tDiffuse,st+d*vec2(-0.5,0.866));
          a += texture2D(tDiffuse,st-d*vec2(-0.5,0.866));
          c = c*0.25 + a*0.125;
        }
        gl_FragColor = c;
      }`,
  })
  return new ShaderPass(shader)
}

interface Pipeline { scene: T.Scene; camera: T.PerspectiveCamera; composer: EffectComposer | null }
type Vector = { target: T.Vector3; before: T.Vector3; gold: T.Vector3 }

// followSun runs after Stage3.draw. Do the relight immediately before
// PostFX draws, then return every shared value before the next frame.
export function afternoon(scene: T.Scene, flight: Flight, still: boolean): () => void {
  const sun = scene.children.find(c => c instanceof T.DirectionalLight) as T.DirectionalLight | undefined
  const fill = scene.children.find(c => c instanceof T.HemisphereLight) as T.HemisphereLight | undefined
  const fog = scene.fog instanceof T.Fog ? scene.fog : null
  const tint = new T.Color(0xffcf94), haze = new T.Color(0xd5b18b)
  const color = new T.Color(), mist = new T.Color(), position = new T.Vector3()
  const direction = new T.Vector3(0.51, 0.29, 0.81).normalize()
  // Keep one silhouette through the continuous push. The normal High
  // switch at 110 m falls right in the middle of the gate reveal.
  const castle = scene.getObjectByName('siege-citadel')
  const middle = castle?.getObjectByName('siege-citadel-1')
  const distant = castle?.getObjectByName('siege-citadel-2')
  const vectors: Vector[] = []
  for (const obj of scene.children) {
    const u = (obj as T.Mesh<T.BufferGeometry, T.ShaderMaterial>).material?.uniforms
    if (!u?.uHorizon || !u.uDisc || !u.uSun) continue
    const add = (key: string, gold: T.Vector3) => {
      if (u[key]?.value instanceof T.Vector3) vectors.push({ target: u[key].value, before: new T.Vector3(), gold })
    }
    add('uSun', direction)
    add('uHorizon', new T.Vector3(...SKIES.gold.horizon))
    add('uMid', new T.Vector3(0.68, 0.74, 0.82))
    add('uGlow', new T.Vector3(...SKIES.gold.glow))
    add('uCloudLit', new T.Vector3(...SKIES.gold.cloudLit))
  }
  let pass: ShaderPass | null = null
  let pipeline: EffectComposer | null = null
  const own = PostFX.prototype.render
  const render = function (this: PostFX): void {
    const host = this as unknown as Pipeline
    if (host.scene !== scene) return own.call(this)
    const k = flight.weight
    if (!still && this.active === 'high' && host.composer) {
      if (!pass) {
        const ao = host.composer.passes[1] as unknown as { depthTexture?: T.Texture }
        if (ao?.depthTexture) {
          pass = lens(ao.depthTexture, host.camera)
          pipeline = host.composer
          pipeline.insertPass(pass, 2)
        }
      }
      if (pass) {
        pass.uniforms.focus.value = flight.focus
        pass.uniforms.strength.value = k
      }
    }
    const pin = this.active === 'high' && middle !== undefined && distant !== undefined
    const oldMiddle = middle?.visible, oldFar = distant?.visible
    if (pin) {
      middle.visible = true
      distant.visible = false
    }
    const ambient = fill?.intensity ?? 0
    if (fill) fill.intensity = ambient + k * 0.38
    const power = sun?.intensity ?? 0
    const near = fog?.near ?? 0, far = fog?.far ?? 0
    if (sun) {
      color.copy(sun.color)
      position.copy(sun.position)
      sun.position.copy(sun.target.position).addScaledVector(direction, 120).lerp(position, 1 - k)
      sun.color.lerp(tint, k)
      sun.intensity += (4 - power) * k
    }
    if (fog) {
      mist.copy(fog.color)
      fog.color.lerp(haze, k)
      fog.near += (95 - near) * k
      fog.far += (530 - far) * k
    }
    for (let i = 0; i < vectors.length; i++) {
      const v = vectors[i]
      v.before.copy(v.target)
      v.target.lerp(v.gold, k)
    }
    try {
      own.call(this)
    } finally {
      if (pin) {
        middle.visible = oldMiddle!
        distant.visible = oldFar!
      }
      if (fill) fill.intensity = ambient
      if (sun) {
        sun.position.copy(position)
        sun.color.copy(color)
        sun.intensity = power
      }
      if (fog) {
        fog.color.copy(mist)
        fog.near = near
        fog.far = far
      }
      for (let i = 0; i < vectors.length; i++) vectors[i].target.copy(vectors[i].before)
    }
  }
  PostFX.prototype.render = render
  return () => {
    if (PostFX.prototype.render === render) PostFX.prototype.render = own
    if (pass) {
      pipeline?.removePass(pass)
      pass.dispose()
    }
  }
}
