// The handcart and what lies ready to be loaded, built with the street props' own kit and drawn with their one material:
// no texture and no shader more.
import type * as THREE from 'three'
import { amphora, clothStack, crate, lashing, paint, paints, sack, spiceBasket } from '../../bases/city-details/street-props/goods.ts'
import { PropMesh } from '../../bases/city-details/street-props/mesh-kit.ts'
import type { ThemeConfig } from '../../bases/city-details/street-props/index.ts'
import type { Plan, Spot } from './rules.ts'

/** Metres; the axle is the cart's own middle, the puller stands at `shaft` before it with a hand at `grip` on each side. */
export const CART = { wheel: 0.43, track: 0.47, shaft: 1.62, grip: [0.3, 0.87] as const, bed: 0.6, half: 0.62, width: 0.72 } as const

/** Everything but the wheels. Forward is +z. */
export function cartGeometry(t: ThemeConfig): THREE.BufferGeometry {
  const g = new PropMesh(t.seed * 977 + 31)
  const p = paints(t)
  const { bed, half, width, wheel, track, shaft, grip } = CART
  g.beam([-track - 0.05, wheel, 0], [track + 0.05, wheel, 0], 0.055, 0.055, p.iron)
  g.at(0, bed - 0.045, 0, () => g.block(width, 0.045, half * 2, p.planks))
  for (const s of [-1, 1]) {
    // the bearers go on as the shafts, up to the hands
    g.beam([s * 0.29, bed - 0.09, -half + 0.02], [s * 0.29, bed - 0.09, half], 0.06, 0.08, p.dark)
    g.beam([s * 0.29, bed - 0.09, half - 0.03], [s * grip[0], grip[1], shaft - 0.24], 0.052, 0.062, p.wood)
    g.beam([s * grip[0], grip[1], shaft - 0.27], [s * grip[0], grip[1], shaft + 0.13], 0.036, 0.036, p.wood)
    g.at(s * grip[0], grip[1], shaft - 0.24, () => lashing(g, p, 0.03), 0, Math.PI / 2)
    g.at(s * 0.29, wheel - 0.05, 0, () => g.block(0.07, bed - wheel - 0.02, 0.16, p.iron))
    // it stands by itself on a leg at each side
    g.beam([s * 0.27, 0, half - 0.04], [s * 0.29, bed - 0.06, half - 0.1], 0.05, 0.05, p.dark)
    // the sides: two boards between posts
    for (const z of [-half + 0.05, 0, half - 0.05]) g.beam([s * 0.345, bed - 0.02, z], [s * 0.37, bed + 0.35, z], 0.045, 0.045, p.dark)
    for (const y of [0.12, 0.27]) g.beam([s * (0.335 + y * 0.07), bed + y, -half], [s * (0.335 + y * 0.07), bed + y, half], 0.024, 0.11, p.wood)
  }
  g.beam([-0.36, bed + 0.12, half - 0.02], [0.36, bed + 0.12, half - 0.02], 0.02, 0.2, p.wood)
  g.beam([-0.36, bed + 0.12, -half + 0.02], [0.36, bed + 0.12, -half + 0.02], 0.02, 0.2, p.wood)
  // the load
  g.at(-0.13, bed, 0.3, () => crate(g, p, 0.36, 0.28, 0.4, null))
  g.at(-0.13, bed + 0.28, 0.3, () => clothStack(g, p, 0.3, 0.3), 0.15)
  g.at(0.2, bed, 0.36, () => sack(g, p, 0.14, 0.36, t.spices[0]))
  g.at(0.17, bed, -0.02, () => amphora(g, p, 0.52), 0.6)
  g.at(-0.16, bed, -0.1, () => spiceBasket(g, p, 0.16, 0.22, t.spices[1]))
  g.at(-0.14, bed, -0.4, () => sack(g, p, 0.16, 0.42, null), 0.5)
  g.at(0.16, bed, -0.4, () => crate(g, p, 0.32, 0.24, 0.32, null, paint('wicker', t.colors.wicker)), 0.1)
  g.fine(() => g.tube([[-0.37, bed + 0.32, 0.1], [-0.2, bed + 0.44, 0.12], [0.1, bed + 0.5, 0.1], [0.37, bed + 0.32, 0.08]], 0.011, 4, p.rope))
  return g.geometry()
}

/** One wheel, turning about x. */
export function wheelGeometry(t: ThemeConfig): THREE.BufferGeometry {
  const g = new PropMesh(t.seed * 977 + 57)
  const p = paints(t)
  const r = CART.wheel
  g.at(0, 0, 0, () => {
    g.ring(r - 0.045, 0.036, 0, 20, p.wood, 4)
    g.ring(r - 0.012, 0.016, 0, 20, p.iron, 4)
    g.lathe([[0, -0.075], [0.05, -0.075], [0.068, -0.03], [0.068, 0.03], [0.05, 0.075], [0, 0.075]], 10, p.dark)
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2
      g.beam([Math.cos(a) * 0.05, 0, Math.sin(a) * 0.05], [Math.cos(a) * (r - 0.05), 0, Math.sin(a) * (r - 0.05)], 0.028, 0.034, p.wood)
    }
  }, 0, 0, Math.PI / 2)
  return g.geometry()
}

/** The heaps by the market, by the gate wall and by the forge, in one mesh where they stand. Null: there is none. */
export function heapsGeometry(t: ThemeConfig, heaps: Plan['heaps']): THREE.BufferGeometry | null {
  if (!heaps.market && !heaps.store && !heaps.forge) return null
  const g = new PropMesh(t.seed * 977 + 83)
  const p = paints(t)
  const at = (s: Spot | null, fn: () => void): void => { if (s) g.at(s.x, 0, s.z, fn, s.x > 0 ? 0 : Math.PI) }
  const pallet = (): void => {
    for (const z of [-0.36, 0.36]) g.at(0, 0, z, () => g.block(1.1, 0.07, 0.09, p.dark))
    g.at(0, 0.07, 0, () => g.block(1.1, 0.035, 0.94, p.planks))
  }
  at(heaps.market, () => {
    pallet()
    g.at(0.26, 0.105, 0.2, () => crate(g, p, 0.46, 0.34, 0.42, null), 0.08)
    g.at(0.26, 0.445, 0.2, () => clothStack(g, p, 0.36, 0.32), 0.2)
    g.at(-0.28, 0.105, 0.22, () => spiceBasket(g, p, 0.2, 0.27, t.spices[2]))
    g.at(-0.26, 0.105, -0.24, () => amphora(g, p, 0.62), 0.4)
    g.at(0.06, 0.105, -0.28, () => amphora(g, p, 0.54), 1.4)
    g.at(0.37, 0.105, -0.26, () => sack(g, p, 0.16, 0.4, t.spices[3]))
  })
  at(heaps.store, () => {
    pallet()
    g.at(-0.26, 0.105, 0.02, () => crate(g, p, 0.5, 0.38, 0.6, null))
    g.at(-0.24, 0.485, 0, () => crate(g, p, 0.4, 0.3, 0.44, null), 0.14)
    g.at(0.26, 0.105, 0.22, () => sack(g, p, 0.19, 0.48, null), 0.8)
    g.at(0.28, 0.105, -0.22, () => sack(g, p, 0.18, 0.46, null), 2.1)
    g.at(0.6, 0, 0.42, () => amphora(g, p, 0.58), 0.7)
  })
  at(heaps.forge, () => {
    pallet()
    const coal = paint('coal', 0x3a3836, 0.2)
    g.at(-0.28, 0.105, 0.04, () => crate(g, p, 0.46, 0.32, 0.6, null, coal))
    g.at(0.26, 0.105, 0.22, () => crate(g, p, 0.42, 0.3, 0.38, null, coal), 0.1)
    // bars of iron, three and two
    for (let i = 0; i < 5; i++) g.at(0.14 + (i % 3) * 0.11 + (i > 2 ? 0.055 : 0), 0.105 + (i > 2 ? 0.055 : 0), -0.25, () => g.block(0.085, 0.05, 0.4, p.iron), 0.04)
    g.at(-0.62, 0, -0.32, () => sack(g, p, 0.17, 0.42, null), 1.2)
  })
  return g.geometry()
}
