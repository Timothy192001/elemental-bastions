// The Chronicle board: a tavern's notice board under a little roof, four sheets pinned to it (one a faction), a ledge with
// a book, an inkwell and mugs, and two lanterns. Three meshes and one small picture; no light source, nothing per frame.
import * as THREE from 'three'
import { FACTION_TOKENS } from '../../art/faction-tokens.ts'
import { emblemShapes, type EmblemShape } from '../../bases/city-details/banners-emblems-water/index.ts'
import { makeRng, type FactionId } from '../../bases/core/index.ts'
import { Parts, box, place, tint } from '../../game/city-geo.ts'
import { CHAPTERS, nameOf, pagesOf } from './lore.ts'

const FACE = { w: 2.36, h: 1.18, y: 1.62, z: 0.075 } as const
const PIXELS = { w: 1024, h: 512 } as const
const WOOD: Readonly<Record<FactionId, readonly [post: number, plank: number]>> = {
  stone: [0x4a3828, 0x775a3c], tide: [0x3f525b, 0x84908f], flame: [0x32262a, 0x6a382a], gale: [0x6d5a44, 0xb0926a],
}

/** An emblem as a path, its unit square laid on `s` pixels a side around `x`, `y`. */
export function drawEmblem(c: Pick<CanvasRenderingContext2D, 'beginPath' | 'moveTo' | 'lineTo' | 'closePath' | 'fill'>, shapes: readonly EmblemShape[], x: number, y: number, s: number): void {
  c.beginPath()
  for (const { outline, holes = [] } of shapes) for (const ring of [outline, ...holes]) {
    ring.forEach(([u, v], i) => (i ? c.lineTo(x + u * s, y - v * s) : c.moveTo(x + u * s, y - v * s)))
    c.closePath()
  }
  c.fill('evenodd')
}

/** The four sheets, with a seal for each page that is found. */
function paint(c: CanvasRenderingContext2D, found: ReadonlySet<string>): void {
  const rnd = makeRng(61)
  const { w, h } = PIXELS
  c.fillStyle = '#3b2a1c'
  c.fillRect(0, 0, w, h)
  for (let i = 0; i < 8; i++) {
    c.fillStyle = `rgba(${i % 2 ? '255,214,160' : '0,0,0'},${0.05 + rnd() * 0.06})`
    c.fillRect(0, (i * h) / 8, w, h / 8 - 3)
  }
  CHAPTERS.forEach((f, i) => {
    const color = FACTION_TOKENS[f].details.banner
    c.save()
    c.translate(128 + i * 256, 262 + (rnd() - 0.5) * 16)
    c.rotate((rnd() - 0.5) * 0.07)
    c.shadowColor = 'rgba(0,0,0,.55)'
    c.shadowBlur = 14
    c.shadowOffsetY = 6
    c.fillStyle = '#ecdcb6'
    c.fillRect(-108, -212, 216, 424)
    c.shadowColor = 'transparent'
    c.strokeStyle = 'rgba(120,84,40,.5)'
    c.lineWidth = 3
    c.strokeRect(-99, -203, 198, 406)
    c.fillStyle = color
    drawEmblem(c, emblemShapes(f), 0, -112, 62)
    c.font = '700 40px Palatino,Georgia,serif'
    c.textAlign = 'center'
    c.fillText(nameOf(f), 0, 4)
    // (a hand nobody can read from here)
    c.fillStyle = 'rgba(62,44,26,.6)'
    for (let l = 0; l < 6; l++) for (let x = -84; x < (l === 5 ? 10 : 70);) {
      const word = 12 + rnd() * 26
      c.fillRect(x, 28 + l * 16, Math.min(word, 84 - x), 4)
      x += word + 8
    }
    pagesOf(f).forEach((p, k) => {
      const has = found.has(p.id)
      c.beginPath()
      c.arc(-66 + k * 44, 162, 15, 0, Math.PI * 2)
      c.fillStyle = has ? '#e0a62e' : 'rgba(90,64,36,.18)'
      c.fill()
      c.strokeStyle = has ? '#8a5a12' : 'rgba(90,64,36,.55)'
      c.stroke()
    })
    c.fillStyle = '#b9822f'
    c.beginPath()
    c.arc(0, -196, 9, 0, Math.PI * 2)
    c.fill()
    c.restore()
  })
}

function frame(f: FactionId): { solid: THREE.BufferGeometry; glow: THREE.BufferGeometry } {
  const [post, plank] = WOOD[f]
  const { materials: m, details } = FACTION_TOKENS[f]
  const hex = (c: string): number => new THREE.Color(c).getHex()
  const [stone, dye, brass] = [hex(m.primaryStone.albedo), hex(details.banner), 0xb98a3a]
  const rnd = makeRng(17)
  const solid = new Parts()
  const glow = new Parts()
  // (no two planks are quite the same)
  const put = (g: THREE.BufferGeometry, color: number, x: number, y: number, z: number, to = solid): void =>
    to.add(place(tint(g, new THREE.Color(color).multiplyScalar(0.9 + rnd() * 0.2).getHex()), x, y, z))
  const round = (r0: number, r1: number, h: number, n = 12): THREE.BufferGeometry => new THREE.CylinderGeometry(r1, r0, h, n)

  for (const s of [-1, 1]) {
    put(box(0.4, 0.26, 0.5), stone, s * 1.3, 0.13, 0)
    put(box(0.16, 2.5, 0.16), post, s * 1.3, 1.35, 0)
    put(box(0.2, 0.06, 0.2), brass, s * 1.3, 2.2, 0)
    // a lantern on an arm
    put(box(0.05, 0.05, 0.36), post, s * 1.3, 2.12, 0.24)
    put(round(0.075, 0.09, 0.03, 8), brass, s * 1.3, 1.83, 0.38)
    put(round(0.06, 0.07, 0.17, 8), 0xffc46a, s * 1.3, 1.93, 0.38, glow)
    put(round(0.11, 0.02, 0.08, 8), brass, s * 1.3, 2.055, 0.38)
  }
  // the board's back and its frame
  for (let i = 0; i < 5; i++) put(box(2.44, 0.25, 0.06), plank, 0, 1.11 + i * 0.255, 0)
  for (const y of [0.99, 2.25]) put(box(2.5, 0.09, 0.17), post, 0, y, 0.02)
  // the roof: two slopes of shingles, a ridge, and a strip of the city's cloth under its edge
  for (const s of [-1, 1]) for (let row = 0; row < 3; row++) for (let i = 0; i < 9; i++) {
    const g = box(0.325, 0.035, 0.27)
    g.rotateX(s * 0.62)
    put(g, row % 2 ? dye : new THREE.Color(dye).multiplyScalar(0.82).getHex(), -1.3 + i * 0.325, 2.93 - row * 0.135, s * (0.1 + row * 0.19))
  }
  put(box(3, 0.09, 0.1), post, 0, 2.99, 0)
  for (const s of [-1, 1]) put(box(2.8, 0.08, 0.08), post, 0, 2.56, s * 0.3)
  // the ledge: an open book, an inkwell, two mugs
  put(box(2.5, 0.06, 0.36), plank, 0, 0.9, 0.24)
  for (const x of [-0.95, 0.95]) put(box(0.07, 0.24, 0.26), post, x, 0.76, 0.2)
  for (const s of [-1, 1]) {
    const leaf = box(0.24, 0.035, 0.27)
    leaf.rotateZ(s * 0.13)
    put(leaf, 0xf1e4c4, s * 0.12, 0.962, 0.26)
  }
  put(box(0.54, 0.015, 0.31), dye, 0, 0.937, 0.26)
  put(round(0.045, 0.035, 0.07, 10), 0x24303c, 0.42, 0.965, 0.26)
  for (const [x, z] of [[-0.72, 0.28], [-0.92, 0.2]] as const) {
    put(round(0.06, 0.055, 0.14), 0x9a6a3a, x, 1, z)
    put(round(0.05, 0.05, 0.02), 0xf6ecd2, x, 1.075, z)
    put(new THREE.TorusGeometry(0.04, 0.012, 6, 10), 0x7a5230, x + 0.07, 1, z)
  }
  // a cask at its foot
  put(round(0.2, 0.24, 0.27, 14), plank, 0.86, 0.135, 0.3)
  put(round(0.24, 0.2, 0.27, 14), plank, 0.86, 0.405, 0.3)
  for (const y of [0.1, 0.44]) put(round(0.236, 0.236, 0.035, 14), 0x4a4e55, 0.86, y, 0.3)
  return { solid: solid.geometry()!, glow: glow.geometry()! }
}

export class BoardModel {
  readonly group = new THREE.Group()
  private readonly canvas = document.createElement('canvas')
  private readonly picture: THREE.CanvasTexture
  private readonly owned: { dispose(): void }[]
  private readonly pen: CanvasRenderingContext2D | null
  private shown = ''

  constructor(faction: FactionId, found: ReadonlySet<string>) {
    this.group.name = 'city-tavern-lore'
    this.canvas.width = PIXELS.w
    this.canvas.height = PIXELS.h
    this.pen = this.canvas.getContext('2d')
    this.picture = new THREE.CanvasTexture(this.canvas)
    this.picture.colorSpace = THREE.SRGBColorSpace
    this.picture.anisotropy = 4
    const { solid, glow } = frame(faction)
    const face = new THREE.PlaneGeometry(FACE.w, FACE.h)
    const mats = [
      new THREE.MeshStandardMaterial({ name: 'chronicle-solid', vertexColors: true, roughness: 0.82, metalness: 0.05 }),
      new THREE.MeshBasicMaterial({ name: 'chronicle-glow', vertexColors: true }),
      new THREE.MeshStandardMaterial({ name: 'chronicle-face', map: this.picture, roughness: 0.9 }),
    ]
    ;[solid, glow, face].forEach((g, i) => {
      const o = new THREE.Mesh(g, mats[i])
      o.castShadow = i === 0
      o.receiveShadow = i !== 1
      if (i === 2) o.position.set(0, FACE.y, FACE.z)
      this.group.add(o)
    })
    this.owned = [solid, glow, face, ...mats, this.picture]
    this.show(found)
  }

  /** The seals of what is found; painted again only when that has changed. */
  show(found: ReadonlySet<string>): void {
    const now = [...found].sort().join() || '-'
    if (now === this.shown || !this.pen) return
    this.shown = now
    paint(this.pen, found)
    this.picture.needsUpdate = true
  }

  dispose(): void {
    this.group.removeFromParent()
    for (const o of this.owned) o.dispose()
  }
}
