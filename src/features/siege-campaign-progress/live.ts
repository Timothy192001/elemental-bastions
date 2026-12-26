// The campaign at the War Gate in the running game: the row in the gate, the march in place of the search, and the siege's
// pay. Loaded with the first visit to the base. The gate, the siege and the campaign's save are as they were.
import { collectOwed, finishMission, loadCampaign, missionResult, type CampaignMission, type CampaignVault } from '../../bases/city-expansion/single-player-campaign/index.ts'
import { makeRng } from '../../bases/core/index.ts'
import { loadBasesSave } from '../../bases/factions/save/index.ts'
import { city } from '../../bases/integration/city-details/index.ts'
import { endSiege, siegeFight, type SiegeFight } from '../../bases/integration/stage2/fights.ts'
import { stage2 } from '../../bases/integration/stage2/index.ts'
import { saveProfile } from '../../bases/integration/stage2/profile.ts'
import { gateStance, siegeOf } from '../../bases/integration/stage3/index.ts'
import type { MatchOptions, MatchResult } from '../../bases/integration/stage3/types.ts'
import { GUIDE } from '../../bases/onboarding/index.ts'
import { shopPurse } from '../../bases/progression/cosmetics/index.ts'
import { joinPurse } from '../../progression/purse.ts'
import { bring, change, extraFor, holdings } from '../one-player-loop-rewards/rules.ts'
import { keepReport } from '../one-player-loop-rewards/save.ts'
import type { FeatureContext } from '../types.ts'
import { PICKS, PICK_VERSION, pickOr, readPick, targetIn, type Pick } from './rules.ts'
import { Strip } from './strip.ts'

export const PICK_KEY = 'eb_siege_campaign_v1'

interface Match { readonly o: { readonly attackers: MatchOptions['attackers'] }; readonly result: MatchResult | null }

/** A new player's first attack from the walk is the guide's practice siege. */
function practiceFirst(): boolean {
  if (!city.isOpen) return false
  try {
    const p = JSON.parse(localStorage.getItem(GUIDE.key) ?? 'null') as { over?: unknown; done?: unknown } | null
    return !p?.over && !(Array.isArray(p?.done) && p.done.includes('siege'))
  } catch {
    return false
  }
}

const vault: CampaignVault = {
  pay: (gain) => stage2.earn(gain, 'Campaign'),
  addShards: (n) => shopPurse.change(n),
}

/**
 * What the vault had no room for when a bastion fell. The campaign map pays it when it is opened, but whoever marches from the
 * gate need never open that. The debt is struck off before it is paid (`collectOwed`), so the two never both pay it.
 */
export function collectLeft(): void {
  const { faction } = loadBasesSave()
  if (!faction) return
  const was = holdings(stage2.load(), faction)
  const paid = collectOwed(vault)
  if (paid.shards) joinPurse()
  if (paid.gold || paid.essence) keepReport({ faction, title: 'Campaign reward', gained: change(was, holdings(stage2.load(), faction)) })
}

/** The loot of any siege, the stone and the bed, but no trophies (the same twelve bases again and again), and the stars. */
export function settle(fight: SiegeFight, m: CampaignMission, r: MatchResult, now = Date.now()): void {
  const won = r.winner === 'attacker'
  const p = stage2.load()
  const end = { outcome: won ? 'win' : r.reason === 'retreat' ? 'left' : 'loss', damage: 0, destroyed: r.destroyed, fallen: r.fallen.attacker } as const
  const { profile } = endSiege(p, fight, end, now, shopPurse, makeRng(now >>> 0))
  saveProfile(bring({ ...profile, rating: p.rating }, extraFor(fight, end, p, now)))
  finishMission(m, missionResult(won, r.stage1Time + r.stage2Time, fight.squads, r.fallen.attacker), vault)
  joinPurse()
  if (end.outcome === 'left') return
  keepReport({ faction: fight.faction, title: won ? `${m.name} taken` : `${m.name} holds`, gained: change(holdings(p, fight.faction), holdings(stage2.load(), fight.faction)) })
}

export class GateCampaign {
  private readonly ctx: FeatureContext
  private readonly strip = new Strip((p) => this.choose(p))
  // (live lists: the full gate is made once, the popup each time)
  private readonly gates = document.getElementsByClassName('ebwg-root') as HTMLCollectionOf<HTMLElement>
  private readonly popups = document.getElementsByClassName('ebga-gate') as HTMLCollectionOf<HTMLElement>
  private host: HTMLElement | null = null
  private picked: Pick | null = null
  /** The siege set out for, and its match once there is one. A rematch is another match with the same army. */
  private run: { fight: SiegeFight; mission: CampaignMission; attackers: MatchOptions['attackers'] } | null = null
  private match: Match | null = null
  private paid: Match | null = null

  constructor(ctx: FeatureContext) {
    this.ctx = ctx
    try {
      this.picked = readPick(localStorage.getItem(PICK_KEY))
    } catch {
      // (no storage: the campaign's next one)
    }
    // (after war-gate-tactics, which asks its question on the window and then presses the button again)
    document.addEventListener('click', this.click, true)
    collectLeft()
  }

  private get pick(): Pick {
    return pickOr(loadCampaign().stars, this.picked)
  }

  private keep(p: Pick | null): void {
    this.picked = p
    try {
      localStorage.setItem(PICK_KEY, JSON.stringify({ version: PICK_VERSION, pick: p }))
    } catch {
      // (it lasts until the page closes)
    }
  }

  private choose(p: Pick): void {
    this.keep(p)
    this.strip.draw(loadCampaign().stars, p)
  }

  /** Up and down on the full gate, whose own keys know nothing of the row. (In the popup every button is in reach.) */
  key(e: KeyboardEvent): void {
    const by = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
    if (!by || !this.host || this.host !== this.gates[0] || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('.ebtk,.ebhl-root:not([hidden])')) return
    e.preventDefault()
    e.stopImmediatePropagation()
    this.choose(PICKS[(PICKS.indexOf(this.pick) + by + PICKS.length) % PICKS.length])
  }

  private readonly click = (e: MouseEvent): void => {
    if (!(e.target as Element | null)?.closest?.('.ebwg-attack .ebwg-go')) return
    const { pick } = this
    const own = loadBasesSave().faction
    if (pick === 'rival' || !own || this.ctx.phase !== 'menu' || practiceFirst()) return
    e.stopImmediatePropagation()
    e.preventDefault()
    const p = stage2.load()
    const mission = targetIn(loadCampaign().stars, pick)
    const fight = siegeFight(p, own, 'attacker', mission.preset)
    const { options } = siegeOf(fight, { walls: p.levels['outer-walls'], turrets: p.levels['elemental-turrets'] }, gateStance())
    this.run = { fight, mission, attackers: options.attackers }
    this.match = null
    void this.ctx.hook('startSiege', 'attacker', own, options.defender, options)
  }

  /** Every frame. */
  update(): void {
    const gate = this.gates.length && !this.gates[0].hidden ? this.gates[0] : null
    const host = this.popups.length ? this.popups[0] : gate
    if (host !== this.host) {
      this.host = host
      this.strip.put(host)
      if (host) this.strip.draw(loadCampaign().stars, this.pick)
    }
    const { run } = this
    if (!run) return
    const now = this.ctx.hook<Match | null>('siegeMatch')
    if (now && now !== this.match) {
      this.pay()
      if (now.o.attackers !== run.attackers) return void (this.run = this.match = null)
      this.match = now
    }
    this.pay()
  }

  private pay(): void {
    const { run, match } = this
    if (!run || !match?.result || this.paid === match) return
    this.paid = match
    settle(run.fight, run.mission, match.result)
    // (the next one is the campaign's to name)
    if (match.result.winner === 'attacker') this.keep(null)
  }

  /** Another screen. Home again, the siege is over for good. */
  moved(mode: string): void {
    if (mode !== 'menu' && mode !== 'city' && mode !== 'base') return
    if (this.match) {
      this.pay()
      this.run = this.match = null
    }
    if (mode !== 'menu') collectLeft()
  }

  dispose(): void {
    this.pay()
    this.run = this.match = null
    document.removeEventListener('click', this.click, true)
    this.strip.dispose()
  }
}
