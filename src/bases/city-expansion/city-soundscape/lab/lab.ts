// Dev page: walk a starter base with your ears, and call a siege. `npm run dev`, then
// /src/bases/city-expansion/city-soundscape/lab/index.html. Not in the build.
// `window.lab.measure(...)` renders offline and gives loudness in numbers.

import { FACTION_IDS, FACTION_NAMES, type FactionId } from '../../../core/index.ts'
import { createCitySoundscape, starterStations, type CitySoundscape, type Listener, type SiegeStart, type Station } from '../index.ts'

const $ = (id: string): HTMLElement => document.getElementById(id)!
let faction: FactionId = 'tide'
let stations = starterStations(faction, 1)
const ear: Listener = { x: 0, z: 0, yaw: 0 }
const city: CitySoundscape = createCitySoundscape({ faction, seed: 1 })

function button(into: string, text: string, fn: (b: HTMLButtonElement) => void): HTMLButtonElement {
  const b = document.createElement('button')
  b.textContent = text
  b.onclick = () => fn(b)
  $(into).append(b)
  return b
}

const picks = FACTION_IDS.map((f) =>
  button('factions', FACTION_NAMES[f], (b) => {
    faction = f
    stations = starterStations(f, 1)
    city.setFaction(f, stations)
    for (const p of picks) p.classList.toggle('on', p === b)
  }),
)
picks[FACTION_IDS.indexOf(faction)].classList.add('on')

let wave = 0
button('war', 'Next wave', () => city.startSiege({ wave: ++wave }))
button('war', 'Last assault', () => city.setSiegeIntensity(1))
button('war', 'Siege over', () => {
  wave = 0
  city.endSiege()
})
button('war', 'Horn', () => city.blowHorn(faction))
button('war', 'Mute', (b) => {
  city.setMuted(!city.muted)
  b.classList.toggle('on', city.muted)
})
for (const k of ['master', 'ambience', 'sfx'] as const) {
  const l = document.createElement('label')
  const i = document.createElement('input')
  Object.assign(i, { type: 'range', min: '0', max: '1', step: '0.01', value: '1' })
  i.oninput = () => city.setVolumes({ [k]: Number(i.value) })
  l.append(`${k} `, i)
  $('volumes').append(l)
}

const map = $('map') as HTMLCanvasElement
const pen = map.getContext('2d')!
const SCALE = 2.6
// north up: +z is up, and with yaw 0 the right hand is at -x
const px = (x: number): number => map.width / 2 - x * SCALE
const pz = (z: number): number => map.height / 2 - z * SCALE
map.onpointermove = (e) => {
  if (!e.buttons) return
  const r = map.getBoundingClientRect()
  const x = -(((e.clientX - r.left) / r.width) * map.width - map.width / 2) / SCALE
  const z = -(((e.clientY - r.top) / r.height) * map.height - map.height / 2) / SCALE
  if (Math.hypot(x - ear.x, z - ear.z) > 0.3) ear.yaw = Math.atan2(x - ear.x, z - ear.z)
  ear.x = x
  ear.z = z
}

function frame(): void {
  requestAnimationFrame(frame)
  city.update(ear)
  pen.clearRect(0, 0, map.width, map.height)
  pen.font = '13px system-ui'
  pen.fillStyle = '#e0b354'
  for (const s of stations) {
    pen.fillRect(px(s.x) - 4, pz(s.z) - 4, 8, 8)
    pen.fillText(s.kind, px(s.x) + 8, pz(s.z) + 4)
  }
  pen.strokeStyle = pen.fillStyle = '#fff'
  pen.beginPath()
  pen.arc(px(ear.x), pz(ear.z), 5, 0, 7)
  pen.fill()
  pen.moveTo(px(ear.x), pz(ear.z))
  pen.lineTo(px(ear.x + Math.sin(ear.yaw) * 8), pz(ear.z + Math.cos(ear.yaw) * 8))
  pen.stroke()
  $('info').textContent = JSON.stringify(city.info(), (_k, v) => (typeof v === 'number' ? Math.round(v * 100) / 100 : v), 1)
}
frame()

interface Measure {
  faction: FactionId
  seconds: number
  stations?: Station[]
  ambience?: boolean
  siege?: SiegeStart
  volumes?: { master?: number; ambience?: number; sfx?: number }
  /** s from the start that are not counted (fading in) */
  skip?: number
}

/** Loudness of the raw buses, before any limiter: RMS and peak in dBFS, and RMS of each second. */
async function measure(m: Measure) {
  const rate = 32000
  const ctx = new OfflineAudioContext(2, m.seconds * rate, rate)
  const at = createCitySoundscape({
    faction: m.faction, seed: 1, stations: m.stations ?? [], ambience: m.ambience, volumes: m.volumes, touch: false, output: () => ctx.destination,
  })
  if (m.siege) at.startSiege(m.siege)
  for (let t = 0.03; t < m.seconds; t += 0.03) {
    void ctx.suspend(t).then(() => {
      at.update({ x: 0, z: 0, yaw: 0 })
      void ctx.resume()
    })
  }
  const buf = await ctx.startRendering()
  const [l, r] = [buf.getChannelData(0), buf.getChannelData(1)]
  const db = (v: number): number => Math.round(200 * Math.log10(Math.max(1e-6, v))) / 10
  const from = (m.skip ?? 0) * rate
  let sum = 0
  let peak = 0
  for (let i = from; i < l.length; i++) {
    sum += (l[i] ** 2 + r[i] ** 2) / 2
    peak = Math.max(peak, Math.abs(l[i]), Math.abs(r[i]))
  }
  const each: number[] = []
  for (let s = 0; s < m.seconds; s++) {
    let e = 0
    for (let i = s * rate; i < (s + 1) * rate; i++) e += (l[i] ** 2 + r[i] ** 2) / 2
    each.push(db(Math.sqrt(e / rate)))
  }
  return { rms: db(Math.sqrt(sum / (l.length - from))), peak: db(peak), each, played: at.info().voices.played, dropped: at.info().voices.dropped }
}

declare global {
  interface Window {
    lab: { city: CitySoundscape; ear: Listener; measure: typeof measure }
  }
}
window.lab = { city, ear, measure }
