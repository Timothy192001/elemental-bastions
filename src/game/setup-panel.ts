// Pre-match setup panel on the menu: after a bastion is picked, choose the mode, the team setup
// (in 2 v 2) the allied bastion and the weather, then Start or go Back. DOM only; the rules (which setups a
// mode allows, who can be an ally) come from modes.ts. CSS prefix `ebq-`.

import { HEROES, allyHeroes, playerHero } from './heroes.ts'
import { ELEMENTS, type ElementId } from './elements.ts'
import {
  MODES,
  TEAM_ORDER,
  TEAM_SETUPS,
  armySizesFor,
  normalizeArmy,
  type ArmySize,
  getMode,
  neighbours,
  normalizeSetup,
  sidesLocked,
  modeOnMap,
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

/** Modes shown in the picker that are not playable yet. */


export interface SetupPanelOptions {
  /** Swatch colour per bastion (CSS). */
  colors: Record<ElementId, string>
  onStart: (id: ElementId, setup: MatchSetup) => void
  onBack: () => void
  /** The Mode button: back to the menu's mode cards, keeping what was picked here (Tim, 11 Dec: the menu picks the mode first). */
  onMode: (setup: MatchSetup) => void
}

export class SetupPanel {
  readonly root: HTMLElement
  private id: ElementId = 'earth'
  private setup: MatchSetup = normalizeSetup(null, 'earth')
  private readonly title: HTMLElement
  private readonly modeRow: HTMLElement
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
          <p class="ebq-label">Mode</p>
          <div class="ebq-row" data-row="mode"></div>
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
    this.modeRow = this.root.querySelector('[data-row="mode"]') as HTMLElement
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

  get isOpen(): boolean {
    return !this.root.hidden
  }

  /** Show the panel for bastion `id`, starting from the last choices. */
  open(id: ElementId, last: unknown, mode?: MatchSetup['mode']): void {
    this.id = id
    this.setup = normalizeSetup(last, id)
    this.root.style.setProperty('--c', this.opts.colors[id])
    this.title.textContent = `${ELEMENTS[id].bastion} · ${ELEMENTS[id].name}`
    // the mode picked on the menu's first step (and the map it is played on)
    if (mode) this.pick({ mode })
    else this.render()
    if (!this.isOpen) {
      this.root.hidden = false
      document.addEventListener('keydown', this.onKey)
    }
    this.startBtn.focus({ preventScroll: true })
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

  private changeMode(): void {
    const setup = { ...this.setup }
    this.close()
    this.opts.onMode(setup)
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

  private pick(change: Partial<MatchSetup>): void {
    const focusKey = (document.activeElement as HTMLElement | null)?.dataset?.key
    // Last Stand is made for the Ruined Plain (9.2): picking it from any map that is not an arena moves there (from
    // Mars Hill or the citadel too: the menu picks the mode first, so this is the usual way in)
    if (change.mode === 'stand' && !mapList().find((m) => m.id === normalizeMap(this.setup.map))?.arena && mapList().some((m) => m.id === 'ruined-plain')) {
      change = { ...change, map: 'ruined-plain' }
    }
    // Fortress Siege is played on a fortress (10.6): picking it moves to the Hollow Citadel
    if (change.mode === 'assault' && !mapList().find((m) => m.id === normalizeMap(this.setup.map))?.fortress) {
      const fort = mapList().find((m) => m.fortress)
      if (fort) change = { ...change, map: fort.id }
    }
    // Chaos Siege is played on an open battlefield (Mars Hill)
    if (change.mode === 'chaos' && !mapList().find((m) => m.id === normalizeMap(this.setup.map))?.battlefield) {
      const field = mapList().find((m) => m.battlefield)
      if (field) change = { ...change, map: field.id }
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
    // the map (MASTER_PLAN 8.7): every map in map-defs.ts
    const map = normalizeMap(this.setup.map)
    this.mapRow.replaceChildren(
      // a hidden map (Step 86) shows only while it is the one picked (a ?map= link); otherwise only the maps this
      // mode is played on (the menu picks the mode first)
      ...mapList().filter((m) => m.id === map || (!m.hidden && modeOnMap(this.setup.mode, m.id))).map((m) => {
        const b = this.option(`map:${m.id}`, m.name, m.short ?? null, m.id === map, () => this.pick({ map: m.id }))
        b.title = m.blurb
        // look plan Step 84: the map's preview behind its name (baked by tools/shots/map-previews.cjs)
        b.classList.add('ebq-map')
        // a url() inside a CSS variable resolves against the stylesheet (assets/), so give it the page's own address
        b.style.setProperty('--pv', `url("${new URL(`maps/${m.id}.jpg`, document.baseURI).href}")`)
        return b
      }),
    )
    // the mode is picked on the menu's mode cards; here one button names it and goes back there to change it
    // (five squeezed buttons beside the Map row read "Co…", "Las…" on a phone and at 1280 px)
    const modeBtn = this.option('mode', MODES[this.setup.mode].name, 'Change', true, () => this.changeMode())
    modeBtn.removeAttribute('role')
    modeBtn.removeAttribute('aria-checked')
    modeBtn.classList.add('ebq-modepick')
    modeBtn.title = 'Pick another mode'
    this.modeRow.replaceChildren(modeBtn)
    // your side against the other (two-sided maps, Last Stand): 2 v 2 only, the ally the city beside yours
    const locked = sidesLocked(this.setup.mode, map)
    this.teamRow.replaceChildren(
      ...TEAM_ORDER.filter((t) => mode.teams.includes(t) && (!locked || t === 'duo')).map((t: TeamSetup) =>
        this.option(`teams:${t}`, TEAM_SETUPS[t].name, locked ? 'your side v theirs' : null, t === this.setup.teams, () => this.pick({ teams: t })),
      ),
    )
    const stand = this.setup.mode === 'stand'
    const assault = this.setup.mode === 'assault'
    const chaos = this.setup.mode === 'chaos'
    ;(this.armyRow.previousElementSibling as HTMLElement).hidden = stand || assault || chaos
    // the row is a flex box, which beats the hidden attribute
    this.armyRow.style.display = stand || assault || chaos ? 'none' : ''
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
    const skill = normalizeDifficulty(this.setup.difficulty)
    this.skillRow.replaceChildren(
      ...DIFFICULTY_ORDER.map((d) =>
        this.option(`skill:${d}`, DIFFICULTY_NAMES[d], null, d === skill, () => this.pick({ difficulty: d })),
      ),
    )
    const cls = normalizeClass(this.setup.fighterClass)
    this.classRow.replaceChildren(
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
    const sides = stand ? team : assault ? '' : chaos ? ` Your side: ${ELEMENTS[this.id].bastion} and ${ELEMENTS[this.setup.ally].bastion}.` : ` ${TEAM_SETUPS[this.setup.teams].blurb}`
    this.blurb.textContent = `${c.name}: ${c.blurb} ${c.passive} ${modeBlurb}${sides}`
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
