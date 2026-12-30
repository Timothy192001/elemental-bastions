import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { FACTION_COLORS, type FactionId } from '../../bases/core/index.ts'
import type { ClipSpan, CrowdClip } from '../../game/army.ts'

// Borrow only the immutable mesh data and animated texture uniforms of Crowd.
// Its live slots (and its budget for combatants) all remain available.
export interface Bake {
  bands: { meshes: T.InstancedMesh<T.BufferGeometry, T.MeshStandardMaterial>[] }[]
  grips: Float32Array
  spans: Record<CrowdClip, ClipSpan>
  dur: Record<CrowdClip, number>
}

const siblings: Record<string, () => Promise<unknown>> = import.meta.env ? import.meta.glob([
  '../astra-siege-grand-army-tactics/equipment.ts', '../siege-soldier-helms/shapes.ts',
]) : {}
type Shape = (f: FactionId) => T.BufferGeometry
export async function fittings() {
  const get = async (path: string) => {
    try { return await siblings[path]?.() as { helmGeometry?: Shape; Equipment?: unknown } | undefined }
    catch { return undefined }
  }
  const [gear, heads] = await Promise.all([get('../astra-siege-grand-army-tactics/equipment.ts'), get('../siege-soldier-helms/shapes.ts')])
  return { army: !!gear?.Equipment, helm: heads?.helmGeometry }
}
export type Fittings = Awaited<ReturnType<typeof fittings>>

const steel = 0xa2b5c4, brass = 0xe7b968, hide = 0x45291d
// One vertex stream, including the fittings. Negative ids denote rigid parts.
class Parts {
  parts: T.BufferGeometry[] = []
  add(g: T.BufferGeometry, tint: number, code: number, source?: number, faction?: FactionId) {
    const attr = g.attributes
    const count = attr.position.count
    const rgb = new Float32Array(3 * count)
    const c = new T.Color(tint)
    const dye = new T.Color(source)
    const target = new T.Color(faction && FACTION_COLORS[faction].main)
    for (let i = 0; i < count; i++) {
      if (source && attr.color) {
        c.fromBufferAttribute(attr.color, i)
        if (c.equals(dye) || Math.abs(c.r - dye.r) + Math.abs(c.g - dye.g) + Math.abs(c.b - dye.b) < 0.001) c.copy(target)
      }
      c.toArray(rgb, i * 3)
    }
    const part = new T.BufferGeometry()
    part.setAttribute('position', attr.position)
    part.setAttribute('normal', attr.normal)
    part.setAttribute('color', new T.BufferAttribute(rgb, 3))
    part.setAttribute('partId', attr.aVid ?? new T.BufferAttribute(new Float32Array(count).fill(code), 1))
    part.setIndex(g.index)
    this.parts.push(part)
  }
  finish() {
    const result = mergeGeometries(this.parts)
    for (const g of this.parts) g.dispose()
    return result
  }
}

export function closeKit(b: Bake, faction: FactionId, attacker: FactionId, scene: T.Scene, fit: Fittings) {
  const parts = new Parts()
  const dye = FACTION_COLORS[faction]
  const meshes = b.bands[1].meshes
  for (const m of meshes) {
    const n = m.material.name
    if (n === 'crowd' || /hair/.test(n)) continue
    const col = /skin|face/.test(n) ? 0xb57751 : /boot|leather|belt/.test(n) ? hide :
      /trim|metal|guard|plate|gold/.test(n) ? brass : /under|wrap/.test(n) ? dye.dark : dye.main
    parts.add(m.geometry, col, 0)
  }
  // The army's kit factory is private. Copy its finished pieces at load time.
  const army = fit.army && scene.getObjectByName('Grand army')
  const piece = (name: string) => army && (army.getObjectByName(name) as T.Mesh | undefined)?.geometry?.clone()
  const shield = piece('Shields'), pike = piece('Pikes')
  const own = FACTION_COLORS[attacker]
  if (shield) {
    const rgb = shield.attributes.color
    const dark = new T.Color(own.dark), replace = new T.Color(dye.dark)
    for (let i = 0; i < rgb.count; i++) if (Math.abs(rgb.getX(i) - dark.r) < 0.0001) rgb.setXYZ(i, replace.r, replace.g, replace.b)
    parts.add(shield.scale(0.68, 0.68, 0.8), brass, -2, own.main, faction)
  } else {
    parts.add(new T.CylinderGeometry(0.37, 0.37, 0.065, 12).rotateX(Math.PI / 2), brass, -2)
    parts.add(new T.CylinderGeometry(0.33, 0.33, 0.08, 12).rotateX(Math.PI / 2), dye.main, -2)
  }
  if (pike) parts.add(pike.scale(0.87, 0.87, 0.87), hide, -1, own.main, faction)
  else {
    parts.add(new T.CylinderGeometry(0.024, 0.026, 2, 6).translate(0, 0.36, 0), hide, -1)
    parts.add(new T.ConeGeometry(0.083, 0.35, 5).translate(0, 1.53, 0), steel, -1)
  }
  const helm = fit.helm?.(faction)
  if (helm?.index && helm.attributes.normal) parts.add(helm, steel, -3)
  else {
    parts.add(new T.CylinderGeometry(0.098, 0.175, 0.16, 10).translate(0, -0.032, 0), 0x526078, -3)
    parts.add(new T.CylinderGeometry(0.18, 0.187, 0.033, 10).translate(0, -0.102, 0), brass, -3)
    parts.add(new T.BoxGeometry(0.048, 0.09, 0.22).translate(0, 0.069, -0.018), dye.main, -3)
  }
  return parts.finish()
}

// The middle distance uses one low-poly silhouette per side. Animate below
// the belt by stride phase and above it by the reach of the current blow.
export function middleKit(faction: FactionId) {
  const parts = new Parts(), dye = FACTION_COLORS[faction]
  const pipe = (top: number, bot: number, h: number, y: number, x = 0, z = 0) =>
    new T.CylinderGeometry(top, bot, h, 5, 1, true).translate(x, y, z)
  for (const side of [-1, 1]) {
    parts.add(pipe(0.117, 0.07, 0.77, 0.5, side * 0.133), 0x303442, side)
    parts.add(new T.BoxGeometry(0.145, 0.165, 0.28).translate(side * 0.133, 0.085, 0.046), hide, side)
    parts.add(pipe(0.106, 0.067, 0.51, 1.16, side * 0.27, 0.06), dye.dark, 2)
  }
  parts.add(pipe(0.19, 0.293, 0.35, 0.883), dye.main, 2)
  parts.add(new T.CylinderGeometry(0.31, 0.193, 0.437, 6).scale(1, 1, 0.72).translate(0, 1.271, 0), dye.main, 2)
  parts.add(pipe(0.218, 0.22, 0.093, 1.061), hide, 2)
  parts.add(pipe(0.16, 0.13, 0.222, 1.574), 0x9d6849, 2)
  parts.add(new T.CylinderGeometry(0.104, 0.19, 0.18, 6).translate(0, 1.719, 0), 0x667187, 2)
  parts.add(pipe(0.192, 0.196, 0.043, 1.65), brass, 2)
  parts.add(new T.BoxGeometry(0.6, 0.78, 0.09).translate(0.32, 1.02, 0.32), brass, 2)
  parts.add(new T.BoxGeometry(0.524, 0.69, 0.11).translate(0.32, 1.02, 0.32), dye.dark, 2)
  parts.add(pipe(0.029, 0.03, 2, 0.36, -0.34), hide, 3)
  parts.add(new T.ConeGeometry(0.091, 0.338, 4).translate(-0.34, 1.527, 0), steel, 3)
  parts.add(new T.BoxGeometry(0.032, 0.22, 0.34).translate(-0.34, 1.057, -0.17), dye.main, 3)
  return parts.finish()
}

// Split the card at the hem so each boot can stay put as the body passes
// it. The sign of local z identifies the leg in the billboard shader.
export function distantKit() {
  const pieces: T.BufferGeometry[] = []
  function quad(left: number, right: number, bottom: number, top: number, leg: number) {
    const g = new T.PlaneGeometry(1.36 * (right - left), 2.72 * (top - bottom))
    g.translate(0.68 * (left + right - 1), 1.36 * (bottom + top), leg)
    const uv = g.attributes.uv
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, left + uv.getX(i) * (right - left), bottom + uv.getY(i) * (top - bottom))
    }
    pieces.push(g)
  }
  quad(0, 1, 0.25, 1, 0)
  quad(0, 0.5, 0, 0.25, -1)
  quad(0.5, 1, 0, 0.25, 1)
  return mergeGeometries(pieces)
}

export function trenchKit() {
  const parts = new Parts()
  parts.add(new T.CylinderGeometry(0.48, 0.82, 1.05, 6).scale(1.55, 1, 0.84).translate(0, 0.18, 0), 0x776044, 0)
  for (let j = 0; j < 3; j++)
    parts.add(new T.CylinderGeometry(0.114, 0.119, 1.35, 6).rotateZ(Math.PI / 2).translate(0, 0.22 + j * 0.23, 0.48), j === 1 ? 0x785138 : 0x60412b, 0)
  parts.add(new T.BoxGeometry(0.12, 1.09, 0.15).translate(0.42, 0.354, 0.58), hide, 0)
  return parts.finish()
}
