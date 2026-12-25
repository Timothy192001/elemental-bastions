// One raid's champion, from the horn to its fall. Loaded once there is a raid (register.ts).
import type { FactionId } from '../../bases/core/index.ts'
import type { MixVolumes } from '../../game/mix.ts'
import { Horn } from './horn.ts'
import { ChampionPage } from './page.ts'
import { INTRO, type ChampionNow } from './rules.ts'

export interface ShowHost {
  /** The champion that walks in this raid, or null. */
  champion(): ChampionNow | null
  /** The raid has been won or lost: its last page is up. */
  over(): boolean
  volumes(): MixVolumes
  muted(): boolean
}

export interface Parts {
  page(faction: FactionId): Pick<ChampionPage, 'showBar' | 'update' | 'dispose'>
  horn: Pick<Horn, 'setLevel' | 'sound' | 'dispose'>
}

/** s between two looks at the sliders */
const LISTEN = 0.25

export class Show {
  private readonly host: ShowHost
  private readonly parts: Parts
  private page: ReturnType<Parts['page']> | null = null
  private of: ChampionNow | null = null
  /** s since it came */
  private t = 0
  private up = false
  private wait = 0

  constructor(host: ShowHost, parts: Parts) {
    this.host = host
    this.parts = parts
  }

  update(dt: number): void {
    const { host, parts } = this
    if ((this.wait -= dt) <= 0) {
      this.wait = LISTEN
      parts.horn.setLevel(host.volumes(), host.muted())
    }
    const f = host.champion()
    if (f && f !== this.of && f.clock > 0 && f.state !== 'gone' && !host.over()) this.begin(f)
    if (!this.page) return
    // (the raid's last page lies where these are)
    if (f !== this.of || !f || f.state === 'gone' || host.over()) return this.end()
    this.t += dt
    if (!this.up && this.t >= INTRO.banner) {
      this.up = true
      this.page.showBar()
    }
    if (this.up) this.page.update(dt, f)
  }

  private begin(f: ChampionNow): void {
    this.end()
    this.of = f
    this.t = 0
    this.up = false
    this.page = this.parts.page(f.faction)
    this.parts.horn.sound(f.faction)
  }

  private end(): void {
    this.page?.dispose()
    this.page = null
  }

  dispose(): void {
    this.end()
    this.parts.horn.dispose()
  }
}

export function openShow(city: HTMLElement, host: ShowHost, still: () => boolean): Show {
  return new Show(host, { page: (faction) => new ChampionPage(city, faction, still()), horn: new Horn(window) })
}
