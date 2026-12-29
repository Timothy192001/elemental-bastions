// The yard's turrets stand on stone rounds a metre and a half wide, while a machine and its crew need two and a half: people and
// boulders stood in the air. A deck of planks on struts now goes round the top of each.
import * as THREE from 'three'
import { box, clean, place, tint } from '../../game/city-geo.ts'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

export const DECK = {
  /** m from the middle to the rim; the machines' own stores reach to 2.5 */
  radius: 2.65,
  /** its top, a little over the stone's (3.1), and how thick it is */
  top: 3.13, thick: 0.1,
  planks: 13, gap: 0.018,
  struts: 8,
  /** the stone round: how wide it is where the struts meet it */
  stone: 1.62, foot: 1.75,
} as const

/** One deck about (0, 0), its planks along x. */
export function drawDeck(wood: number, dark: number): THREE.BufferGeometry {
  const { radius: R, top, thick, planks, gap, struts } = DECK, all: THREE.BufferGeometry[] = []
  const put = (g: THREE.BufferGeometry, colour: number, m?: THREE.Matrix4): void => {
    if (m) g.applyMatrix4(m)
    all.push(clean(tint(g, colour)))
  }
  const wide = (R * 2) / planks, c = new THREE.Color()
  for (let i = 0; i < planks; i++) {
    // each cut where the round ends, no two of one colour
    const z = -R + wide * (i + 0.5), edge = Math.abs(z) + wide * 0.25, half = Math.sqrt(Math.max(0.2, R * R - edge * edge))
    c.setHex(wood).multiplyScalar(0.82 + 0.3 * ((i * 0.618034) % 1))
    put(place(box(half * 2, thick, wide - gap), 0, top - thick / 2, z), c.getHex())
  }
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0)
  for (let i = 0; i < struts; i++) {
    const a = ((i + 0.5) / struts) * Math.PI * 2, sin = Math.sin(a), cos = Math.cos(a)
    // a joist under the planks out to the rim, and the strut that carries it from the stone
    put(place(box(0.13, 0.15, R - 1.3), sin * (R + 1.2) / 2, top - thick - 0.075, cos * (R + 1.2) / 2, a), dark)
    const from = new THREE.Vector3(sin * DECK.stone, DECK.foot, cos * DECK.stone), to = new THREE.Vector3(sin * (R - 0.3), top - thick - 0.12, cos * (R - 0.3))
    const way = to.clone().sub(from), long = way.length()
    put(box(0.13, long + 0.16, 0.13), dark, m.compose(from.add(to).multiplyScalar(0.5), q.setFromUnitVectors(up, way.normalize()), new THREE.Vector3(1, 1, 1)))
    // the rim, a beam from joist to joist
    const b = (i / struts) * Math.PI * 2, r = R * Math.cos(Math.PI / struts)
    put(place(box(2 * R * Math.sin(Math.PI / struts) + 0.06, 0.2, 0.1), Math.sin(b) * r, top - 0.105, Math.cos(b) * r, b), dark)
  }
  const g = mergeGeometries(all, false)
  if (!g) throw new Error('the deck does not merge')
  for (const x of all) x.dispose()
  return g
}

/** One mesh for all the decks of a yard. */
export function drawDecks(at: readonly (readonly [number, number])[], wood: number): THREE.BufferGeometry {
  const one = drawDeck(wood, new THREE.Color(wood).multiplyScalar(0.62).getHex())
  const all = at.map(([x, z], i) => one.clone().rotateY(i * 0.7).translate(x, 0, z))
  const g = mergeGeometries(all, false)!
  for (const x of [one, ...all]) x.dispose()
  return g
}
