// node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/soldier-armor-materials/soldier-armor-materials.test.ts
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { createLivingCitizensSystem, starterCitizenWaypoints } from '../../bases/city-details/living-citizens/index.ts'
import { GarrisonVisuals } from '../../bases/city-expansion/wall-defense/garrisonVisuals.ts'
import { starterBaseLayout } from '../../bases/layout/index.ts'
import { FACTION_IDS } from '../../bases/core/index.ts'
import { Dresser, type GarrisonParts } from './armoury.ts'
import { startArmoury } from './live.ts'
import { FAR, KIND, factionOf, kindsOf, rimDistances, type Part } from './rules.ts'

// ---- rims: a flat square of two triangles is a rim all round, and not along its fold
{
  const square = new THREE.PlaneGeometry(2, 2).toNonIndexed()
  const pos = square.getAttribute('position').array
  const d = rimDistances(pos, square.getAttribute('normal').array)
  // the middle of each triangle: a third of the way from the two sides that are rims, and none on the diagonal
  for (let t = 0; t < 2; t++) {
    const mid = [0, 1, 2].map((k) => (d[t * 9 + k] + d[t * 9 + 3 + k] + d[t * 9 + 6 + k]) / 3)
    assert.equal(mid.filter((x) => Math.abs(x - 2 / 3) < 1e-6).length, 2)
    assert.equal(mid.filter((x) => x === FAR).length, 1)
  }
  // a box: every side is a rim but the diagonals; a ball has none
  const near = (g: THREE.BufferGeometry): number => {
    const flat = g.toNonIndexed()
    return rimDistances(flat.getAttribute('position').array, flat.getAttribute('normal').array).filter((x) => x === 0).length
  }
  assert.equal(near(new THREE.BoxGeometry(1, 1, 1)), 12 * 2 * 2)
  assert.equal(near(new THREE.SphereGeometry(1, 12, 8)), 0)
}

const partsOf = (men: GarrisonVisuals): GarrisonParts => ({ body: men['body'], legs: men['legs'], ...men['arms'] })
const arrays = (m: THREE.InstancedMesh) => [m.geometry.getAttribute('position').array, m.geometry.getAttribute('color').array] as const

// ---- every faction's garrison is told apart, and no part of one is taken for the wrong thing
for (const faction of FACTION_IDS) {
  const men = new GarrisonVisuals(faction, 4)
  const parts = partsOf(men)
  assert.equal(factionOf(arrays(parts.body)[1]), faction)
  const share = (part: Part) => {
    const kinds = kindsOf(part, faction, ...arrays(parts[part]))
    return (k: number): number => kinds.filter((x) => x === k).length
  }
  const body = share('body'), guard = share('guard'), archer = share('archer')
  for (const k of [KIND.cloth, KIND.hem, KIND.leather, KIND.steel, KIND.skin]) assert.ok(body(k) > 0, `${faction}: ${k} on the body`)
  assert.equal(body(KIND.plain), 0)
  assert.equal(body(KIND.board), 0)
  assert.equal(guard(KIND.board), 20, 'the front of the shield, and not the sleeves')
  assert.ok(guard(KIND.cloth) > 0 && guard(KIND.blade) > 0 && guard(KIND.wood) > 0)
  assert.equal(archer(KIND.hem) + archer(KIND.board), 0)
  men.dispose()
}
assert.equal(factionOf([0.1, 0.2, 0.3]), null)

/** The shader a material ends up with. */
const shaderOf = (m: THREE.Material): { uniforms: Record<string, THREE.IUniform>; vertexShader: string; fragmentShader: string } => {
  const { uniforms, vertexShader, fragmentShader } = THREE.ShaderLib.standard
  const sh = { uniforms: { ...uniforms }, vertexShader, fragmentShader }
  m.onBeforeCompile(sh as unknown as THREE.WebGLProgramParametersWithUniforms, null as unknown as THREE.WebGLRenderer)
  return sh
}

// ---- on the real ones, by the way they are met; and away again
{
  const { update } = GarrisonVisuals.prototype
  const armoury = startArmoury()
  assert.ok(GarrisonVisuals.prototype.update !== update)
  const men = new GarrisonVisuals('tide', 4)
  const mat = men['body'].material as THREE.Material
  const { onBeforeCompile, customProgramCacheKey } = mat
  const key = mat.customProgramCacheKey()
  men.update([], 0.1, 0)
  assert.equal(armoury.info().layers, 1)
  men.update([], 0.1, 0)
  assert.equal(armoury.info().layers, 1, 'once each')
  assert.ok(mat.customProgramCacheKey() !== key)
  const sh = shaderOf(mat)
  for (const [text, word] of [[sh.vertexShader, 'vRim = aRim'], [sh.fragmentShader, 'solKind'], [sh.fragmentShader, 'T * solTilt.x']] as const) assert.ok(text.includes(word), word)
  assert.ok(sh.uniforms.uSolTrim && sh.uniforms.uSoldier.value === 1)
  for (const m of Object.values(partsOf(men))) assert.equal(m.geometry.getAttribute('aRim').count, m.geometry.getAttribute('position').count)
  const other = new GarrisonVisuals('gale', 4)
  other.update([], 0.1, 0)
  assert.equal((other['body'].material as THREE.Material).customProgramCacheKey(), mat.customProgramCacheKey(), 'one program for every faction')
  other.dispose()
  assert.equal(armoury.info().layers, 1, 'gone with its soldiers')
  armoury.dispose()
  assert.equal(GarrisonVisuals.prototype.update, update)
  assert.equal(mat.onBeforeCompile, onBeforeCompile)
  assert.equal(mat.customProgramCacheKey, customProgramCacheKey)
  assert.equal(men['body'].geometry.getAttribute('aRim'), undefined)
  men.dispose()
}

// ---- the city's people: guards and recruits, near and far, and nobody else
{
  const crowd = createLivingCitizensSystem({ faction: 'stone', seed: 3, maxCount: 24, waypoints: starterCitizenWaypoints(starterBaseLayout('stone', 3)) })
  const dresser = new Dresser()
  const names = crowd.group.children.map((o) => o.name).filter((n) => /guard|recruit/.test(n))
  assert.ok(names.length >= 2 && crowd.group.children.length > names.length)
  const before = new Map(crowd.group.children.map((o) => [o, ((o as THREE.InstancedMesh).material as THREE.Material)?.onBeforeCompile]))
  assert.equal(dresser.crowd(crowd.group), names.length)
  for (const o of crowd.group.children as THREE.InstancedMesh[]) {
    const m = o.material as THREE.Material
    assert.equal(m.onBeforeCompile !== before.get(o), names.includes(o.name), o.name)
    if (!names.includes(o.name)) continue
    const sh = shaderOf(m)
    assert.ok(sh.vertexShader.includes('vSolWatch = vec2(') && sh.fragmentShader.includes('solWorn(texture(uSurface'))
    // what it reads of theirs is there, and before it
    for (const name of ['int ebL =', 'float roughnessFactor =', 'float metalnessFactor =']) assert.ok(sh.fragmentShader.indexOf(name) > 0 && sh.fragmentShader.indexOf(name) < sh.fragmentShader.indexOf('solWorn(texture(uSurface'), name)
  }
  // somebody's layer over ours stays, and ours is silent under it
  const top = crowd.group.children.find((o) => o.name === names[0]) as THREE.InstancedMesh
  const mat = top.material as THREE.Material
  const ours = mat.onBeforeCompile
  const theirs = (mat.onBeforeCompile = (sh, r) => ours.call(mat, sh, r))
  const strength = shaderOf(mat).uniforms.uSoldier
  dresser.dispose()
  assert.equal(mat.onBeforeCompile, theirs)
  assert.equal(strength.value, 0)
  assert.equal(dresser.size, 0)
  crowd.dispose()
}

console.log('soldier-armor-materials: ok')
