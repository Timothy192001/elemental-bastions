// The planning map before an attack: squads and engines onto roads, a part of the wall for each road, and what comes
// first inside. Overlay, prefix ebap-. The rules are plan.ts, what comes out is deployment.ts.
//
// Pick a squad or engine and then a road, or drag it there. Keys: 1 2 3 a road, 0 the camp, Escape lets go, then leaves.
import { FACTION_COLORS, FACTION_NAMES } from '../../core/index.ts'
import type { SquadSetup } from '../../siege/defense/lanes/index.ts'
import {
  LANE_IDS, TARGET_IDS, TARGET_NAMES, planningSite,
  type EngineKind, type LaneId, type PlanningSite, type SiegeBrief, type TargetId,
} from './deploymentZones.ts'
import { deploy, type Deployment } from './deployment.ts'
import { ICONS, KEY, groundArt, hex, mapSvg, planArt } from './mapArt.ts'
import {
  INNER_GOALS, INNER_GOAL_TEXT, MARCH_NAMES, PLAN, PLAN_PROBLEM_TEXT,
  aimLane, assessLane, assign, emptyPlan, enginesOn, laneText, normalizePlan, planArmy, planProblem, setInner, setMarch, squadText, squadsOn, suggestPlan,
  type AttackPlan, type Changed, type InnerGoal, type PlanArmy,
} from './plan.ts'
import { CSS } from './styles.ts'

/** The siege to plan. The match options of integration/stage3 fit as they are. */
export interface PlanningBrief extends SiegeBrief {
  attackers: readonly SquadSetup[]
  /** What the enemy base is called. */
  baseName?: string
  /** Engines to bring; left out, `engineTrain` says. */
  engines?: Readonly<Record<EngineKind, number>>
}

export interface PlanningMapProps {
  parent?: HTMLElement
  /** The attack begins. The map is closed already. `plan` is for a save. */
  onConfirm(deployment: Deployment, plan: AttackPlan): void
  onCancel?(plan: AttackPlan): void
}

export interface PlanningMap {
  /** `saved`: a plan from before; whatever does not fit this siege is left out. Without one, a sound plan is laid out. */
  open(brief: PlanningBrief, saved?: unknown): void
  /** Closes without attacking. */
  close(): void
  readonly isOpen: boolean
  readonly plan: AttackPlan | null
  destroy(): void
}

const DRAG = 8

function make<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (text) e.textContent = text
  return e
}

function button(cls: string, text: string, key: string, onClick: () => void): HTMLButtonElement {
  const b = make('button', cls, text)
  b.type = 'button'
  b.dataset.key = key
  b.addEventListener('click', onClick)
  return b
}

interface Session {
  site: PlanningSite
  army: PlanArmy
  plan: AttackPlan
  /** The squad or engine in hand. */
  held: string | null
  /** The road being looked at. */
  lane: LaneId
}

export function createPlanningMap(props: PlanningMapProps): PlanningMap {
  if (!document.getElementById('ebap-css')) {
    const s = make('style')
    s.id = 'ebap-css'
    s.textContent = CSS
    document.head.append(s)
  }
  let now: Session | null = null
  let returnFocus: HTMLElement | null = null
  /** `row`: the camp's row being pushed along instead, and where it stood. */
  let drag: { id: string; pointer: number; x: number; y: number; ghost: HTMLElement | null; from: HTMLElement; row: { el: HTMLElement; left: number } | null } | null = null
  /** A drag also ends in a click, which is not one. */
  let dragged = false

  const root = make('div', 'ebap-root')
  root.hidden = true
  root.setAttribute('role', 'dialog')
  root.setAttribute('aria-modal', 'true')
  root.setAttribute('aria-label', 'Plan the attack')

  const title = make('h2')
  const head = make('div', 'ebap-head')
  head.append(
    title,
    button('', 'Suggest', 'suggest', () => {
      if (!now) return
      now.held = null
      now.plan = suggestPlan(now.site, now.army, now.plan.inner)
      now.lane = busiest(now)
      say(`Suggested: everyone together, ${laneText(now.site, now.plan, now.lane)}.`)
      draw()
    }),
    button('', 'Clear', 'clear', () => {
      if (!now) return
      now.held = null
      now.plan = { ...emptyPlan(now.site), inner: now.plan.inner }
      say('Everybody is back in camp. Pick a squad, then a road.')
      draw()
    }),
    button('', 'Back', 'back', () => cancel()),
  )

  const map = make('div', 'ebap-map')
  const lanes = make('div', 'ebap-lanes')
  const camp = make('div', 'ebap-camp')
  camp.dataset.drop = 'camp'
  const side = make('div', 'ebap-side')
  const legend = make('p', 'ebap-key')
  for (const k of KEY) {
    const item = make('span')
    item.innerHTML = k.art
    item.append(k.text)
    legend.append(item)
  }
  side.append(lanes, camp, legend)
  const body = make('div', 'ebap-body')
  body.append(map, side)

  const line = make('p')
  line.setAttribute('role', 'status')
  const goals = make('div', 'ebap-goals')
  goals.setAttribute('role', 'group')
  goals.setAttribute('aria-label', 'Stage 2: what to take first inside')
  const goalButtons = INNER_GOALS.map((g) => {
    const b = button('', INNER_GOAL_TEXT[g].name, `goal-${g}`, () => pickGoal(g))
    goals.append(b)
    return b
  })
  const go = button('ebap-go', 'Attack', 'go', () => confirm())
  const foot = make('div', 'ebap-foot')
  foot.append(line, make('span', '', 'Inside, first:'), goals, go)
  root.append(head, body, foot)
  ;(props.parent ?? document.body).append(root)

  function say(text: string, bad = false): void {
    line.textContent = text
    line.toggleAttribute('data-bad', bad)
  }

  const busiest = (s: Session): LaneId =>
    LANE_IDS.reduce((a, b) => (squadsOn(s.army, s.plan, b).length > squadsOn(s.army, s.plan, a).length ? b : a))
  const nameOf = (s: Session, id: string): string => [...s.army.squads, ...s.army.engines].find((p) => p.id === id)?.name ?? ''

  /** What the piece in hand is, or what the road looked at is like. */
  function describe(s: Session): void {
    const squad = s.army.squads.find((q) => q.id === s.held)
    const engine = s.army.engines.find((e) => e.id === s.held)
    if (squad) return say(`${squad.name}: ${squadText(squad)}. Now pick a road.`)
    if (engine) return say(engine.kind === 'ram' ? `${engine.name}: breaks the War Gate. Now pick a road.` : `${engine.name}: throws from beyond the turrets. Now pick a road.`)
    const o = assessLane(s.site, s.army, s.plan, s.lane)
    const traps = o.traps === 1 ? '1 likely trap' : `${o.traps} likely traps`
    say(`${laneText(s.site, s.plan, s.lane)}: ${Math.round(o.length)} m, ${o.fire} fire, ${traps}.`)
  }

  function change(s: Session, c: Changed): boolean {
    s.plan = c.plan
    if (c.problem) say(PLAN_PROBLEM_TEXT[c.problem], true)
    return !c.problem
  }

  /** The piece to a road or to camp. */
  function put(id: string, lane: LaneId | null): void {
    const s = now
    if (!s) return
    if (change(s, assign(s.site, s.army, s.plan, id, lane))) {
      s.held = null
      if (lane) s.lane = lane
      say(lane ? `${nameOf(s, id)} takes the ${s.site.zones[lane].name}.` : `${nameOf(s, id)} stays in camp.`)
    }
    draw()
  }

  function pickLane(lane: LaneId): void {
    if (!now) return
    if (now.held) return put(now.held, lane)
    now.lane = lane
    describe(now)
    draw()
  }

  function pickPiece(id: string): void {
    if (!now) return
    now.held = now.held === id ? null : id
    if (now.held && now.plan.posts[id]) now.lane = now.plan.posts[id]
    describe(now)
    draw()
  }

  function pickTarget(lane: LaneId, target: TargetId): void {
    const s = now
    if (!s) return
    const c = aimLane(s.site, s.army, s.plan, lane, target)
    if (change(s, c)) {
      s.lane = lane
      if (c.returned?.length) say(`${c.returned.map((id) => nameOf(s, id)).join(' and ')} back to camp: rams are for the War Gate.`)
      else describe(s)
    }
    draw()
  }

  /** A part of the wall pressed on the map: for the road looked at, or the road that leads there. */
  function pickSection(target: TargetId): void {
    if (!now) return
    const { site, lane } = now
    pickTarget(site.zones[lane].targets.includes(target) ? lane : LANE_IDS.find((l) => site.zones[l].targets[0] === target)!, target)
  }

  function pickGoal(goal: InnerGoal): void {
    if (!now) return
    now.plan = setInner(now.plan, goal)
    say(INNER_GOAL_TEXT[goal].text)
    draw()
  }

  function chip(s: Session, id: string, kind: EngineKind | 'squad', label: string, full: string): HTMLButtonElement {
    const b = button('ebap-chip', '', id, () => {
      if (dragged) dragged = false
      else pickPiece(id)
    })
    b.innerHTML = ICONS[kind]
    b.append(make('span', '', label))
    b.style.setProperty('--c', kind === 'squad' ? hex(FACTION_COLORS[s.site.brief.attacker].accent) : '#e2b84a')
    b.setAttribute('aria-label', full)
    b.setAttribute('aria-pressed', String(s.held === id))
    b.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || drag) return
      dragged = false
      drag = { id, pointer: e.pointerId, x: e.clientX, y: e.clientY, ghost: null, from: b, row: null }
    })
    return b
  }

  function chips(s: Session, lane: LaneId | null): HTMLElement {
    const box = make('div', 'ebap-chips')
    box.append(
      ...squadsOn(s.army, s.plan, lane).map((q) => chip(s, q.id, 'squad', `${q.id.replace('squad-', '')} · ${q.soldiers}`, `${q.name}: ${squadText(q)}`)),
      ...enginesOn(s.army, s.plan, lane).map((e) => chip(s, e.id, e.kind, e.kind === 'ram' ? 'Ram' : 'Cat.', e.name)),
    )
    if (lane && !box.childElementCount) box.append(make('p', 'ebap-none', 'Nobody yet'))
    return box
  }

  function laneCard(s: Session, id: LaneId): HTMLElement {
    const zone = s.site.zones[id]
    const { target, march } = s.plan.lanes[id]
    const o = assessLane(s.site, s.army, s.plan, id)
    const card = make('section', 'ebap-lane')
    card.dataset.drop = id
    card.toggleAttribute('data-on', id === s.lane)
    card.setAttribute('aria-label', zone.name)
    const name = button('ebap-name', '', `lane-${id}`, () => pickLane(id))
    const facts = make('span', '', `${o.fire} fire`)
    if (o.odds) {
      const odds = make('i', '', `${o.odds[0].toUpperCase()}${o.odds.slice(1)}`)
      odds.dataset.odds = o.odds
      facts.prepend(odds, ', ')
    }
    name.append(make('b', '', zone.name), facts)
    const opts = make('div', 'ebap-opts')
    const option = (label: string, value: string, key: string, next: () => void): HTMLButtonElement => {
      const b = button('', '', `${key}-${id}`, next)
      b.append(make('small', '', label), value)
      b.setAttribute('aria-label', `${zone.name}, ${label}: ${value}. Press to change.`)
      return b
    }
    opts.append(
      option('Breach', TARGET_NAMES[target], 'target', () => {
        const can = TARGET_IDS.filter((t) => zone.targets.includes(t))
        pickTarget(id, can[(can.indexOf(target) + 1) % can.length])
      }),
      option('March', MARCH_NAMES[march], 'march', () => {
        if (!now) return
        const next = march === 'shields' ? 'rush' : 'shields'
        now.plan = setMarch(now.plan, id, next)
        now.lane = id
        say(next === 'shields' ? 'Shields up: slower, and most of the fire is stopped.' : 'Rush: fast and in the open.')
        draw()
      }),
    )
    card.append(name, opts, chips(s, id))
    return card
  }

  function draw(): void {
    const s = now
    if (!s) return
    const key = document.activeElement instanceof HTMLElement && root.contains(document.activeElement) ? document.activeElement.dataset.key : undefined
    const scroll = camp.querySelector('.ebap-chips')?.scrollLeft ?? 0
    map.querySelector('.ebap-live')!.innerHTML = planArt(s.site, s)
    lanes.replaceChildren(...LANE_IDS.map((l) => laneCard(s, l)))
    const waiting = chips(s, null)
    const toCamp = button('', 'Camp', 'camp', () => (now?.held ? put(now.held, null) : say('In camp: whoever has no road. They come up as others fall.')))
    camp.replaceChildren(toCamp, waiting)
    waiting.scrollLeft = scroll
    goalButtons.forEach((b, i) => b.setAttribute('aria-pressed', String(INNER_GOALS[i] === s.plan.inner)))
    // not `disabled`: pressed, it says why not
    go.setAttribute('aria-disabled', String(!!planProblem(s.army, s.plan)))
    if (key) root.querySelector<HTMLElement>(`[data-key="${key}"]`)?.focus({ preventScroll: true })
  }

  // ---- dragging ----

  const dropAt = (x: number, y: number): { el: HTMLElement; lane: LaneId | null } | null => {
    const hit = document.elementFromPoint(x, y)
    const onMap = hit?.closest<SVGElement>('[data-lane]')?.dataset.lane
    const el = onMap ? lanes.querySelector<HTMLElement>(`[data-drop="${onMap}"]`) : hit?.closest<HTMLElement>('[data-drop]')
    return el && root.contains(el) ? { el, lane: LANE_IDS.find((l) => l === el.dataset.drop) ?? null } : null
  }
  const mark = (el: HTMLElement | null): void => {
    for (const d of root.querySelectorAll('[data-over]')) if (d !== el) d.removeAttribute('data-over')
    el?.setAttribute('data-over', '')
  }
  function endDrag(): void {
    drag?.ghost?.remove()
    drag = null
    mark(null)
  }
  const onMove = (e: PointerEvent): void => {
    if (!drag || e.pointerId !== drag.pointer) return
    const dx = e.clientX - drag.x
    const dy = e.clientY - drag.y
    if (!drag.ghost && !drag.row) {
      if (Math.hypot(dx, dy) < DRAG) return
      // along a row with more in it than fits: that pushes the row
      const el = drag.from.closest<HTMLElement>('.ebap-chips')
      if (el && el.scrollWidth > el.clientWidth + 1 && Math.abs(dx) > Math.abs(dy) * 3) drag.row = { el, left: el.scrollLeft }
    }
    if (drag.row) {
      drag.row.el.scrollLeft = drag.row.left - dx
      return
    }
    if (!drag.ghost) {
      drag.ghost = make('div', 'ebap-ghost')
      const copy = drag.from.cloneNode(true) as HTMLElement
      copy.removeAttribute('data-key')
      copy.style.width = `${drag.from.offsetWidth}px`
      drag.ghost.append(copy)
      root.append(drag.ghost)
    }
    drag.ghost.style.left = `${e.clientX}px`
    drag.ghost.style.top = `${e.clientY}px`
    mark(dropAt(e.clientX, e.clientY)?.el ?? null)
  }
  const onUp = (e: PointerEvent): void => {
    if (!drag || e.pointerId !== drag.pointer) return
    const { id, ghost, row } = drag
    const to = ghost && e.type === 'pointerup' ? dropAt(e.clientX, e.clientY) : null
    dragged = !!ghost || !!row
    endDrag()
    if (to) put(id, to.lane)
    // (the click that follows comes before this)
    if (dragged) setTimeout(() => (dragged = false), 0)
  }

  // ---- the map, the keys ----

  map.addEventListener('click', (e) => {
    const hit = (e.target as Element).closest<SVGElement>('[data-section],[data-lane],[data-goal]')
    if (!hit) return
    const { section, lane, goal } = hit.dataset
    if (section) pickSection(section as TargetId)
    else if (lane) pickLane(lane as LaneId)
    else pickGoal(goal as InnerGoal)
  })

  // On window, before the game's own listeners; only there while open, so the game gets its keys back.
  function onKey(e: KeyboardEvent): void {
    if (e.ctrlKey || e.metaKey || e.altKey || !now) return
    e.stopImmediatePropagation()
    if (e.key === 'Tab') {
      const stops = [...root.querySelectorAll<HTMLElement>('button')]
      const i = stops.indexOf(document.activeElement as HTMLElement)
      e.preventDefault()
      stops[i < 0 ? 0 : (i + (e.shiftKey ? stops.length - 1 : 1)) % stops.length].focus()
      return
    }
    // a key still down from the screen before must not choose
    if (e.repeat) return e.preventDefault()
    const lane = LANE_IDS[Number(e.key) - 1]
    if (e.key === 'Escape') {
      e.preventDefault()
      if (drag) endDrag()
      else if (now.held) pickPiece(now.held)
      else cancel()
    } else if (lane) pickLane(lane)
    else if (e.key === '0' && now.held) put(now.held, null)
  }

  // nothing done on this screen reaches the game underneath
  for (const type of ['pointerdown', 'pointermove', 'pointerup', 'mousedown', 'mousemove', 'mouseup', 'click', 'touchstart', 'touchmove', 'touchend', 'wheel', 'contextmenu']) {
    root.addEventListener(type, (e) => e.stopPropagation(), { passive: true })
  }

  function shut(): void {
    endDrag()
    now = null
    window.removeEventListener('keydown', onKey, true)
    for (const t of ['pointerup', 'pointercancel'] as const) window.removeEventListener(t, onUp, true)
    window.removeEventListener('pointermove', onMove, true)
    root.hidden = true
    if (returnFocus?.isConnected) returnFocus.focus({ preventScroll: true })
    returnFocus = null
  }

  function cancel(): void {
    if (!now) return
    const { plan } = now
    shut()
    props.onCancel?.(plan)
  }

  function confirm(): void {
    if (!now) return
    const { site, army, plan } = now
    const why = planProblem(army, plan)
    if (why) return say(PLAN_PROBLEM_TEXT[why], true)
    const d = deploy(site, army, plan)
    if (!d) return
    shut()
    props.onConfirm(d, plan)
  }

  return {
    open(brief, saved) {
      if (now) return
      const site = planningSite(brief)
      const army = planArmy(brief.attackers, brief.engines)
      const plan = saved ? normalizePlan(site, army, saved) : suggestPlan(site, army)
      now = { site, army, plan, held: null, lane: 'center' }
      now.lane = busiest(now)
      title.textContent = `Attack on ${brief.baseName || `the ${FACTION_NAMES[brief.defender]} base`}`
      map.innerHTML = mapSvg(groundArt(site))
      if (document.pointerLockElement) document.exitPointerLock()
      returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
      root.hidden = false
      root.scrollTop = 0
      window.addEventListener('keydown', onKey, true)
      for (const t of ['pointerup', 'pointercancel'] as const) window.addEventListener(t, onUp, true)
      window.addEventListener('pointermove', onMove, true)
      const idle = Math.min(PLAN.field, army.squads.length) - army.squads.filter((q) => plan.posts[q.id]).length
      if (idle > 0) say('Pick a squad, then a road.')
      else describe(now)
      draw()
      go.focus({ preventScroll: true })
    },
    close: cancel,
    get isOpen() { return !!now },
    get plan() { return now?.plan ?? null },
    destroy() {
      if (now) shut()
      root.remove()
    },
  }
}
