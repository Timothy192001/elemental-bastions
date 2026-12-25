// The lanterns themselves with their stems, chains and brackets: every one in one geometry with its colours in the
// vertices. They never move, so merged they are one draw call where the lantern, stem, chain and bracket instanced would
// be four.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { FactionId } from '../../bases/core/index.ts'
import { BRACKET, LOOKS, sagAt, STEM, type LanternLook, type LanternPlan } from './rules.ts'

/** From the ring a lantern hangs by down to the shoulder of its cage. */
const NECK = 0.12
const UP = new THREE.Vector3(0, 1, 0)

/** From its ring down to the middle of its flame. */
export const flameDrop = (l: LanternLook): number => NECK + l.cap + l.tall * 0.62

type Painted = THREE.BufferGeometry

/** Without uv, not indexed, with one colour. */
function paint(g: THREE.BufferGeometry, hex: number): Painted {
  const out = g.index ? g.toNonIndexed() : g
  if (out !== g) g.dispose()
  out.deleteAttribute('uv')
  const c = new THREE.Color(hex)
  const n = out.getAttribute('position').count
  const colour = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) c.toArray(colour, i * 3)
  out.setAttribute('color', new THREE.BufferAttribute(colour, 3))
  return out
}

/** A straight bar from a to b. */
function bar(a: THREE.Vector3, b: THREE.Vector3, r: number, hex: number, sides = 5): Painted {
  const along = b.clone().sub(a)
  return paint(new THREE.CylinderGeometry(r, r, along.length(), sides, 1)
    .applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, along.clone().normalize()))
    .translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2), hex)
}

function merge(parts: Painted[]): THREE.BufferGeometry {
  const g = mergeGeometries(parts)
  for (const p of parts) p.dispose()
  return g
}

/** One lantern, hanging from its ring at the origin: an open cage, so that its flame is seen from every side. */
export function lanternShape(l: LanternLook): THREE.BufferGeometry {
  const parts: Painted[] = []
  const shoulder = -NECK - l.cap
  const foot = shoulder - l.tall
  const turn = Math.PI / l.sides
  const plate = (top: number, bottom: number, high: number, y: number, hex: number): void => {
    parts.push(paint(new THREE.CylinderGeometry(top, bottom, high, l.sides, 1).rotateY(turn).translate(0, y, 0), hex))
  }
  parts.push(paint(new THREE.TorusGeometry(0.045, 0.012, 5, 10).translate(0, -0.045, 0), l.worn))
  plate(0.03, 0.05, 0.05, -0.105, l.worn)
  plate(0.045, l.brim, l.cap, -NECK - l.cap / 2, l.metal)
  plate(l.brim, l.brim * 0.94, 0.03, shoulder - 0.015, l.worn)
  plate(l.shoulder, l.shoulder, 0.03, shoulder - 0.04, l.metal)
  // posts at the corners (no more than eight), and a hoop round the middle
  const posts = Math.min(8, l.sides)
  for (let i = 0; i < posts; i++) {
    const a = (i / posts) * Math.PI * 2 + (l.sides === 4 ? turn : 0)
    const [s, c] = [Math.sin(a), Math.cos(a)]
    parts.push(bar(new THREE.Vector3(s * l.foot, foot, c * l.foot), new THREE.Vector3(s * l.shoulder, shoulder - 0.03, c * l.shoulder), 0.013, l.metal, 4))
  }
  const mid = l.foot + (l.shoulder - l.foot) * 0.36
  parts.push(paint(new THREE.TorusGeometry(mid, 0.01, 4, l.sides).rotateX(Math.PI / 2).rotateY(l.sides === 4 ? Math.PI / 4 : 0).translate(0, foot + l.tall * 0.36, 0), l.worn))
  plate(l.foot * 1.18, l.foot * 1.1, 0.045, foot, l.metal)
  plate(l.foot * 0.6, 0.02, 0.09, foot - 0.065, l.worn)
  // the candle and its dish
  plate(0.035, 0.04, l.tall * 0.24, foot + l.tall * 0.14, 0xb9a27c)
  return merge(parts)
}

/** A chain as short links, by turns flat and upright, from a to b. */
function links(a: THREE.Vector3, b: THREE.Vector3, hex: number): Painted[] {
  const along = b.clone().sub(a)
  const n = Math.max(1, Math.round(along.length() / 0.13))
  const q = new THREE.Quaternion().setFromUnitVectors(UP, along.clone().normalize())
  return Array.from({ length: n }, (_, i) => {
    const at = a.clone().addScaledVector(along, (i + 0.5) / n)
    return paint(new THREE.TorusGeometry(0.036, 0.0095, 3, 6).scale(0.72, 1.9, 1).rotateY((i % 2) * (Math.PI / 2)).applyQuaternion(q).translate(at.x, at.y, at.z), hex)
  })
}

export function ironwork(faction: FactionId, plan: LanternPlan): THREE.BufferGeometry {
  const look = LOOKS[faction]
  const parts: Painted[] = []
  const lantern = lanternShape(look)
  for (const l of plan.lanterns) parts.push(lantern.clone().rotateY(l.yaw).translate(l.x, l.y, l.z))
  lantern.dispose()
  const v = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z)

  // a stem drawn along +z and turned to where it looks: up, over in a bow, and a curl to stiffen it
  const stem = (high: number): THREE.BufferGeometry => {
    const { out, drop } = STEM
    const bow = new THREE.CatmullRomCurve3([v(0, -high, 0), v(0, -0.55, 0), v(0, -0.12, 0.1), v(0, 0.12, out * 0.5), v(0, 0.02, out * 0.95), v(0, -drop, out)])
    const curl = new THREE.CatmullRomCurve3([v(0, -0.62, 0), v(0, -0.5, out * 0.3), v(0, -0.2, out * 0.42), v(0, 0.06, out * 0.56)])
    return merge([
      paint(new THREE.TubeGeometry(bow, 18, 0.026, 6), look.metal),
      paint(new THREE.TubeGeometry(curl, 8, 0.014, 5), look.metal),
      paint(new THREE.CylinderGeometry(0.045, 0.06, 0.12, 8).translate(0, 0.06 - high, 0), look.worn),
      paint(new THREE.CylinderGeometry(0.038, 0.038, 0.05, 8).translate(0, -0.62, 0), look.worn),
    ])
  }
  for (const c of plan.crooks) parts.push(stem(c.top - c.foot).rotateY(c.yaw).translate(c.x, c.top, c.z))

  for (const { from, to } of plan.chains) {
    const steps = 12
    const at = (i: number): THREE.Vector3 => v(from.x, from.y - sagAt(i / steps), from.z).lerp(v(to.x, to.y - sagAt(i / steps), to.z), i / steps)
    for (let i = 0; i < steps; i++) parts.push(...links(at(i), at(i + 1), look.metal))
  }

  if (plan.brackets.length) {
    const { out, drop } = BRACKET
    const arm = merge([
      paint(new THREE.BoxGeometry(0.16, 0.62, 0.05).translate(0, -0.12, 0.02), look.metal),
      paint(new THREE.BoxGeometry(0.2, 0.05, 0.07).translate(0, 0.17, 0.025), look.worn),
      paint(new THREE.BoxGeometry(0.2, 0.05, 0.07).translate(0, -0.41, 0.025), look.worn),
      bar(v(0, 0.06, 0), v(0, 0.06, out + 0.08), 0.024, look.metal, 6),
      paint(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([v(0, -0.36, 0.03), v(0, -0.27, out * 0.42), v(0, 0.05, out * 0.72)]), 8, 0.016, 5), look.metal),
      paint(new THREE.SphereGeometry(0.036, 7, 5).translate(0, 0.06, out + 0.09), look.worn),
      ...links(v(0, 0.05, out), v(0, -drop, out), look.metal),
    ])
    for (const b of plan.brackets) parts.push(arm.clone().rotateY(b.yaw).translate(b.x, b.y, b.z))
    arm.dispose()
  }
  const g = parts.length ? merge(parts) : new THREE.BufferGeometry()
  g.computeBoundingSphere()
  return g
}

export function ironMaterial(faction: FactionId): THREE.MeshStandardMaterial {
  const { metalness, roughness } = LOOKS[faction]
  return new THREE.MeshStandardMaterial({ name: 'warm-lantern-iron', vertexColors: true, metalness, roughness })
}
