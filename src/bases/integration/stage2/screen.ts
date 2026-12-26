// "Your Base" (prefix ebst-): the progression bar on top, and tabs for the grounds (the four building screens),
// upgrades, skills, gear and looks. It draws a profile and says what was pressed; what that does is the host's.
import { LOADOUT_PLACES, canEquip, tierOf } from '../../blacksmith/crafting/index.ts'
import { FACTION_COLORS, FACTION_NAMES, type FactionId } from '../../core/index.ts'
import { BUILDING_IDS, BUILDING_NAMES, MAX_LEVEL, getUpgradeCost, upgradeBlock, type BuildingId } from '../../economy/upgrades/index.ts'
import type { BuildingId as GroundId } from '../../hub/index.ts'
import { leagueFor } from '../../matchmaking/rating/index.ts'
import {
  KIND_NAMES, LOOK_SLOTS, SHARD_REWARDS, SLOT_OF, isEquipped, isUnlocked, looksOf, lookStatus, type CosmeticLook, type LookKind,
} from '../../progression/cosmetics/index.ts'
import { levelProgress, skillPoints, xpToNext } from '../../progression/mastery/index.ts'
import { BRANCH_NAMES, SKILL_BRANCHES, SKILL_TREES, unlockBlock, type SkillBranch } from '../../progression/skills/index.ts'
import { createProgressHud, type ProgressHud } from '../../ui/progress-hud/index.ts'
import { troopTotal } from '../../army/roster/index.ts'
import type { Profile } from './profile.ts'
import { campOf, extrasFor, forgeTier, gearEffects, gearOwner, hudState, loadoutOf, openRanks, quoteExtra, skillsOf } from './rules.ts'
import { addStyles } from './styles.ts'
import { PLACE_NAMES, bonusText, buildingText, costText, craftBlockText, effectText, pieceName, unlockBlockText, upgradeBlockText } from './words.ts'

export type TabId = 'grounds' | 'upgrades' | 'skills' | 'gear' | 'looks'
const TABS: Readonly<Record<TabId, string>> = { grounds: 'Grounds', upgrades: 'Upgrades', skills: 'Skills', gear: 'Gear', looks: 'Looks' }

/** What a button asks for. */
export type BaseAct =
  | { do: 'enter'; place: GroundId }
  | { do: 'upgrade'; id: BuildingId }
  | { do: 'learn'; id: string }
  | { do: 'unlearn'; branch: SkillBranch }
  | { do: 'craft'; id: string }
  | { do: 'carry'; place: (typeof LOADOUT_PLACES)[number]; id: string }
  | { do: 'buy' | 'wear' | 'take-off'; id: string }

export interface BaseView {
  profile: Profile
  faction: FactionId
  shards: number
}

export interface BaseScreenHost {
  view(): BaseView
  act(a: BaseAct): void
  onClose(): void
  /** Another screen or the queue lies on top: the keys are its. */
  covered(): boolean
  reduceMotion(): boolean
}

export interface BaseScreen {
  open(tab?: TabId): void
  close(): void
  /** Draw what changed; `say` puts a line up until the next one. */
  refresh(say?: string): void
  readonly isOpen: boolean
  readonly tab: TabId
  destroy(): void
}

type Kid = Node | string | false | null | undefined
function h<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, ...kids: Kid[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  for (const k of kids) if (k) e.append(k)
  return e
}

/** Milliseconds after a button was paid on in which it takes no other press: a second tap of the same finger. */
const TWICE = 450

const HELD_BACK = ['pointerdown', 'pointermove', 'pointerup', 'mousedown', 'mousemove', 'mouseup', 'touchstart', 'touchmove', 'touchend', 'wheel', 'contextmenu', 'click']

export function createBaseScreen(host: BaseScreenHost): BaseScreen {
  addStyles(document)
  let tab: TabId = 'grounds'
  let hud: ProgressHud | null = null
  let returnFocus: HTMLElement | null = null
  let acts = new Map<string, BaseAct>()
  let drawn = ''
  /** when a button (by what it asks for) was last paid on */
  const paid = new Map<string, number>()

  const root = h('div', 'ebst-root')
  root.hidden = true
  root.setAttribute('role', 'dialog')
  root.setAttribute('aria-modal', 'true')
  root.setAttribute('aria-label', 'Your base')
  const title = h('h2', '')
  const tabs = h('div', 'ebst-tabs')
  tabs.setAttribute('role', 'tablist')
  const tabOf = {} as Record<TabId, HTMLButtonElement>
  for (const id of Object.keys(TABS) as TabId[]) {
    const b = h('button', '', TABS[id])
    b.type = 'button'
    b.setAttribute('role', 'tab')
    b.addEventListener('click', () => show(id))
    tabs.append((tabOf[id] = b))
  }
  const leave = h('button', 'ebst-leave', 'Main menu')
  leave.type = 'button'
  leave.addEventListener('click', () => close())
  const said = h('p', 'ebst-say')
  said.setAttribute('role', 'status')
  const main = h('div', 'ebst-main')
  main.tabIndex = -1
  main.setAttribute('role', 'tabpanel')
  root.append(h('div', 'ebst-top', title, tabs, leave), said, main)
  document.body.append(root)

  main.addEventListener('click', (e) => {
    const key = (e.target as HTMLElement).closest<HTMLElement>('[data-act]')?.dataset.act ?? ''
    const a = acts.get(key)
    // (when the finger tapped, not when a slow phone got round to it: the button has been drawn anew by then)
    if (!a || e.timeStamp - (paid.get(key) ?? -Infinity) < TWICE) return
    const had = host.view().profile.wallet
    host.act(a)
    const has = host.view().profile.wallet
    if (has.gold < had.gold || has.essence < had.essence) paid.set(key, e.timeStamp)
  })
  for (const type of HELD_BACK) root.addEventListener(type, (e) => e.stopPropagation(), { passive: true })

  /** A button that asks for `a`; off (and why) when `block` says so. */
  function button(text: string, a: BaseAct, on = true, cls = 'ebst-do'): HTMLButtonElement {
    const b = h('button', cls, text)
    b.type = 'button'
    b.disabled = !on
    const key = Object.values(a).join(':')
    b.dataset.act = key
    acts.set(key, a)
    return b
  }

  const card = (on: boolean, ...kids: Kid[]): HTMLElement => h('article', on ? 'ebst-card on' : 'ebst-card', ...kids)
  const row = (text: string, b: Kid): HTMLElement => h('div', 'ebst-row', h('span', '', text), b)

  function grounds({ profile: p, faction: f }: BaseView): Kid[] {
    const army = openRanks(p, f)
    const waiting = campOf(p, f).queue.length
    const place = (id: GroundId, name: string, line: string, now: string): HTMLElement => {
      const b = button('', { do: 'enter', place: id }, true, 'ebst-place')
      b.append(h('strong', '', name), h('span', '', line), h('em', '', now))
      return b
    }
    return [h('div', 'ebst-grid places',
      place('army', 'Training Ground', 'Train soldiers for your army.', `${troopTotal(army.troops)} ready${waiting ? `, ${waiting} in training` : ''}`),
      place('blacksmith', 'Blacksmith', 'Forge weapons, gadgets and armor.', `Forges up to tier ${forgeTier(p)}`),
      place('arena', 'Arena', 'Duels and Free Training for Mastery XP.', `Hero level ${p.mastery.level}`),
      place('war-gate', 'War Gate', 'Attack or defend for gold, essence and trophies. Until base sieges open, an attack is fought as Bastion Siege, a defense as Last Stand.', `${p.rating.rating} trophies, ${leagueFor(p.rating.rating).name}`),
    )]
  }

  function upgrades({ profile: p }: BaseView): Kid[] {
    return [h('p', '', 'The vault, the Blacksmith and the Training Ground work at once. Walls and turrets will stand in the field when base sieges open.'),
      h('div', 'ebst-grid two', ...BUILDING_IDS.map((id) => {
      const level = p.levels[id]
      const cost = getUpgradeCost(id, level + 1)
      const block = upgradeBlock({ levels: p.levels, resources: p.wallet }, id)
      return card(false,
        h('b', '', `${BUILDING_NAMES[id]}, level ${level}`),
        h('p', '', `Now ${buildingText(id, level)}.`),
        cost && h('p', '', `Level ${level + 1}: ${buildingText(id, level + 1)}.`),
        block && h('p', '', upgradeBlockText(block)),
        level < MAX_LEVEL && row(cost ? costText(cost) : '', button('Upgrade', { do: 'upgrade', id }, !block)))
    }))]
  }

  function skills({ profile: p, faction: f }: BaseView): Kid[] {
    const s = skillsOf(p, f)
    const m = p.mastery
    const meter = h('div', 'ebst-meter', h('i', ''))
    meter.querySelector('i')!.style.width = `${Math.round(levelProgress(m) * 100)}%`
    const need = xpToNext(m.level)
    return [
      h('div', 'ebst-group',
        h('p', '', `Hero level ${m.level}${need ? `, ${m.xp} of ${need} XP to the next` : ''}. ${skillPoints(m)} Skill Points to spend, in any faction's tree. In fights from your base, moves in this tree work once you have learned them.`),
        meter),
      h('div', 'ebst-grid three', ...SKILL_BRANCHES.map((branch) => {
        const nodes = SKILL_TREES[f].filter((x) => x.branch === branch)
        const back = button('Take back', { do: 'unlearn', branch }, nodes.some((x) => s.unlocked.includes(x.id)), '')
        return h('section', 'ebst-group', h('div', 'ebst-bar', h('h3', '', BRANCH_NAMES[branch]), back),
          h('div', 'ebst-grid', ...nodes.map((x) => {
            const block = unlockBlock(x.id, s)
            const has = block === 'already'
            const why = block && !has ? unlockBlockText(block, x, s.unlocked) : ''
            const adds = bonusText(x)
            return card(has, h('b', '', x.name), h('p', '', x.text), adds && h('p', '', adds), why && h('p', '', why),
              row(has ? 'Learned' : `${x.cost} point${x.cost > 1 ? 's' : ''}`, !has && button('Learn', { do: 'learn', id: x.id }, !block)))
          })))
      })),
    ]
  }

  function gear({ profile: p, faction: f }: BaseView): Kid[] {
    const owner = gearOwner(p, f)
    const worn = loadoutOf(p, f)
    const own = Object.keys(owner.gear)
    const fx = gearEffects(p, f)
    return [
      h('p', '', `The hero's gear: ${effectText(fx.hero)}. The army's: ${effectText(fx.army)}. It counts in fights from your base (endurance once base sieges open).`),
      h('section', 'ebst-group', h('h3', '', 'Carried'), h('div', 'ebst-grid', ...LOADOUT_PLACES.map((place) => {
        const now = worn[place]
        const others = own.filter((id) => id !== now && canEquip(owner, place, id))
        return card(!!now, h('p', '', PLACE_NAMES[place]), h('b', '', now ? `${pieceName(now)}, tier ${owner.gear[now]}` : 'Empty'),
          !now && !others.length && h('p', '', 'Nothing made for it yet.'),
          ...others.map((id) => button(`Carry ${pieceName(id)}`, { do: 'carry', place, id })))
      }))),
      h('section', 'ebst-group',
        h('div', 'ebst-bar', h('h3', '', 'Other pieces'), button('Open the Blacksmith', { do: 'enter', place: 'blacksmith' })),
        h('div', 'ebst-grid two', ...extrasFor(f).map((r) => {
          const tier = tierOf(p.gear, r.id)
          const q = quoteExtra(p, f, r.id)
          return card(tier > 0, h('b', '', tier ? `${r.name}, tier ${tier}` : r.name),
            h('p', '', `Better ${r.main} and ${r.second}, less ${r.drawback}.`),
            !q.ok && h('p', '', craftBlockText(q.block)),
            q.ok && row(costText(q.cost), button(tier ? 'Improve' : 'Make', { do: 'craft', id: r.id })))
        }))),
    ]
  }

  function looks({ profile: p, faction: f, shards }: BaseView): Kid[] {
    const s = p.cosmetics
    const item = (l: CosmeticLook): HTMLElement => {
      const st = lookStatus(s, l, shards)
      const dot = h('i', 'ebst-dot')
      dot.style.background = `#${l.swatch.toString(16).padStart(6, '0')}`
      const reward = l.reward ? SHARD_REWARDS.find((r) => r.id === l.reward)?.name : null
      const price = isUnlocked(s, l.id) ? (isEquipped(s, l.id) ? 'Worn' : 'Yours') : reward ? `Comes with: ${reward}` : `${l.shards} Shards`
      const act = st === 'equipped' ? button('Take off', { do: 'take-off', id: l.id }, true, '')
        : st === 'owned' ? button('Wear', { do: 'wear', id: l.id })
        : st === 'reward' ? null : button('Buy', { do: 'buy', id: l.id }, st === 'affordable')
      return card(st === 'equipped', h('div', '', dot, h('b', '', l.name)), h('p', '', l.note), row(price, act))
    }
    const kinds = Object.keys(KIND_NAMES) as LookKind[]
    return [
      h('p', '', `Looks for your ${FACTION_NAMES[f]} hero, for Cosmetic Shards. They change nothing in a fight.`),
      ...LOOK_SLOTS.flatMap((slot) => kinds.filter((k) => SLOT_OF[k] === slot)).map((k) =>
        h('section', 'ebst-group', h('h3', '', KIND_NAMES[k]), h('div', 'ebst-grid two', ...looksOf(f, k).map(item)))),
      h('section', 'ebst-group', h('h3', '', 'Shards to earn once'), h('div', 'ebst-grid',
        ...SHARD_REWARDS.map((r) => card(s.claimed.includes(r.id), h('b', '', r.name), h('p', '', s.claimed.includes(r.id) ? 'Paid' : `+${r.shards} Shards`))))),
    ]
  }

  const draw: Readonly<Record<TabId, (v: BaseView) => Kid[]>> = { grounds, upgrades, skills, gear, looks }

  function refresh(say?: string): void {
    if (root.hidden) return
    const v = host.view()
    hud?.update(hudState(v.profile, v.faction, v.shards))
    title.textContent = `The ${FACTION_NAMES[v.faction]} base`
    root.style.setProperty('--c', `#${FACTION_COLORS[v.faction].accent.toString(16).padStart(6, '0')}`)
    for (const [id, b] of Object.entries(tabOf)) {
      b.setAttribute('aria-selected', String(id === tab))
      b.tabIndex = id === tab ? 0 : -1
    }
    if (say !== undefined) said.textContent = say
    acts = new Map()
    const next = h('div', '', ...draw[tab](v))
    // (once a second while it is open: only what is new goes on the page, and the pressed button keeps the focus)
    if (next.innerHTML === drawn) return
    drawn = next.innerHTML
    const at = main.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.act : undefined
    main.replaceChildren(...next.childNodes)
    if (at === undefined) return
    const again = main.querySelector<HTMLButtonElement>(`[data-act="${CSS.escape(at)}"]`)
    ;(again && !again.disabled ? again : main).focus({ preventScroll: true })
  }

  function show(id: TabId): void {
    tab = id
    drawn = ''
    refresh('')
    main.scrollTop = 0
    tabOf[id].focus({ preventScroll: true })
  }

  /** On window, before the menu's own keys: none of them get past this screen. */
  function onKey(e: KeyboardEvent): void {
    if (host.covered() || e.ctrlKey || e.metaKey || e.altKey) return
    e.stopImmediatePropagation()
    if (e.key === 'Escape') {
      e.preventDefault()
      if (!e.repeat) close()
    } else if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && tabs.contains(document.activeElement)) {
      e.preventDefault()
      const ids = Object.keys(TABS) as TabId[]
      show(ids[(ids.indexOf(tab) + (e.key === 'ArrowRight' ? 1 : ids.length - 1)) % ids.length])
    } else if (e.key === 'Tab') {
      const stops = [...root.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')].filter((b) => b.tabIndex >= 0)
      const at = stops.indexOf(document.activeElement as HTMLButtonElement)
      const next = at + (e.shiftKey ? -1 : 1)
      if (at >= 0 && stops[next]) return
      e.preventDefault()
      stops[e.shiftKey ? stops.length - 1 : 0]?.focus()
    }
  }

  function close(): void {
    if (root.hidden) return
    window.removeEventListener('keydown', onKey, true)
    root.hidden = true
    said.textContent = ''
    if (returnFocus?.isConnected) returnFocus.focus({ preventScroll: true })
    returnFocus = null
    host.onClose()
  }

  return {
    open(to = 'grounds') {
      if (root.hidden) {
        if (document.pointerLockElement) document.exitPointerLock()
        returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
        root.hidden = false
        window.addEventListener('keydown', onKey, true)
        const v = host.view()
        hud?.destroy()
        hud = createProgressHud({ state: hudState(v.profile, v.faction, v.shards), onHero: () => show('skills'), parent: root, reduceMotion: host.reduceMotion() })
        root.prepend(hud.root)
      }
      show(to)
    },
    close,
    refresh,
    get isOpen() { return !root.hidden },
    get tab() { return tab },
    destroy() {
      close()
      hud?.destroy()
      root.remove()
    },
  }
}
