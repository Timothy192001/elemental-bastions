// The running part, both halves: the soldiers at the walls of the city, and the other fighters of a match.
import type { FeatureContext } from '../types.ts'
import { Fighters, type CareInfo } from './fighters.ts'
import { Walls } from './walls.ts'

export interface Realism {
  update(dt: number): void
  modeChanged(mode: string): void
  info(): { walls: ReturnType<Walls['info']>; fighters: CareInfo[] }
  dispose(): void
}

export function startRealism(ctx: FeatureContext): Realism {
  const walls = new Walls(), fighters = new Fighters(ctx)
  return {
    update: (dt) => fighters.update(dt),
    modeChanged(mode) {
      fighters.leave()
      if (mode !== 'city') walls.forget()
    },
    info: () => ({ walls: walls.info(), fighters: fighters.info() }),
    dispose() {
      walls.dispose()
      fighters.dispose()
    },
  }
}
