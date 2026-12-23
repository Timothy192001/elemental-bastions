// Dev page for Trial 2's buttons and bars (`npm run dev`, then /tools/bend-hud-lab/): the page's own HUD and touch
// markup and styles, the game's real Input, the duel's bars, the radar and the pause row, with the real move
// controller (bending.ts) behind the buttons, so a press runs its frames, costs stamina and cools down as in a match.
// `window.lab` drives it for tools/shots/bend-hud.cjs. Not in the build.
import '/src/style.css'
import { BendHud } from '../../src/game/bending-hud.ts'
import { BendInput, bendHint, bendKit, bendKitId, useBendKit } from '../../src/game/bending-input.ts'
import { stancesOf, type BendMoveId } from '../../src/game/bending-moves.ts'
import { askedMove } from '../../src/game/bending-fight.ts'
import { getPages, setPages } from '../../src/game/loadouts.ts'
import { hudState, newBend, press, stepBend, thaw, type BendCtx } from '../../src/game/bending.ts'
import { DuelHud } from '../../src/game/duel-hud.ts'
import { padStyle } from '../../src/game/gamepad.ts'
import { Input } from '../../src/game/input.ts'
import { Minimap } from '../../src/game/minimap.ts'
import { initMoveWheel } from '../../src/game/move-wheel-hud.ts'
import { initPadHud } from '../../src/game/pad-hud.ts'
import { initPhoneHud, showBrief } from '../../src/game/phone-hud.ts'
import { addSettingsButton, getSettings, onSettingsChange } from '../../src/game/settings.ts'
import { addHelpButton } from '../../src/game/tutorial.ts'

const page = new DOMParser().parseFromString(await (await fetch('/index.html')).text(), 'text/html')
for (const id of ['hud', 'touch', 'btn-pause']) {
  const el = document.importNode(page.getElementById(id) as HTMLElement, true)
  el.hidden = false
  document.body.appendChild(el)
}
const hudEl = document.getElementById('hud') as HTMLElement
const canvas = document.getElementById('view') as HTMLCanvasElement

// as game.ts does at start
const input = new Input(canvas, () => true, () => 'play')
input.depthControls = false
const wheel = initMoveWheel({ items: () => [], pick() {}, freeMouse() {}, closed() {}, canOpen: () => true, back() {} })
wheel.show(true)
const padHud = initPadHud(null)
initPhoneHud()
addSettingsButton()
addHelpButton()
const applySettings = (): void => {
  const s = getSettings()
  input.simple = s.simpleControls
  document.body.classList.toggle('eb-simple', s.simpleControls)
  document.body.style.setProperty('--eb-hud', `${s.hudScale}`)
}
applySettings()
onSettingsChange(applySettings)
const radar = new Minimap(hudEl, { playerFaction: 'earth' })
const duel = new DuelHud(hudEl)

// ?kit=earth | water | fire | air: their buttons
useBendKit(new URLSearchParams(location.search).get('kit') as 'earth' | 'water' | 'fire' | 'air' | null ?? 'earth')
const BEND_ORDER = bendKit().order
const bend = new BendInput()
const hud = new BendHud(hudEl, bend)
/** this bender's first stance, as bending-run.ts begins with it */
const first = stancesOf(bendKit())[0]
const state = newBend()
state.stance = first
const ctx: BendCtx = { grounded: true, stun: 0, live: true }
/** what came through: the moves, and what the usual controls would have done */
const COUNTS = { punches: 0, jumps: 0, jumpEdges: 0, swaps: 0, dashes: 0, dodges: 0, skills: 0, locks: 0, switches: 0, abilities: 0, storms: 0, look: 0 }
const log = { moves: [] as BendMoveId[], ...COUNTS, forward: 0, strafe: 0, sprint: false, attack: false, holds: false, guards: false }

/** One game step, in the order game.ts does it. */
function step(dt: number): void {
  input.sample()
  const look = input.takeLook()
  log.look += Math.abs(look.dx) + Math.abs(look.dy)
  for (const [k, on] of [
    ['jumpEdges', input.jumpEdge], ['swaps', input.swapEdge || input.swapBackEdge], ['dashes', input.dashEdge], ['dodges', input.dodgeEdge || input.dodgeSide !== 0],
    ['skills', input.skillEdge || input.skillSwapEdge || input.skillSwapBackEdge], ['locks', input.lockEdge], ['switches', input.switchDir !== 0], ['abilities', input.abilityEdge], ['storms', input.stormEdge],
  ] as const) if (on) log[k]++
  input.clearEdges()
  Object.assign(log, { forward: input.forward, strafe: input.strafe, sprint: input.sprint, attack: input.attack, holds: input.block || input.heavy || input.surge || input.ability || input.skill || input.dodgeHeld })
  const p = bend.take()
  log.guards = bend.blocking
  state.stance = bend.stance // (as bending-run.ts does)
  log.moves.push(...p.moves)
  if (p.punch) log.punches++
  if (p.jump) log.jumps++
  const id = askedMove(state, ctx, p.moves, p.jump)
  if (id) press(state, id, input.strafe, input.forward)
  ctx.stun = Math.max(0, ctx.stun - dt)
  const out = stepBend(state, dt, ctx, 0)
  bend.stance = state.stance
  // as stepFighter in bending-fight.ts: the ice goes on Break-Free's own frame
  if (out.marks.some((m) => m.mark === 'burst')) {
    thaw(state, true)
    ctx.stun = 0
  }
}

let shown = true
function draw(dt: number): void {
  const v = hudState(state, ctx, BEND_ORDER)
  Object.assign(v, fake)
  hud.update({ ...v, device: device ?? bend.device(), padStyle: padStyle(input.padName) }, dt)
  padHud.update(input.padActive, input.padName, 'Blast', 'Wall')
  radar.update({ x: 0, z: 0, yaw: 0 }, [], [])
  duel.update({ name: 'Earth', hp: 0.72, balance: 0.4, surge: 160, wins: 1, color: '#d9a441' }, { name: 'Water', hp: 0.55, balance: 0.2, surge: 100, wins: 0, color: '#4aa8ff' }, 74, 2)
}

/** laid over the controller's own state (for a still picture) */
let fake: Partial<ReturnType<typeof hudState>> = {}
let device: 'keys' | 'pad' | 'touch' | null = null
let auto = true
let last = performance.now()
function frame(now: number): void {
  requestAnimationFrame(frame)
  const dt = Math.min(0.05, (now - last) / 1000)
  last = now
  if (!auto) return
  step(dt)
  if (shown) draw(dt)
}
const tip = (): string => bendHint(bend.device(), padStyle(input.padName))

const lab = {
  input, bend, hud, state, ctx, log, duel, wheel,
  /** Trial 2 on or off (off: the page as every other mode has it) */
  play(on: boolean): void {
    shown = on
    bend.setActive(on)
    hud.show(on)
    if (!on) duel.hide()
  },
  auto(on: boolean): void {
    auto = on
    last = performance.now()
  },
  /** runs n frames of 1/60 s now */
  run(n: number): void {
    for (let i = 0; i < n; i++) {
      step(1 / 60)
      if (shown) draw(1 / 60)
    }
  },
  device(d: typeof device): void {
    device = d
  },
  fake(f: typeof fake): void {
    fake = f
  },
  /** everything ready again */
  reset(): void {
    fake = {}
    ctx.stun = 0
    ctx.grounded = true
    Object.assign(state, newBend(state.book))
    bend.stance = state.stance = first
    bend.firstPages()
    log.moves.length = 0
    Object.assign(log, COUNTS)
  },
  cool(list: Partial<Record<BendMoveId, number>>): void {
    for (const id of BEND_ORDER) state.cd[id] = list[id] ?? 0
  },
  press: (id: BendMoveId) => press(state, id),
  /** the page in use, from 1 */
  page(n: number): void {
    bend.setPage(n - 1)
  },
  pages: () => getPages(bendKitId()),
  setPages: (p: BendMoveId[][]) => setPages(bendKitId(), p),
  back(cls: string): void {
    ;(document.getElementById('lab-back') as HTMLElement).className = cls
  },
  call: (text: string) => duel.say(text),
  /** the opening tip: the page's hint line, and on a phone the start card */
  brief(): void {
    ;(document.getElementById('hint') as HTMLElement).textContent = tip()
    showBrief(hudEl, 'Round 1 · 0 – 0', tip())
  },
  /** a notch and a home bar: a desktop browser has none, so the styles here read them from variables */
  notch(top: number, right: number, bottom: number, left: number): void {
    for (const st of document.querySelectorAll('style')) if (st.textContent?.includes('env(safe-area')) st.textContent = st.textContent.replace(/env\(safe-area-inset-(\w+)\)/g, 'var(--sa-$1, 0px)')
    for (const [k, v] of Object.entries({ top, right, bottom, left })) document.documentElement.style.setProperty(`--sa-${k}`, `${v}px`)
    window.dispatchEvent(new Event('resize'))
  },
}
declare global {
  interface Window {
    lab: typeof lab
    ready: boolean
  }
}
window.lab = lab
lab.play(true)
requestAnimationFrame(frame)
window.ready = true
