// The campaign map (prefix ebsc-): four lands round the player's War Gate, three missions along each road, what the
// chosen one asks and pays, and the base looks won so far. Rules in campaignMissions.ts, storage in campaignSave.ts.
import { FACTION_COLORS, FACTION_IDS, FACTION_NAMES, type FactionId } from '../../core/index.ts'
import { art, decor, icon } from './campaignArt.ts'
import { BASE_LOOKS, LOOK_SLOTS, SLOT_NAMES, baseLookOf, type BaseLook } from './campaignLooks.ts'
import {
  MISSIONS, MOST_STARS, REGIONS, STAR_IDS, TIERS, TIER_NAMES, campaignWon, clock, missionFacts, missionLock, missionOf,
  nextMission, regionStars, starCount, starText, starsHeld, type CampaignMission, type MissionId, type MissionTier, type SiegePreset, type StarId,
} from './campaignMissions.ts'
import {
  collectOwed, hasLook, isOwed, loadCampaign, owedText, saveCampaign, toggleLook, type CampaignSave, type CampaignVault,
} from './campaignSave.ts'
import { addCampaignStyles } from './campaignStyles.ts'

export interface CampaignMapProps {
  /** Start this siege: the player attacks `preset`. The map has closed already. Tell `finishMission` how it ended. */
  onLaunch: (preset: SiegePreset, mission: CampaignMission) => void
  /** Closed without starting anything. */
  onClose?: () => void
  /** Where rewards are paid; without it they stay owed. */
  vault?: CampaignVault
  /** Why nobody can march now ("Train fighters first"); null when they can. */
  blocked?: () => string | null
  /** A base look was put up or taken down: `campaignPalette()` has changed. */
  onLook?: () => void
  /** Where the map goes; the page's body by default. */
  parent?: HTMLElement
}

export interface CampaignMap {
  /** `faction` is the player's. Without a `mission` the next one to take is shown. */
  open(faction: FactionId, mission?: MissionId): void
  close(): void
  readonly isOpen: boolean
  /** The mission shown. */
  readonly mission: MissionId
  /** Takes it off the page for good. */
  destroy(): void
}

/** Where a road's three stops lie, in percent of the map, in the top left land; the other lands mirror it. */
const STOPS: Readonly<Record<MissionTier, readonly [number, number]>> = { outpost: [39, 34], keep: [24, 38], citadel: [10, 24] }
const CORNER: Readonly<Record<FactionId, readonly [boolean, boolean]>> = { gale: [false, false], flame: [true, false], tide: [false, true], stone: [true, true] }
const LAND = 'M49 49C48 35 50 19 48 5C35 1 15 3 5 8C1 21 4 36 4 48C20 51 35 48 49 49Z'

const mirror = (f: FactionId, [x, y]: readonly [number, number]): [number, number] => [CORNER[f][0] ? 100 - x : x, CORNER[f][1] ? 100 - y : y]
const css = (n: number): string => `#${n.toString(16).padStart(6, '0')}`

const starRow = (held: readonly StarId[]): string => STAR_IDS.map((s) => icon.star(held.includes(s))).join('')

function reward(m: CampaignMission, star: StarId): string {
  if (star === 'win') return owedText({ ...m.loot, shards: 0 })
  if (star === 'swift') return owedText({ gold: 0, essence: 0, shards: m.shards })
  return baseLookOf(m.look)!.name
}

export function createCampaignMap(props: CampaignMapProps): CampaignMap {
  addCampaignStyles()
  let isOpen = false
  let own: FactionId = 'stone'
  let save: CampaignSave = loadCampaign()
  let shown: CampaignMission = MISSIONS[0]
  let view: 'map' | 'looks' = 'map'
  let returnFocus: HTMLElement | null = null

  const root = document.createElement('div')
  root.className = 'ebsc-root'
  root.hidden = true
  root.setAttribute('role', 'dialog')
  root.setAttribute('aria-modal', 'true')
  root.setAttribute('aria-label', 'Siege campaign')
  root.innerHTML = `
    <div class="ebsc-head"><h2>Siege Campaign</h2><p class="ebsc-total"></p>
      <button type="button" data-do="view"></button><button type="button" data-do="back">Back</button></div>
    <p class="ebsc-say" role="status"></p>
    <div class="ebsc-body">
      <div class="ebsc-map" role="group" aria-label="Campaign map">${mapArt()}</div>
      <section class="ebsc-panel" aria-label="Mission"><div class="ebsc-info" aria-live="polite"></div>
        <div class="ebsc-foot"><p class="ebsc-why"></p><button type="button" class="ebsc-go" data-do="launch">Lay Siege</button></div></section>
    </div>
    <div class="ebsc-looks" hidden></div>`
  ;(props.parent ?? document.body).append(root)

  const find = <T extends HTMLElement = HTMLElement>(sel: string): T => root.querySelector<T>(sel)!
  const total = find('.ebsc-total')
  const say = find('.ebsc-say')
  const body = find('.ebsc-body')
  const info = find('.ebsc-info')
  const why = find('.ebsc-why')
  const go = find<HTMLButtonElement>('.ebsc-go')
  const looks = find('.ebsc-looks')
  const swap = find<HTMLButtonElement>('[data-do="view"]')
  const nodes = new Map(MISSIONS.map((m) => [m.id, find<HTMLButtonElement>(`[data-mission="${m.id}"]`)]))

  function mapArt(): string {
    const lands = FACTION_IDS.map((f) => {
      const [flipX, flipY] = CORNER[f]
      return `<path class="ebsc-land" style="--c:${css(FACTION_COLORS[f].main)}" d="${LAND}" transform="matrix(${flipX ? -1 : 1} 0 0 ${flipY ? -1 : 1} ${flipX ? 100 : 0} ${flipY ? 100 : 0})"/>`
    }).join('')
    const roads = MISSIONS.map((m) => {
      const at = TIERS.indexOf(m.tier)
      const [x0, y0] = at ? mirror(m.faction, STOPS[TIERS[at - 1]]) : [50, 50]
      const [x1, y1] = mirror(m.faction, STOPS[m.tier])
      // (each leg swings a little to one side, the next one back)
      const bend = (at % 2 ? 1 : -1) * 3
      return `<path class="ebsc-road" data-road="${m.id}" d="M${x0} ${y0}Q${(x0 + x1) / 2 + bend} ${(y0 + y1) / 2 - bend} ${x1} ${y1}"/>`
    }).join('')
    const places = FACTION_IDS.map((f) => {
      const at = (p: readonly [number, number]): string => { const [x, y] = mirror(f, p); return `left:${x}%;top:${y}%` }
      return `<div class="ebsc-region" style="${at([32, 9])};--c:${css(FACTION_COLORS[f].accent)}"><b>${REGIONS[f]}</b><span data-region="${f}"></span></div>`
        + ([[8, 43], [44, 19]] as const).map((p) => `<i class="ebsc-decor" style="${at(p)};--c:${css(FACTION_COLORS[f].accent)}" aria-hidden="true">${decor[f]}</i>`).join('')
        + TIERS.map((t) => `<button type="button" class="ebsc-node ${t}" data-mission="${f}-${t}" style="${at(STOPS[t])};--c:${css(FACTION_COLORS[f].main)};--a:${css(FACTION_COLORS[f].accent)}"></button>`).join('')
    }).join('')
    return `<svg class="ebsc-ground" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${lands}${roads}</svg>
      <div class="ebsc-home" aria-hidden="true">${art.gate}<span>Your gate</span></div>${places}`
  }

  // ---- painting ----

  function paint(): void {
    const stars = starCount(save.stars)
    total.innerHTML = `${icon.star(true)}<span>${stars} of ${MOST_STARS}</span>`
    total.setAttribute('aria-label', `${stars} of ${MOST_STARS} stars`)
    swap.textContent = view === 'map' ? 'Base looks' : 'Map'
    body.hidden = view !== 'map'
    looks.hidden = view === 'map'
    say.textContent = isOwed(save.owed) ? `Your base has no room for all of it yet. Kept for you: ${owedText(save.owed)}.`
      : campaignWon(save.stars) && stars < MOST_STARS ? 'All four lands are taken. The missing stars are still out there.' : say.textContent
    if (view === 'looks') return paintLooks()
    for (const m of MISSIONS) {
      const held = starsHeld(save.stars, m.id)
      const lock = missionLock(save.stars, m)
      const state = held.length ? 'taken' : lock ? 'locked' : 'open'
      const b = nodes.get(m.id)!
      b.dataset.state = state
      b.setAttribute('aria-pressed', String(m === shown))
      b.setAttribute('aria-label', `${m.name}, ${TIER_NAMES[m.tier]}, ${lock ? 'locked' : `${held.length} of ${STAR_IDS.length} stars`}`)
      b.innerHTML = `<span class="ebsc-pin">${state === 'locked' ? icon.lock : art[m.tier]}</span><span class="ebsc-stars">${lock ? '' : starRow(held)}</span>`
      root.querySelector(`[data-road="${m.id}"]`)!.setAttribute('data-state', state)
    }
    for (const f of FACTION_IDS) find(`[data-region="${f}"]`).textContent = `${regionStars(save.stars, f)} / ${TIERS.length * STAR_IDS.length}`
    paintMission()
  }

  function paintMission(): void {
    const m = shown
    const held = starsHeld(save.stars, m.id)
    const f = missionFacts(m)
    const best = save.best[m.id]
    const panel = find('.ebsc-panel')
    panel.style.setProperty('--c', css(FACTION_COLORS[m.faction].main))
    panel.style.setProperty('--a', css(FACTION_COLORS[m.faction].accent))
    info.innerHTML = `
      <p class="ebsc-kicker">${FACTION_NAMES[m.faction]} \u00b7 ${TIER_NAMES[m.tier]} \u00b7 ${MISSIONS.indexOf(m) + 1} of ${MISSIONS.length}</p>
      <h3>${m.name}</h3>
      <p>${m.text}${m.faction === own ? ' Its lord is of your own faction, and wants your gate.' : ''}</p>
      <ul class="ebsc-goals">${STAR_IDS.map((s) => `<li class="${held.includes(s) ? 'won' : ''}">${icon.star(held.includes(s))}<span>${starText(m, s)}<small>${held.includes(s) ? 'Won: ' : ''}${reward(m, s)}</small></span></li>`).join('')}</ul>
      <dl><div><dt>Garrison</dt><dd>${f.soldiers} soldiers</dd></div><div><dt>Walls</dt><dd>Level ${f.walls}</dd></div>
        <div><dt>Turrets</dt><dd>${f.turrets}, level ${f.turretLevel}</dd></div><div><dt>Stance</dt><dd>${f.stance}</dd></div>
        ${best ? `<div><dt>Your best time</dt><dd>${clock(best)}</dd></div>` : ''}</dl>`
    info.scrollTop = 0
    const no = missionLock(save.stars, m) ?? props.blocked?.() ?? null
    why.textContent = no ? `${no}.` : ''
    go.disabled = no !== null
    go.textContent = held.length ? 'Siege Again' : 'Lay Siege'
  }

  function paintLooks(): void {
    const card = (l: BaseLook): string => {
      const has = hasLook(save.stars, l.id)
      const on = save.worn[l.slot] === l.id
      const colors = Object.values(l.palette).map((c) => `<i style="background:${css(c as number)}"></i>`).join('')
      return `<li class="${has ? '' : 'locked'}"><span class="ebsc-swatch" aria-hidden="true">${colors}</span><span class="ebsc-name"><b>${l.name}</b>
        ${has ? '' : `<small>Third star of ${missionOf(l.id)!.name}</small>`}</span>
        ${has ? `<button type="button" data-look="${l.id}" aria-pressed="${on}" aria-label="${l.name}, ${on ? 'take down' : 'put up'}">${on ? 'Take down' : 'Put up'}</button>` : icon.lock}</li>`
    }
    looks.innerHTML = `<p>Colors for your walkable city, won with the third star of each mission. One of each kind can be up.</p>
      <div class="ebsc-slots">${LOOK_SLOTS.map((slot) => `<section><h3>${SLOT_NAMES[slot]}</h3><ul>${BASE_LOOKS.filter((l) => l.slot === slot).map(card).join('')}</ul></section>`).join('')}</div>`
  }

  // ---- hands ----

  function select(m: CampaignMission): void {
    shown = m
    paint()
  }

  function click(e: MouseEvent): void {
    e.stopPropagation()
    const b = (e.target as Element).closest<HTMLButtonElement>('button')
    if (!b || !isOpen) return
    const { mission, look } = b.dataset
    if (mission) return select(missionOf(mission)!)
    if (look) {
      save = toggleLook(loadCampaign(), look as BaseLook['id'])
      say.textContent = saveCampaign(save) ? '' : 'This device does not keep saves: it lasts until the page closes.'
      paint()
      find(`[data-look="${look}"]`).focus({ preventScroll: true })
      props.onLook?.()
    } else if (b.dataset.do === 'back') leave()
    else if (b.dataset.do === 'view') {
      view = view === 'map' ? 'looks' : 'map'
      paint()
    } else if (b.dataset.do === 'launch') launch()
  }

  function launch(): void {
    // (another page may have changed things since it was painted)
    save = loadCampaign()
    if (missionLock(save.stars, shown) || props.blocked?.()) return paint()
    const m = shown
    shut()
    props.onLaunch({ ...m.preset }, m)
  }

  function leave(): void {
    if (!isOpen) return
    shut()
    props.onClose?.()
  }

  // On window, before the game's own listeners; only there while open, so the game gets its keys back.
  function onKey(e: KeyboardEvent): void {
    if (e.ctrlKey || e.metaKey || e.altKey) return
    e.stopImmediatePropagation()
    // a key still down from opening the map must not choose
    if (e.repeat && (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape')) return e.preventDefault()
    if (e.key === 'Escape') {
      e.preventDefault()
      if (view === 'map') return leave()
      swap.click()
      swap.focus()
    } else if (e.key === 'Tab') {
      const stops = [...root.querySelectorAll<HTMLButtonElement>('button:enabled')].filter((b) => b.getClientRects().length)
      const at = stops.indexOf(document.activeElement as HTMLButtonElement)
      e.preventDefault()
      stops[at < 0 ? 0 : (at + (e.shiftKey ? stops.length - 1 : 1)) % stops.length].focus()
    } else if (e.key.startsWith('Arrow') && view === 'map') {
      e.preventDefault()
      step(e.key)
    }
  }

  /** The arrow keys go to the nearest mission that way. */
  function step(key: string): void {
    const place = (m: CampaignMission): [number, number] => mirror(m.faction, STOPS[m.tier])
    const [x, y] = place(shown)
    const [dx, dy] = key === 'ArrowLeft' ? [-1, 0] : key === 'ArrowRight' ? [1, 0] : key === 'ArrowUp' ? [0, -1] : [0, 1]
    let to: CampaignMission | null = null
    let least = Infinity
    for (const m of MISSIONS) {
      const [mx, my] = place(m)
      const along = (mx - x) * dx + (my - y) * dy
      const aside = Math.abs((mx - x) * dy) + Math.abs((my - y) * dx)
      if (along > 1 && along + aside * 1.5 < least) {
        least = along + aside * 1.5
        to = m
      }
    }
    if (!to) return
    select(to)
    nodes.get(to.id)!.focus({ preventScroll: true })
  }

  function shut(): void {
    isOpen = false
    window.removeEventListener('keydown', onKey, true)
    root.hidden = true
    if (returnFocus?.isConnected) returnFocus.focus({ preventScroll: true })
    returnFocus = null
  }

  root.addEventListener('click', click)
  // nothing done on this screen reaches the game underneath
  for (const type of ['pointerdown', 'pointermove', 'pointerup', 'mousedown', 'mousemove', 'mouseup', 'touchstart', 'touchmove', 'touchend', 'wheel', 'contextmenu']) {
    root.addEventListener(type, (e) => e.stopPropagation(), { passive: true })
  }

  return {
    open(faction, mission) {
      if (isOpen) return
      isOpen = true
      own = faction
      view = 'map'
      const paid = props.vault ? owedText(collectOwed(props.vault)) : ''
      say.textContent = paid && `Now in your base: ${paid}.`
      save = loadCampaign()
      shown = missionOf(mission) ?? nextMission(save.stars)
      if (document.pointerLockElement) document.exitPointerLock()
      returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
      root.hidden = false
      paint()
      window.addEventListener('keydown', onKey, true)
      ;(go.disabled ? nodes.get(shown.id)! : go).focus({ preventScroll: true })
    },
    close: leave,
    get isOpen() { return isOpen },
    get mission() { return shown.id },
    destroy() {
      if (isOpen) shut()
      root.remove()
    },
  }
}
