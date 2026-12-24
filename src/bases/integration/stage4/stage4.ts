// Stage 4 in the running game: other players at the War Gate (with the computer when nobody is there), the defense while
// the player is away, the title screen's way into the base, the guide for new players, and a second copy of the save.
// game.ts calls `stage4` and nothing else of this folder: `init` once, `ready` when the loading screen lifts, `update`
// every frame, `dispose` to take it all off the page.
import type { ModeId } from '../../../game/modes.ts'
import type { Crowd } from '../../../game/crowd.ts'
import type { Socket } from '../../../net/client.ts'
import { duelServer } from '../../../net/config.ts'
import type { FactionId } from '../../core/index.ts'
import { createDefenseKeeper, newDefenseState, siegeResultOf, storeDefense, type DefenseKeeper, type DefenseReport } from '../../defense-async/index.ts'
import { siegePayout } from '../../economy/rewards/index.ts'
import { openFactionPicker } from '../../factions/choice.ts'
import { loadBasesSave } from '../../factions/save/index.ts'
import { aiSkillFor, pickAiBase } from '../../matchmaking/queue/index.ts'
import { createQueueScreen, hearQueue, type QueueScreen, type SearchLink, type SiegeMatch } from '../../matchmaking/queue-ui/index.ts'
import { getMatchBand } from '../../matchmaking/rating/index.ts'
import { mountBasesMenu, type BasesMenu } from '../../menu/index.ts'
import { SIEGE_PROTOCOL } from '../../online/index.ts'
import { createBaseGuide, type BaseGuide } from '../../onboarding/index.ts'
import type { SiegeTier } from '../../perf/index.ts'
import type { StanceId } from '../../war-gate/index.ts'
import { city, type CityHost } from '../city-details/index.ts'
import { stage2, type SiegeFight, type Stage2Host } from '../stage2/index.ts'
import { openBackup } from './backup-panel.ts'
import { CrowdBand } from './crowd-band.ts'
import { freshProfile, heal, mirror } from './keep.ts'
import { loadoutOf, rivalBase } from './loadout.ts'
import { addStyles } from './styles.ts'
import { meetRival, type Who } from './wire.ts'

type Seek = Parameters<NonNullable<Stage2Host['seek']>>[0]

export interface Stage4Host {
  /** #menu, after `mountHub`, `stage2.init` and `city.init` */
  menu: HTMLElement
  reduceMotion(): boolean
  /** at the main menu, with nothing starting */
  idle(): boolean
  /** nothing may pop up now */
  busy(): boolean
  openSettings(): void
  openMode(mode: ModeId, faction: FactionId): void
  /** what other players call this one */
  name(): string
  /** the stance chosen at the War Gate */
  stance(): StanceId
  gl(): WebGLRenderingContext | WebGL2RenderingContext
}

/** How often what was earned is copied (s), and how long a note stays (ms). */
const EVERY = 5
const NOTE_FOR = 7000

let host: Stage4Host | null = null
let menu: BasesMenu | null = null
let queue: QueueScreen | null = null
let defense: DefenseKeeper | null = null
let guide: BaseGuide | null = null
let guideAgain = false
let band: CrowdBand | null = null
let closeBackup: (() => void) | null = null
let seeking: { ask: Seek; ai: SiegeFight } | null = null
let beat = 0
let note: HTMLElement | null = null
let noteT: ReturnType<typeof setTimeout> | undefined
/** the last online match, for the test hook */
let met: { name: string; room: string; real: boolean } | null = null

function say(text: string): void {
  clearTimeout(noteT)
  note?.remove()
  note = document.createElement('p')
  note.className = 'ebs4-note'
  note.setAttribute('role', 'status')
  note.textContent = text
  document.body.append(note)
  noteT = setTimeout(() => note?.remove(), NOTE_FOR)
}

// ---- the War Gate: a rival, or the computer --------------------------------------------------------------------------

const dial = (url: string): Socket => new WebSocket(url) as unknown as Socket

function search(link: SearchLink): () => void {
  const server = duelServer()
  const me = seeking && player(seeking.ask)
  if (!server || !me) {
    link.lost('no-server')
    return () => {}
  }
  let ws: Socket
  try {
    ws = dial(`${server}/parties/siegelobby/all`)
  } catch {
    link.lost()
    return () => {}
  }
  const beats = setInterval(() => ws.readyState === 1 && ws.send(JSON.stringify({ t: 'ping', c: Math.round(performance.now()) })), 1000)
  ws.onopen = () => ws.send(JSON.stringify({ t: 'queue', v: SIEGE_PROTOCOL, ...me }))
  ws.onmessage = (e) => {
    try {
      hearQueue(link, JSON.parse(String(e.data)))
    } catch {
      /* not ours */
    }
  }
  ws.onclose = () => link.lost()
  ws.onerror = () => {}
  return () => {
    clearInterval(beats)
    ws.onopen = ws.onmessage = ws.onclose = null
    ws.close(1000)
  }
}

const player = (s: Seek): Omit<Who, 'loadout'> =>
  ({ role: s.side === 'attacker' ? 'attack' : 'defend', name: host!.name(), faction: s.faction, trophies: s.profile.rating.rating })

function seek(ask: Seek): boolean {
  if (!host) return false
  // (a new player's first attack is the practice siege)
  if (ask.side === 'attacker' && guide?.practiceFirst()) return true
  const { rating, lossStreak } = ask.profile.rating
  const ai = ask.fight(pickAiBase(getMatchBand(rating, lossStreak).target, Math.floor(Math.random() * 2 ** 32), ask.faction))
  seeking = { ask, ai }
  queue ??= createQueueScreen({
    search, onBattle, reduceMotion: () => !!host?.reduceMotion(),
    onCancel: () => seeking?.ask.cancel(),
  })
  const { name, faction, trophies } = player(ask)
  return queue.open({ me: { name, faction, trophies }, ai: { name: ai.name, faction: ai.opponent.faction, trophies: ai.opponent.trophies }, role: ask.side === 'attacker' ? 'attack' : 'defend' })
}

/** Under the closed curtain: put up the siege. Against a player it is their own base or army, led by the computer. */
async function onBattle({ opponent, room }: SiegeMatch): Promise<void> {
  if (!seeking) throw new Error('no search')
  const { ask, ai } = seeking
  let what = ai
  let line = ''
  if (room && !opponent.ai) {
    const { levels } = ask.profile
    const loadout = loadoutOf(ai.squads, { walls: levels['outer-walls'], turrets: levels['elemental-turrets'] }, host!.stance())
    const theirs = await meetRival(`${duelServer()}/parties/siege/${room}`, { ...player(ask), loadout }, dial)
    met = { name: opponent.name, room, real: !!theirs }
    if (theirs) {
      const base = rivalBase(opponent, room, theirs)
      what = {
        ...ai, name: `${opponent.name}'s base`, opponent: base, skill: aiSkillFor(opponent.trophies),
        level: ask.side === 'attacker' ? Math.max(1, Math.round((base.wallLevel + base.turretLevel) / 2)) : ai.level,
      }
      line = `This is ${opponent.name}'s own ${ask.side === 'attacker' ? 'base' : 'army'}. The computer leads it.`
    } else line = `${opponent.name} did not arrive. You face the computer: ${ai.name}.`
  }
  if (!(await ask.begin(what))) throw new Error('the siege did not start')
  if (line) say(line)
}

// ---- while the player is away -----------------------------------------------------------------------------------------

/** A raid that was held pays as a siege held; one that was lost takes nothing, for nobody was there. */
function payHeld(fresh: readonly DefenseReport[]): void {
  const sum = { gold: 0, essence: 0 }
  for (const r of fresh) {
    if (!r.held) continue
    const { earned } = siegePayout('defender', siegeResultOf(r), sum)
    sum.gold += earned.gold
    sum.essence += earned.essence
  }
  if (!sum.gold && !sum.essence) return
  const got = stage2.earn(sum, 'Held while away')
  say(got.gold || got.essence ? `Your defenders held: +${got.gold} gold, +${got.essence} essence.` : 'Your defenders held. Your vault is full.')
}

// ---- the walk ---------------------------------------------------------------------------------------------------------

/** The guide's own N key stands back for any open dialog, and the city it lies in is one: here it presses the button. */
function guideKey(e: KeyboardEvent): void {
  if (e.code !== 'KeyN' || e.repeat || e.ctrlKey || e.metaKey || e.altKey || !guide || stage2.isOpen) return
  const b = document.querySelector<HTMLButtonElement>('.ebgd-hint button:not([hidden])')
  if (!b?.getClientRects().length) return
  e.preventDefault()
  e.stopImmediatePropagation()
  b.click()
}

const walk: NonNullable<CityHost['walk']> = {
  begin(root, points) {
    const b = document.createElement('button')
    b.type = 'button'
    b.dataset.do = 'defense'
    b.textContent = 'Defense'
    b.addEventListener('click', () => void defense?.open())
    root.querySelector('[data-do="base"]')?.before(b)
    guide = createBaseGuide({
      get points() { return points() },
      faction: () => loadBasesSave().faction,
      openFactionPicker: () => openFactionPicker({ reduceMotion: host?.reduceMotion() }),
      reduceMotion: () => !!host?.reduceMotion(),
      parent: root,
    })
    window.addEventListener('keydown', guideKey, true)
    if (guideAgain) guide.restart()
    guideAgain = false
  },
  step: (dt, at) => guide?.update(dt, at),
  used: (zone) => guide?.used(zone),
  end() {
    window.removeEventListener('keydown', guideKey, true)
    guide?.destroy()
    guide = null
  },
}

function enterBase(f: FactionId, { fresh }: { fresh: boolean }): boolean {
  if (fresh) {
    freshProfile(stage2.load().cosmetics)
    storeDefense(newDefenseState(1 + Math.floor(Math.random() * 1e9)))
    guideAgain = true
  }
  // (no picture for a walk to be had: the base's own screen has every building as well)
  return city.open(f) || stage2.open('base')
}

const leaving = (): void => {
  if (document.hidden) mirror()
}

export const stage4 = {
  /** What `stage2.init` and `city.init` get from here. */
  hooks: {
    seek,
    // (no server tells how long others wait, so the gate promises nobody)
    gate: ((own) => (duelServer() ? { ...own, attack: { ...own.attack, waitSeconds: 31, aiAfterSeconds: 30 } } : own)) as NonNullable<Stage2Host['gate']>,
    /** Something here lies over the base or the city. (Under the closed curtain only until the match has begun to load.) */
    over: (): boolean => {
      const p = queue?.phase ?? 'closed'
      return (p !== 'closed' && p !== 'opening' && (p !== 'loading' || !!host?.idle())) || !!defense?.isOpen || !!guide?.practiceOpen || !!closeBackup
    },
    walk,
  },

  init(h: Stage4Host): void {
    host = h
    addStyles()
    const healed = heal()
    menu = mountBasesMenu(h.menu, {
      enterBase,
      openMode: (mode, faction) => h.openMode(mode, faction),
      openSettings: () => h.openSettings(),
      reduceMotion: () => h.reduceMotion(),
    })
    const b = document.createElement('button')
    b.type = 'button'
    b.className = 'ebs4-link'
    b.dataset.act = 'backup'
    b.textContent = 'Backup code'
    b.addEventListener('click', () => (closeBackup ??= openBackup(() => (closeBackup = null))))
    h.menu.querySelector('.ebmn-col')?.append(b)
    defense = createDefenseKeeper({
      faction: () => loadBasesSave().faction,
      level: () => loadBasesSave().base.level,
      camp: (f) => stage2.info().state.camps[f] ?? null,
      busy: h.busy,
      onReports: payHeld,
    })
    document.addEventListener('visibilitychange', leaving)
    window.addEventListener('pagehide', mirror)
    if (healed) say('Your base was damaged on this device and is back from its copy.')
  },

  /** The loading screen has lifted. */
  ready(): void {
    defense?.start()
  },

  /** Every frame, seconds. */
  update(dt: number): void {
    if ((beat += dt) < EVERY || !host?.idle()) return
    beat = 0
    mirror()
  },

  /** A match starts: the queue's curtain stays, it opens on it. */
  close(): void {
    defense?.close()
    closeBackup?.()
  },

  // ---- the siege's crowd ----
  crowd(crowd: Crowd, tier: SiegeTier, dt: number, camera: Parameters<CrowdBand['frame']>[3], draw: Parameters<CrowdBand['frame']>[4]): void {
    if (host) (band ??= new CrowdBand(host.gl())).frame(crowd, tier, dt, camera, draw)
  },
  crowdRest: (crowd: Crowd): void => band?.rest(crowd),

  dispose(): void {
    clearTimeout(noteT)
    note?.remove()
    document.removeEventListener('visibilitychange', leaving)
    window.removeEventListener('pagehide', mirror)
    closeBackup?.()
    queue?.destroy()
    guide?.destroy()
    defense?.destroy()
    host = queue = guide = defense = seeking = band = menu = null
  },

  /** For the test hook. */
  info: () => ({
    title: !!menu?.isOpen, queue: queue?.phase ?? 'closed', guide: guide?.step ?? null, practice: !!guide?.practiceOpen,
    defense: !!defense?.isOpen, unseen: defense?.unseen ?? 0, met, note: note?.isConnected ? note.textContent : null, crowd: band?.info() ?? null,
  }),
  openDefense: (view?: 'layout' | 'reports') => !!defense?.open(view),
  readout: (on?: boolean) => !!band?.readout(on),
}
