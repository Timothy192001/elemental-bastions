// Listening page: pick a faction, then drag the listener about the starter base's plan. Not in the build.
import { FACTION_IDS, FACTION_NAMES, type FactionId } from '../../../core/index.ts'
import { ZONE_IDS, ZONE_NAMES, starterBaseLayout } from '../../../layout/index.ts'
import { createCityAudio, setCityAudioZone, type CityAudioEngine, type CityAudioZone, type CityEar } from '../index.ts'

const el = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T
const map = el<HTMLCanvasElement>('map')
const pen = map.getContext('2d')!
const SEED = Number(new URLSearchParams(location.search).get('seed') ?? 1)
const SCALE = 5

let city: CityAudioEngine | null = null
let faction: FactionId = 'stone'
let zone: CityAudioZone = null
// up on the map is the War Gate (+z); the listener looks there, so its right is -x: the map is drawn from above, mirrored
const ear: CityEar = { x: 0, z: 2, yaw: 0 }

function show(): void {
  for (const b of document.querySelectorAll<HTMLElement>('[data-faction]')) b.classList.toggle('on', !!city && b.dataset.faction === faction)
  for (const b of document.querySelectorAll<HTMLElement>('[data-zone]')) b.classList.toggle('on', b.dataset.zone === String(zone))
}

function button(into: string, key: string, value: string, label: string, act: () => void): void {
  const b = document.createElement('button')
  b.dataset[key] = value
  b.textContent = label
  b.onclick = () => {
    act()
    show()
  }
  el(into).append(b)
}

for (const id of FACTION_IDS) {
  button('factions', 'faction', id, FACTION_NAMES[id], () => {
    city?.dispose()
    faction = id
    city = createCityAudio({ faction, seed: SEED, volume: Number(el<HTMLInputElement>('volume').value) })
    city.setZone(zone)
  })
}
for (const id of [null, ...ZONE_IDS]) {
  button('zones', 'zone', String(id), id ? ZONE_NAMES[id] : 'No zone', () => {
    zone = id
    setCityAudioZone(id)
  })
}
el<HTMLInputElement>('volume').oninput = (e) => city?.setVolume(Number((e.target as HTMLInputElement).value))
el('mute').onclick = () => el('mute').classList.toggle('on', city?.toggleMute() ?? false)

const move = (e: PointerEvent): void => {
  if (e.buttons === 0) return
  const r = map.getBoundingClientRect()
  ear.x = -(((e.clientX - r.left) / r.width) * map.width - map.width / 2) / SCALE
  ear.z = -(((e.clientY - r.top) / r.height) * map.height - map.height / 2) / SCALE
}
map.onpointerdown = move
map.onpointermove = move

function draw(): void {
  const sx = (x: number): number => map.width / 2 - x * SCALE
  const sz = (z: number): number => map.height / 2 - z * SCALE
  pen.clearRect(0, 0, map.width, map.height)
  pen.font = '12px system-ui'
  pen.textAlign = 'center'
  for (const z of starterBaseLayout(faction, SEED).zones) {
    pen.beginPath()
    for (const p of z.area) pen.lineTo(sx(p.x), sz(p.z))
    pen.closePath()
    pen.fillStyle = '#343c45'
    pen.fill()
    pen.fillStyle = '#b9b2a2'
    pen.fillText(z.name, sx(z.centre.x), sz(z.centre.z))
  }
  pen.beginPath()
  pen.arc(sx(ear.x), sz(ear.z), 7, 0, Math.PI * 2)
  pen.fillStyle = '#ffd98a'
  pen.fill()
}

let last = performance.now()
function frame(now: number): void {
  const dt = Math.min(0.1, (now - last) / 1000)
  last = now
  city?.update(dt, ear)
  draw()
  el('info').textContent = city ? JSON.stringify(city.info(), null, 1) : 'Pick a faction.'
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame)
show()
