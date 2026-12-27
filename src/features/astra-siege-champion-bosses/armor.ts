// Build in the rig's rest space. Two extra skins borrow the live skeleton, weathering,
// glow and disintegration shaders, including when a raid reuses a body for the next rank.
import * as THREE from 'three'
import { FACTION_COLORS } from '../../bases/core/index.ts'
import { SIEGE_BOSSES, type SiegeBossModel } from '../../bases/city-expansion/faction-siege-bosses/index.ts'
import { Smith, loft, put, tube, vec, type Ring } from '../../bases/city-expansion/faction-siege-bosses/bossSmithy.ts'
import { CRESTS } from '../siege-champion-bosses/crest.ts'
import { NAMES } from './names.ts'

const BOTH = { both: true, shade: 0.32 }
const SIZE = { stone: 0.88, flame: 0.65, tide: 0.59, gale: 0.49 }

function forge(model: SiegeBossModel): Smith {
  const s = new Smith(0.5)
  const id = model.faction
  const { main, dark } = FACTION_COLORS[id]
  const { glow } = SIEGE_BOSSES[id]
  const { shX, shY, shZ } = model.rig.frame
  const r = SIZE[id]
  const x = shX + r * 0.34
  const z = shZ + r * 0.85
  const joint = 'pauldronL'

  // A stepped stone parapet, hooked furnace horns, swept flight feathers or
  // a scalloped dorsal fan. Each raised spine carries a luminous leading edge.
  function spine(rows: Required<Ring>[], color: number): void {
    const block = id === 'stone'
    s.add('plate', loft(rows, { seg: block ? 8 : 6, square: block ? 5 : 2, capTop: true, capBottom: true }), joint, color, BOTH)
    const ridge = rows.map(p => vec(p.x, p.y, p.z + p.rz))
    s.add('glow', tube(ridge, t => r * (0.052 - t * 0.034), 5), joint, glow, BOTH)
  }

  for (let i = 0; i < (id === 'gale' ? 4 : 3); i++) {
    const row = (out: number, up: number, width: number, depth: number, back = 0): Required<Ring> =>
      ({ x: x + out * r, y: shY + up * r, z: shZ - back * r, rx: width * r, rz: depth * r })
    const color = i % 2 ? dark : main
    if (id === 'stone') {
      const a = i * 0.55 - 0.26, h = 1.92 - i * 0.36
      spine([row(a, 0, 0.26, 0.54), row(a + 0.21, h - 0.16, 0.26, 0.5), row(a + 0.23, h, 0.18, 0.39)], color)
    } else if (id === 'flame') {
      const a = i * 0.39, h = 2.65 - i * 0.69
      spine([row(a, 0, 0.27, 0.45), row(a + 0.49, h * 0.45, 0.25, 0.29),
        row(a + 0.53, h * 0.76, 0.15, 0.19, 0.19), row(a + 0.31, h, 0.016, 0.02, 0.48)], color)
    } else if (id === 'gale') {
      const h = 3.55 - 0.79 * i, a = 2.04 - 0.18 * i
      spine([row(0, -0.38, 0.32, 0.19, i * 0.15), row(a, h * 0.46, 0.56, 0.16, 0.35 + i * 0.15),
        row(a + 0.87, h * 0.76, 0.33, 0.09, 0.72), row(a + 1.38, h, 0.02, 0.02, 1.13)], color)
    } else {
      const a = i * 0.5, h = 2.4 - i * 0.51
      spine([row(a * 0.5, 0, 0.34, 0.51), row(a + 0.33, h * 0.56, 0.39, 0.39, 0.26),
        row(a + 0.41, h * 0.73, 0.21, 0.26, 0.39), row(a + 0.94, h, 0.02, 0.02, 0.91)], color)
    }
  }

  // Raised seals facing the attacker. Use the same four cuts as the city standards.
  const face = (g: THREE.BufferGeometry, front: number) =>
    put(g, { at: [x, shY, z + r * front], size: r, turn: [0, 0.22, 0] })
  const sides = id === 'stone' ? 6 : 16
  s.add('plate', face(new THREE.CylinderGeometry(0.67, 0.82, 0.42, sides).rotateX(Math.PI / 2), 0.05), joint, dark, BOTH)
  s.add('plate', face(new THREE.TorusGeometry(0.63, 0.068, 5, sides), 0.26), joint, main, BOTH)
  const crest = new THREE.ShapeGeometry(CRESTS[id](), 4).scale(0.5, 0.5, 1)
  s.add('glow', face(crest, 0.28), joint, glow, { both: true, shade: 0 })
  return s
}

function skin(model: SiegeBossModel, smith: Smith, kind: 'plate' | 'glow', name: string) {
  const source = model.root.getObjectByName('siege-boss-' + kind) as THREE.SkinnedMesh
  const mesh = new THREE.SkinnedMesh(smith.finish(kind)!, source.material)
  mesh.name = name
  mesh.bind(source.skeleton, source.bindMatrix)
  mesh.boundingSphere = source.boundingSphere
  mesh.boundingBox = source.boundingBox
  mesh.receiveShadow = source.receiveShadow
  return mesh
}

export function armor(model: SiegeBossModel) {
  const smith = forge(model)
  const plate = skin(model, smith, 'plate', NAMES[model.faction])
  const crest = skin(model, smith, 'glow', 'champion-inlay')
  model.root.add(plate, crest)
  return { plate, crest }
}
