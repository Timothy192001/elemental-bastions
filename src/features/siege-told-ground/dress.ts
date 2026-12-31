// Gives the sheet that `BossGroundFx` lays its zones on another shader, and its own back.
import * as THREE from 'three'
import { noiseUniform } from '../../game/element-glsl.ts'
import { getSettings } from '../../game/settings.ts'
import { FRAG, VERT } from './shader.ts'

type Sheet = THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>

/** What was seen, and how to take the look off again (null: nothing to dress there). Weak: a siege's marks go with the siege. */
const seen = new WeakMap<THREE.Object3D, (() => void) | null>()
let dressed: WeakRef<THREE.Object3D>[] = []

/** The one mesh of the marks that holds the zones. */
export function sheetOf(root: THREE.Object3D): Sheet | null {
  for (const o of root.children as Sheet[]) {
    const g = o.geometry?.attributes
    if (g?.aAt && g.aZone && g.aWhen && o.material?.uniforms?.uTime && o.material.uniforms.uKind && o.material.uniforms.uGlow) return o
  }
  return null
}

/** Once for each root, as it is made. */
export function dress(root: THREE.Object3D): void {
  if (seen.has(root)) return
  const m = sheetOf(root)?.material
  if (!m) {
    seen.set(root, null)
    console.warn('siege-told-ground: these marks are not what they were, and stay as they are.')
    return
  }
  const { vertexShader, fragmentShader, uniforms, fog, customProgramCacheKey } = m
  m.uniforms = { ...uniforms, ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uNoise: noiseUniform(), uCalm: { value: getSettings().reduceMotion ? 0.2 : 1 } }
  m.vertexShader = VERT
  m.fragmentShader = FRAG
  m.fog = true
  m.customProgramCacheKey = () => 'eb-siege-told-ground'
  m.needsUpdate = true
  seen.set(root, () => {
    Object.assign(m, { vertexShader, fragmentShader, uniforms, fog, customProgramCacheKey })
    m.needsUpdate = true
  })
  dressed = dressed.filter((r) => r.deref())
  dressed.push(new WeakRef(root))
}

export function undressAll(): void {
  for (const r of dressed) {
    const root = r.deref()
    if (!root) continue
    seen.get(root)?.()
    seen.delete(root)
  }
  dressed = []
}
