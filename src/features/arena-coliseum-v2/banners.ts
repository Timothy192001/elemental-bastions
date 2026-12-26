// The four factions' cloths: long ones down the arcade and the gates, short ones over the front wall. One picture with all
// eight cloths, one instanced draw; they stir in the world's wind and shake while their side cheers.
import * as THREE from 'three'
import { stampSvg } from '../../art/faction-crests.ts'
import { FEELING_GLSL, type Feeling } from '../arena-crowd-atmosphere/feeling.ts'
import { CLOTH, SIDES } from '../arena-crowd-atmosphere/rules.ts'
import type { Hanging } from './plan.ts'

const CELL = 256
const LONG = 560
const SHORT = 80

/** The sign's outline, 46 units across from (9, 9): the game's own (src/art/faction-crests.ts). */
export const signPath = (f: (typeof SIDES)[number]): string => / d="([^"]+)"/.exec(stampSvg(f))?.[1] ?? ''

const css = (hex: number): string => `#${hex.toString(16).padStart(6, '0')}`

function paint(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = CELL * 4
  canvas.height = LONG + SHORT
  const g = canvas.getContext('2d')!
  SIDES.forEach((f, i) => {
    const { main, dark, accent } = CLOTH[f]
    // (Gale's own colour is as pale as its trim: its sign is dark on light)
    const sign = css(f === 'gale' ? dark : accent)
    const cut = new Path2D(signPath(f))
    const mark = (x: number, y: number, size: number): void => {
      g.save()
      g.translate(x - size / 2, y - size / 2)
      g.scale(size / 46, size / 46)
      g.translate(-9, -9)
      g.fillStyle = sign
      g.fill(cut, 'evenodd')
      g.restore()
    }
    for (const [y, high] of [[0, LONG], [LONG, SHORT]] as const) {
      g.save()
      g.beginPath()
      g.rect(i * CELL, y, CELL, high)
      g.clip()
      g.translate(i * CELL, y)
      g.fillStyle = css(main)
      g.fillRect(0, 0, CELL, high)
      const long = high === LONG
      if (long) {
        g.fillStyle = css(dark)
        g.fillRect(0, 0, CELL, 46)
        g.fillRect(0, high - 120, CELL, 120)
        g.fillStyle = sign
        for (const s of [56, high - 134]) g.fillRect(0, s, CELL, 6)
        g.beginPath()
        g.arc(CELL / 2, 215, 98, 0, Math.PI * 2)
        g.lineWidth = 7
        g.strokeStyle = sign
        g.stroke()
        mark(CELL / 2, 215, 150)
        mark(CELL / 2, high - 78, 48)
      } else for (const x of [48, 128, 208]) mark(x, high / 2, 46)
      g.strokeStyle = sign
      g.lineWidth = long ? 12 : 8
      g.strokeRect(long ? 10 : 5, long ? -20 : 5, CELL - (long ? 20 : 10), high + (long ? 10 : -10))
      // the weave, and weather
      g.globalAlpha = 0.07
      g.fillStyle = '#000'
      for (let t = 0; t < high; t += 4) g.fillRect(0, t, CELL, 1.5)
      for (let t = 0; t < CELL; t += 4) g.fillRect(t, 0, 1.5, high)
      g.globalAlpha = 1
      const worn = g.createLinearGradient(0, 0, 0, high)
      worn.addColorStop(0, '#0004')
      worn.addColorStop(0.2, '#0000')
      worn.addColorStop(0.7, '#0000')
      worn.addColorStop(1, '#3a281866')
      g.fillStyle = worn
      g.fillRect(0, 0, CELL, high)
      g.restore()
    }
  })
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 4
  return map
}

/** One cloth, 1 by 1, hanging from its upper edge; a long one is cut in at its lower end (`swallow`, in the shader). */
export function cloth(): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(1, 1, 4, 8)
  g.translate(0, -0.5, 0)
  return g
}

const PARS = /* glsl */ `
attribute vec4 aHang; // seed, the faction's place in SIDES, 1 for a long one, metres it is high
${FEELING_GLSL}
`

const TURN = /* glsl */ `
#include <beginnormal_vertex>
float eDown = -position.y;
float eCheer = dot(uCheer, ebcaMask(aHang.y));
float ePh = eDown * aHang.w * 1.5 + position.x * 2.0 - uNow * (1.6 + 0.5 * aHang.x + 2.4 * eCheer) + aHang.x * 40.0;
float eAmp = mix(0.03, 0.09 + 0.2 * uWave.w + 0.12 * eCheer, aHang.z) * uWave.z * eDown;
objectNormal = normalize(vec3(-cos(ePh) * eAmp, cos(ePh) * eAmp * 1.5, 1.0));
`

const MOVE = /* glsl */ `
#include <begin_vertex>
transformed.z += sin(ePh) * eAmp + eDown * eDown * 0.25 * uWave.w * aHang.z;
transformed.y += aHang.z * 0.1 * smoothstep(0.75, 1.0, eDown) * (1.0 - 2.0 * abs(position.x));
`

export class Banners {
  readonly mesh: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>

  constructor(hung: readonly Hanging[], feeling: Feeling) {
    const g = cloth()
    const hang = new Float32Array(hung.length * 4)
    const material = new THREE.MeshStandardMaterial({ map: paint(), roughness: 0.88, metalness: 0, side: THREE.DoubleSide })
    feeling.into(material, 'ebcv-banners', (shader) => {
      const cut = (LONG / (LONG + SHORT)).toFixed(5)
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\n${PARS}`)
        .replace('#include <uv_vertex>', `#include <uv_vertex>
vMapUv = vec2((aHang.y + mix(0.01, 0.99, uv.x)) * 0.25, aHang.z > 0.5 ? mix(${1 - Number(cut)} + 0.004, 0.999, uv.y) : mix(0.002, ${1 - Number(cut)} - 0.004, uv.y));`)
        .replace('#include <beginnormal_vertex>', TURN)
        .replace('#include <begin_vertex>', MOVE)
    })
    this.mesh = new THREE.InstancedMesh(g, material, hung.length)
    this.mesh.name = 'coliseum-banners'
    const m = new THREE.Matrix4()
    const at = new THREE.Vector3()
    const turn = new THREE.Quaternion()
    const size = new THREE.Vector3()
    const up = new THREE.Vector3(0, 1, 0)
    hung.forEach((b, i) => {
      this.mesh.setMatrixAt(i, m.compose(at.set(b.x, b.y, b.z), turn.setFromAxisAngle(up, b.yaw), size.set(b.wide, b.high, 1)))
      hang.set([(i * 0.618) % 1, SIDES.indexOf(b.faction), b.long ? 1 : 0, b.high], i * 4)
    })
    g.setAttribute('aHang', new THREE.InstancedBufferAttribute(hang, 4))
    this.mesh.frustumCulled = false
    this.mesh.matrixAutoUpdate = false
  }

  dispose(): void {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.map?.dispose()
    this.mesh.material.dispose()
    this.mesh.dispose()
  }
}
