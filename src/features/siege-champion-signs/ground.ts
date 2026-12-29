// Lays the new look over the champions' ground (`BossGroundFx`), which keeps its zones, its clock and its mesh. Loaded with the
// first siege or raid, like the champions themselves.
import * as THREE from 'three'
import { BossGroundFx } from '../../bases/city-expansion/faction-siege-bosses/index.ts'
import { SIGN } from './rules.ts'
import { signMaterial, type Uniforms } from './shader.ts'

/** What is used of `BossGroundFx` that is private there (the test says so if it goes). */
export interface Ground {
  sheet: THREE.Mesh<THREE.BufferGeometry, THREE.Material & { uniforms: Uniforms }>
  update(dt: number): void
  dispose(): void
}

type Sheet = Ground['sheet']
interface Dressed { was: Sheet['material']; drift: { value: number } }

/**
 * From now on every champion's ground has the new look. `scene`: a champion who is there already (two downloads race) is dressed at
 * once, and `late` is given its ground, to be compiled. Returns what gives the old look back.
 */
export function overGround(calm: () => boolean, proto: Ground = BossGroundFx.prototype as unknown as Ground, scene: THREE.Object3D | null = null, late: (sheet: Sheet) => void = () => undefined): () => void {
  const { update, dispose } = proto
  if (typeof update !== 'function' || typeof dispose !== 'function') throw new Error('siege-champion-signs: the ground has changed')
  /** null: left as it was */
  const all = new Map<Sheet, Dressed | null>()

  const dress = (sheet: Sheet): Dressed | null => {
    let d: Dressed | null = null
    try {
      const was = sheet.material
      const drift = { value: 0 }
      const { uTime, uKind, uGlow } = was.uniforms
      if (!uTime || !uKind || !uGlow) throw new Error('its uniforms have changed')
      // (`BossGroundFx` goes on setting the time through the material it finds on the mesh)
      sheet.material = Object.assign(signMaterial({ uTime, uKind, uGlow }, drift), { uniforms: was.uniforms })
      sheet.receiveShadow = true
      d = { was, drift }
    } catch (e) {
      console.warn('siege-champion-signs: this champion keeps its old ground.', e)
    }
    all.set(sheet, d)
    return d
  }
  const undress = (sheet: Sheet): void => {
    const d = all.get(sheet)
    if (!d) return
    sheet.material.dispose()
    sheet.material = d.was
    sheet.receiveShadow = false
  }

  // (a champion's first `update` is in its constructor, before anything is compiled)
  const mine = function (this: Ground, dt: number): void {
    const known = all.get(this.sheet)
    const d = known === undefined ? dress(this.sheet) : known
    if (d) d.drift.value += dt * (calm() ? SIGN.calm : 1)
    update.call(this, dt)
  }
  const end = function (this: Ground): void {
    undress(this.sheet)
    all.delete(this.sheet)
    dispose.call(this)
  }
  proto.update = mine
  proto.dispose = end
  const there: Sheet[] = []
  scene?.traverse((o) => {
    if (o.name === 'siege-boss-ground') there.push(...(o.children as Sheet[]).filter((c) => c.geometry?.getAttribute('aWhen')))
  })
  for (const sheet of there) if (dress(sheet)) late(sheet)
  return () => {
    // (only if nobody has laid themselves over it since)
    if (proto.update === mine) proto.update = update
    if (proto.dispose === end) proto.dispose = dispose
    for (const sheet of all.keys()) undress(sheet)
    all.clear()
  }
}

/** Makes a ground's program as the match draws it (into a picture, not onto the page), without waiting for it. */
export function compile(sheet: THREE.Object3D, renderer: THREE.WebGLRenderer, camera: THREE.Camera, scene: THREE.Scene): void {
  const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType })
  const was = renderer.getRenderTarget()
  renderer.setRenderTarget(target)
  const done = renderer.compileAsync(sheet, camera, scene)
  renderer.setRenderTarget(was)
  void done.catch(() => undefined).finally(() => target.dispose())
}
