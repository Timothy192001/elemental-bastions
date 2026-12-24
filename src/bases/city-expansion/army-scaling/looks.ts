// How each faction arms and dresses its soldiers. Data only.
import { FACTION_COLORS, type FactionId } from '../../core/index.ts'
import type { Paint } from './mesher.ts'

export interface ArmyLook {
  steel: Paint
  /** Bands, rims and studs; turns to `elite` on veterans. */
  trim: Paint
  elite: number
  cuirass: 'lames' | 'plate' | 'coat' | 'scales'
  body: Paint
  coat: Paint
  under: Paint
  leather: Paint
  wood: Paint
  plume: Paint
  shield: { paint: Paint; width: number; height: number; dome: number }
  /** Banner ground and mark, and the veterans' aura. */
  banner: { ground: number; mark: number }
  aura: number
}

const cloth = (color: number): Paint => ({ color, layer: 'cloth', metal: 0 })
const leather = (color: number): Paint => ({ color, layer: 'leather', metal: 0 })
const steel = (color: number, rough = 0): Paint => ({ color, layer: 'plate', metal: 0.82, rough })
const trim = (color: number): Paint => ({ color, layer: 'plate', metal: 0.85, rough: 0.02, trim: 1 })
const wood = (color: number): Paint => ({ color, layer: 'wood', metal: 0 })
const face = (color: number): Paint => ({ color, layer: 'emblem', metal: 0.12 })

export const ARMY_LOOKS: Readonly<Record<FactionId, ArmyLook>> = {
  stone: {
    steel: steel(0x8b8f86, 0.08), trim: trim(0x6a5836), elite: 0xcfa558, cuirass: 'lames', body: steel(0x7d8279, 0.08),
    coat: cloth(0x3a5230), under: cloth(0x4b4334), leather: leather(0x553a22), wood: wood(0x8a6038), plume: cloth(0x4a6b36),
    shield: { paint: face(0x4a6340), width: 0.29, height: 0.5, dome: 0.075 },
    banner: { ground: 0x33502c, mark: 0xd9cf9f }, aura: FACTION_COLORS.stone.accent,
  },
  flame: {
    steel: steel(0x54504f, 0.02), trim: trim(0x7a4a2c), elite: 0xcf9050, cuirass: 'plate', body: steel(0x4c4847, 0.02),
    coat: cloth(0x7c211d), under: cloth(0x2e2724), leather: leather(0x33231c), wood: wood(0x4a3022), plume: cloth(0x9c2a1e),
    shield: { paint: face(0x8c2f24), width: 0.31, height: 0.35, dome: 0.1 },
    banner: { ground: 0x8e1b19, mark: 0xf0b35e }, aura: FACTION_COLORS.flame.accent,
  },
  gale: {
    steel: steel(0xc3cad0, -0.04), trim: trim(0x8a8f94), elite: 0xe6d3a0, cuirass: 'coat', body: leather(0x8b8478),
    coat: cloth(0xb4bfc6), under: cloth(0x5f6d78), leather: leather(0x6d5842), wood: wood(0xa98c62), plume: cloth(0xe4e8ea),
    shield: { paint: face(0xc6d0d6), width: 0.25, height: 0.44, dome: 0.085 },
    banner: { ground: 0xc4ccd2, mark: 0x46586a }, aura: 0xd5ecff,
  },
  tide: {
    steel: steel(0x93a7b4), trim: trim(0x5f7480), elite: 0xc9eef5, cuirass: 'scales', body: { color: 0x6f95ab, layer: 'scale', metal: 0.78 },
    coat: cloth(0x23506f), under: cloth(0x2a3f52), leather: leather(0x463a33), wood: wood(0x5d5146), plume: cloth(0x356f92),
    shield: { paint: face(0x3c6d8a), width: 0.29, height: 0.42, dome: 0.095 },
    banner: { ground: 0x1d4f75, mark: 0xdff2f6 }, aura: FACTION_COLORS.tide.accent,
  },
}
