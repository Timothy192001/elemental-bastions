// Stage 2 in the running game: the base screen with its building screens and the queue, the fights they start and what
// those pay. game.ts calls `stage2` and nothing else of this folder: `init` once, `update` every frame, `dispose` to take
// it all off the page. The profile is read from storage each time, so two open pages cannot overwrite each other's gold.
import { neighbours, type MatchSetup } from '../../../game/modes.ts'
import type { Captain } from '../../../game/captain.ts'
import type { ElementId } from '../../../game/elements.ts'
import type { FxBus } from '../../../game/fx.ts'
import type { RoleId } from '../../../game/motion-roles.ts'
import { joinPurse } from '../../../progression/purse.ts'
import { Trail, dyeBody, type TrailAt } from '../../../shop/looks.ts'
import { getShop } from '../../../shop/store.ts'
import type { ArenaConfig } from '../../arena-gate/index.ts'
import { FACTION_NAMES, makeRng, toElement, toFaction, type FactionId, type Resources } from '../../core/index.ts'
import type { SiegeSide } from '../../economy/rewards/index.ts'
import { openFactionPicker } from '../../factions/choice.ts'
import { loadBasesSave } from '../../factions/save/index.ts'
import { createBaseHub, type BaseHub } from '../../hub/index.ts'
import { createMatchQueue, type AiBase as QueuedBase, type MatchQueue } from '../../matchmaking/queue/index.ts'
import { getMatchBand } from '../../matchmaking/rating/index.ts'
import { SLOT_OF, buyLook, equipLook, heroLook, lookOf, shopPurse, unequipSlot, type HeroLook, type ShardPurse } from '../../progression/cosmetics/index.ts'
import type { GateStatus } from '../../war-gate/index.ts'
import { arenaFight, canPlay, endArena, endSiege, fightSetup, levelMilestones, siegeFight, type BaseFight, type FightEnd, type SiegeFight } from './fights.ts'
import { loadProfile, saveProfile, type Profile } from './profile.ts'
import { carry, craftExtra, earn, fromHub, gateStatus, heroEdge, learn, settleTime, toHub, unlearn, upgrade, type HeroEdge } from './rules.ts'
import { createBaseScreen, type BaseAct, type BaseScreen, type TabId } from './screen.ts'

export interface Stage2Host {
  reduceMotion(): boolean
  /** Is the main menu up? Only there can a fight begin. */
  idle(): boolean
  /** Start this match; done once it runs or could not be started. */
  launch(side: ElementId, setup: Partial<MatchSetup>): Promise<void>
  /** Stage 4's queue, with other players in it. False: the queue here, against the computer only. */
  seek?(s: Seek): boolean
  /** What the War Gate may say of the wait for a rival. */
  gate?(own: GateStatus): GateStatus
  /** Something of Stage 4 lies over the base. */
  over?(): boolean
}

/** A search from the War Gate, for `Stage2Host.seek`. */
export interface Seek {
  side: SiegeSide
  faction: FactionId
  profile: Profile
  fight(base: QueuedBase): SiegeFight
  /** Starts it. True once it runs. */
  begin(what: SiegeFight): Promise<boolean>
  cancel(): void
}

/** Shards live in the shop's purse; the menu's wallet is told of every change. */
const purse: ShardPurse = {
  shards: shopPurse.shards,
  change(by) {
    const ok = shopPurse.change(by)
    if (ok) joinPurse()
    return ok
  },
}

let host: Stage2Host | null = null
let screen: BaseScreen | null = null
let hub: BaseHub | null = null
let queue: MatchQueue | null = null
let side: SiegeSide = 'attacker'

/** `queued` until its match starts, then `running`; `over` stays for the end screen's buttons. */
let fight: { what: BaseFight; state: 'queued' | 'running' | 'over'; edge: HeroEdge } | null = null
let beat = 0

const faction = (): FactionId | null => loadBasesSave().faction
const rng = () => makeRng(Math.floor(Math.random() * 2 ** 32))
const read = (): Profile => settleTime(loadProfile(Date.now()), Date.now())

function write(p: Profile, say?: string): void {
  const kept = saveProfile(p)
  screen?.refresh(kept ? say : `${say ? `${say} ` : ''}This device does not keep saves: it lasts until the page closes.`)
}

const childOpen = (): boolean => !!hub?.isOpen || !!queue?.isOpen || !!host?.over?.()

function theScreen(): BaseScreen {
  return (screen ??= createBaseScreen({
    view: () => ({ profile: read(), faction: faction() ?? 'stone', shards: purse.shards() }),
    act,
    onClose() {},
    covered: childOpen,
    reduceMotion: () => !!host?.reduceMotion(),
  }))
}

function theHub(): BaseHub {
  return (hub ??= createBaseHub({
    faction,
    read: () => toHub(read(), faction() ?? 'stone'),
    write: (s) => write(fromHub(read(), faction() ?? 'stone', s)),
    onLaunchArena: launchArena,
    onAttack: () => search('attacker'),
    onDefend: () => search('defender'),
    onClose: () => screen?.refresh(),
    gateStatus: (own) => gateStatus(read(), host?.gate?.(own) ?? own),
    reduceMotion: () => !!host?.reduceMotion(),
  }))
}

function search(as: SiegeSide): void {
  side = as
  const f = faction()
  if (!f) return
  const fight = (base: QueuedBase): SiegeFight => siegeFight(read(), f, as, base)
  if (host?.seek?.({ side: as, faction: f, profile: read(), fight, begin, cancel: () => screen?.refresh('') })) return
  queue ??= createMatchQueue({
    // (there is no server for sieges yet, so nobody else can be searching: the queue says so and offers the AI base)
    onSearch: () => queue?.update({ searching: 0, recentWaits: [] }),
    onMatched() {},
    onAttackAi: (base) => {
      const f = faction()
      if (f) void begin(siegeFight(read(), f, side, base))
    },
    onCancel: () => screen?.refresh(''),
  })
  const { rating, lossStreak } = read().rating
  queue.open({ rating: getMatchBand(rating, lossStreak).target, faction: f })
}

function launchArena(config: ArenaConfig): void {
  if (canPlay(config)) return void begin(arenaFight(config, rng()))
  hub?.finishArena('left')
  screen?.refresh('Team battles are not open yet. Pick the 1v1 Duel or Free Training.')
}

async function begin(what: BaseFight): Promise<boolean> {
  if (!host?.idle()) {
    hub?.finishArena('left')
    screen?.refresh('Finish the match you are in first.')
    return false
  }
  const mine = (fight = { what, state: 'queued' as const, edge: heroEdge(read(), what.faction) })
  const el = toElement(what.faction)
  await host.launch(el, fightSetup(what, neighbours(el))).catch(() => {})
  if (fight !== mine || fight.state !== 'queued') return true
  // it never started
  fight = null
  hub?.finishArena('left')
  screen?.refresh('The match could not start. Try again.')
  return false
}

/** Pay the running fight, once. */
function settle(end: FightEnd): string {
  if (fight?.state !== 'running') return ''
  fight.state = 'over'
  const { what } = fight
  const now = Date.now()
  const p = read()
  const { profile, lines } = what.kind === 'arena' ? endArena(p, what, end, now, purse) : endSiege(p, what, end, now, purse, rng())
  if (what.kind === 'arena') hub?.finishArena(end.outcome)
  const text = lines.join(', ')
  write(profile)
  return text
}

/** A button of the base screen. */
function act(a: BaseAct): void {
  const f = faction()
  if (!f) return
  const p = read()
  const keep = (next: Profile, say: string): void => {
    if (next !== p) write(next, say)
  }
  switch (a.do) {
    case 'enter':
      theHub().open(a.place)
      return
    case 'upgrade': return keep(upgrade(p, a.id), 'Upgraded.')
    case 'learn': return keep(learn(p, f, a.id), 'Learned.')
    case 'unlearn': return keep(unlearn(p, f, a.branch), 'Taken back: the points are yours again.')
    case 'craft': return keep(craftExtra(p, f, a.id), 'Made.')
    case 'carry': return keep(carry(p, f, a.place, a.id), '')
    case 'buy': {
      const r = buyLook(p.cosmetics, a.id, purse)
      if (r.ok) keep({ ...p, cosmetics: equipLook(r.state, a.id) }, 'Bought and put on.')
      else screen?.refresh('The Shards could not be spent.')
      return
    }
    case 'wear': return keep({ ...p, cosmetics: equipLook(p.cosmetics, a.id) }, '')
    case 'take-off': {
      const look = lookOf(a.id)
      if (look) keep({ ...p, cosmetics: unequipSlot(p.cosmetics, look.faction, SLOT_OF[look.kind]) }, '')
    }
  }
}

function openScreen(tab?: TabId, say?: string): boolean {
  if (!faction()) {
    openFactionPicker({ reduceMotion: host?.reduceMotion() })
    return false
  }
  const p = read()
  const paid = levelMilestones({ profile: p, lines: [] }, purse)
  if (paid.profile !== p) saveProfile(paid.profile)
  theScreen().open(tab)
  screen?.refresh([say, ...paid.lines].filter(Boolean).join(' '))
  return true
}

// ---- looks ------------------------------------------------------------------------------------------------------------

const trail = new Trail()
let look: HeroLook | null = null
const lookFor = (el: ElementId): HeroLook => heroLook(loadProfile(Date.now()).cosmetics, toFaction(el), getShop())

export const stage2 = {
  init(h: Stage2Host): void {
    host = h
    // the door from the main menu
    const foot = document.querySelector('.ebhub-foot')
    if (!foot || foot.querySelector('[data-do="base"]')) return
    const b = document.createElement('button')
    b.type = 'button'
    b.dataset.do = 'base'
    b.textContent = 'Your Base'
    b.addEventListener('click', () => void openScreen())
    foot.querySelector('.ebhub-els')?.after(b)
  },

  /** Every frame, in seconds: soldiers get trained and reinforcements come while the base is looked at. */
  update(dt: number): void {
    if (!screen?.isOpen || childOpen() || (beat += dt) < 1) return
    beat = 0
    screen.refresh()
  },

  dispose(): void {
    hub?.destroy()
    queue?.destroy()
    screen?.destroy()
    document.querySelector('.ebhub-foot [data-do="base"]')?.remove()
    host = hub = queue = screen = fight = look = null
  },

  /** The base screen, or one of its buildings (the test hook's door). False if nothing opened. */
  open(place?: string): boolean {
    if (childOpen()) return false
    return place === undefined || place === 'base' ? openScreen() : theHub().open(place)
  },

  close(): void {
    hub?.close()
    queue?.close()
    screen?.close()
  },

  /** Everything earned, as it is now. */
  load: read,

  /** Into the purse, as far as the vault has room; what went in. */
  earn(gain: Readonly<Resources>, reason: string): Resources {
    const { profile, added } = earn(read(), gain, reason)
    write(profile)
    return added
  },

  get isOpen(): boolean {
    return !!screen?.isOpen || childOpen()
  },

  // ---- a fight from the base, as the match sees it ----

  /** A match starts. True if it is the base's: its setup is not the player's own choice, and is not remembered. */
  started(left: FightEnd): boolean {
    if (fight?.state === 'running') settle(left) // (a script started another match over it)
    if (fight?.state === 'queued') {
      fight.state = 'running'
      return true
    }
    fight = null
    return false
  },

  /** The same Arena fight once more (Rematch, Restart). */
  again(): void {
    if (fight?.what.kind === 'arena') fight = { what: fight.what, state: 'queued', edge: heroEdge(read(), fight.what.faction) }
  },

  /** What the hero brings from the base, while such a fight runs. */
  get edge(): HeroEdge | null {
    return fight?.state === 'running' ? fight.edge : null
  },

  /** Which kind of base fight this match is. */
  get kind(): BaseFight['kind'] | null {
    return fight && fight.state !== 'queued' ? fight.what.kind : null
  },

  /** Whose core stands for the base that is attacked. */
  get target(): ElementId | null {
    const what = fight?.what
    if (what?.kind !== 'siege') return null
    return toElement(what.side === 'attacker' ? what.opponent.faction : what.faction)
  },

  /** The end screen is up: pay, and say so at its top. */
  finish(end: HTMLElement, e: FightEnd): void {
    const text = settle(e)
    let line = end.querySelector<HTMLElement>('#ebst-end')
    if (!line) {
      line = document.createElement('p')
      line.id = 'ebst-end'
      line.style.cssText = 'margin:6px 0 10px;color:#f3e6c8;font-weight:600;font-size:13px'
      // (over the numbers: on a phone those reach under the buttons)
      end.querySelector('#endbody')?.after(line)
    }
    line.hidden = !text
    line.textContent = `Your base: ${text}`
  },

  /** Back at the menu: a base fight that was left is settled, and the base opens again. */
  home(left: FightEnd): boolean {
    if (!fight || fight.state === 'queued') return false
    const { what } = fight
    const text = settle(left)
    fight = null
    if (host?.idle()) openScreen('grounds', text && (what.kind === 'siege' ? `You gave up the siege: ${text}.` : `${text}.`))
    return true
  },

  // ---- looks, in place of the shop's own calls: its looks and these share the slots ----

  dress(cap: Captain, el: ElementId, plain: boolean): void {
    look = lookFor(el)
    dyeBody(cap, plain ? [] : [...look.dyes])
  },

  trail(dt: number, glow: FxBus, solid: FxBus, at: TrailAt): void {
    const speed = Math.hypot(at.vx, at.vz)
    if (look?.trail && speed > 1.5) trail.step(dt, look.trail, speed / 6, glow, solid, at)
  },

  stance: (el: ElementId): RoleId | null => lookFor(el).stance,

  /** For the test hook. */
  info() {
    const f = faction()
    const profile = read()
    return {
      open: !!screen?.isOpen, tab: screen?.tab ?? null, building: hub?.building ?? null, queue: !!queue?.isOpen,
      fight: fight && { state: fight.state, kind: fight.what.kind, edge: fight.edge, what: fight.what },
      faction: f && FACTION_NAMES[f], shards: purse.shards(), profile, state: toHub(profile, f ?? 'stone'),
    }
  },
}

