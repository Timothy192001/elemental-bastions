import { DataTexture, LinearFilter, LinearMipmapLinearFilter, MathUtils, RepeatWrapping, SRGBColorSpace } from 'three'

const { smoothstep } = MathUtils

// Eye-relative millimetres. The trim, lining and shell share this continuous
// deformation. Keep the crown rounded and let folds die out into the mantle.
export function drape(out: Float32Array, fighter: string, sx: number, y: number, z: number): void {
  const x = Math.abs(sx)
  const deep = fighter === 'earth' || fighter === 'stone'
  const front = smoothstep(z, -20, 90)
  const arch = smoothstep(y, -12, 56) * (1 - smoothstep(y, 78, 145))
  const peak = front * arch * (1 - smoothstep(x, 0, 110))
  const fall = smoothstep(y, -182, -52) * (1 - smoothstep(y, 12, 110))
  const side = fall * smoothstep(x, 72, 137) * smoothstep(z, -70, 35)
  const fold = Math.sin(0.096 * z + 0.012 * y) * side
  // Draw the opening in most below the cheekbones. Leave room behind the
  // piping for the ears, and ease the projecting back corners into the cowl.
  const jaw = smoothstep(-y, 36, 122)
  const rim = deep ? smoothstep(z, 52, 85) * smoothstep(y, -178, -125) * (1 - smoothstep(y, 5, 64)) : 0
  const tuck = rim * (21 + 19 * jaw) * smoothstep(x, 0, 82)
  const nape = deep ? smoothstep(-z, 8, 95) * (1 - smoothstep(x, 150, 190))
    * smoothstep(-y, 24, 105) * (1 - smoothstep(-y, 114, 183)) : 0
  out[0] = sx - Math.sign(sx) * ((deep ? 15 : 21) * side + 2.4 * fold + tuck + 0.18 * x * nape)
  out[1] = y + 6 * peak + 25 * jaw * rim * (1 - smoothstep(x, 30, 90)) + 3 * smoothstep(y, 75, 129)
  out[2] = z - (deep ? 12 : -6) * peak - (deep ? 9 : -3) * side - 11 * rim - (z + 132 - 0.002 * x * x) * 0.55 * nape
  out[3] = 1 - 0.14 * side - 0.12 * Math.max(0, fold)
}

// glTF atlas rows run top to bottom. CPU-backed textures work in the forge
// tools as well as in the browser. The cache belongs to the shared prototypes.
const maps = new Map<string, DataTexture>()
export function portraitMap(key: string, draw: (pixels: Uint8ClampedArray) => void): DataTexture {
  const hit = maps.get(key)
  if (hit) return hit
  const pixels = new Uint8ClampedArray(256 * 256 * 4)
  draw(pixels)
  const map = new DataTexture(new Uint8Array(pixels.buffer), 256, 256)
  map.generateMipmaps = true
  map.magFilter = LinearFilter
  map.minFilter = LinearMipmapLinearFilter
  if (key === 'pores') map.wrapS = map.wrapT = RepeatWrapping
  else map.colorSpace = SRGBColorSpace
  map.needsUpdate = true
  maps.set(key, map)
  return map
}

export function disposePortraitMaps(): void {
  for (const map of maps.values()) map.dispose()
  maps.clear()
}

// The five heads share UV landmarks. Oil on the bridge and forehead breaks
// up the highlight, while the cheeks scatter it over a wider area.
export const skinRoughness = `
  vec2 faceUV = vec2(abs(vMapUv.x - 0.482), vMapUv.y - 0.31);
  float bridge = 1.0 - smoothstep(0.0, 1.0, length(faceUV * vec2(26.0, 10.0)));
  float brow = 1.0 - smoothstep(0.0, 1.0, length((faceUV - vec2(0.0, -0.09)) * vec2(8.0, 15.0)));
  float cheek = 1.0 - smoothstep(0.0, 1.0, length((faceUV - vec2(0.10, 0.054)) * vec2(14.0, 18.0)));
  roughnessFactor = clamp(pore.b + (roughnessFactor - 0.4) * 0.14
    - 0.09 * bridge - 0.055 * brow + 0.038 * cheek, 0.42, 0.69);`

export function skyBounce(skin: boolean): string {
  return `
    float faceDot = clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
    float edge = (1.0 - faceDot) * (1.0 - faceDot);
    reflectedLight.indirectDiffuse *= 1.0 + faceDot * ${skin ? 'vec3(0.48, 0.36, 0.31)' : 'vec3(0.66)'};
    reflectedLight.indirectDiffuse += edge * irradiance * diffuseColor.rgb * vec3(0.04, 0.052, 0.07);`
}
