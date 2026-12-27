// The campaign map's two ways in, in the running game. It owns no campaign: the map, the march and the pay are
// `city-stations`', the summary and the way home `campaign-flow`'s, the stars the campaign's own save.
import { loadCampaign, missionOf, type MissionId } from '../../bases/city-expansion/single-player-campaign/index.ts'
import { city } from '../../bases/integration/city-details/index.ts'
import campaignFlow from '../campaign-flow/register.ts'
import stations from '../city-stations/register.ts'
import { LANDS, targetIn } from '../siege-campaign-progress/rules.ts'
import type { FeatureContext } from '../types.ts'
import { GateDoor, addStyles, putWayOn } from './page.ts'
import { standingOf, tally, wayOn, type Standing } from './rules.ts'

export const LIVE = {
  /** Seconds between two looks at the siege, or for the city. */
  look: 0.25,
  /** Seconds a siege has to stand before the campaign is read: one that was restarted is paid only once the next has begun. */
  settle: 0.5,
  /** Seconds the city may take to come up on a slow phone; after that the map no longer opens by itself. */
  wait: 60,
} as const

interface Match { readonly result: { readonly winner: string } | null }

/** Other dialogs over the gate that have the keys. */
const OVER = '.ebtk,.ebhl-root:not([hidden])'

export class CampaignDoors {
  private readonly ctx: FeatureContext
  private readonly unstyle = addStyles()
  private readonly door = new GateDoor(() => this.fromGate())
  // (live lists: looking at them each frame costs nothing)
  private readonly gates = document.getElementsByClassName('ebwg-root') as HTMLCollectionOf<HTMLElement>
  private readonly popups = document.getElementsByClassName('ebga-gate') as HTMLCollectionOf<HTMLElement>
  private readonly cards = document.getElementsByClassName('ebcf-card') as HTMLCollectionOf<HTMLElement>
  private readonly veils = document.getElementsByClassName('ebct-veil') as HTMLCollectionOf<HTMLElement>
  private host: HTMLElement | null = null
  private card: HTMLElement | null = null
  private match: Match | null = null
  private age = 0
  private was: Standing | null = null
  /** On the way home to the map, and for how much longer it is waited for. */
  private going: { to: MissionId; left: number } | null = null
  private since = 0

  constructor(ctx: FeatureContext) {
    this.ctx = ctx
  }

  /** M on the War Gate. (In its popup the button is in the arrows' reach too; the full screen's Tab knows only its own.) */
  key(e: KeyboardEvent): boolean {
    if (e.code !== 'KeyM' || e.repeat || e.ctrlKey || e.metaKey || e.altKey || !this.host || document.querySelector(OVER)) return false
    this.fromGate()
    return true
  }

  /** Every frame, seconds. Allocates nothing but in the four looks a second at a siege. */
  update(dt: number): void {
    const gate = this.gates.length && !this.gates[0].hidden ? this.gates[0] : null
    const host = this.popups.length ? this.popups[0] : gate
    if (host !== this.host) this.atGate(host)
    const card = this.cards.length ? this.cards[0] : null
    if (card !== this.card) {
      this.card = card
      if (card) this.over(card)
    }
    if ((this.since += dt) < LIVE.look) return
    const by = this.since
    this.since = 0
    if (this.going) this.travel(by)
    else if (this.ctx.mode === 'siege') this.watch(by)
  }

  /** Another screen. */
  moved(mode: string): void {
    if (mode !== 'siege') this.match = this.was = null
    // (on the way home it is the menu's turn, then the city's; anything else is another fight)
    if (mode !== 'menu' && mode !== 'city' && mode !== 'base') this.going = null
  }

  private atGate(host: HTMLElement | null): void {
    this.host = host
    this.door.remove()
    // (without the stations there is no map to open)
    if (host && stations.live) this.door.put(host, tally(loadCampaign().stars))
  }

  private fromGate(): void {
    const { host } = this
    if (!host || !stations.live) return
    // the land that is chosen in the gate's own row, else the campaign's next one
    const pick = host.querySelector<HTMLElement>('.ebsr-pick[aria-pressed="true"]')?.dataset.pick
    const land = LANDS.find((f) => f === pick)
    const to = land && targetIn(loadCampaign().stars, land).id
    // (the gate's own way out, so that whoever waits for its answer has one)
    host.querySelector<HTMLElement>('.ebga-x,.ebwg-cancel:not(.ebcm-map)')?.click()
    stations.live.open('campaign', to)
  }

  private watch(dt: number): void {
    const now = this.ctx.hook<Match | null>('siegeMatch')
    if (now !== this.match) {
      this.match = now
      this.age = 0
      this.was = null
    }
    if (now && !now.result && !this.was && (this.age += dt) >= LIVE.settle) this.was = standingOf(loadCampaign().stars)
  }

  private over(card: HTMLElement): void {
    const at = (campaignFlow.live?.info().mission ?? null) as MissionId | null
    const won = this.ctx.hook<Match | null>('siegeMatch')?.result?.winner === 'attacker'
    const way = wayOn(this.was, loadCampaign().stars, at, won)
    putWayOn(card, way, missionOf(way.to)!.name, () => {
      this.going = { to: way.to, left: LIVE.wait }
      card.querySelector<HTMLElement>('.ebcf-home')?.click()
    })
  }

  private travel(dt: number): void {
    const { going, ctx } = this
    if (!going) return
    if ((going.left -= dt) <= 0) return void (this.going = null)
    // (a phone that has no picture for the walk gets the base's own screen)
    const there = ctx.mode === 'base' || (ctx.mode === 'city' && !this.veils.length && city.info()?.ready)
    if (!there) return
    this.going = null
    stations.live?.open('campaign', going.to)
  }

  dispose(): void {
    this.going = null
    this.door.remove()
    this.unstyle()
  }
}
