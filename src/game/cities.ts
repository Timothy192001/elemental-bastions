// The bastion cities (MASTER_PLAN 8.2): walls, wall towers, the gatehouse, houses, the palace and the
// avenue decorations for each element, in the spirit of the four nations' cities:
//  - Earth (Stoneward): a Ba Sing Se style ring of towering granite walls with square merlons, square
//    wall towers topped by pavilions under green glazed roofs, tan plaster houses with green roofs,
//    and a palace on a three-step stone podium with three tiers of green roofs and gold ridge ornaments.
//  - Fire (Ashmark): dark basalt walls crowned with pointed flame merlons over a red lacquer band, red
//    houses under near-black roofs with sharply upturned eaves, braziers and lava gutters down the
//    avenue, and a red palace with gold trim and flaming braziers on its podium.
//  - Air (Galehorn): pale limestone walls with rounded copings and blue and orange bands, slim round
//    towers under tall blue cone roofs like an air temple, white round houses, and a great tiered temple.
//  - Water (Tidecrest): smooth walls of packed ice with ice spikes, round ice towers under tall ice
//    spires, snow domes and blue-roofed ice houses, canals along the cross street, and an ice palace
//    with a great dome and five spires.
// Everything here is in a base's own frame (y = 0 on the courtyard) and goes into a handful of merged
// meshes per city (bases.ts owns the materials): stone, plaster, roof, trim, glow, metal, ice, lava,
// water and banner cloth. The door is a game Structure ('gate'), built by `createGate`.
import * as THREE from 'three'
import type { ElementId } from './elements.ts'
import { CITY, STONE_LOOK, at, cityLots, gateHouses, palaceSpot, wallRuns, wallTowerAngles, type Lot } from './base-plan.ts'
import { Parts, box, roof, tint } from './city-geo.ts'
import { woodLook } from './city-look.ts'

export interface CityParts {
  stone: Parts
  plaster: Parts
  roof: Parts
  trim: Parts
  glow: Parts
  metal: Parts
  ice: Parts
  lava: Parts
  water: Parts
  cloth: Parts
}

/** Where the moving bits go (base frame): flames on braziers, embers above them. */
export interface CityExtras {
  flames: { x: number; y: number; z: number; s: number }[]
}

/** The colours of each nation. */
export const PALETTE: Record<
  ElementId,
  { plaster: number; plaster2: number; roof: number; roof2: number; pillar: number; trim: number; trim2: number; glow: number; gold: number }
> = {
  earth: { plaster: 0xd9caa4, plaster2: 0xc8b48a, roof: 0x3c7a3a, roof2: 0x4f8f45, pillar: 0x5b3d26, trim: 0x2f5f2c, trim2: 0xc9a24a, glow: 0xffd28a, gold: 0xc9a24a },
  fire: { plaster: 0x92291d, plaster2: 0x7a2118, roof: 0x2a2324, roof2: 0x3a2d2c, pillar: 0x4a1410, trim: 0x8b1a12, trim2: 0xd8a43a, glow: 0xffa040, gold: 0xd8a43a },
  air: { plaster: 0xf2eee4, plaster2: 0xe6e0d2, roof: 0x2e60aa, roof2: 0x3a72bd, pillar: 0xc9772a, trim: 0x2e60aa, trim2: 0xe8902e, glow: 0xffe2a8, gold: 0xe0b040 },
  water: { plaster: 0xeef5fa, plaster2: 0xdbe9f2, roof: 0x22528f, roof2: 0x2d66a8, pillar: 0x9cc5e3, trim: 0x2a5f9e, trim2: 0xbfe3f5, glow: 0x9fe8ff, gold: 0xbfd6e6 },
}

// ---------- frames ----------

interface Frame {
  x: number
  z: number
  /** the frame's angle round the core: local +z points away from the core, local +x along the ring */
  a: number
}

/** Place a part given in a frame's local coordinates (local x along, y up, z out) into the base frame. */
function put(g: THREE.BufferGeometry, f: Frame, lx: number, ly: number, lz: number, rot = 0): THREE.BufferGeometry {
  if (rot) g.rotateY(rot)
  g.translate(lx, ly, lz)
  g.rotateY(f.a)
  g.translate(f.x, 0, f.z)
  return g
}

function frameAt(a: number, r: number): Frame {
  const p = at(a, r)
  return { x: p.x, z: p.z, a }
}

/** A square roof `w` wide (along x) and `d` deep, `h` tall, its eaves at local y = 0. */
function roofWD(w: number, d: number, h: number, lip: number): THREE.BufferGeometry {
  const r = w / 2 / Math.SQRT1_2
  const g = roof(r, h, lip)
  g.scale(1, 1, d / w)
  return g
}

function cyl(rt: number, rb: number, h: number, seg = 10): THREE.BufferGeometry {
  return new THREE.CylinderGeometry(rt, rb, h, seg)
}

function cone(r: number, h: number, seg = 10): THREE.BufferGeometry {
  return new THREE.ConeGeometry(r, h, seg)
}

function dome(r: number, seg = 14): THREE.BufferGeometry {
  return new THREE.SphereGeometry(r, seg, Math.max(4, Math.round(seg / 2)), 0, Math.PI * 2, 0, Math.PI / 2)
}

// ---------- the wall ring ----------

function drawWall(id: ElementId, yaw: number, P: CityParts): void {
  const H = CITY.wallH[id]
  const T = CITY.wallThick
  const R = CITY.wallR
  const look = STONE_LOOK[id]
  const pal = PALETTE[id]
  const mossy = look.moss > 0 ? { color: 0x4f6b2c, y: 1.2, k: look.moss } : undefined
  const body = id === 'water' ? P.ice : P.stone
  const bodyCol = id === 'water' ? 0xe4f2fb : look.color
  const capCol = id === 'water' ? 0xc6e3f3 : look.cap
  for (const run of wallRuns(yaw)) {
    const n = Math.ceil(((run.a1 - run.a0) * R) / 4.4)
    const da = (run.a1 - run.a0) / n
    for (let i = 0; i < n; i++) {
      const am = run.a0 + da * (i + 0.5)
      const f = frameAt(am, R)
      const chord = 2 * R * Math.sin(da / 2) + 0.3
      // footing: a battered plinth, then the wall itself
      P.stone.add(tint(put(box(chord + 0.2, 1.5, T + 1.5), f, 0, 0.75, 0), look.cap, mossy))
      body.add(tint(put(box(chord, H - 1.5, T), f, 0, 1.5 + (H - 1.5) / 2, 0), bodyCol, id === 'water' ? undefined : mossy))
      if (id === 'earth') {
        // a walkway cap, square merlons on the outer edge and a low parapet inside
        P.stone.add(tint(put(box(chord + 0.1, 0.4, T + 0.6), f, 0, H + 0.2, 0), look.cap, mossy))
        const m = Math.max(1, Math.round(chord / 2.2))
        for (let k = 0; k < m; k++) {
          const lx = -chord / 2 + (k + 0.5) * (chord / m)
          P.stone.add(tint(put(box(1.2, 1.4, 0.75), f, lx, H + 1.1, T / 2 - 0.05), look.color, mossy))
        }
        P.stone.add(tint(put(box(chord, 0.75, 0.4), f, 0, H + 0.75, -T / 2 + 0.2), look.color, mossy))
        // a band of dark stone a little below the top, like the coursing on Ba Sing Se's walls
        P.stone.add(tint(put(box(chord + 0.05, 0.35, T + 0.12), f, 0, H - 2.2, 0), look.cap))
      } else if (id === 'fire') {
        // the red lacquer band, a dark coping and pointed flame merlons
        P.trim.add(tint(put(box(chord + 0.05, 0.7, T + 0.14), f, 0, H - 1.6, 0), pal.trim))
        P.metal.add(tint(put(box(chord + 0.05, 0.12, T + 0.18), f, 0, H - 1.2, 0), pal.gold))
        P.stone.add(tint(put(box(chord + 0.1, 0.35, T + 0.5), f, 0, H + 0.17, 0), look.cap))
        const m = Math.max(1, Math.round(chord / 2.0))
        for (let k = 0; k < m; k++) {
          const lx = -chord / 2 + (k + 0.5) * (chord / m)
          const sp = cone(0.62, 1.7, 4)
          sp.rotateY(Math.PI / 4)
          P.stone.add(tint(put(sp, f, lx, H + 1.2, T / 2 - 0.2), look.color))
        }
      } else if (id === 'air') {
        // a rounded coping and the blue and orange bands of the air nomads
        const cap = cyl(T / 2 + 0.18, T / 2 + 0.18, chord + 0.1, 12)
        cap.rotateZ(Math.PI / 2)
        P.stone.add(tint(put(cap, f, 0, H, 0), look.cap))
        P.trim.add(tint(put(box(chord + 0.05, 0.5, T + 0.12), f, 0, H - 1.3, 0), pal.trim))
        P.trim.add(tint(put(box(chord + 0.05, 0.22, T + 0.14), f, 0, H - 0.85, 0), pal.trim2))
      } else {
        // packed ice: a smooth rounded top and ice spikes along the outer edge
        const cap = cyl(T / 2 + 0.1, T / 2 + 0.1, chord + 0.1, 10)
        cap.rotateZ(Math.PI / 2)
        P.ice.add(tint(put(cap, f, 0, H, 0), capCol))
        P.trim.add(tint(put(box(chord + 0.05, 0.35, T + 0.1), f, 0, H - 1.7, 0), pal.trim))
        const m = Math.max(1, Math.round(chord / 1.6))
        for (let k = 0; k < m; k++) {
          const lx = -chord / 2 + (k + 0.5) * (chord / m)
          const tall = 1.4 + ((k + i) % 3) * 0.45
          P.ice.add(tint(put(cone(0.42, tall, 5), f, lx, H + 0.6 + tall / 2, T / 2 - 0.25), 0xf3fbff))
        }
      }
    }
  }
}

// ---------- towers ----------

/** A wall tower (or a gatehouse, `big`) standing on the wall line at frame f. */
function drawTower(id: ElementId, f: Frame, size: number, depth: number, big: boolean, P: CityParts): void {
  const H = CITY.wallH[id] + (big ? 5.5 : 3.5)
  const look = STONE_LOOK[id]
  const pal = PALETTE[id]
  const mossy = look.moss > 0 ? { color: 0x4f6b2c, y: 1.2, k: look.moss } : undefined
  if (id === 'earth' || id === 'fire') {
    P.stone.add(tint(put(box(size + 1.0, 1.8, depth + 1.0), f, 0, 0.9, 0), look.cap, mossy))
    P.stone.add(tint(put(box(size, H, depth), f, 0, H / 2, 0), look.color, mossy))
    P.stone.add(tint(put(box(size + 0.9, 0.5, depth + 0.9), f, 0, H + 0.25, 0), look.cap, mossy))
    if (id === 'fire') {
      P.trim.add(tint(put(box(size + 0.08, 0.8, depth + 0.08), f, 0, H - 1.8, 0), pal.trim))
      P.metal.add(tint(put(box(size + 0.12, 0.14, depth + 0.12), f, 0, H - 1.3, 0), pal.gold))
    } else {
      P.stone.add(tint(put(box(size + 0.1, 0.35, depth + 0.1), f, 0, H - 2.6, 0), look.cap))
    }
    // the pavilion on top: plaster walls, corner pillars, two tiers of roof and a finial
    const pw = size - 1.0
    const pd = depth - 1.0
    const ph = big ? 3.2 : 2.6
    const y0 = H + 0.5
    P.plaster.add(tint(put(box(pw, ph, pd), f, 0, y0 + ph / 2, 0), pal.plaster))
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) P.trim.add(tint(put(box(0.38, ph, 0.38), f, (sx * pw) / 2, y0 + ph / 2, (sz * pd) / 2), pal.pillar))
    // windows: dark openings with a warm glow at night
    P.glow.add(tint(put(box(pw * 0.5, ph * 0.38, 0.06), f, 0, y0 + ph * 0.55, -pd / 2 - 0.04), pal.glow))
    P.glow.add(tint(put(box(pw * 0.5, ph * 0.38, 0.06), f, 0, y0 + ph * 0.55, pd / 2 + 0.04), pal.glow))
    const lip = id === 'fire' ? 0.55 : 0.32
    const r1 = roofWD(size + 2.2, depth + 2.2, big ? 2.6 : 2.1, lip)
    P.roof.add(tint(put(r1, f, 0, y0 + ph, 0), pal.roof))
    const y1 = y0 + ph + (big ? 1.5 : 1.2)
    P.plaster.add(tint(put(box(pw * 0.55, 1.2, pd * 0.55), f, 0, y1 + 0.3, 0), pal.plaster2))
    const r2 = roofWD(size * 0.75 + 1.0, depth * 0.75 + 1.0, big ? 2.0 : 1.6, lip)
    P.roof.add(tint(put(r2, f, 0, y1 + 0.9, 0), pal.roof2))
    const top = y1 + 0.9 + (big ? 2.0 : 1.6)
    P.metal.add(tint(put(cyl(0.05, 0.16, 1.4, 6), f, 0, top + 0.5, 0), pal.gold))
    P.metal.add(tint(put(new THREE.SphereGeometry(0.22, 8, 6), f, 0, top + 1.25, 0), pal.gold))
    if (id === 'fire') {
      // flame horns at the ridge ends
      for (const sx of [-1, 1]) P.metal.add(tint(put(cone(0.12, 0.9, 5), f, sx * (size * 0.36), top - 0.4, 0), pal.gold))
    }
    return
  }
  const r = Math.min(size, depth) / 2 + 0.2
  if (id === 'air') {
    // a slim round tower under a tall blue cone, like the air temples' spires
    const Ht = H + (big ? 4 : 3)
    P.stone.add(tint(put(cyl(r + 0.5, r + 0.9, 1.6, 16), f, 0, 0.8, 0), STONE_LOOK.air.cap))
    P.stone.add(tint(put(cyl(r, r + 0.25, Ht, 16), f, 0, Ht / 2, 0), STONE_LOOK.air.color))
    P.trim.add(tint(put(cyl(r + 0.06, r + 0.06, 0.5, 16), f, 0, Ht - 1.6, 0), pal.trim))
    P.trim.add(tint(put(cyl(r + 0.08, r + 0.08, 0.22, 16), f, 0, Ht - 1.1, 0), pal.trim2))
    P.stone.add(tint(put(cyl(r + 0.6, r + 0.4, 0.45, 16), f, 0, Ht + 0.2, 0), STONE_LOOK.air.cap))
    // round windows with a warm light, and the cone roof with a gold tip
    for (let k = 0; k < 4; k++) {
      const wa = (k / 4) * Math.PI * 2 + Math.PI / 4
      P.glow.add(tint(put(box(0.7, 1.1, 0.1), f, Math.sin(wa) * (r + 0.02), Ht - 3.4, Math.cos(wa) * (r + 0.02), wa), pal.glow))
    }
    const ch = big ? 8 : 6.5
    P.roof.add(tint(put(cone(r + 1.1, ch, 18), f, 0, Ht + 0.4 + ch / 2, 0), pal.roof))
    P.metal.add(tint(put(cone(0.18, 1.6, 6), f, 0, Ht + 0.4 + ch + 0.6, 0), pal.gold))
    return
  }
  // water: round ice towers under ice spires
  const Ht = H + (big ? 3 : 2)
  P.ice.add(tint(put(cyl(r + 0.6, r + 1.0, 1.6, 16), f, 0, 0.8, 0), 0xcfe6f4))
  P.ice.add(tint(put(cyl(r, r + 0.3, Ht, 16), f, 0, Ht / 2, 0), 0xe4f2fb))
  P.trim.add(tint(put(cyl(r + 0.05, r + 0.05, 0.4, 16), f, 0, Ht - 1.9, 0), pal.trim))
  P.ice.add(tint(put(cyl(r + 0.45, r + 0.2, 0.6, 16), f, 0, Ht + 0.3, 0), 0xcfe6f4))
  for (let k = 0; k < 8; k++) {
    const sa = (k / 8) * Math.PI * 2
    P.ice.add(tint(put(cone(0.3, 1.5, 5), f, Math.sin(sa) * (r + 0.25), Ht + 1.3, Math.cos(sa) * (r + 0.25)), 0xf3fbff))
  }
  const sh = big ? 13 : 10
  P.ice.add(tint(put(cone(r * 0.62, sh, 12), f, 0, Ht + 0.6 + sh / 2, 0), 0xf6fcff))
  P.glow.add(tint(put(box(0.6, 1.2, 0.1), f, 0, Ht - 3.2, -r - 0.02), pal.glow))
}

// ---------- the gate ----------

/** Gatehouse towers and the span over the gate opening (the door itself is `createGate`). */
function drawGatehouse(id: ElementId, yaw: number, P: CityParts): void {
  const H = CITY.wallH[id]
  const T = CITY.wallThick
  const look = STONE_LOOK[id]
  const pal = PALETTE[id]
  for (const h of gateHouses(yaw)) drawTower(id, { x: h.x, z: h.z, a: h.a }, CITY.gateHouse, T + 2.6, true, P)
  const f = frameAt(yaw, CITY.wallR)
  const W = CITY.gateHalf * 2 + 1.2
  const open = 8
  const topY = H + 2.6
  const body = id === 'water' ? P.ice : P.stone
  const bodyCol = id === 'water' ? 0xe4f2fb : look.color
  body.add(tint(put(box(W, topY - open, T + 1.2), f, 0, open + (topY - open) / 2, 0), bodyCol))
  // the door frame: jambs and a heavy lintel beam
  const jamb = id === 'water' ? P.ice : P.trim
  for (const s of [-1, 1]) jamb.add(tint(put(box(0.7, open, T + 1.4), f, s * (CITY.gateHalf + 0.25), open / 2, 0), id === 'water' ? 0xcfe6f4 : pal.pillar))
  jamb.add(tint(put(box(W + 0.6, 0.8, T + 1.5), f, 0, open + 0.2, 0), id === 'water' ? 0xcfe6f4 : pal.pillar))
  // the nation's emblem over the gate, on the outer face
  const emblem = cyl(2.1, 2.1, 0.35, 28)
  emblem.rotateX(Math.PI / 2)
  P.metal.add(tint(put(emblem, f, 0, open + (topY - open) / 2 + 0.2, T / 2 + 0.75), pal.gold))
  const inner = cyl(1.5, 1.5, 0.4, 28)
  inner.rotateX(Math.PI / 2)
  P.trim.add(tint(put(inner, f, 0, open + (topY - open) / 2 + 0.2, T / 2 + 0.8), id === 'air' ? pal.trim2 : pal.trim))
  if (id === 'earth' || id === 'fire') {
    // a pavilion over the gate with a great double roof
    const pw = W + CITY.gateHouse * 2 - 2.5
    const y0 = topY
    P.stone.add(tint(put(box(W + 1, 0.5, T + 1.6), f, 0, y0 + 0.25, 0), look.cap))
    P.plaster.add(tint(put(box(pw * 0.62, 3.0, T), f, 0, y0 + 0.5 + 1.5, 0), pal.plaster))
    for (let k = 0; k < 6; k++) {
      const lx = -pw * 0.31 + (k / 5) * pw * 0.62
      P.trim.add(tint(put(box(0.36, 3.0, 0.36), f, lx, y0 + 2.0, -T / 2 - 0.1), pal.pillar))
      P.trim.add(tint(put(box(0.36, 3.0, 0.36), f, lx, y0 + 2.0, T / 2 + 0.1), pal.pillar))
    }
    const lip = id === 'fire' ? 0.65 : 0.4
    P.roof.add(tint(put(roofWD(pw * 0.62 + 3.2, T + 3.4, 2.6, lip), f, 0, y0 + 3.5, 0), pal.roof))
    P.plaster.add(tint(put(box(pw * 0.34, 1.6, T * 0.6), f, 0, y0 + 5.2, 0), pal.plaster2))
    P.roof.add(tint(put(roofWD(pw * 0.34 + 2.4, T * 0.6 + 2.2, 2.1, lip), f, 0, y0 + 6.0, 0), pal.roof2))
    P.metal.add(tint(put(cyl(0.06, 0.2, 1.8, 6), f, 0, y0 + 8.6, 0), pal.gold))
  } else if (id === 'air') {
    // an arch rib inside the opening and a small cone-roofed bell turret on top
    const arch = new THREE.TorusGeometry(CITY.gateHalf - 0.1, 0.45, 8, 20, Math.PI)
    P.stone.add(tint(put(arch, f, 0, open - CITY.gateHalf + 0.6, T / 2 + 0.3), STONE_LOOK.air.cap))
    P.stone.add(tint(put(cyl(1.3, 1.5, 2.2, 12), f, 0, topY + 1.1, 0), STONE_LOOK.air.color))
    P.roof.add(tint(put(cone(2.1, 3.6, 14), f, 0, topY + 2.2 + 1.8, 0), pal.roof))
    P.metal.add(tint(put(cone(0.14, 1.2, 6), f, 0, topY + 2.2 + 3.6 + 0.5, 0), pal.gold))
  } else {
    // an ice arch and a crown of spikes
    const arch = new THREE.TorusGeometry(CITY.gateHalf - 0.1, 0.5, 8, 20, Math.PI)
    P.ice.add(tint(put(arch, f, 0, open - CITY.gateHalf + 0.6, T / 2 + 0.3), 0xcfe6f4))
    for (let k = 0; k < 5; k++) {
      const lx = -4 + k * 2
      const tall = 2.4 + (2 - Math.abs(k - 2)) * 1.2
      P.ice.add(tint(put(cone(0.5, tall, 6), f, lx, topY + tall / 2, 0), 0xf6fcff))
    }
  }
}

const GATE_LOOK: Record<ElementId, { color: number; metal: number; rough: number; band: number; emblem: number }> = {
  // Step 71.2: Earth's door is heavy dark oak with iron bands (was grey stone-coloured)
  earth: { color: 0x5d4a35, metal: 0, rough: 0.85, band: 0x34352f, emblem: 0xc9a24a },
  fire: { color: 0x2c2626, metal: 0.65, rough: 0.45, band: 0x8b1a12, emblem: 0xd8a43a },
  air: { color: 0x8a5a34, metal: 0, rough: 0.7, band: 0xe8902e, emblem: 0xf0c23a },
  water: { color: 0xbfe0f2, metal: 0.05, rough: 0.12, band: 0x2a5f9e, emblem: 0xe8f6ff },
}

/**
 * The city's door: two leaves hinged at the sides of the opening. The group's local +x runs along the
 * wall and +z points out of the city (set `rotation.y` to the layout yaw). Each leaf hangs from a pivot
 * named `leafL` / `leafR`; turn `rotation.y` by +/- the open angle to swing them inward.
 */
export function createGate(faction: ElementId): THREE.Group {
  const look = GATE_LOOK[faction]
  const group = new THREE.Group()
  const plain = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: look.rough, metalness: look.metal })
  // Step 71.2: timber doors show their grain
  const mat = faction === 'earth' || faction === 'air' ? woodLook(plain) : plain
  const W = CITY.gateHalf
  const Hd = 7.6
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group()
    pivot.name = side < 0 ? 'leafL' : 'leafR'
    pivot.position.set(side * W, 0, 0)
    const parts = new Parts()
    const cx = -side * (W / 2)
    parts.add(tint(box(W - 0.06, Hd, 0.55).translate(cx, Hd / 2, 0), look.color))
    // iron / lacquer bands and rows of studs on the outer face
    for (const y of [1.1, Hd / 2, Hd - 1.1]) parts.add(tint(box(W - 0.1, 0.32, 0.66).translate(cx, y, 0), look.band))
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 3; c++) {
        const sx = cx + (c - 1) * (W / 3.2)
        const sy = 1.9 + r * 1.35
        parts.add(tint(new THREE.SphereGeometry(0.12, 6, 4).translate(sx, sy, 0.33), look.emblem))
      }
    }
    // half of the emblem on each leaf, meeting in the middle
    // (theta 0..PI is the +x half; the left leaf carries the -x half)
    const half = new THREE.CylinderGeometry(1.25, 1.25, 0.2, 20, 1, false, side < 0 ? Math.PI : 0, Math.PI)
    half.rotateX(Math.PI / 2)
    parts.add(tint(half.translate(-side * W, Hd * 0.6, 0.36), look.emblem))
    const m = parts.mesh(mat)
    if (m) pivot.add(m)
    group.add(pivot)
  }
  return group
}

// ---------- houses ----------

function lotFrame(l: Lot): Frame {
  return { x: l.x, z: l.z, a: l.a }
}

function drawHouse(id: ElementId, l: Lot, P: CityParts): void {
  const f = lotFrame(l)
  const pal = PALETTE[id]
  const look = STONE_LOOK[id]
  const { w, d, seed } = l
  const two = seed > 0.55
  const body = seed > 0.78 ? pal.plaster2 : pal.plaster
  if (id === 'earth' || id === 'fire') {
    const h1 = 3.1 + seed * 1.1
    P.stone.add(tint(put(box(w + 0.5, 0.7, d + 0.5), f, 0, 0.35, 0), look.cap))
    P.plaster.add(tint(put(box(w, h1, d), f, 0, 0.7 + h1 / 2, 0), body))
    // corner posts, a door facing the street (toward the core) and windows
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) P.trim.add(tint(put(box(0.3, h1, 0.3), f, (sx * w) / 2, 0.7 + h1 / 2, (sz * d) / 2), pal.pillar))
    P.trim.add(tint(put(box(1.3, 2.2, 0.12), f, 0, 0.7 + 1.1, -d / 2 - 0.05), pal.pillar))
    for (const sx of [-1, 1]) P.glow.add(tint(put(box(0.9, 0.8, 0.08), f, sx * w * 0.3, 0.7 + h1 * 0.62, -d / 2 - 0.04), pal.glow))
    const lip = id === 'fire' ? 0.5 : 0.28
    P.roof.add(tint(put(roofWD(w + 1.6, d + 1.6, 1.6 + w * 0.08, lip), f, 0, 0.7 + h1, 0), seed > 0.4 ? pal.roof : pal.roof2))
    if (id === 'fire') P.metal.add(tint(put(box(w + 0.4, 0.1, d + 0.4), f, 0, 0.7 + h1 - 0.15, 0), pal.gold))
    if (two) {
      const y = 0.7 + h1 + 1.0
      const h2 = 2.3
      P.plaster.add(tint(put(box(w * 0.66, h2, d * 0.66), f, 0, y + h2 / 2, 0), body))
      for (const sx of [-1, 1]) P.glow.add(tint(put(box(0.7, 0.7, 0.08), f, sx * w * 0.18, y + h2 * 0.55, -d * 0.33 - 0.04), pal.glow))
      P.roof.add(tint(put(roofWD(w * 0.66 + 1.4, d * 0.66 + 1.4, 1.4, lip), f, 0, y + h2, 0), pal.roof))
      P.metal.add(tint(put(cyl(0.04, 0.1, 0.8, 5), f, 0, y + h2 + 1.6, 0), pal.gold))
    }
    return
  }
  if (id === 'air') {
    if (seed < 0.62) {
      // a white round house under a blue cone, some tall as towers
      const r = Math.min(w, d) / 2 * 0.82
      const h = 4.5 + seed * 9
      P.stone.add(tint(put(cyl(r + 0.4, r + 0.6, 0.6, 14), f, 0, 0.3, 0), look.cap))
      P.plaster.add(tint(put(cyl(r, r + 0.15, h, 14), f, 0, 0.6 + h / 2, 0), body))
      P.trim.add(tint(put(cyl(r + 0.05, r + 0.05, 0.35, 14), f, 0, 0.6 + h - 0.6, 0), pal.trim2))
      P.trim.add(tint(put(box(1.1, 2.1, 0.2), f, 0, 0.6 + 1.05, -r - 0.02), pal.pillar))
      P.glow.add(tint(put(box(0.6, 0.9, 0.1), f, 0, 0.6 + h - 1.8, -r - 0.03), pal.glow))
      const ch = 2.6 + r * 0.9
      P.roof.add(tint(put(cone(r + 0.8, ch, 16), f, 0, 0.6 + h + ch / 2, 0), seed > 0.3 ? pal.roof : pal.roof2))
      P.metal.add(tint(put(cone(0.1, 0.8, 5), f, 0, 0.6 + h + ch + 0.3, 0), pal.gold))
    } else {
      const h1 = 3.4
      P.stone.add(tint(put(box(w + 0.4, 0.6, d + 0.4), f, 0, 0.3, 0), look.cap))
      P.plaster.add(tint(put(box(w, h1, d), f, 0, 0.6 + h1 / 2, 0), body))
      P.trim.add(tint(put(box(w + 0.05, 0.3, d + 0.05), f, 0, 0.6 + h1 - 0.35, 0), pal.trim2))
      P.trim.add(tint(put(box(1.2, 2.2, 0.12), f, 0, 0.6 + 1.1, -d / 2 - 0.05), pal.pillar))
      P.roof.add(tint(put(roofWD(w + 1.3, d + 1.3, 2.2, 0.2), f, 0, 0.6 + h1, 0), pal.roof))
    }
    return
  }
  // water
  if (seed < 0.5) {
    // a snow dome with an entrance tunnel facing the street
    const r = (Math.min(w, d) / 2) * 0.92
    P.plaster.add(tint(put(dome(r, 16), f, 0, 0, 0), body))
    P.plaster.add(tint(put(dome(1.25, 10).scale(1, 1.25, 1.4), f, 0, 0, -r + 0.2), pal.plaster2))
    P.trim.add(tint(put(box(0.95, 1.35, 0.1), f, 0, 0.68, -r - 1.55), 0x1a2c3c))
    P.glow.add(tint(put(box(0.5, 0.5, 0.06), f, r * 0.55, r * 0.55, -r * 0.62), pal.glow))
  } else {
    // a house of ice blocks under a blue roof, a glow in its windows
    const h1 = 3.2 + seed * 1.3
    P.ice.add(tint(put(box(w + 0.4, 0.6, d + 0.4), f, 0, 0.3, 0), 0xcfe6f4))
    P.ice.add(tint(put(box(w, h1, d), f, 0, 0.6 + h1 / 2, 0), 0xe6f3fb))
    P.trim.add(tint(put(box(w + 0.06, 0.3, d + 0.06), f, 0, 0.6 + h1 - 0.3, 0), pal.trim))
    P.trim.add(tint(put(box(1.2, 2.2, 0.12), f, 0, 0.6 + 1.1, -d / 2 - 0.05), 0x1a2c3c))
    for (const sx of [-1, 1]) P.glow.add(tint(put(box(0.8, 0.8, 0.08), f, sx * w * 0.28, 0.6 + h1 * 0.6, -d / 2 - 0.04), pal.glow))
    if (two) {
      P.roof.add(tint(put(dome(Math.min(w, d) * 0.55, 14).scale(w / Math.min(w, d), 0.7, d / Math.min(w, d)), f, 0, 0.6 + h1, 0), pal.roof))
      P.ice.add(tint(put(cone(0.35, 3.2, 6), f, 0, 0.6 + h1 + Math.min(w, d) * 0.38 + 1.4, 0), 0xf6fcff))
    } else {
      P.roof.add(tint(put(roofWD(w + 1.2, d + 1.2, 1.7, 0.15), f, 0, 0.6 + h1, 0), pal.roof))
    }
  }
}

// ---------- the palace ----------

function drawPalace(id: ElementId, yaw: number, P: CityParts, X: CityExtras): void {
  const ps = palaceSpot(yaw)
  const f: Frame = { x: ps.x, z: ps.z, a: ps.a }
  const pal = PALETTE[id]
  const look = STONE_LOOK[id]
  const W = CITY.palace.w
  const D = CITY.palace.d
  if (id === 'earth' || id === 'fire') {
    // a stepped stone podium with stairs toward the core
    let y = 0
    for (let k = 0; k < 3; k++) {
      const s = 1 - k * 0.08
      P.stone.add(tint(put(box(W * s + 2, 1.0, D * s + 2), f, 0, y + 0.5, 0), k === 2 ? look.cap : look.color))
      y += 1.0
    }
    for (let k = 0; k < 3; k++) P.stone.add(tint(put(box(4.2, 1.0 * (k + 1), 1.2), f, 0, (k + 1) * 0.5, -D / 2 - 2.6 + k * 1.2), look.cap))
    const hw = W - 3
    const hd = D - 3
    const hh = 5
    P.plaster.add(tint(put(box(hw, hh, hd), f, 0, y + hh / 2, 0), pal.plaster))
    // a colonnade along the front and the back
    for (let k = 0; k < 8; k++) {
      const lx = -hw / 2 + 0.4 + (k / 7) * (hw - 0.8)
      for (const sz of [-1, 1]) P.trim.add(tint(put(cyl(0.3, 0.34, hh, 8), f, lx, y + hh / 2, sz * (hd / 2 + 0.6)), pal.pillar))
    }
    P.trim.add(tint(put(box(2.4, 3.4, 0.15), f, 0, y + 1.7, -hd / 2 - 0.06), id === 'fire' ? pal.trim2 : pal.pillar))
    for (const sx of [-1, 1]) for (const k of [0.22, 0.38]) P.glow.add(tint(put(box(1.2, 1.4, 0.08), f, sx * hw * k, y + hh * 0.6, -hd / 2 - 0.05), pal.glow))
    const lip = id === 'fire' ? 0.75 : 0.45
    P.roof.add(tint(put(roofWD(W + 1.5, D + 1.5, 3.2, lip), f, 0, y + hh, 0), pal.roof))
    if (id === 'fire') P.metal.add(tint(put(box(hw + 1.6, 0.16, hd + 1.6), f, 0, y + hh - 0.2, 0), pal.gold))
    let y2 = y + hh + 1.8
    const h2 = 3.2
    P.plaster.add(tint(put(box(hw * 0.62, h2, hd * 0.62), f, 0, y2 + h2 / 2, 0), pal.plaster2))
    for (const sx of [-1, 1]) P.glow.add(tint(put(box(1.0, 1.1, 0.08), f, sx * hw * 0.16, y2 + h2 * 0.55, -hd * 0.31 - 0.05), pal.glow))
    P.roof.add(tint(put(roofWD(hw * 0.62 + 3, hd * 0.62 + 3, 2.6, lip), f, 0, y2 + h2, 0), pal.roof2))
    y2 += h2 + 1.6
    const h3 = 2.2
    P.plaster.add(tint(put(box(hw * 0.32, h3, hd * 0.32), f, 0, y2 + h3 / 2, 0), pal.plaster))
    P.roof.add(tint(put(roofWD(hw * 0.32 + 2.4, hd * 0.32 + 2.4, 2.2, lip), f, 0, y2 + h3, 0), pal.roof))
    const top = y2 + h3 + 2.2
    P.metal.add(tint(put(cyl(0.08, 0.26, 2.4, 6), f, 0, top + 0.6, 0), pal.gold))
    P.metal.add(tint(put(new THREE.SphereGeometry(0.4, 10, 8), f, 0, top + 2.0, 0), pal.gold))
    // ridge ornaments at the corners of the great roof
    for (const sx of [-1, 1]) {
      const o = cone(0.18, 1.4, 5)
      P.metal.add(tint(put(o, f, sx * (W / 2 + 0.2), y + hh + 1.0, 0), pal.gold))
    }
    if (id === 'fire') {
      // great braziers either side of the stairs
      for (const sx of [-1, 1]) {
        const p = { lx: sx * 4.2, lz: -D / 2 - 2.8 }
        P.stone.add(tint(put(cyl(0.45, 0.6, 2.2, 8), f, p.lx, 1.1, p.lz), look.cap))
        P.metal.add(tint(put(cyl(1.0, 0.5, 0.6, 12), f, p.lx, 2.4, p.lz), 0x3a2a22))
        const w = new THREE.Vector3(p.lx, 0, p.lz).applyAxisAngle(new THREE.Vector3(0, 1, 0), f.a)
        X.flames.push({ x: f.x + w.x, y: 2.65, z: f.z + w.z, s: 1.8 })
      }
    } else {
      // green banners of the Earth Kingdom hang down the podium
      for (const sx of [-1, 1]) P.cloth.add(put(bannerPlane(1.6, 4.2), f, sx * (hw * 0.42), y + 2.6, -hd / 2 - 0.9))
    }
    return
  }
  if (id === 'air') {
    // the great temple: a round podium, three white octagonal tiers under blue skirts, a tall spire
    P.stone.add(tint(put(cyl(W / 2 + 0.5, W / 2 + 1.0, 1.2, 24), f, 0, 0.6, 0), look.cap))
    P.stone.add(tint(put(cyl(W / 2 - 0.6, W / 2, 1.0, 24), f, 0, 1.7, 0), look.color))
    let y = 2.2
    const tiers = [
      { r: 6.8, h: 5.5 },
      { r: 5.0, h: 4.6 },
      { r: 3.3, h: 4.2 },
    ]
    tiers.forEach((t, k) => {
      P.plaster.add(tint(put(cyl(t.r, t.r + 0.2, t.h, 8), f, 0, y + t.h / 2, 0), pal.plaster))
      P.trim.add(tint(put(cyl(t.r + 0.06, t.r + 0.06, 0.4, 8), f, 0, y + t.h - 0.8, 0), pal.trim2))
      for (let w = 0; w < 8; w++) {
        const wa = (w / 8) * Math.PI * 2 + Math.PI / 8
        P.glow.add(tint(put(box(0.8, 1.5, 0.1), f, Math.sin(wa) * (t.r * 0.93), y + t.h * 0.45, Math.cos(wa) * (t.r * 0.93), wa), pal.glow))
      }
      const skirt = cyl(t.r * 0.55, t.r + 1.6, 1.8, 8)
      P.roof.add(tint(put(skirt, f, 0, y + t.h + 0.9, 0), k % 2 ? pal.roof2 : pal.roof))
      y += t.h + 1.8
    })
    P.roof.add(tint(put(cone(2.4, 9, 12), f, 0, y + 4.5, 0), pal.roof))
    P.metal.add(tint(put(cone(0.22, 2.2, 6), f, 0, y + 9.8, 0), pal.gold))
    // orange banners of the air nomads at the doors
    P.trim.add(tint(put(box(2.2, 3.2, 0.2), f, 0, 2.2 + 1.6, -6.8 - 0.05), pal.pillar))
    for (const sx of [-1, 1]) P.cloth.add(put(bannerPlane(1.4, 3.8), f, sx * 3.4, 2.2 + 3.6, -6.9))
    return
  }
  // water: the ice palace, a great dome on a drum, a central spire and four lesser ones
  P.ice.add(tint(put(box(W + 2, 1.2, D + 2), f, 0, 0.6, 0), 0xcfe6f4))
  P.ice.add(tint(put(box(W, 1.0, D), f, 0, 1.7, 0), 0xdcedf8))
  P.ice.add(tint(put(cyl(6.2, 6.4, 4.2, 24), f, 0, 2.2 + 2.1, 0), 0xe6f3fb))
  P.trim.add(tint(put(cyl(6.3, 6.3, 0.45, 24), f, 0, 2.2 + 3.6, 0), pal.trim))
  P.roof.add(tint(put(dome(6.4, 24), f, 0, 2.2 + 4.2, 0), pal.roof))
  P.ice.add(tint(put(cone(1.6, 14, 12), f, 0, 2.2 + 4.2 + 6.0 + 6.5, 0), 0xf6fcff))
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const lx = sx * (W / 2 - 1.4)
      const lz = sz * (D / 2 - 1.4)
      P.ice.add(tint(put(cyl(1.1, 1.3, 6, 12), f, lx, 2.2 + 3, lz), 0xe6f3fb))
      P.ice.add(tint(put(cone(1.2, 7, 10), f, lx, 2.2 + 6 + 3.5, lz), 0xf6fcff))
      P.glow.add(tint(put(box(0.5, 1.1, 0.08), f, lx, 2.2 + 3.6, lz - sz * 0 - 1.15), pal.glow))
    }
  }
  for (let w = 0; w < 6; w++) {
    const wa = Math.PI + (w - 2.5) * 0.32
    P.glow.add(tint(put(box(0.9, 1.6, 0.1), f, Math.sin(wa) * 6.25, 2.2 + 2.2, Math.cos(wa) * 6.25, wa), pal.glow))
  }
  for (const sx of [-1, 1]) P.cloth.add(put(bannerPlane(1.4, 3.6), f, sx * 3.2, 2.2 + 2.4, -D / 2 - 0.1))
}

// ---------- the avenue, gutters, canals ----------

function drawStreets(id: ElementId, yaw: number, P: CityParts, X: CityExtras): void {
  const pal = PALETTE[id]
  const look = STONE_LOOK[id]
  const fx = Math.sin(yaw)
  const fz = Math.cos(yaw)
  const rx = Math.cos(yaw)
  const rz = -Math.sin(yaw)
  const lampLat = CITY.avenueHalf - 0.7
  for (let s = 16; s < CITY.wallR - 8; s += 7.5) {
    for (const side of [-1, 1]) {
      const lx = side * lampLat
      const px = fx * s + rx * lx
      const pz = fz * s + rz * lx
      const f: Frame = { x: px, z: pz, a: yaw }
      if (id === 'earth') {
        // a stone lantern
        P.stone.add(tint(put(box(0.8, 0.25, 0.8), f, 0, 0.12, 0), look.cap))
        P.stone.add(tint(put(cyl(0.18, 0.22, 1.3, 6), f, 0, 0.9, 0), look.color))
        P.stone.add(tint(put(box(0.75, 0.15, 0.75), f, 0, 1.62, 0), look.cap))
        P.glow.add(tint(put(box(0.45, 0.45, 0.45), f, 0, 1.92, 0), pal.glow))
        P.stone.add(tint(put(roof(0.78, 0.4, 0.06), f, 0, 2.15, 0), look.cap))
      } else if (id === 'fire') {
        // a brazier on a basalt column
        P.stone.add(tint(put(cyl(0.24, 0.32, 1.1, 8), f, 0, 0.55, 0), look.cap))
        P.metal.add(tint(put(cyl(0.55, 0.3, 0.36, 10), f, 0, 1.25, 0), 0x3a2a22))
        X.flames.push({ x: px, y: 1.4, z: pz, s: 1 })
      } else if (id === 'air') {
        // a pole with an orange banner
        P.trim.add(tint(put(cyl(0.06, 0.08, 4.2, 6), f, 0, 2.1, 0), 0x6a4a2a))
        P.trim.add(tint(put(box(0.06, 0.06, 1.2), f, 0, 4.05, -side * 0.0), 0x6a4a2a))
        P.cloth.add(put(bannerPlane(0.9, 2.2).rotateY(Math.PI / 2), f, 0, 2.85, 0))
      } else {
        // an ice lantern with a cold blue light
        P.ice.add(tint(put(cyl(0.22, 0.3, 1.5, 6), f, 0, 0.75, 0), 0xdcedf8))
        P.glow.add(tint(put(new THREE.OctahedronGeometry(0.34, 0), f, 0, 1.85, 0), pal.glow))
        P.ice.add(tint(put(cone(0.18, 0.7, 5), f, 0, 2.45, 0), 0xf6fcff))
      }
    }
  }
  if (id === 'fire') {
    // lava gutters either side of the avenue
    for (const side of [-1, 1]) {
      const lx = side * (CITY.avenueHalf - 1.7)
      const len = CITY.wallR - 8 - 14
      const mid = 14 + len / 2
      const f: Frame = { x: fx * mid + rx * lx, z: fz * mid + rz * lx, a: yaw }
      P.lava.add(tint(put(box(0.5, 0.05, len, 1), f, 0, 0.07, 0), 0xffffff))
      for (const e of [-1, 1]) P.stone.add(tint(put(box(0.2, 0.16, len + 0.2), f, e * 0.36, 0.08, 0), 0x231c1b))
    }
  }
  if (id === 'water') {
    // canals down the cross street, with ice kerbs
    for (const side of [-1, 1]) {
      const r0 = CITY.plazaR + 1
      const r1 = CITY.wallR - 4.5
      const len = r1 - r0
      const mid = (r0 + r1) / 2
      const f: Frame = { x: rx * side * mid, z: rz * side * mid, a: yaw }
      P.water.add(tint(put(box(len, 0.04, 2.4, 1), f, side * 0, 0.05, 0), 0xffffff))
      for (const e of [-1, 1]) P.ice.add(tint(put(box(len, 0.28, 0.32), f, 0, 0.14, e * 1.36), 0xcfe6f4))
    }
  }
}

// ---------- banner cloth ----------

/** A hanging banner: enough rows and columns for the wind to ripple it (bases.ts `BANNER_WAVE`; uv.y 1 is the top). */
export function bannerPlane(w: number, h: number): THREE.PlaneGeometry {
  return new THREE.PlaneGeometry(w, h, 3, Math.max(4, Math.round(h * 1.6)))
}

/** A banner texture: the nation's colour and a simple emblem in gold. */
export function bannerCloth(id: ElementId): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 64
  c.height = 160
  const g = c.getContext('2d') as CanvasRenderingContext2D
  const bg: Record<ElementId, string> = { earth: '#2f6b2c', fire: '#8f1a12', air: '#e08a2c', water: '#24548f' }
  const fg: Record<ElementId, string> = { earth: '#d9b24a', fire: '#e8b040', air: '#f6d35a', water: '#e8f4ff' }
  g.fillStyle = bg[id]
  g.fillRect(0, 0, 64, 160)
  g.fillStyle = fg[id]
  g.fillRect(0, 0, 64, 6)
  g.fillRect(0, 150, 64, 10)
  g.strokeStyle = fg[id]
  g.lineWidth = 4
  const cx = 32
  const cy = 62
  if (id === 'fire') {
    g.beginPath()
    g.moveTo(cx, cy - 24)
    g.quadraticCurveTo(cx + 18, cy - 2, cx + 8, cy + 20)
    g.quadraticCurveTo(cx + 4, cy + 6, cx, cy + 22)
    g.quadraticCurveTo(cx - 4, cy + 6, cx - 8, cy + 20)
    g.quadraticCurveTo(cx - 18, cy - 2, cx, cy - 24)
    g.fill()
  } else if (id === 'earth') {
    g.beginPath()
    g.arc(cx, cy, 20, 0, Math.PI * 2)
    g.stroke()
    g.strokeRect(cx - 10, cy - 10, 20, 20)
  } else if (id === 'air') {
    for (let k = 0; k < 3; k++) {
      g.beginPath()
      const a0 = (k / 3) * Math.PI * 2
      for (let t = 0; t <= 1.001; t += 0.05) {
        const a = a0 + t * 3.2
        const r = 4 + t * 16
        const x = cx + Math.cos(a) * r
        const y = cy + Math.sin(a) * r
        if (t === 0) g.moveTo(x, y)
        else g.lineTo(x, y)
      }
      g.stroke()
    }
  } else {
    g.beginPath()
    g.arc(cx, cy - 6, 15, 0.3, Math.PI - 0.3, true)
    g.arc(cx, cy - 14, 15, Math.PI - 0.55, 0.55, false)
    g.fill()
    g.beginPath()
    for (let x = 6; x <= 58; x += 2) g.lineTo(x, cy + 20 + Math.sin(x * 0.3) * 4)
    g.stroke()
  }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

/** Long banners hanging from the gatehouses' outer faces. */
function drawBanners(id: ElementId, yaw: number, P: CityParts): void {
  const H = CITY.wallH[id]
  for (const h of gateHouses(yaw)) {
    const f: Frame = { x: h.x, z: h.z, a: h.a }
    const out = (CITY.wallThick + 2.6) / 2 + 0.12
    P.cloth.add(put(bannerPlane(2.4, H * 0.62), f, 0, H * 0.55, out))
  }
  // more down the outer wall either side of the gate
  for (const s of [-1, 1]) {
    const a = yaw + s * ((CITY.gateHalf + CITY.gateHouse + 5) / CITY.wallR)
    const f = frameAt(a, CITY.wallR)
    P.cloth.add(put(bannerPlane(2.0, H * 0.5), f, 0, H * 0.6, CITY.wallThick / 2 + 0.1))
  }
}

/** Draw a whole city into the parts. */
export function drawCity(id: ElementId, yaw: number, P: CityParts): CityExtras {
  const X: CityExtras = { flames: [] }
  drawWall(id, yaw, P)
  const T = CITY.wallThick
  for (const a of wallTowerAngles(yaw)) drawTower(id, frameAt(a, CITY.wallR), CITY.towerSize, T + 2.2, false, P)
  drawGatehouse(id, yaw, P)
  drawBanners(id, yaw, P)
  for (const l of cityLots(id, yaw)) drawHouse(id, l, P)
  drawPalace(id, yaw, P, X)
  drawStreets(id, yaw, P, X)
  return X
}
