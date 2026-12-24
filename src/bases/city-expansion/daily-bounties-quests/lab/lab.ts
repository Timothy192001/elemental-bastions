// Dev-only (npm run dev, then /src/bases/city-expansion/daily-bounties-quests/lab/). Not in the build: nothing imports it.
// The board of each faction, and `window.lab` to open the screen, report progress and move the date. Real storage, a
// pretend purse. `?faction=stone` shows one board close.
import * as THREE from 'three'
import { FACTION_IDS, type FactionId } from '../../../core/index.ts'
import { createBountyBoardProp } from '../boardProp.ts'
import { createBountyBoard } from '../bountyBoardModal.ts'
import { bountyById } from '../bountyGenerator.ts'
import { readBounties, reportBounties, type BountyPurse } from '../bountyStore.ts'

const one = new URLSearchParams(location.search).get('faction') as FactionId | null
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.setSize(innerWidth, innerHeight)
renderer.toneMapping = THREE.ACESFilmicToneMapping
document.body.append(renderer.domElement)
const scene = new THREE.Scene()
scene.background = new THREE.Color(0xaab6c0)
const sun = new THREE.DirectionalLight(0xfff0d8, 3)
sun.position.set(3, 5, 6)
const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 60).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x8d8578 }))
scene.add(sun, new THREE.HemisphereLight(0xdfeaf5, 0x6b5f50, 1.4), ground)
const list = one ? [one] : FACTION_IDS
list.forEach((f, i) => {
  const p = createBountyBoardProp(f)
  p.object.position.x = (i - (list.length - 1) / 2) * 3.6
  p.setReady(i % 2 === 0)
  scene.add(p.object)
})
const camera = new THREE.PerspectiveCamera(38, innerWidth / innerHeight, 0.1, 100)
camera.position.set(one ? 1.8 : 0, 2, one ? 5.5 : 13)
camera.lookAt(0, 1.4, 0)
renderer.render(scene, camera)

const purse: BountyPurse & { left: number; paid: string[] } = {
  left: 1000,
  paid: [],
  room: () => purse.left,
  pay(r) {
    purse.left -= r.gold
    purse.paid.push(`${r.gold}/${r.shards}`)
    return true
  },
}
let shift = 0
const now = (): Date => new Date(Date.now() + shift * 86_400_000)
const board = createBountyBoard({ purse, now })
export const lab = {
  board, purse,
  /** Adds to the bounty in this place (0-2). */
  add(i: number, n: number): string[] {
    const { metric, faction } = bountyById(readBounties(now()).today[i].id)!
    return reportBounties([{ metric, n, factions: faction && [faction] }], now()).map((b) => b.id)
  },
  day(days: number): void {
    shift = days
  },
}
;(window as unknown as { lab: typeof lab }).lab = lab
board.open()
