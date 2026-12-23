// Pre-match setup panel on the menu: after a bastion is picked, choose the mode, the team setup
// (in 2 v 2) the allied bastion and the weather, then Start or go Back. DOM only; the rules (which setups a
// mode allows, who can be an ally) come from modes.ts. CSS prefix `ebq-`.

import { HEROES, allyHeroes, playerHero } from './heroes.ts'
import { ELEMENTS, ORDER, type ElementId } from './elements.ts'
import {
  BEND_RIVAL,
  modeOnMap,
  type ModeId,
  TEAM_ORDER,
  TEAM_SETUPS,
  armySizesFor,
  normalizeArmy,
  type ArmySize,
  getMode,
  isDuelMode,
  neighbours,
  lastChoices,
  normalizeSetup,
  sidesLocked,
  type MatchSetup,
  type TeamSetup,
} from './modes.ts'
import { WEATHER_NAMES, WEATHER_ORDER, normalizeWeather } from './weather.ts'
import { mapList, normalizeMap } from './maps.ts'
import { CLASSES, CLASS_ORDER, normalizeClass } from './classes.ts'
import { DIFFICULTY_NAMES, DIFFICULTY_ORDER, normalizeDifficulty } from './bot-skill.ts'
import { BENDER_NAMES, BENDER_ORDER, normalizeBender } from './harmonist.ts'
import { getWarband, openArmyBuilder } from './army-builder.ts'
import { warbandSize } from './warband.ts'
import { duelFoes, foeKey, parseFoe } from './duel.ts' // combat-depth 35
import { RIVALS } from './rival.ts' // combat-depth 35
import { getAccount } from './account-panel.ts' // combat-depth 35


export interface SetupPanelOptions {
  /** Swatch colour per bastion (CSS). */
  colors: Record<ElementId, string>
  onStart: (id: ElementId, setup: MatchSetup) => void
  onBack: () => void
  /** Trial 2: the drop-in character (bending-glb.ts): what the row shows and what its buttons do */
  character?: CharacterChoice
}

/** Trial 2's character row: the model dropped into the game (V68.glb), or the side's own samurai. */
export interface CharacterChoice {
  /** who a player of this element will be: `name` = an exported character (null = the samurai); `mine` = files were picked
   *  on this device (they can be removed) */
  status(id: ElementId): { name: string | null; busy: boolean; mine: boolean; note: string }
  /** look for the file (once; resolves when it is known) */
  load(): Promise<void>
  /** ask for a file on this device */
  pick(): Promise<void>
  /** forget the file picked on this device */
  forget(): Promise<void>
}

export class SetupPanel {
  readonly root: HTMLElement
  private id: ElementId = 'earth'
  /** the side asked for, also where the mode has fewer (Trial 2: Earth or Water): the next mode starts from it */
  private asked: ElementId = 'earth'
  private setup: MatchSetup = normalizeSetup(null, 'earth')
  private readonly title: HTMLElement
  private readonly sideRow: HTMLElement
  private readonly teamRow: HTMLElement
  private readonly armyRow: HTMLElement
  private readonly allyWrap: HTMLElement
  private readonly allyRow: HTMLElement
  private readonly weatherRow: HTMLElement
  private readonly mapRow: HTMLElement
  private readonly skillRow: HTMLElement
  private readonly classRow: HTMLElement
  private readonly benderRow: HTMLElement
  private readonly blurb: HTMLElement
  private readonly startBtn: HTMLButtonElement
  private readonly onKey = (e: KeyboardEvent) => this.key(e)

  constructor(parent: HTMLElement, private readonly opts: SetupPanelOptions) {
    this.root = document.createElement('section')
    this.root.className = 'ebq-setup'
    this.root.hidden = true
    this.root.setAttribute('aria-label', 'Match setup')
    this.root.innerHTML = `
      <p class="ebq-for"><span class="ebq-mark"></span><span class="ebq-title"></span></p>
      <div class="ebq-pair">
        <div>
          <p class="ebq-label">Map</p>
          <div class="ebq-row" role="radiogroup" aria-label="Map" data-row="map"></div>
        </div>
        <div>
          <p class="ebq-label">Your side</p>
          <div class="ebq-row" role="radiogroup" aria-label="Your side" data-row="side"></div>
        </div>
      </div>
      <p class="ebq-label">Teams</p>
      <div class="ebq-row" role="radiogroup" aria-label="Teams" data-row="teams"></div>
      <p class="ebq-label">Army</p>
      <div class="ebq-row" role="radiogroup" aria-label="Army size" data-row="army"></div>
      <p class="ebq-label">Your class</p>
      <div class="ebq-row ebq-classes" role="radiogroup" aria-label="Your class" data-row="class"></div>
      <div class="ebq-pair">
        <div>
          <p class="ebq-label">Bending</p>
          <div class="ebq-row" role="radiogroup" aria-label="Bending" data-row="bender"></div>
        </div>
        <div class="ebq-ally">
          <p class="ebq-label">Your ally</p>
          <div class="ebq-row" role="radiogroup" aria-label="Ally" data-row="ally"></div>
        </div>
      </div>
      <div class="ebq-pair">
        <div>
          <p class="ebq-label">Weather</p>
          <div class="ebq-row" role="radiogroup" aria-label="Weather" data-row="weather"></div>
        </div>
        <div>
          <p class="ebq-label">Enemy skill</p>
          <div class="ebq-row" role="radiogroup" aria-label="Enemy skill" data-row="skill"></div>
        </div>
      </div>
      <p class="ebq-blurb"></p>
      <div class="ebq-actions">
        <button type="button" class="ebq-back">Back</button>
        <button type="button" class="ebq-start">Start match</button>
      </div>`
    this.title = this.root.querySelector('.ebq-title') as HTMLElement
    this.sideRow = this.root.querySelector('[data-row="side"]') as HTMLElement
    this.teamRow = this.root.querySelector('[data-row="teams"]') as HTMLElement
    this.armyRow = this.root.querySelector('[data-row="army"]') as HTMLElement
    this.allyWrap = this.root.querySelector('.ebq-ally') as HTMLElement
    this.allyRow = this.root.querySelector('[data-row="ally"]') as HTMLElement
    this.weatherRow = this.root.querySelector('[data-row="weather"]') as HTMLElement
    this.mapRow = this.root.querySelector('[data-row="map"]') as HTMLElement
    this.skillRow = this.root.querySelector('[data-row="skill"]') as HTMLElement
    this.classRow = this.root.querySelector('[data-row="class"]') as HTMLElement
    this.benderRow = this.root.querySelector('[data-row="bender"]') as HTMLElement
    this.blurb = this.root.querySelector('.ebq-blurb') as HTMLElement
    this.startBtn = this.root.querySelector('.ebq-start') as HTMLButtonElement
    this.startBtn.addEventListener('click', () => this.start())
    ;(this.root.querySelector('.ebq-back') as HTMLButtonElement).addEventListener('click', () => this.back())
    parent.append(this.root)
  }

  /** the side last picked in the panel */
  get side(): ElementId {
    return this.asked
  }

  /** the mode being set up */
  get mode(): ModeId {
    return this.setup.mode
  }

  get isOpen(): boolean {
    return !this.root.hidden
  }

  /** Show the panel for bastion `id`, starting from the last choices (their mode too). */
  open(id: ElementId, last: unknown): void {
    this.asked = id
    this.id = id
    this.setup = normalizeSetup(last, this.id)
    this.render()
    if (this.setup.mode === 'trial2') void this.opts.character?.load().then(() => this.redraw())
    if (!this.isOpen) {
      this.root.hidden = false
      document.addEventListener('keydown', this.onKey)
    }
    this.startBtn.focus({ preventScroll: true })
  }

  /** The menu's way in: a game mode was picked; the side is chosen in the panel (last side, or Earth). */
  openMode(mode: ModeId, side: ElementId, last: unknown): void {
    const prev = lastChoices(mode, last)
    const maps = mapList().filter((m) => modeOnMap(mode, m.id))
    const want = normalizeMap(prev.map)
    // (Last Stand starts on its own arena, unless one of the Map Forge arenas was picked, src/maps)
    const forged = maps.some((m) => m.id === want && m.forge)
    const map = mode === 'stand' && !forged && maps.some((m) => m.id === 'ruined-plain') ? 'ruined-plain' : maps.some((m) => m.id === want) ? want : maps[0]?.id ?? 'bastions'
    this.open(side, { ...prev, mode, map })
  }

  /** combat-depth menu: change the side you play (keeps the other choices) */
  private setSide(id: ElementId): void {
    const d = this.setup.duel
    const duel = d && parseFoe(d.foe, 'fire').el === id ? { ...d, foe: this.setup.mode === 'trial2' ? BEND_RIVAL[id] : ORDER.find((e) => e !== id) ?? 'fire' } : d
    this.id = this.asked = id
    this.setup = normalizeSetup({ ...this.setup, ...(duel ? { duel } : {}) }, id)
    this.render()
    this.root.querySelector<HTMLElement>(`[data-key="side:${id}"]`)?.focus({ preventScroll: true })
  }

  close(): void {
    if (!this.isOpen) return
    this.root.hidden = true
    document.removeEventListener('keydown', this.onKey)
  }

  private start(): void {
    const setup = { ...this.setup }
    this.close()
    this.opts.onStart(this.id, setup)
  }

  private back(): void {
    this.close()
    this.opts.onBack()
  }

  private key(e: KeyboardEvent): void {
    if (!this.isOpen) return
    // Ignore keys meant for another overlay (settings, help, trophies) or typed into a field.
    const active = document.activeElement
    if (active && active !== document.body && !this.root.contains(active)) return
    if (e.key === 'Escape' || e.key === 'Backspace') {
      e.preventDefault()
      this.back()
    } else if (e.key === 'Enter' && !(active instanceof HTMLButtonElement && this.root.contains(active))) {
      e.preventDefault()
      this.start()
    }
  }

  /** the option that had the focus until it became busy */
  private kept: string | undefined

  /** Draw the rows again (something came in) and keep the keyboard's and the controller's place. */
  private redraw(): void {
    if (!this.isOpen) return
    const at = document.activeElement as HTMLElement | null
    const key = this.root.contains(at) ? at?.dataset.key : at === document.body ? this.kept : undefined
    this.render()
    const b = key ? this.root.querySelector<HTMLButtonElement>(`[data-key="${key}"]`) : null
    b?.focus({ preventScroll: true })
    this.kept = b?.disabled ? key : undefined
  }

  private pick(change: Partial<MatchSetup>): void {
    const focusKey = (document.activeElement as HTMLElement | null)?.dataset?.key
    // Last Stand is made for the Ruined Plain (9.2): picking it there from the first map moves to that map
    if (change.mode === 'stand' && normalizeMap(this.setup.map) === 'bastions' && mapList().some((m) => m.id === 'ruined-plain')) {
      change = { ...change, map: 'ruined-plain' }
    }
    // Fortress Siege is played on a fortress (10.6): picking it moves to the Hollow Citadel
    if (change.mode === 'assault' && !mapList().find((m) => m.id === normalizeMap(this.setup.map))?.fortress) {
      const fort = mapList().find((m) => m.fortress)
      if (fort) change = { ...change, map: fort.id }
    }
    // a mode the arena is not made for moves back to the first map
    const onMap = mapList().find((m) => m.id === normalizeMap(change.map ?? this.setup.map))
    if (change.mode && onMap?.modes && !onMap.modes.includes(change.mode)) change = { ...change, map: 'bastions' }
    this.setup = normalizeSetup({ ...this.setup, ...change }, this.id)
    this.render()
    // Keep keyboard focus on the option that was just chosen.
    if (focusKey) this.root.querySelector<HTMLElement>(`[data-key="${focusKey}"]`)?.focus({ preventScroll: true })
  }

  private render(): void {
    const mode = getMode(this.setup.mode)
    const id = this.id
    this.root.style.setProperty('--c', this.opts.colors[id])
    this.title.textContent = `${mode.name} · ${ELEMENTS[id].bastion}`
    // the map (MASTER_PLAN 8.7): the maps this mode is played on
    const map = normalizeMap(this.setup.map)
    this.mapRow.replaceChildren(
      // a hidden map (Step 86) shows only while it is the one picked (a ?map= link); main's mode-first menu shows
      // only the maps the chosen mode is played on
      ...mapList().filter((m) => modeOnMap(mode.id, m.id) && (!m.hidden || m.id === map)).map((m) => {
        const b = this.option(`map:${m.id}`, m.name, m.short ?? null, m.id === map, () => this.pick({ map: m.id }))
        b.title = m.blurb
        // look plan Step 84: the map's preview behind its name (baked by tools/shots/map-previews.cjs)
        b.classList.add('ebq-map')
        // a url() in a custom property resolves against the stylesheet that uses it (dist/assets/), so give it a full URL
        b.style.setProperty('--pv', `url("${new URL(`maps/${m.id}.jpg`, document.baseURI).href}")`)
        return b
      }),
    )
    // where arenas can be picked (src/maps) the row is the arena selector, with the room its names need
    const arenas = this.mapRow.childElementCount > 1 && mapList().some((m) => m.forge && modeOnMap(mode.id, m.id))
    ;(this.mapRow.previousElementSibling as HTMLElement).textContent = arenas ? 'Arena' : 'Map'
    this.mapRow.setAttribute('aria-label', arenas ? 'Arena' : 'Map')
    this.mapRow.closest('.ebq-pair')?.classList.toggle('ebq-arenas', arenas)
    // the one picked is in sight when the row is longer than the panel
    const picked = this.mapRow.querySelector<HTMLElement>('.on')
    if (arenas && picked) this.mapRow.scrollLeft = picked.offsetLeft - this.mapRow.offsetLeft - (this.mapRow.clientWidth - picked.offsetWidth) / 2
    // your side (the menu picks the mode first, the side last): the four bastions
    this.sideRow.replaceChildren(
      ...ORDER.map((e) => {
        const b = this.option(`side:${e}`, ELEMENTS[e].name, ELEMENTS[e].bastion, e === id, () => this.setSide(e))
        b.style.setProperty('--a', this.opts.colors[e])
        b.classList.add('ebq-swatched')
        return b
      }),
    )
    // your side against the other (two-sided maps, Last Stand): 2 v 2 only, the ally the city beside yours
    const locked = sidesLocked(this.setup.mode, map)
    this.teamRow.replaceChildren(
      ...TEAM_ORDER.filter((t) => mode.teams.includes(t) && (!locked || t === 'duo')).map((t: TeamSetup) =>
        this.option(`teams:${t}`, TEAM_SETUPS[t].name, locked ? 'your side v theirs' : null, t === this.setup.teams, () => this.pick({ teams: t })),
      ),
    )
    const stand = this.setup.mode === 'stand'
    const assault = this.setup.mode === 'assault'
    ;(this.armyRow.previousElementSibling as HTMLElement).hidden = stand || assault
    // the row is a flex box, which beats the hidden attribute
    this.armyRow.style.display = stand || assault ? 'none' : ''
    // army size (step 3): only the sizes this team setup can field without slowing the game
    const army = normalizeArmy(this.setup.army, this.setup.teams)
    this.armyRow.replaceChildren(
      ...armySizesFor(this.setup.teams).map((a: ArmySize) =>
        this.option(`army:${a}`, a === 'standard' ? 'Standard' : String(a), a === 'standard' ? '5 soldiers a bastion' : 'a side', a === army, () => this.pick({ army: a })),
      ),
    )
    // Last Stand: five heroes against the horde, no cities to team up with (no Teams or Ally rows)
    // ...and the Teams row becomes the Waves row (9.7): ten waves to win, or Endless for a high score
    ;(this.teamRow.previousElementSibling as HTMLElement).textContent = stand ? 'Waves' : assault ? 'War band' : 'Teams'
    if (stand) {
      const endless = this.setup.endless === true
      this.teamRow.replaceChildren(
        this.option('waves:ten', 'Ten waves', 'hold them all', !endless, () => this.pick({ endless: false })),
        this.option('waves:endless', 'Endless', 'for a high score', endless, () => this.pick({ endless: true })),
      )
    }
    // Fortress Siege (10.6): the Teams row becomes the war band you designed in the Army Builder (10.3)
    if (assault) {
      const w = getWarband()
      const b = this.option('warband', w.name, `${w.squads.length} squad${w.squads.length === 1 ? '' : 's'} · ${warbandSize(w)} fighters · Edit`, true, () =>
        openArmyBuilder(() => {
          this.render()
          this.root.querySelector<HTMLElement>('[data-key="warband"]')?.focus({ preventScroll: true })
        }),
      )
      b.setAttribute('role', 'button')
      b.removeAttribute('aria-checked')
      this.teamRow.replaceChildren(b)
    }
    const duo = this.setup.teams === 'duo' && !stand && !assault
    this.allyWrap.hidden = !duo
    ;(this.armyRow.previousElementSibling as HTMLElement).textContent = 'Army'
    ;(this.allyRow.previousElementSibling as HTMLElement).textContent = 'Your ally'
    const bending = this.setup.mode === 'trial2'
    if (bending) this.renderBending()
    else if (isDuelMode(this.setup.mode)) this.renderDuel() // combat-depth 35 (and Trial)
    // Trial 2 has no classes and one way of bending: the row picks who you meet
    ;(this.classRow.previousElementSibling as HTMLElement).textContent = bending ? 'Opponent' : 'Your class'
    ;(this.benderRow.parentElement as HTMLElement).hidden = bending
    if (duo) {
      this.allyRow.replaceChildren(
        ...(locked ? [this.setup.ally] : neighbours(this.id)).map((a) => {
          const b = this.option(`ally:${a}`, ELEMENTS[a].bastion, locked ? `${ELEMENTS[a].name} · your side` : ELEMENTS[a].name, a === this.setup.ally, () =>
            this.pick({ ally: a }),
          )
          b.style.setProperty('--a', this.opts.colors[a])
          b.classList.add('ebq-swatched')
          return b
        }),
      )
    }
    const weather = normalizeWeather(this.setup.weather)
    this.weatherRow.replaceChildren(
      ...WEATHER_ORDER.map((w) =>
        this.option(`weather:${w}`, WEATHER_NAMES[w], null, w === weather, () => this.pick({ weather: w })),
      ),
    )
    // the Trial always plays under its own clear sky (modes.ts normalizeSetup), so it has no Weather row
    ;(this.weatherRow.parentElement as HTMLElement).hidden = this.setup.mode === 'trial' || bending
    const skill = normalizeDifficulty(this.setup.difficulty)
    this.skillRow.replaceChildren(
      ...DIFFICULTY_ORDER.map((d) =>
        this.option(`skill:${d}`, DIFFICULTY_NAMES[d], null, d === skill, () => this.pick({ difficulty: d })),
      ),
    )
    const cls = normalizeClass(this.setup.fighterClass)
    if (!bending) this.classRow.replaceChildren(
      ...CLASS_ORDER.map((c) =>
        this.option(`class:${c}`, CLASSES[c].name, CLASSES[c].role, c === cls, () => this.pick({ fighterClass: c })),
      ),
    )
    const bender = normalizeBender(this.setup.bender)
    // Last Stand (9.3): the row picks your hero, your bastion's element hero or the Harmonist
    ;(this.benderRow.previousElementSibling as HTMLElement).textContent = stand ? 'Hero' : 'Bending'
    this.benderRow.replaceChildren(
      ...BENDER_ORDER.map((b) => {
        const h = playerHero(this.id, b === 'harmonist')
        return stand
          ? this.option(`bender:${b}`, HEROES[h].name, b === 'harmonist' ? 'Harmonist' : ELEMENTS[h as ElementId].name, b === bender, () => this.pick({ bender: b }))
          : this.option(`bender:${b}`, BENDER_NAMES[b], null, b === bender, () => this.pick({ bender: b }))
      }),
    )
    const c = CLASSES[cls]
    const you = playerHero(this.id, bender === 'harmonist')
    const team = stand ? ` You are ${HEROES[you].name} (${HEROES[you].note}); ${allyHeroes(you).map((h) => HEROES[h].name).join(', ')} fight beside you.` : ''
    const modeBlurb = stand && this.setup.endless ? mode.blurb.replace('ten waves', 'wave after wave, with no end,') : mode.blurb
    const sides = stand ? team : assault ? '' : ` ${TEAM_SETUPS[this.setup.teams].blurb}`
    this.blurb.textContent = bending ? mode.blurb : `${c.name}: ${c.blurb} ${c.passive} ${modeBlurb}${sides}`
  }

  /** Trial 2 (Stone and Tide): a real fight or practice (in place of Teams), Rounds (in place of Army), and who you
   *  look like (in place of Ally): the model dropped into the game, or your side's samurai */
  private renderBending(): void {
    const d = this.setup.duel ?? { foe: 'water', rounds: 3 as const, standoff: false, dojo: null }
    const set = (change: Partial<typeof d>): void => this.pick({ duel: { ...d, ...change } })
    ;(this.teamRow.previousElementSibling as HTMLElement).textContent = 'Fight'
    this.teamRow.replaceChildren(
      this.option('fight:duel', 'Duel', 'they fight back', !d.dojo, () => set({ dojo: null })),
      this.option('fight:practice', 'Practice', 'they stand still and heal', !!d.dojo, () => set({ dojo: 'stand' })),
    )
    ;(this.armyRow.previousElementSibling as HTMLElement).textContent = 'Rounds'
    this.armyRow.replaceChildren(
      ...([1, 3, 5] as const).map((n) => this.option(`rounds:${n}`, n === 1 ? 'One' : `Best of ${n}`, null, n === d.rounds, () => set({ rounds: n }))),
    )
    this.classRow.replaceChildren(
      ...ORDER.filter((e) => e !== this.id).map((e) => {
        const b = this.option(`foe:${e}`, `${ELEMENTS[e].name} bender`, null, e === d.foe, () => set({ foe: e }))
        b.style.setProperty('--a', this.opts.colors[e])
        b.classList.add('ebq-swatched')
        return b
      }),
    )
    const who = this.opts.character
    this.allyWrap.hidden = !who
    if (!who) return
    ;(this.allyRow.previousElementSibling as HTMLElement).textContent = 'Your character'
    const st = who.status(this.id)
    const again = (work: Promise<void>): void => {
      this.redraw()
      void work.then(() => this.redraw())
    }
    // (names of files and characters are words, never markup)
    const plain = (s: string): string => s.replace(/[&<>]/g, (c) => `&#${c.charCodeAt(0)};`)
    const body = this.option('body', st.name ? `Your ${plain(st.name)} bender` : `${ELEMENTS[this.id].name} samurai`, plain(st.note), true, () => again(who.pick()))
    body.setAttribute('role', 'button')
    body.removeAttribute('aria-checked')
    body.disabled = st.busy
    this.allyRow.replaceChildren(body)
    if (st.mine) {
      const off = this.option('body:off', 'Remove', 'what you picked', false, () => again(who.forget()))
      off.setAttribute('role', 'button')
      off.removeAttribute('aria-checked')
      this.allyRow.append(off)
    }
  }

  /** combat-depth 35 (D12): the Duel's rows: Opponent (in place of Teams), Rounds and the opening standoff (in place
   * of Army), the Dojo's dummy (in place of Ally) */
  private renderDuel(): void {
    const d = this.setup.duel ?? { foe: 'fire', rounds: 3 as const, standoff: true, dojo: null }
    const set = (change: Partial<typeof d>): void => this.pick({ duel: { ...d, ...change } })
    ;(this.teamRow.previousElementSibling as HTMLElement).textContent = 'Opponent'
    const beaten = getAccount().rivals ?? []
    this.teamRow.replaceChildren(
      ...duelFoes(beaten)
        .filter((f) => f.el !== this.id)
        .map((f) => {
          const k = foeKey(f)
          const b = this.option(`foe:${k}`, f.rival ? RIVALS[f.el].name : ELEMENTS[f.el].name, f.rival ? 'rival' : 'captain', k === d.foe, () => set({ foe: k }))
          b.style.setProperty('--a', this.opts.colors[f.el])
          b.classList.add('ebq-swatched')
          return b
        }),
    )
    ;(this.armyRow.previousElementSibling as HTMLElement).textContent = 'Rounds'
    this.armyRow.replaceChildren(
      ...([1, 3, 5] as const).map((n) => this.option(`rounds:${n}`, n === 1 ? 'One' : `Best of ${n}`, null, n === d.rounds, () => set({ rounds: n }))),
      this.option('standoff', 'Standoff', d.standoff ? 'on' : 'off', d.standoff, () => set({ standoff: !d.standoff })),
    )
    // Trial has no Dojo: a real duel on its own field
    this.allyWrap.hidden = this.setup.mode === 'trial'
    if (this.setup.mode === 'trial') return
    ;(this.allyRow.previousElementSibling as HTMLElement).textContent = 'Dojo'
    const dojo: [string | null, string][] = [[null, 'Off'], ['stand', 'Stand'], ['block', 'Block'], ['attack2s', 'Attacks'], ['peril5s', 'Perils'], ['bot', 'Fights']]
    // one button that steps through the dummy's behaviours (six small buttons did not fit a phone)
    const at = Math.max(0, dojo.findIndex(([k]) => k === d.dojo))
    const next = dojo[(at + 1) % dojo.length][0]
    this.allyRow.replaceChildren(this.option('dojo', dojo[at][1], d.dojo ? 'practice dummy · tap to change' : 'a real duel · tap for the Dojo', !!d.dojo, () => set({ dojo: next })))
  }

  private option(key: string, label: string, note: string | null, on: boolean, act: () => void): HTMLButtonElement {
    const b = document.createElement('button')
    b.type = 'button'
    b.className = 'ebq-opt'
    b.dataset.key = key
    b.setAttribute('role', 'radio')
    b.setAttribute('aria-checked', String(on))
    b.classList.toggle('on', on)
    b.innerHTML = `<span>${label}</span>${note ? `<small>${note}</small>` : ''}`
    b.addEventListener('click', act)
    return b
  }
}
