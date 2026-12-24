// What lies on the counter: a small model for each kind of ware, in the ware's own colour. Each stands on y = 0, at most
// half a metre high. What glows is a geometry of its own.
import * as THREE from 'three'
import { Pieces } from './shapes.ts'
import type { Icon } from './stock.ts'

export interface WareShape {
  solid: THREE.BufferGeometry
  glow: THREE.BufferGeometry | null
}

const GOLD = 0xd9a83c
const WOOD = 0x7a5232
const IRON = 0x4a4e55
const PAPER = 0xeaddbd

type Build = (s: Pieces, g: Pieces, c: number) => void

const SHAPES: Readonly<Record<Icon, Build>> = {
  // a robe folded over itself, with its sash round it
  outfit(s, _g, c) {
    for (const [i, w] of [0.44, 0.42, 0.4].entries()) s.add(new THREE.CapsuleGeometry(0.05, w - 0.1, 3, 8).rotateZ(Math.PI / 2).scale(1, 1, 3), i === 1 ? PAPER : c, { at: [0, 0.05 + i * 0.085, 0], smooth: true })
    s.box(0.08, 0.29, 0.33, GOLD, 0.06, 0.14, 0)
    s.add(new THREE.TorusGeometry(0.055, 0.02, 6, 12), GOLD, { at: [0.06, 0.31, 0], smooth: true })
  },
  // a corked flask with the trail's light in it
  trail(s, g, c) {
    s.lathe([[0, 0], [0.13, 0], [0.13, 0.03], [0.1, 0.05]], 12, GOLD)
    g.lathe([[0, 0.05], [0.09, 0.05], [0.15, 0.13], [0.15, 0.2], [0.05, 0.31], [0.045, 0.36], [0, 0.36]], 14, c)
    s.lathe([[0.06, 0.34], [0.065, 0.36], [0.06, 0.38]], 10, GOLD)
    s.lathe([[0, 0.36], [0.05, 0.36], [0.055, 0.44], [0, 0.45]], 8, WOOD)
  },
  // a scroll on its stand, half open
  stance(s, _g, c) {
    s.box(0.42, 0.04, 0.2, WOOD, 0, 0.02, 0)
    for (const x of [-0.17, 0.17]) {
      s.lathe([[0, 0], [0.045, 0], [0.045, 0.36], [0, 0.36]], 10, PAPER, { at: [x, 0.06, 0] })
      for (const y of [0.04, 0.42]) s.lathe([[0, 0], [0.05, 0], [0.05, 0.03], [0.02, 0.05], [0, 0.05]], 8, GOLD, { at: [x, y, 0] })
    }
    s.box(0.3, 0.32, 0.012, PAPER, 0, 0.24, 0.03)
    s.add(new THREE.TorusGeometry(0.085, 0.016, 6, 20, 5.3), c, { at: [0, 0.25, 0.042], turn: [0, 0, 0.6], smooth: true })
    s.add(new THREE.CircleGeometry(0.035, 12), c, { at: [0, 0.25, 0.042] })
  },
  gold(s, _g, c) {
    s.lathe([[0, 0], [0.13, 0.01], [0.17, 0.09], [0.14, 0.2], [0.06, 0.26], [0.09, 0.33], [0, 0.31]], 12, 0x8a5a34)
    s.add(new THREE.TorusGeometry(0.062, 0.016, 6, 14).rotateX(Math.PI / 2), c, { at: [0, 0.262, 0], smooth: true })
    for (const [x, z, y] of [[0.2, 0.08, 0], [0.18, 0.1, 0.025], [0.21, -0.06, 0], [-0.17, 0.13, 0], [0.1, 0.19, 0]] as const) s.lathe([[0, 0], [0.055, 0], [0.055, 0.02], [0, 0.02]], 14, c, { at: [x, y, z] })
  },
  essence(s, g, c) {
    s.lathe([[0, 0], [0.16, 0], [0.17, 0.05], [0.1, 0.09], [0, 0.09]], 8, IRON)
    for (const [x, z, h, lean] of [[0, 0, 0.4, 0], [0.08, 0.03, 0.26, -0.35], [-0.08, 0.04, 0.24, 0.38], [0.01, -0.08, 0.22, 0.1]] as const) g.lathe([[0, 0], [0.05, 0.03], [0.055, h * 0.62], [0, h]], 6, c, { at: [x, 0.06, z], turn: [0, 0, lean] })
  },
  timber(s, _g, c) {
    for (const [x, y] of [[-0.14, 0.07], [0, 0.07], [0.14, 0.07], [-0.07, 0.19], [0.07, 0.19], [0, 0.31]] as const) {
      s.add(new THREE.CylinderGeometry(0.066, 0.066, 0.42, 10).rotateX(Math.PI / 2), c, { at: [x, y, 0], smooth: true })
      s.add(new THREE.CircleGeometry(0.05, 10), 0xd8b27c, { at: [x, y, 0.212] })
    }
  },
  stone(s, _g, c) {
    for (const [x, y, z, r] of [[-0.11, 0.08, 0, 0.05], [0.12, 0.08, 0.01, -0.08], [0.01, 0.24, 0, 0.2]] as const) s.box(0.21, 0.15, 0.26, c, x, y, z, [0, r, 0])
  },
  iron(s, _g, c) {
    for (const [x, y, z, r] of [[-0.09, 0.05, 0, 0], [0.09, 0.05, 0, 0], [0, 0.14, 0, Math.PI / 2], [0, 0.23, 0, 0.5]] as const) s.add(new THREE.CylinderGeometry(0.05, 0.085, 0.38, 4, 1).rotateY(Math.PI / 4).rotateX(Math.PI / 2), c, { at: [x, y, z], turn: [0, r, 0] })
  },
  rocket(s, g, c) {
    for (const [x, z, lean] of [[-0.11, 0, 0.16], [0, 0.02, 0], [0.11, 0, -0.16]] as const) {
      s.box(0.018, 0.34, 0.018, WOOD, x, 0.17, z, [0, 0, lean])
      s.lathe([[0, 0], [0.045, 0], [0.045, 0.19], [0, 0.19]], 10, c, { at: [x - lean * 0.24, 0.24, z], turn: [0, 0, lean] })
      s.lathe([[0.048, 0], [0.05, 0.015], [0.048, 0.03]], 10, PAPER, { at: [x - lean * 0.32, 0.31, z], turn: [0, 0, lean] })
      g.lathe([[0.06, 0], [0, 0.09]], 10, 0xffd890, { at: [x - lean * 0.43, 0.42, z], turn: [0, 0, lean] })
    }
    s.lathe([[0.1, 0], [0.15, 0.02], [0.16, 0.13], [0.14, 0.14]], 12, IRON)
  },
  lantern(s, g, c) {
    s.lathe([[0, 0], [0.09, 0], [0.09, 0.03], [0, 0.03]], 10, WOOD)
    g.lathe([[0.08, 0.03], [0.15, 0.12], [0.16, 0.22], [0.13, 0.33], [0.07, 0.38]], 10, c)
    s.lathe([[0.075, 0.38], [0.08, 0.42], [0, 0.44]], 10, WOOD)
    for (const y of [0.12, 0.22, 0.32]) s.add(new THREE.TorusGeometry(y === 0.32 ? 0.137 : 0.16, 0.006, 4, 20).rotateX(Math.PI / 2), 0xb07030, { at: [0, y, 0], smooth: true })
  },
}

export function wareShape(icon: Icon, swatch: number): WareShape {
  const s = new Pieces(icon.length * 7 + 1, 0.12)
  const g = new Pieces(3, 0)
  SHAPES[icon](s, g, swatch)
  return { solid: s.finish(), glow: g.empty ? null : g.finish() }
}
