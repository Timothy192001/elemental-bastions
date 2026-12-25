import { CityWalk, naturalArms } from './walk.ts'
// Run: node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/hero/hero.test.ts
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { strandFor } from '../../character/secondary-motion/rig.ts'
import { styleOf } from '../../character/terms.ts'
import { HeroPaint } from './paint.ts'
import { leaveOff, trimIndex } from './parts.ts'
import { FACTION_IDS } from '../core/index.ts'
import { ACCENTS, DEFAULT_CUSTOMIZATION, HAIR_COLORS, SKIN_TONES, STARTER_OUTFITS, heroLook, linear, normalizeCustomization, normalizeFaction } from './starter.ts'

interface Fs { readFileSync(p: URL): Uint8Array; readdirSync(p: URL): string[] }
const fs = (await import('node:fs' as string)) as Fs
interface Gltf { materials: { name: string; pbrMetallicRoughness: Record<string, unknown>; normalTexture?: object }[]; meshes: { name: string }[]; nodes: { name: string }[] }
function gltf(url: URL): Gltf {
  const b = fs.readFileSync(url)
  const n = new DataView(b.buffer, b.byteOffset).getUint32(12, true)
  return JSON.parse(new TextDecoder().decode(b.subarray(20, 20 + n))) as Gltf
}

// ---- the four starter outfits, against the fighters' real files
assert.deepEqual(Object.keys(STARTER_OUTFITS).sort(), [...FACTION_IDS].sort())
assert.equal(new Set(FACTION_IDS.map((f) => STARTER_OUTFITS[f].id)).size, 4)
for (const f of FACTION_IDS) {
  const o = STARTER_OUTFITS[f]
  assert.equal(o.tier, 'starter')
  assert.equal(styleOf(o.element), f, `${f} is that element's style`)
  assert.ok(!/samurai|battlegear|legend/i.test(o.fighter + o.name + o.note), `${f} starts in regular clothes`)
  const file = gltf(new URL(`../../../public/models/forge/fighters/${o.fighter}.glb`, import.meta.url))
  const mats = new Map(file.materials.map((m) => [m.name, m]))
  for (const n of ['skin', 'hair', 'coat', ...o.accentCloth]) {
    const m = mats.get(n)
    assert.ok(m && 'baseColorTexture' in m.pbrMetallicRoughness, `${f} has a real ${n}`)
  }
  assert.ok(mats.get('skin')!.normalTexture && mats.get('coat')!.normalTexture, `${f} keeps its fine relief`)
  assert.ok(file.meshes.some((m) => /^Hood/.test(m.name)) && file.meshes.some((m) => /^SashEnds/.test(m.name)), `${f} is hooded, with a sash`)
  assert.deepEqual(file.meshes.filter((m) => /Plate|ShoulderGuard|Cuirass/.test(m.name) && !o.leaveOff.includes(m.name)).map((m) => m.name), [], `${f} wears no plate`)
  for (const n of o.leaveOff) assert.ok(file.meshes.some((m) => m.name === n), `${f} has the ${n} it leaves off`)
  const loose = new Set(file.nodes.map((n) => strandFor(n.name ?? '')?.kind))
  assert.ok(loose.has('robe') && loose.has('hem') && loose.has('hood'), `${f}'s robe and hood can swing`)
}

// ---- customization: clean defaults, and only what is known
for (const bad of [undefined, null, 7, 'x', [], {}, { skin: 3, hair: 'toString', accent: null }]) assert.deepEqual(normalizeCustomization(bad), DEFAULT_CUSTOMIZATION)
assert.deepEqual(normalizeCustomization({ skin: 'umber', hair: 'neon', accent: 'moss', extra: 1 }), { skin: 'umber', hair: 'own', accent: 'moss' })
assert.equal(normalizeFaction('gale'), 'gale')
assert.equal(normalizeFaction('constructor'), 'stone')
for (const list of [SKIN_TONES, HAIR_COLORS, ACCENTS]) {
  assert.equal(list[0].id, 'own')
  assert.equal(new Set(list.map((s) => s.id)).size, list.length)
}
const plain = heroLook('tide')
assert.deepEqual([plain.skinTint, plain.hairTint, plain.accent], [[1, 1, 1], [1, 1, 1], null])
const near = (a: number, b: number, m: string): void => assert.ok(Math.abs(a - b) < 1e-6, `${m}: ${a} / ${b}`)
// the same tone is the same skin on every fighter, however dark their picture
for (const s of SKIN_TONES.slice(1))
  for (const f of FACTION_IDS) {
    const look = heroLook(f, { skin: s.id })
    look.skinTint.forEach((k, i) => near(k * look.outfit.skin[i], linear(s.hex!)[i], `${f} ${s.id}`))
  }

// ---- the paint: real materials keep their maps, and go back to their own colours
const mat = (name: string, c: number): THREE.MeshPhysicalMaterial => new THREE.MeshPhysicalMaterial({ name, color: c, sheenColor: 0x111111, map: new THREE.Texture(), normalMap: new THREE.Texture() })
const mats = [mat('skin', 0xffffff), mat('hair', 0xffffff), mat('wrap', 0x402010), mat('coat', 0xccbbaa)]
const root = new THREE.Group()
for (const m of mats) root.add(new THREE.Mesh(new THREE.BufferGeometry(), m))
const was = mats.map((m) => [m.color.getHex(), m.sheenColor.getHex(), m.map, m.normalMap])
const now = (): unknown[] => mats.map((m) => [m.color.getHex(), m.sheenColor.getHex(), m.map, m.normalMap])
const paint = new HeroPaint(root)
paint.apply(heroLook('stone', { skin: 'fair', hair: 'auburn', accent: 'indigo' }))
assert.equal(mats[2].color.getHex(), 0x2c3a5e)
assert.equal(mats[3].color.getHex(), 0xccbbaa, 'only the accent cloth is dyed')
assert.ok(mats[1].color.r > mats[1].color.b * 2, 'auburn hair')
assert.ok(mats.every((m, i) => m.map === was[i][2] && m.normalMap === was[i][3]))
const sh = { uniforms: {} as Record<string, { value: THREE.Color }>, vertexShader: '', fragmentShader: THREE.ShaderLib.physical.fragmentShader }
mats[0].onBeforeCompile(sh as never, null as never)
assert.ok(sh.fragmentShader.includes('mix(heroSkin'), 'the skin is patched')
assert.ok(sh.uniforms.uHeroSkin.value.r > 3, 'a fair tone on a dark picture')
paint.apply(heroLook('stone'))
assert.deepEqual(now(), was)
assert.equal(sh.uniforms.uHeroSkin.value.r, 1)

// ---- a part left off: its triangles go, the shared vertices stay
const marks = { names: ['Coat', 'ShoulderGuard'], of: [0, 0, 0, 1, 1, 1] }
assert.deepEqual([...trimIndex([0, 1, 2, 3, 4, 5, 1, 2, 0], marks, ['ShoulderGuard'])], [0, 1, 2, 1, 2, 0])
const full = new THREE.BufferGeometry()
full.setAttribute('position', new THREE.BufferAttribute(new Float32Array(18), 3))
full.setIndex([0, 1, 2, 3, 4, 5])
assert.equal(leaveOff(['ShoulderGuard'])(full, full), full, 'nothing known of its parts: as it is')
full.userData.parts = marks
const less = leaveOff(['ShoulderGuard'])(full, full)
assert.equal(less.index!.count, 3)
assert.equal(less.getAttribute('position'), full.getAttribute('position'))
assert.equal(leaveOff(['ShoulderGuard'])(full, full), less, 'made once')
assert.equal(full.index!.count, 6)

// ---- every word and name in this folder is our own (paths of imports aside)
const BANNED = /avatar|\bbend(er|ers|ing)?\b|(air|water|earth|fire)[- ]?bend|\baang\b|korra|katara|zuko|\btoph\b|sokka|\bappa\b|ba sing se|(fire|earth|air|water) (nation|kingdom|nomad|tribe)|clash of|supercell|\bclan\b|barbarian king|archer queen|naruto|mortal kombat/i
for (const name of fs.readdirSync(new URL('./', import.meta.url))) {
  if (name === 'hero.test.ts') continue
  const text = new TextDecoder().decode(fs.readFileSync(new URL(name, import.meta.url))).replace(/^import .*$/gm, '')
  assert.equal(BANNED.exec(name + '\n' + text)?.[0], undefined, `${name} uses only our own words`)
}
assert.ok(BANNED.test('a water bender') && !BANNED.test('Quarry Robe'))

// ---- natural human city walk arm kinematics (relaxed idle, opposite-phase walk swing; jog and run: walk.test.ts)
const armDirs = new Float64Array(12)
// Idle: arms hang nearly straight down with soft ~16 deg elbow bend, clear of torso (no chicken-wing flare)
naturalArms(armDirs, 0, { move: 0, jog: 0, run: 0 })
const idleUpperPitchL = Math.atan2(armDirs[2], -armDirs[1]) * (180 / Math.PI)
const idleOutL = Math.atan2(armDirs[0], Math.hypot(armDirs[1], armDirs[2])) * (180 / Math.PI)
const idleElbowL = Math.acos(Math.max(-1, Math.min(1, armDirs[0] * armDirs[3] + armDirs[1] * armDirs[4] + armDirs[2] * armDirs[5]))) * (180 / Math.PI)
assert.ok(idleUpperPitchL > -5 && idleUpperPitchL < 5, `idle upper arm hangs near vertical (${idleUpperPitchL})`)
assert.ok(idleOutL >= 7 && idleOutL <= 14, `idle arm clears robe without flaring (${idleOutL})`)
assert.ok(idleElbowL >= 12 && idleElbowL <= 24, `idle elbow has soft natural curve (${idleElbowL})`)

// Walk with right leg leading (+lead): left arm swings forward (+), right arm swings back (-), relaxed elbow
naturalArms(armDirs, 0.35, { move: 1, jog: 0, run: 0 })
const walkSwingL = Math.atan2(armDirs[2], -armDirs[1]) * (180 / Math.PI)
const walkSwingR = Math.atan2(armDirs[8], -armDirs[7]) * (180 / Math.PI)
const walkOutL = Math.atan2(armDirs[0], Math.hypot(armDirs[1], armDirs[2])) * (180 / Math.PI)
const walkElbowL = Math.acos(Math.max(-1, Math.min(1, armDirs[0] * armDirs[3] + armDirs[1] * armDirs[4] + armDirs[2] * armDirs[5]))) * (180 / Math.PI)
assert.ok(walkSwingL > 8 && walkSwingL < 26, `walk left arm swings naturally forward (${walkSwingL})`)
assert.ok(walkSwingR < -6 && walkSwingR > -24, `walk right arm swings naturally back (${walkSwingR})`)
assert.ok(walkOutL >= 8 && walkOutL <= 15, `walk arm stays beside body, no chicken-wing (${walkOutL})`)
assert.ok(walkElbowL >= 16 && walkElbowL <= 36, `walk elbow stays relaxed (${walkElbowL})`)

// CityWalk starts at idle weight 0
const cw = new CityWalk()
assert.deepEqual(cw.mix, { move: 0, jog: 0, run: 0 })

console.log('base hero: ok')
