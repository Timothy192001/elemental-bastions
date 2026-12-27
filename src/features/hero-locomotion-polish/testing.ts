// For the test only: a hero without a picture. The exported fighters' real skeletons and clips, moved by the real walk
// (src/bases/walker) through the real `MotionDrive`, and measured on the bones it writes.
import * as THREE from 'three'
import { MOVE_FEEL } from '../../game/move-feel.ts'
import { WALKER, makeWalkerState, noInput, walkAt, type WalkerInput, type WalkerState } from '../../bases/walker/walker.ts'
import { makeCaptainState, type CaptainState } from '../../game/captain.ts'
import { MotionBody } from '../../game/motion-body.ts'
import { MotionDrive } from '../../game/motion-drive.ts'
import { readMotion } from '../../game/motion-glb.ts'
import { makeGraph } from '../../game/motion-graph.ts'
import { buildLibrary, type FullLibrary } from '../../game/motion-library.ts'
import { mergeManifests, parseManifest } from '../../game/motion-manifest.ts'
import { BONES, PARENT, type RigRest } from '../../game/motion-rig.ts'

interface Fs { readFileSync(p: URL): Uint8Array; readdirSync(p: URL): string[] }
const fs = (globalThis as unknown as { process: { getBuiltinModule(n: string): Fs } }).process.getBuiltinModule('node:fs')
const forge = new URL('../../../public/models/forge/', import.meta.url)
type MotionFile = ReturnType<typeof readMotion>
const read = (p: URL): MotionFile => {
  const b = fs.readFileSync(p)
  return readMotion(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer)
}
let packs: { own: MotionFile; packs: MotionFile[]; told: ReturnType<typeof mergeManifests> } | null = null

/** A fighter's measurements and clips, as the game puts them together. */
export function fighter(name: string): FullLibrary {
  packs ??= {
    own: read(new URL('../rigged/captain_anims.glb', forge)),
    packs: fs.readdirSync(new URL('packs/', forge)).filter((n) => n.endsWith('.glb')).map((n) => read(new URL(`packs/${n}`, forge))),
    told: mergeManifests([parseManifest(JSON.parse(new TextDecoder().decode(fs.readFileSync(new URL('animation-manifest.json', forge)))))]),
  }
  return buildLibrary(read(new URL(`fighters/${name}.glb`, forge)).rest!, [
    ...packs.packs.map((f) => ({ from: 'pack' as const, rest: f.rest!, scale: f.scale, clips: f.clips })),
    { from: 'game', rest: packs.own.rest!, scale: packs.own.scale, clips: packs.own.clips },
  ], packs.told)
}

/** The shared skeleton as three.js bones. */
function bonesFor(rest: RigRest): THREE.Group {
  const root = new THREE.Group()
  const bones = BONES.map((name, i) => {
    const b = new THREE.Bone()
    b.name = name
    b.position.fromArray(rest.offset, i * 3)
    b.quaternion.fromArray(rest.turn, i * 4)
    return b
  })
  bones.forEach((b, i) => (PARENT[i] < 0 ? root : bones[PARENT[i]]).add(b))
  return root
}

export class TestHero {
  readonly holder = new THREE.Group()
  readonly drive: MotionDrive
  readonly state: CaptainState
  readonly walk: WalkerState = makeWalkerState()
  readonly input: WalkerInput = noInput()
  camYaw = 0
  time = 0
  private readonly bones = new Map<string, THREE.Object3D>()

  constructor(lib: FullLibrary, calm: boolean) {
    const root = bonesFor(lib.rest)
    this.holder.add(root)
    this.drive = new MotionDrive(new MotionBody(root, lib.rest, lib, makeGraph(lib, { seed: 7 })))
    this.state = Object.assign(makeCaptainState(), { calm, grounded: true, alive: true, foeDist: calm ? Infinity : 4, groundAt: () => 0 })
    root.traverse((o) => this.bones.set(o.name, o))
  }

  /** One frame: the stick ahead and to the right (seen from the camera), then the body. A full stick is a fighter's
   *  run here, not the walk about the base, so that every pace of the stride can be asked for. */
  frame(ahead: number, right = 0, sprint = false, dt = 1 / 60): void {
    const { walk, holder, state, drive } = this
    this.input.moveY = ahead
    this.input.moveX = right
    this.input.sprint = sprint
    walkAt(walk, this.input, this.camYaw, [], WALKER.run * (sprint ? MOVE_FEEL.sprint : 1), dt)
    this.time += dt
    holder.position.set(walk.x, 0, walk.z)
    holder.rotation.y = walk.yaw
    holder.updateMatrixWorld(true)
    state.speed = walk.speed
    state.turnRate = walk.turnRate
    drive.follow(holder.matrixWorld.elements, dt)
    drive.update(dt, state)
    holder.updateMatrixWorld(true)
  }

  /** A joint in the world, or in the figure's own space (left, up, forward). */
  at(name: string, own = false): THREE.Vector3 {
    const v = new THREE.Vector3().setFromMatrixPosition(this.bones.get(name)!.matrixWorld)
    return own ? this.holder.worldToLocal(v) : v
  }

  /** Every bone's turn, one after the other. */
  turns(): number[] {
    return BONES.flatMap((n) => this.bones.get(n)!.quaternion.toArray())
  }
}
