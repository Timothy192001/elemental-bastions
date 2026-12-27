// The question in the running game. war-gate-tactics asks for a tactic and then presses the gate's Attack button again; that
// second press waits here for the plan and is then made once more, so the march, the search for a rival, their pay and
// their rematches are all started by the game itself. Loaded with the first visit to the base.
import { TIER_NAMES, loadCampaign, missionFacts, type CampaignMission } from '../../bases/city-expansion/single-player-campaign/index.ts'
import { loadBasesSave } from '../../bases/factions/save/index.ts'
import { stage2 } from '../../bases/integration/stage2/index.ts'
import { joinSieges } from '../../bases/integration/stage3/index.ts'
import { pickOr, readPick, targetIn } from '../siege-campaign-progress/rules.ts'
import { StagingPanel } from './panel.ts'
import { startWith, type Staging } from './rules.ts'
import { StagedAttack } from './siege.ts'

const KEY = 'eb_attack_staging_v1'
/** What two other features keep: the tactic just chosen, and whom the gate's Attack marches on. */
const TACTIC_KEY = 'eb_war_gate_tactic_v1'
const PICK_KEY = 'eb_siege_campaign_v1'

function stored(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function parsed(key: string): unknown {
  try {
    return JSON.parse(stored(key) ?? 'null')
  } catch {
    return null
  }
}

/** The bastion the gate marches on, or null for a search. */
function target(): CampaignMission | null {
  const { stars } = loadCampaign()
  const pick = pickOr(stars, readPick(stored(PICK_KEY)))
  return pick === 'rival' ? null : targetIn(stars, pick)
}

export class StagingWorks {
  private panel: StagingPanel | null = null
  /** A tactic is being answered: the press that comes of it is the one to wait for. */
  private answered = false
  /** The button is pressed again, with the plan. */
  private passing = false
  /** Takes the plan back out of the sieges to come. */
  private forget: (() => void) | null = null
  private besieged = false

  /** Before anybody else hears of a click. */
  click(e: MouseEvent): void {
    if (this.passing || this.panel) return
    const b = (e.target as Element | null)?.closest?.<HTMLButtonElement>('.ebtk-way,.ebwg-attack .ebwg-go')
    if (!b || b.disabled) return
    if (b.matches('.ebtk-way')) {
      // (a script's own press, the checks' say, goes straight on; a controller's is one too, but on the button it has marked)
      if (e.isTrusted || b.classList.contains('ebg-focus')) this.answer()
      return
    }
    if (!this.answered) return
    this.answered = false
    e.stopImmediatePropagation()
    e.preventDefault()
    this.ask(b)
  }

  key(e: KeyboardEvent): void {
    if (this.panel) this.panel.key(e)
    else if (/^[1-3]$/.test(e.key) && document.querySelector('.ebtk')) this.answer()
  }

  /** (The button is pressed while this very event goes on, or not at all.) */
  private answer(): void {
    this.answered = true
    setTimeout(() => (this.answered = false))
  }

  private ask(b: HTMLButtonElement): void {
    const m = target()
    const { soldiers, walls } = m ? missionFacts(m) : { soldiers: 0, walls: 0 }
    this.panel = new StagingPanel({
      faction: loadBasesSave().faction,
      foe: m ? `${m.name}, ${TIER_NAMES[m.tier]}: ${soldiers} defenders, walls level ${walls}` : 'Any rival at your trophies',
      go: m ? 'Launch attack' : 'Find a rival',
      start: startWith(parsed(KEY), (parsed(TACTIC_KEY) as { attack?: unknown } | null)?.attack),
      done: (plan) => {
        this.panel = null
        if (!plan) return
        this.commit(plan, m)
        this.passing = true
        try {
          b.click()
        } finally {
          this.passing = false
        }
      },
    })
  }

  /** The attack that starts next follows this plan, and so do its rematches. */
  private commit(plan: Staging, march: CampaignMission | null): void {
    this.drop()
    try {
      localStorage.setItem(KEY, JSON.stringify(plan))
    } catch {
      // (a device that keeps nothing starts from the usual plan each time)
    }
    // (joined only now, so after everybody who sets the squads up for every siege: where they stand is the plan's to say)
    this.forget = joinSieges((m) => {
      const ours = march ? stage2.kind !== 'siege' && m.o.defender === march.faction : stage2.kind === 'siege'
      if (!ours || m.o.player !== 'attacker') return null
      this.besieged = true
      return new StagedAttack(m, plan)
    })
  }

  private drop(): void {
    this.forget?.()
    this.forget = null
    this.besieged = false
  }

  /** Another screen. */
  moved(mode: string): void {
    const home = mode === 'city' || mode === 'base' || mode === 'menu'
    if (!home) this.shut()
    // home again: the plan was for that siege and its rematches
    else if (this.besieged) this.drop()
  }

  private shut(): void {
    this.panel?.dispose()
    this.panel = null
  }

  dispose(): void {
    this.shut()
    this.drop()
  }
}
