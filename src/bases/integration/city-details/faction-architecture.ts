// One palette across the masonry kit, modular houses, perimeter and street atlas.
// The underlying presets still supply the texture patterns and building silhouettes.
import type { FactionId } from '../../core/index.ts'
import { createTheme, type ThemeConfig } from '../../city-details/street-props/index.ts'
import { lantern, paint, paints, priceBoard } from '../../city-details/street-props/goods.ts'
import { PropMesh, type Vec } from '../../city-details/street-props/mesh-kit.ts'
import { EMBLEMS } from '../../city-details/walls-gates-towers/themes.ts'
import { gatePlan } from '../../city-details/walls-gates-towers/gate.ts'
import type { PlacedModule } from '../../city-details/walls-gates-towers/index.ts'

const profiles = {
  flame: {
    stone: 0x514948, stoneAlt: 0x312c31, timber: 0x71382a, roof: 0x802421,
    cloth: 0xb31e2e, clothAccent: 0xefad53, trim: 0xbd3225, ornament: 'iron', lift: 0.24, arch: [0.72, 1.08],
  },
  tide: {
    stone: 0xb2cbd8, stoneAlt: 0x718fa6, timber: 0x886b50, roof: 0x305479,
    cloth: 0x087e89, clothAccent: 0xd6ebf2, trim: 0xaccfdc, ornament: 'ice', lift: 0.12, arch: [1.1, 0.78, 0.88, 0.78],
  },
  stone: {
    stone: 0xc99668, stoneAlt: 0x995737, timber: 0x684127, roof: 0x9f5036,
    cloth: 0x61672d, clothAccent: 0xe1ac48, trim: 0xb58044, ornament: 'ivy', lift: 0, arch: [0.65, 0.68],
  },
  gale: {
    stone: 0xe1d7bc, stoneAlt: 0xb4a48e, timber: 0xa7714d, roof: 0x498489,
    cloth: 0xfff1cc, clothAccent: 0xd39a34, trim: 0xe8ae46, ornament: 'chimes', lift: 0.65, arch: [0.72, 0.88, 0.97, 0.88],
  },
} as const satisfies Record<FactionId, object>

export function architectureTheme(faction: FactionId, seed: number) {
  const { stone, stoneAlt, timber, roof, cloth, clothAccent, trim, lift, ornament } = profiles[faction]
  return {
    palette: { stone, stoneAlt, timber, roof, cloth, clothAccent },
    houses: { stone, stoneDark: stoneAlt, timber, roof, cloth, clothAlt: clothAccent, ridge: trim, lift },
    walls: { wall: stone, dressed: stoneAlt, timber, roof, cloth, clothTrim: clothAccent,
      ...(ornament === 'chimes' && { roofShape: 'swept' as const }) },
    props: createTheme(faction, seed, { colors: { stone, stoneDark: stoneAlt, clothA: cloth, clothB: clothAccent, trim } }),
  }
}

const sides = [-1, 1]

/** Small fittings share the prop atlas, depth material and wind clock. Use the compact
 * forms even up close since a whole assembly is submitted as one indexed mesh. */
export class Fittings extends PropMesh {
  readonly theme: ThemeConfig
  readonly p: ReturnType<typeof paints>
  readonly style: typeof profiles[FactionId]

  constructor(theme: ThemeConfig) {
    super(theme.seed, true)
    this.theme = theme
    this.p = paints(theme)
    this.style = profiles[theme.faction]
  }

  /** Face +z. The selvages and field share a continuous folded, pointed hem. */
  banner(w: number, h: number) {
    const p = this.p
    this.box(w + 0.32, 0.09, 0.1, p.trim)
    for (const s of sides) this.at(s * w * 0.44, 0, -0.15, () => this.box(0.08, 0.11, 0.4, p.iron))
    const fold = (u: number, v: number): Vec => [
      (u - 0.5) * w, -(1 - v) * (h - Math.abs(u - 0.5) * w * 0.55),
      0.04 + (1 - v) * (0.08 + 0.055 * Math.sin(16 * u + 2 * v)),
    ]
    // Reuse the gate carvings as embroidery. Each outline traces one edge of
    // a stroke and returns along the other. Bend the paired edges with the fabric.
    this.flutter(0, 0.8, () => {
      this.sheet(1, 4, fold, p.clothB, 0, 0.09)
      this.sheet(8, 4, fold, p.clothA, 0.09, 0.91, w, h)
      this.sheet(1, 4, fold, p.clothB, 0.91, 1)
      for (const stroke of EMBLEMS[this.theme.faction]) {
        const steps = stroke.length / 2 - 1
        this.sheet(steps, 1, (u, v) => {
          const i = Math.min(steps - 1, Math.floor(u * steps))
          const edge = (j: number, k: number) => stroke[j][k] * (1 - v) + stroke[stroke.length - 1 - j][k] * v
          const xy = (k: number) => edge(i, k) + (edge(i + 1, k) - edge(i, k)) * (u * steps - i)
          const [x, y, z] = fold(0.5 + xy(0) * 0.31, 0.59 + xy(1) * 0.18)
          return [x, y, z + 0.025]
        }, p.clothB)
      }
    })
  }

  /** An iron wall bracket with a basket of hot coals, or a suspended dock lamp. */
  sconce() {
    const p = this.p
    this.box(0.2, 0.55, 0.16, p.iron)
    this.beam([0, -0.24, 0], [0, 0, 0.44], 0.07, 0.08, p.iron)
    this.at(0, 0, 0.25, () => this.box(0.11, 0.09, 0.56, p.iron))
    this.at(0, 0, 0.46, () => {
      if (this.style.ornament === 'ice') return lantern(this, this.theme, p, 0.43, 0.18)
      this.lathe([[0, 0], [0.14, 0], [0.27, 0.23], [0.29, 0.29], [0.24, 0.29]], 16, p.iron)
      this.lathe([[0.24, 0.27], [0.16, 0.36], [0, 0.4]], 16, paint('coal', 0xff6b18, 0, 1))
      for (const s of [-1, 0, 1]) this.at(s * 0.12, 0.32, 0, () => {
        this.lathe([[0.08, 0], [0.095, 0.13], [0, s ? 0.34 : 0.56]], 10, paint('glass', 0xffbc43, 0, 1))
      }, 0, 0, -s * 0.32)
    })
  }

  /** End fittings on the same beam socket, hanging down or growing upwards. */
  finial() {
    const p = this.p
    switch (this.style.ornament) {
      case 'chimes':
        this.box(0.5, 0.06, 0.09, p.trim)
        for (const i of [-1, 0, 1]) this.hang(i * 0.16, 0, 0, 1.6 + i * 0.4, () => {
          this.lathe([[0.036, -0.6 + i * 0.09], [0.036, -0.16], [0.009, -0.15], [0.009, 0]], 12, p.trim)
          if (!i) this.at(0, -0.82, 0, () => this.box(0.09, 0.46, 0.012, p.clothA))
        })
        break
      case 'ivy':
        for (const s of sides) {
          this.tube([[0, 0, 0], [s * 0.16, -0.36, 0], [s * 0.13, -0.84, 0]], 0.025, 4, p.dark)
          for (let i = 0; i < 5; i++) this.at(s * (0.12 + i % 2 * 0.08), -0.1 - i * 0.18, 0.025, () => {
            this.board([[0, -0.17], [0.11, 0.03], [0, 0.1], [-0.11, 0.03]], 0, paint('cloth', i % 2 ? 0x52692e : 0x849438), { bulge: 0.05 })
          }, 0, 0, s * (i % 2 ? 0.7 : -0.28))
        }
        break
      case 'ice':
        for (const i of [-1, 0, 1]) this.at(i * 0.09, 0, 0, () => {
          this.lathe([[0.08, 0], [0.12, i ? 0.26 : 0.5], [0, i ? 0.51 : 0.87]], 10, paint('glass', 0x8becff, 0.1, 0.42), { flat: true })
        }, 0, 0, -i * 0.46)
        break
      case 'iron':
        this.lathe([[0.19, 0], [0.13, 0.26], [0.15, 0.35], [0, 0.85]], 12, p.iron, { flat: true })
        this.lathe([[0.17, 0.18], [0.17, 0.29]], 12, p.trim)
    }
  }

  tools() {
    const p = this.p
    this.box(1.72, 0.08, 0.08, p.iron)
    for (let i = -2; i <= 2; i++) this.hang(i * 0.36, 0, 0, 0.3, () => {
      this.tube([[0, 0, -0.05], [0, 0.07, 0], [0, 0, 0.07], [0, -0.14, 0.05]], 0.018, 5, p.trim)
      if (i % 2) {
        this.beam([0, -0.1, 0.05], [0, -0.72, 0.05], 0.055, 0.055, p.wood)
        this.at(0, -0.65, 0.05, () => this.box(0.3, 0.14, 0.13, p.iron))
      } else {
        for (const s of sides) this.tube([[0, -0.1, 0.05], [s * 0.07, -0.18, 0.05], [0, -0.58, 0.05],
          [-s * 0.065, -0.69, 0.05], [-s * 0.02, -0.8, 0.05]], 0.018, 5, p.iron)
        this.at(0, -0.58, 0.05, () => this.box(0.065, 0.065, 0.07, p.trim))
      }
    })
  }

  shadeCanopy() {
    const p = this.p
    this.box(6.4, 0.18, 0.19, p.dark)
    for (const s of sides) {
      this.at(s * 2.7, 0, 0, () => {
        this.beam([0, -0.72, 0], [0, -0.32, 1.25], 0.1, 0.1, p.wood)
        this.beam([0, 0, 0], [0, -0.4, 1.65], 0.12, 0.1, p.dark)
      })
      this.at(s * 3.1, 0, 0, () => this.finial())
    }
    for (let i = 0; i < 9; i++) {
      const dye = i % 2 ? p.clothB : p.clothA
      const x = (i - 4) * 0.7
      this.sheet(2, 6, (u, v) => [x + (u - 0.5) * 0.7, 0.1 - Math.abs(v - 0.72) * 0.66
        - 0.08 * Math.sin(Math.PI * u) * Math.sin(Math.PI * v), 1.68 - 2.33 * v], dye)
      this.at(x, -0.37, 1.68, () => this.flutter(0, 1.3, () => {
        this.board([[-0.35, -0.13], [0, -0.32], [0.35, -0.13], [0.35, 0], [-0.35, 0]], 0, dye)
      }))
    }
  }

  stall(scale: number, variant: number) {
    const p = this.p
    // Tide counters rest on short dock planks between the existing post feet.
    if (this.style.ornament === 'ice') {
      for (let i = -4; i <= 4; i++) this.at(i * 0.25 * scale, 0.055, 0.44 * scale, () => {
        this.box(0.24 * scale, 0.11, 0.92 * scale, p.wood)
      })
    }
    this.at(-1.16 * scale, 1.92 * scale, 0.82 * scale, () => {
      this.at(0, 0, 0.24, () => this.box(0.08, 0.1, 0.56, p.wood))
      this.at(0, 0, 0.49, () => lantern(this, this.theme, p, 0.36 * scale, 0.14))
    })
    // The sign rises from the stall's own rear uprights, clear of the merchant.
    const y = 3.5 * scale
    for (const s of sides) this.at(s * 1.16 * scale, y - scale, -0.72 * scale, () => this.box(0.1, 2 * scale, 0.1, p.dark))
    this.at(0, y, -0.72 * scale, () => {
      this.box(2.65 * scale, 0.13, 0.16, p.wood)
      priceBoard(this, p, 0.13, 1.5 * scale, 0.51 * scale, variant % 2 ? 'mark1' : 'mark2')
      for (const s of sides) this.at(s * 1.15 * scale, 0, 0.1, () => this.finial())
    })
  }

  barracks() {
    const p = this.p
    // The lodge's first-floor balcony projects to z=5.2. Hang the colours outside its rail.
    this.at(0, 4.15, 5.2, () => this.box(14.4, 0.14, 0.2, p.trim))
    for (const s of sides) {
      this.at(s * 5.6, 4.25, 5.38, () => this.banner(1.42, 2.35))
      this.at(s * 3.35, 2.94, 3.99, () => this.sconce())
      this.at(s * 7, 4.21, 5.32, () => this.finial())
    }
  }

  perimeter(modules: readonly PlacedModule[], height: number, opening: number, thickness: number) {
    const gate = gatePlan({ height, opening, thickness })
    for (const m of modules) {
      if (m.kind === 'watchtower') {
        this.at(m.x, height + 4.5, m.z, () => {
          this.at(0, 0, m.length / 2 - 0.06, () => this.banner(1.56, 3.3))
          this.at(0, -5.6, m.length / 2 - 0.29, () => this.sconce())
        }, m.yaw + Math.PI)
      }
      if (m.kind !== 'gate') continue
      // Follow the stone arch on the road side, clear of the keystone and moving doors.
      const a = opening / 2, b = gate.crown - gate.spring
      this.at(m.x, gate.spring, m.z + gate.front + 0.34, () => {
        const point = (t: number, d: number) => [Math.cos(t) * (a + d), Math.sin(t) * (b + d)] as const
        const tips = this.style.arch
        for (let i = 0; i < 21; i++) {
          if (Math.abs(i - 10) <= 1) continue
          const t = i * Math.PI / 21, end = t + Math.PI / 21 - 0.006
          const tip = tips[Math.abs(i - 10) % tips.length]
          this.board([point(t, 0.38), point(t, 0.63), point((t + end) / 2, tip), point(end, 0.63), point(end, 0.38)], 0.34,
            i % 2 ? this.p.trim : this.p.stoneDark, { mid: point((t + end) / 2, 0.52), bulge: 0.09 })
        }
      })
      this.at(m.x, gate.deck + 1.05, m.z + gate.back - 0.52, () => {
        for (const s of sides) {
          this.at(s * a * 0.76, 0, 0, () => this.banner(1.5, 1.92))
          this.at(s * a * 0.56, 0.09, -0.15, () => this.finial())
          this.at(s * (a + gate.towerRadius), gate.towers - gate.deck - 2.5, 0, () => this.banner(1.75, 3.6))
          this.at(s * a * 0.48, -1.34, -0.14, () => this.sconce())
        }
      }, Math.PI)
    }
  }
}
