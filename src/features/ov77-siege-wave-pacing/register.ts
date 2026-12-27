// OV-77, the siege's wave director: in the raid on the walkable city ("Defend") the count to the next wave stands for a few
// seconds while the gate is being mended, a house burns or the hero is badly hurt. It says so once, in the cue that
// `siege-wave-pacing` has for the raid; there is no button. Found through the hook `cityRaid`. See README.md.
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import { getSettings } from '../../game/settings.ts'
import type { FeaturePlugin } from '../types.ts'
import type { CueBanner } from '../siege-wave-pacing/banner.ts'
import { LINES, RecoveryDirector, type Condition } from './rules.ts'

type Cue = Pick<CueBanner, 'show' | 'update' | 'end' | 'dispose'>
type Open = (city: HTMLElement) => Promise<Cue>

const openCue: Open = (city) => import('../siege-wave-pacing/banner.ts').then(({ CueBanner }) => new CueBanner(city, () => getSettings().reduceMotion))

export function createWaveDirector(open: Open = openCue): FeaturePlugin {
  let raid: CityDefense | null = null
  let director: RecoveryDirector | null = null
  let gate: CityDefense['city']['walls']['parts'][number] | undefined
  /** the hero's whole health */
  let whole = 1
  let cue: Cue | null = null
  const now: Condition = { gate: 1, hero: 1, fires: 0 }

  const end = (): void => {
    cue?.dispose()
    cue = raid = director = null
    gate = undefined
  }

  const begin = (mine: CityDefense): void => {
    raid = mine
    director = new RecoveryDirector(mine.raid)
    gate = mine.city.walls.parts.find((p) => p.id === 'war-gate')
    const { player } = mine.report()
    whole = player > 0 ? mine.health / player : Math.max(1, mine.health)
    const city = mine.walls.hud?.root.closest<HTMLElement>('.ebct-root')
    if (!city) return
    open(city).then((c) => (raid === mine ? (cue = c) : c.dispose())).catch((e) => console.warn('ov77-siege-wave-pacing: no cue in this raid.', e))
  }

  return {
    id: 'ov77-siege-wave-pacing',
    label: 'Siege recovery windows',
    // (a raid goes on under the base's screens)
    modes: ['city', 'base'],

    mount: () => end,

    update(ctx, dt) {
      const { mode } = ctx
      const live = mode === 'city' || mode === 'base' ? ctx.hook<CityDefense | null>('cityRaid') : null
      if (live !== raid) {
        end()
        if (live) begin(live)
      }
      if (!raid || !director) return
      cue?.update(dt)
      if (raid.raid.phase === 'rest') {
        now.gate = gate ? gate.hp / gate.maxHp : 1
        now.hero = raid.health / whole
        const { states } = raid.city.fire
        now.fires = 0
        for (let i = 0; i < states.length; i++) if (states[i].fire > 0) now.fires++
      }
      const told = director.step(now)
      if (told === 'go') cue?.end()
      else if (told && director.reason) {
        const line = LINES[director.reason]
        cue?.show({ kind: 'rest', title: line.title, text: line.text })
      }
    },
  }
}

export default createWaveDirector()
