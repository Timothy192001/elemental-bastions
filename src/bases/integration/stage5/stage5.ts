// Stage 5 put together: visits to other players' bases, with everybody in them. The only place that joins its modules
// (visits, presence, voice, trading, arena-live, safety), and `stage5` the only thing of it `game.ts` calls: `init` once,
// `update` each frame, `close` when a match starts. README.md says what was decided and what waits for a server.
import type { MotionStage } from '../../../game/motion-stage.ts'
import { getAccount } from '../../../game/account-panel.ts'
import { duelServer } from '../../../net/config.ts'
import { SHOP_KEY } from '../../../shop/economy.ts'
import { getShop, readShop } from '../../../shop/store.ts'
import { openFactionPicker } from '../../factions/choice.ts'
import { loadBasesSave } from '../../factions/save/index.ts'
import { MASTERY } from '../../progression/mastery/index.ts'
import { createArenaLive, type ArenaLiveUi, type LivePlayer, type LiveReward } from '../../social/arena-live/index.ts'
import { PRESENCE } from '../../social/presence/index.ts'
import { createSafety, createSafetyPanel, friendState, safeName, type Safety, type SafetyPanel } from '../../social/safety/index.ts'
import { createTradePanel, goodsFromShop, type TradePanel } from '../../social/trading/index.ts'
import { NEIGHBOURS, neighbourSource, takeBaseSnapshot, type BaseSnapshot, type VisitSource } from '../../social/visits/index.ts'
import { CITY_SEED, city } from '../city-details/index.ts'
import { stage2 } from '../stage2/index.ts'
import { loadProfile, saveProfile } from '../stage2/profile.ts'
import { SOCIAL_TROUBLE, SocialClient } from './client.ts'
import { bookTrades, loadSocial, saveSocial, storedShop } from './keep.ts'
import { openBases, openPeople, type BaseRow } from './lists.ts'
import type { NoTrade, OutReason, Receipt, SocialVisitor } from './protocol.ts'
import { addStyles, button, make, note } from './styles.ts'
import { Tour } from './tour.ts'

export interface Stage5Host {
  menu: HTMLElement
  stage: MotionStage
  reduceMotion(): boolean
  /** at the main menu, with nothing starting */
  idle(): boolean
  /** the player's own base is being fought over right now */
  underSiege(): boolean
  /** the mixer's Voices bus; null before the first tap */
  voiceOut(): AudioNode | null
}

const OUT_NOTES: Readonly<Record<OutReason, string>> = {
  closed: 'That base has closed its gates.',
  full: `That base is full: ${PRESENCE.visitors} visitors at a time. Try again later.`,
  siege: 'That base is under siege. Try again later.',
}
const NO_TRADE: Readonly<Record<NoTrade, (name: string) => string>> = {
  no: (n) => `${n} does not want to trade now.`,
  busy: () => 'One of you is still busy with another trade.',
  gone: (n) => `${n} cannot be reached for a trade.`,
  late: () => 'That offer to trade has run out.',
}

let host: Stage5Host | null = null
let client: SocialClient | null = null
let safety: Safety | null = null
let safetyPanel: SafetyPanel | null = null
let trade: TradePanel | null = null
let list: ReturnType<typeof openBases> | null = null
let people: ReturnType<typeof openPeople> | null = null
let tour: Tour | null = null
let arena: ArenaLiveUi | null = null
/** the player lets visitors in, for as long as this page is open */
let gates = false
let sieged = false
let menuWas = false
/** the list was opened in the walkable base, so closing it leads back there */
let fromCity = false
/** frames until the walkable base opens again, 0 when it is not about to */
let home = 0
let asked = 0
const cards = new Map<string, HTMLElement>()
let cardBox: HTMLElement | null = null

const faction = () => loadBasesSave().faction
const myName = (): string => safeName(getAccount().name)
const looks = (): string[] => [...goodsFromShop(getShop()).looks]

/** The player's own base as others see it; null while the gates are shut. */
function mine(): BaseSnapshot | null {
  return gates && client ? takeBaseSnapshot(loadBasesSave(), { id: client.id, owner: myName(), seed: CITY_SEED, underSiege: sieged }) : null
}

// ---- the modules, made when they are first needed ---------------------------------------------------------------------

function hub(): SocialClient | null {
  const server = duelServer()
  if (!server) return null
  if (client) return client
  const made = (client = new SocialClient({
    server, secret: loadSocial().secret,
    who: () => ({ name: myName(), faction: faction() ?? 'stone', level: loadBasesSave().hero.level }),
    blocked: () => guard().state.blocked.map((b) => b.id),
    mine,
    onChange: changed,
    onOut(why) {
      tour?.leave()
      note(OUT_NOTES[why])
    },
    onFriend(from, news) {
      const was = friendState(guard().state, from.id)
      guard().receive(from, news)
      const is = friendState(guard().state, from.id)
      if (is !== was && is === 'in') note(`${safeName(from.name)} wants to be friends.`)
      if (is !== was && is === 'friends') note(`You and ${safeName(from.name)} are friends now.`)
    },
    onAsk: askCard,
    onNoTrade(from, why) {
      const name = nameOf(from)
      if (cards.has(from)) dropCard(from) // (they thought better of it)
      else note(NO_TRADE[why](name))
    },
    onTrade(link) {
      closePeople()
      for (const id of [...cards.keys()]) dropCard(id, true)
      if (!tour || !table().open(link)) link.send({ do: 'cancel' })
    },
    onOwed: book,
  }))
  return made
}

function guard(): Safety {
  if (safety) return safety
  const made = (safety = createSafety({ me: () => client?.id ?? 'me', tell: (to, news) => client?.friend(to, news) }))
  let before = new Set(made.state.blocked.map((b) => b.id))
  made.onChange(() => {
    const now = new Set(made.state.blocked.map((b) => b.id))
    const [on, off] = [[...now].filter((id) => !before.has(id)), [...before].filter((id) => !now.has(id))]
    before = now
    // (the hub ends whatever was going on between the two)
    if (on.length) client?.block(on, true)
    if (off.length) client?.block(off, false)
    for (const id of on) dropCard(id)
    if (on.length || off.length) tour?.hush()
    changed()
  })
  return made
}

const table = (): TradePanel => (trade ??= createTradePanel({}))

function openSafety(player?: { id: string; name: string }): void {
  // (a new one each time: it goes to the end of the page, over the list it was opened from)
  safetyPanel?.destroy()
  safetyPanel = createSafetyPanel({ safety: guard(), onClose: changed })
  if (player) safetyPanel.openPlayer(player)
  else safetyPanel.open()
}

// ---- trades -----------------------------------------------------------------------------------------------------------

/** Finished trades go into the shop's looks. Only what this device has really stored is reported as put down. */
function book(trades: readonly Receipt[]): string[] {
  try {
    const save = loadSocial()
    const was = storedShop(localStorage.getItem(SHOP_KEY))
    const { shop, done } = bookTrades(was, save.trades, trades)
    if (shop !== was) localStorage.setItem(SHOP_KEY, JSON.stringify(shop))
    if (!saveSocial({ ...save, trades: done })) return []
    readShop()
    return trades.map((t) => t.id)
  } catch {
    return []
  }
}

const nameOf = (id: string): string => client?.here.find((v) => v.id === id)?.name ?? 'That player'

function dropCard(id: string, say = false): void {
  cards.get(id)?.remove()
  if (cards.delete(id) && say) client?.decline(id)
}

function askCard(from: SocialVisitor): void {
  if (!tour || trade?.isOpen || arena?.isOpen || guard().refusal(from.id, 'trade')) return client?.decline(from.id)
  dropCard(from.id)
  if (!cardBox) document.body.append((cardBox = make('div', 'ebso-cards')))
  const card = make('div', 'ebso-card')
  card.setAttribute('role', 'alert')
  card.append(
    make('p', '', `${from.name} wants to trade`),
    button('Trade', () => {
      dropCard(from.id)
      client?.agree(from.id, looks())
    }, 'go'),
    button('No', () => dropCard(from.id, true)),
  )
  cards.set(from.id, card)
  cardBox.append(card)
}

// ---- the arena ----------------------------------------------------------------------------------------------------------

function openArena(): void {
  arena?.open()
}

function makeArena(social: SocialClient): ArenaLiveUi {
  const level = loadBasesSave().hero.level
  const me: LivePlayer = { id: social.id, name: myName(), faction: faction() ?? 'stone', level }
  return createArenaLive({
    channel: {
      me,
      others: () => social.here.map((v) => ({ id: v.id, name: v.name, faction: v.f, level: v.level })),
      send: (to, msg) => social.arenaSend(to, msg),
      listen: (got) => social.arenaListen(got),
    },
    onReward: pay,
    ledger: { read: () => loadSocial().arena, write: (l) => void saveSocial({ ...loadSocial(), arena: l }) },
    free: () => !!tour?.ready && !trade?.isOpen,
  })
}

/** Skill Points as the panel shows them: on the same meter as the arena doors' (the hero's insight). */
function pay(r: LiveReward): void {
  if (r.points <= 0) return
  const p = loadProfile(Date.now())
  const { perPoint, mostPoints } = MASTERY.insight
  saveProfile({ ...p, mastery: { ...p.mastery, insight: Math.min(perPoint * mostPoints, p.mastery.insight + r.points * perPoint) } })
}

// ---- the lists ----------------------------------------------------------------------------------------------------------

function changed(): void {
  const safe = safety?.state
  if (list) {
    const status = !client ? '' : client.state === 'joining' ? 'Looking for other players.' : client.trouble ? SOCIAL_TROUBLE[client.trouble] : ''
    const rows = client?.bases?.map(({ base, n }): BaseRow => ({
      id: base.id, owner: base.owner, faction: base.faction, level: base.level, more: `${n} of ${PRESENCE.visitors} visitors`,
      friend: !!safe && friendState(safe, base.id) === 'friends',
      shut: base.underSiege ? 'under siege' : n >= PRESENCE.visitors ? 'full' : undefined,
    }))
    rows?.sort((a, b) => Number(b.friend) - Number(a.friend) || Number(!!a.shut) - Number(!!b.shut) || a.owner.localeCompare(b.owner))
    list.show({
      status, gates: client ? (gates ? 'open' : 'shut') : null, players: rows ?? null,
      requests: safe?.friends.filter((f) => f.state === 'in').length ?? 0,
      outposts: NEIGHBOURS.map((b) => ({ id: b.id, owner: b.owner, faction: b.faction, level: b.level, more: 'always open' })),
    })
  }
  if (tour && client) {
    tour.roster(client.here)
    // (a card from somebody who has gone answers itself)
    for (const id of [...cards.keys()]) if (!client.here.some((v) => v.id === id)) dropCard(id)
  }
  people?.show((client?.here ?? []).map((v) => ({
    id: v.id, name: v.name, faction: v.f, level: v.level,
    more: [v.host ? 'Owner' : '', safe && friendState(safe, v.id) === 'friends' ? 'Friend' : ''].filter(Boolean).join(', '),
  })))
}

function closePeople(): void {
  people?.close()
  people = null
}

function openPeopleList(): void {
  people ??= openPeople({
    onClose: closePeople,
    onTrade(id) {
      const no = guard().refusal(id, 'trade')
      if (no) return note(no)
      client?.ask(id, looks())
      note(`You asked ${nameOf(id)} to trade.`)
    },
    onPlayer: (id) => openSafety({ id, name: nameOf(id) }),
    onSafety: () => openSafety(),
  })
  changed()
}

/** The connection is held while anything needs it. */
function sync(): void {
  if (list || tour || gates) hub()?.connect()
  else client?.close()
}

/** `again`: a visit has ended, and the way back is still the one it began with. */
function openList(again = false): boolean {
  if (list || tour || home || !host?.idle() || stage2.isOpen) return false
  if (!faction()) {
    openFactionPicker({ reduceMotion: host.reduceMotion() })
    return false
  }
  fromCity = city.isOpen || (again && fromCity)
  city.close()
  cover()
  list = openBases({
    onClose: closeList,
    onVisit: visit,
    onGates(open) {
      gates = open
      client?.publish()
      changed()
    },
    onOwn: () => client && visit(client.id),
    onSafety: () => openSafety(),
  })
  sync()
  asked = 0
  changed()
  return true
}

function closeList(): void {
  if (!list) return
  list.close()
  list = null
  // (in the frame after next: the features see to it in the one between, as after every visit, that they do not listen to
  // the drawing twice, or the base cannot be built)
  if (fromCity) home = 2
  else uncover()
  sync()
}

// (the menu under it need not draw its fighter meanwhile: src/hub)
function cover(): void {
  menuWas = host!.menu.hidden
  host!.menu.hidden = true
}
const uncover = (): void => void (host && (host.menu.hidden = menuWas))

// ---- a visit ------------------------------------------------------------------------------------------------------------

function visit(id: string): boolean {
  const f = faction()
  if (tour || home || !f || !host?.idle()) return false
  const outpost = NEIGHBOURS.some((b) => b.id === id)
  const social = outpost ? null : client
  if (!outpost && !social) return false
  const source: VisitSource = outpost ? neighbourSource : id === social!.id ? { load: async () => mine() } : social!.source
  if (list) {
    list.close()
    list = null
  } else cover()
  const h = host
  try {
    tour = new Tour({
      server: duelServer(), stage: h.stage, voiceOut: h.voiceOut, name: myName, faction: f, source, social, secret: social ? loadSocial().secret : '',
      atPeace: () => h.idle(),
      blocked: () => guard().state.blocked.map((b) => b.id),
      onVoiceBlock: (who, on) => void (on ? guard().block(who) : guard().unblock(who.id)),
      covered: () => !!people || !!trade?.isOpen || !!safetyPanel?.isOpen || !!arena?.isOpen,
      resting: () => !!arena?.isOpen || !!trade?.isOpen || !!safetyPanel?.isOpen,
      onPeople: openPeopleList, onArena: openArena,
      onThere() {
        if (social) arena = makeArena(social)
        changed()
      },
      onEnd(why) {
        endTour()
        if (why) note(why)
        uncover()
        // back to where the visit was chosen
        if (!openList(true)) sync()
      },
    })
  } catch (e) {
    console.error('visit', e)
    uncover()
    return false
  }
  sync()
  tour.begin(id)
  return true
}

function endTour(): void {
  tour?.dispose()
  tour = null
  arena?.destroy()
  arena = null
  closePeople()
  trade?.close()
  safetyPanel?.close()
  for (const id of [...cards.keys()]) dropCard(id, true)
}

export const stage5 = {
  init(h: Stage5Host): void {
    host = h
    addStyles()
    const foot = document.querySelector('.ebhub-foot')
    if (foot && !foot.querySelector('[data-do="visit"]')) {
      const b = make('button', '', 'Visit Bases')
      b.type = 'button'
      b.dataset.do = 'visit'
      b.addEventListener('click', () => void openList())
      ;(foot.querySelector('[data-do="city"]') ?? foot.querySelector('.ebhub-els'))?.after(b)
    }
    const title = h.menu.querySelector('.ebmn-col')
    if (title) {
      // (the same quiet line as the Backup code's: Stage 4's class)
      const b = make('button', 'ebs4-link', 'Visit Bases')
      b.type = 'button'
      b.dataset.act = 'visit'
      b.addEventListener('click', () => void openList())
      // one row for the two
      const row = make('div', 'ebso-links')
      row.append(b)
      const backup = title.querySelector('[data-act="backup"]')
      if (backup) row.append(backup)
      title.append(row)
    }
    window.addEventListener('online', () => {
      sync()
      tour?.presence?.wake()
    })
  },

  /** The city's own top bar gets a door as well: called as its gates open. */
  cityDoor(root: HTMLElement): void {
    const b = make('button', '', 'Visit')
    b.type = 'button'
    b.dataset.do = 'visit'
    b.setAttribute('aria-label', 'Visit other bases')
    b.addEventListener('click', () => void openList())
    root.querySelector('.ebct-top [data-do="base"]')?.before(b)
  },

  /** Every frame, seconds. */
  update(dt: number): void {
    if (home && --home === 0) {
      uncover()
      city.open()
    }
    const siege = !!host?.underSiege()
    if (siege !== sieged) {
      sieged = siege
      if (gates) client?.publish()
    }
    if (arena?.isOpen) closePeople() // (a challenge that was accepted opens it by itself)
    tour?.update(dt)
    // the list is asked for anew while somebody looks at it
    if (!list || client?.state !== 'on') return void (asked = 0)
    asked -= dt
    if (asked > 0) return
    asked = 5
    client.list()
  },

  /** A match starts: everybody goes home. Open gates stay open. */
  close(): void {
    if (!list && !tour && !home) return
    home = 0
    if (list) {
      list.close()
      list = null
    }
    safetyPanel?.close()
    endTour()
    uncover()
    sync()
  },

  /** The list or a visit covers the page: the game draws nothing under it. */
  get isOpen(): boolean {
    return !!list || !!tour
  },
  /** Only buttons are on the screen: the controller walks them. */
  get buttons(): boolean {
    return !!list || !!people || !!trade?.isOpen || !!safetyPanel?.isOpen || !!arena?.isOpen
  },

  // ---- for the test hooks and tools/shots/stage5.cjs
  open: (): boolean => openList(),
  visit,
  leave: (): void => tour?.leave(),
  info: () => ({
    list: !!list, id: client?.id ?? null, state: client?.state ?? 'off', trouble: client?.trouble ?? null, gates,
    bases: client?.bases?.map((b) => ({ id: b.base.id, owner: b.base.owner, n: b.n })) ?? null,
    here: client?.here.map((v) => ({ id: v.id, name: v.name, pid: v.pid, host: v.host })) ?? [],
    tour: tour?.info() ?? null, people: !!people, trading: !!trade?.isOpen, arena: !!arena?.isOpen, asks: [...cards.keys()],
    friends: safety?.state.friends.map((f) => [f.name, f.state]) ?? [], blocked: safety?.state.blocked.map((b) => b.name) ?? [],
    looks: looks(),
  }),
  hold(on: boolean): void {
    if (tour) tour.held = on
  },
  /** Lets time pass at once; draws one frame at its end if asked. */
  run(seconds: number, draw = false): void {
    for (let t = 0; t < seconds && tour; t += 1 / 30) tour.step(1 / 30, false)
    if (draw) tour?.draw()
  },
  warp: (x: number, z: number, yaw = 0): void => tour?.warp(x, z, yaw),
}

