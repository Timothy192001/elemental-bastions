import * as T from 'three'
import type { Bake } from './kit.ts'

// Both distance bands use the same ground-relative stride. During stance
// the boot goes back exactly as far as its instance advances.
const step = /* glsl */ `
vec2 boot(float phase, float cycleLength, bool left) {
  if (cycleLength == 0.) return vec2(0.);
  float p = fract(phase + (left ? .5 : 0.));
  float swing = max(0., p * 2. - 1.);
  return vec2(.115 * sin(3.14159 * swing), cycleLength * (.25 - p + smoothstep(0., 1., swing)));
}
`

const pose = /* glsl */ `
attribute float partId;
attribute vec4 stride;
vec3 thrust(vec3 p, float angle) {
  float c = cos(angle), s = sin(angle);
  return vec3(p.x, p.y*c - p.z*s, p.y*s + p.z*c);
}
`
const close = /* glsl */ `
uniform highp sampler2D uVatPos;
uniform highp sampler2D uVatNrm;
uniform float uVatRows;
attribute vec3 hand;
attribute vec3 guard;
attribute vec3 crown;
ivec2 sampleAt(float frame) {
  int w = textureSize(uVatPos, 0).x;
  int v = int(partId + .5);
  return ivec2(v % w, int(frame) * int(uVatRows) + v / w);
}
vec3 readPose(highp sampler2D atlas) {
  return mix(texelFetch(atlas, sampleAt(stride.x), 0).xyz, texelFetch(atlas, sampleAt(stride.y), 0).xyz, stride.z);
}
`
const closePoint = /* glsl */ `
vec3 transformed;
if (partId >= 0.) transformed = readPose(uVatPos);
else if (partId == -1.) transformed = hand + thrust(position, stride.w);
else if (partId == -2.) transformed = guard + position + vec3(0., .015, .14);
else transformed = crown + position;
`
const middlePoint = /* glsl */ `
vec3 transformed = position;
if (partId < 2.) {
  float w = 1. - smoothstep(.17, .90, position.y);
  transformed.yz += w * boot(stride.x, stride.y, partId < 0.);
} else {
  if (partId == 3.) transformed = thrust(position, stride.w) + vec3(0., .99, .18 + stride.z*.35);
  transformed.z += stride.z * .14;
  transformed.y += stride.y * .014 * cos(12.56637 * stride.x);
}
`

export function uniform(b?: Bake) {
  const mat = new T.MeshLambertMaterial({ vertexColors: true })
  mat.customProgramCacheKey = () => b ? 'siege-files-vat' : 'siege-files-mid'
  mat.onBeforeCompile = s => {
    if (b) Object.assign(s.uniforms, b.bands[1].meshes[0].material.userData.vat)
    s.vertexShader = pose + (b ? close : step) + s.vertexShader
      .replace('#include <beginnormal_vertex>', b
        ? 'vec3 objectNormal = partId >= 0. ? normalize(readPose(uVatNrm)) : normal;'
        : '#include <beginnormal_vertex>')
      .replace('#include <begin_vertex>', b ? closePoint : middlePoint)
  }
  return mat
}

// A small mipmapped silhouette. Red and green store cloth and metal weights.
// Filter the coverage instead of cutting thin pikes in and out at a threshold.
export function distant() {
  const canvas = typeof document === 'undefined' ? null : document.createElement('canvas')
  if (canvas) { canvas.width = 64; canvas.height = 128 }
  const c = canvas?.getContext('2d')
  if (c) {
    function shape(ctx: CanvasRenderingContext2D, ink: string, ...xy: number[]) {
      ctx.fillStyle = ink
      ctx.beginPath()
      for (let i = 0; i < xy.length; i += 2) ctx.lineTo(xy[i], xy[i + 1])
      ctx.fill()
    }
    shape(c, '#143000', 19,89,45,89,46,127,36,127,32,103,27,127,16,127)
    shape(c, '#ff1100', 16,61,31,54,48,62,43,78,48,98,15,98,20,78)
    shape(c, '#008800', 23,57,24,47,31,43,40,47,41,57)
    shape(c, '#00e000', 22,53,42,53,42,56,22,56)
    shape(c, '#003000', 12,88,9,14,12,14,16,88)
    shape(c, '#00ff00', 6,17,10,1,15,17)
    shape(c, '#ff1600', 10,17,30,21,11,29)
    shape(c, '#009900', 34,68,58,68,58,93,46,99,34,93)
    shape(c, '#aa0600', 36,70,56,70,56,91,46,96,36,91)
  }
  const map = canvas ? new T.CanvasTexture(canvas) : new T.Texture()
  const mat = new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false })
  mat.customProgramCacheKey = () => 'siege-files-far'
  mat.onBeforeCompile = s => {
    s.vertexShader = step + 'attribute vec2 march;\n' + s.vertexShader.replace('#include <project_vertex>', `
      vec3 right = normalize(vec3(viewMatrix[0][0], 0., viewMatrix[2][0]));
      vec3 offset = (position.x * right + vec3(0., position.y, 0.)) * instanceMatrix[1][1];
      if (position.y < .01 && march.y > 0.) {
        vec2 foot = boot(march.x, march.y, position.z < 0.);
        offset.y += foot.x * instanceMatrix[1][1];
        offset.z += foot.y * instanceMatrix[2][2];
      }
      vec4 mvPosition = modelViewMatrix * vec4(instanceMatrix[3].xyz + offset, 1.);
      gl_Position = projectionMatrix * mvPosition;
    `)
    s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', '').replace('#include <map_fragment>', `
      vec4 ink = texture2D(map, vMapUv);
      diffuseColor.rgb = vColor.rgb * ink.r + vec3(.61,.56,.48) * ink.g;
      diffuseColor.a *= ink.a;
    `)
  }
  return mat
}
