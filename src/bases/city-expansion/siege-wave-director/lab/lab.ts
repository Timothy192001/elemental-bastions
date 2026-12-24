// Dev page (`npm run dev`, then /src/bases/city-expansion/siege-wave-director/lab/?side=defend): the wave banner over the
// siege HUD and the game's real phone controls, with a made-up battle in which an attacker falls every `every` seconds.
// `&level=8&faction=flame&speed=4`; `&still` waits for `waveLab.run(seconds)` (check.cjs). Not in the build.
import { FACTION_IDS, type FactionId } from '../../../core/index.ts'
import { WaveDirector, createWaveBanner, type DefenceView, type WaveDirectorEvent } from '../index.ts'

const q = new URLSearchParams(location.search)
const faction = FACTION_IDS.find((f) => f === q.get('faction')) ?? ('flame' as FactionId)
const speed = Number(q.get('speed')) || 1
const every = 1.6
let director = new WaveDirector({ seed: 1, attacker: faction, level: 1, trophies: 0 })
let view: DefenceView = { walls: 1, gate: 1, defenders: 1 }
let up: { id: string; hp: number; boss: boolean }[] = []
let called = 0
const log: WaveDirectorEvent[] = []

const banner = createWaveBanner({
  callNow() {
    called++
    director.callNow()
  },
  repairs: () => (view.walls < 0.97 ? `Walls ${Math.round(view.walls * 100)}%, crews at work` : null),
})

function reset(level = Number(q.get('level')) || 5): void {
  director = new WaveDirector({ seed: 11, attacker: faction, level, trophies: 1500, phone: matchMedia('(pointer: coarse)').matches })
  view = { walls: 1, gate: 1, defenders: 1 }
  up = []
  log.length = 0
  banner.show(false)
  banner.show(true)
}

function step(dt: number): void {
  const events = director.step(dt, view)
  banner.tell(events)
  log.push(...events)
  for (const e of events) {
    if (e.type === 'spawn') for (let i = 0; i < e.order.count; i++) up.push({ id: e.order.id, hp: e.order.role ? 1 : 10, boss: e.order.unit === 'champion' })
  }
  view.walls = Math.min(1, Math.max(0.1, view.walls + (up.length ? -0.004 : 0.01) * dt))
  const first = up[0]
  if (first && (first.hp -= dt / every) <= 0) {
    up.shift()
    director.fell(first.id)
  } else if (first?.boss) director.championHealth(first.hp / 10)
  banner.update(director, dt)
}

const waveLab = {
  banner, log, reset,
  get director() { return director },
  get called() { return called },
  run(seconds: number) {
    for (let t = 0; t < seconds; t += 0.05) step(0.05)
  },
  /** On to the break before wave `n`, into it, or to its champion. */
  to(n: number, phase: 'breather' | 'assault' | 'boss') {
    const there = (): boolean => director.plan.number === n && (phase === 'boss' ? up.some((u) => u.boss) : director.phase === phase)
    for (let k = 0; k < 40_000 && !there(); k++) step(0.05)
  },
}
;(window as unknown as { waveLab: typeof waveLab }).waveLab = waveLab
reset()
banner.update(director, 0)
if (!q.has('still')) {
  let last = performance.now()
  const frame = (t: number): void => {
    step(Math.min(0.1, (t - last) / 1000) * speed)
    last = t
    requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)
}
