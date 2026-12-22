import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { ELEMENTS, GLB_FILE, type ElementId } from './elements.ts'
import { loadCaptain, type Captain } from './captain.ts'
import {
  ARM_P,
  HIPS,
  JOINTS,
  applyMotion,
  computeSkin,
  makePose,
  makeStrikeBody,
  rollOffset,
  walkPose,
  type MotionPose,
  type RigPose,
} from './rig.ts'

/** A roll or flip in progress: travel direction in the figure's own frame, and the turn so far. */
export interface FigureRoll {
  dirX: number
  dirZ: number
  angle: number
}

// Height above the feet that a roll or flip turns around (about the middle of a tucked body).
const ROLL_PIVOT = 0.72
// How far the toes reach in front of the body's pivot, in world units.
const TOE_REACH = 0.18
const rollAxis = new THREE.Vector3()
// Whole-body part of a combo strike (twist into the cut, spin, lean), filled by applyMotion.
const strikeBody = makeStrikeBody()
// Tailored figures have no rig; their strike body still comes from the same maths.
const scratchPose = makePose()
const rollOut = { axisX: 0, axisZ: 0, x: 0, y: 0, z: 0 }

export interface Figure {
  root: THREE.Group
  twist: THREE.Group
  sword: THREE.Group
  ribbons: THREE.Object3D[]
  body: THREE.Mesh
  gold: THREE.Object3D
  bodyMat: THREE.MeshStandardMaterial
  bar: THREE.Mesh
  barGroup: THREE.Group
  ring: THREE.Mesh | null
  owned: THREE.Material[]
  hasGlb: boolean
  // Set once a GLB captain is worn: the invented skeleton that gives it a walk cycle and a chop.
  rig: FigureRig | null
  // Set once a rigged, motion-captured captain is worn (captain.ts); then the pose code here stands aside.
  anim: Captain | null
  // Armies (MASTER_PLAN 8.3): a soldier drawn by the crowd (crowd.ts); `anim` is then a pooled captain
  // lent while it is near the camera, or null
  crowd: boolean
}

interface FigureRig {
  bones: THREE.Bone[]
  pose: RigPose
}

interface GlbProto {
  geometry: THREE.BufferGeometry
  material: THREE.MeshStandardMaterial
  scale: number
  footY: number
}

const geoCache = new Map<string, THREE.BufferGeometry>()
const glbCache = new Map<ElementId, GlbProto>()

const goldMat = new THREE.MeshStandardMaterial({
  color: 0xe2b84a,
  roughness: 0.3,
  metalness: 0.78,
})
goldMat.userData.shared = true

const bladeMat = new THREE.MeshStandardMaterial({
  color: 0xd7dee6,
  roughness: 0.28,
  metalness: 0.7,
})
bladeMat.userData.shared = true

const handleMat = new THREE.MeshStandardMaterial({
  color: 0x2a241c,
  roughness: 0.7,
  metalness: 0.15,
})
handleMat.userData.shared = true

const ribbonMat = new THREE.MeshStandardMaterial({
  color: 0x1a1c22,
  roughness: 0.8,
  metalness: 0.05,
  side: THREE.DoubleSide,
})
ribbonMat.userData.shared = true

function paint(geo: THREE.BufferGeometry, color: number): THREE.BufferGeometry {
  const c = new THREE.Color(color)
  const n = geo.getAttribute('position').count
  const arr = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) {
    arr[i * 3] = c.r
    arr[i * 3 + 1] = c.g
    arr[i * 3 + 2] = c.b
  }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3))
  return geo
}

function bake(geo: THREE.BufferGeometry, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): THREE.BufferGeometry {
  const m = new THREE.Matrix4()
  m.makeRotationFromEuler(new THREE.Euler(rx, ry, rz))
  m.setPosition(x, y, z)
  geo.applyMatrix4(m)
  return geo
}

/** One copy of each small figure part for every light figure (look plan Step 97: a fresh copy per figure was never
 *  freed, so each match left ~280 geometries on the GPU). */
function sharedGeo(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let g = geoCache.get('part:' + key)
  if (!g) geoCache.set('part:' + key, (g = make()))
  return g
}

function bodyGeometry(id: ElementId, hero: boolean): THREE.BufferGeometry {
  const key = `${id}:${hero ? 'hero' : 'rank'}`
  const cached = geoCache.get(key)
  if (cached) return cached

  const el = ELEMENTS[id]
  const armor = el.armor
  const dark = el.armorDark
  const cloth = 0x2b2825
  const glove = 0x3c3834
  const sandal = 0xc6a56e
  const scabbard = 0x171614
  const eye = 0x14120f
  const parts: THREE.BufferGeometry[] = []

  const box = (w: number, h: number, d: number, x: number, y: number, z: number, color: number, rx = 0, ry = 0, rz = 0) => {
    parts.push(paint(bake(new THREE.BoxGeometry(w, h, d), x, y, z, rx, ry, rz), color))
  }
  const cyl = (
    rt: number,
    rb: number,
    h: number,
    x: number,
    y: number,
    z: number,
    color: number,
    rx = 0,
    ry = 0,
    rz = 0,
    seg = 7,
  ) => {
    parts.push(paint(bake(new THREE.CylinderGeometry(rt, rb, h, seg), x, y, z, rx, ry, rz), color))
  }
  const ico = (r: number, x: number, y: number, z: number, color: number, s = 1) => {
    const g = new THREE.IcosahedronGeometry(r, 0)
    g.scale(s, s, s)
    parts.push(paint(bake(g, x, y, z), color))
  }

  for (const side of [-1, 1]) {
    box(0.18, 0.05, 0.32, side * 0.13, 0.035, 0.03, sandal)
    box(0.12, 0.08, 0.14, side * 0.13, 0.1, -0.02, cloth)
    cyl(0.075, 0.085, 0.34, side * 0.13, 0.3, 0, cloth)
    box(0.16, 0.3, 0.13, side * 0.13, 0.3, 0.045, armor)
    box(0.17, 0.12, 0.15, side * 0.13, 0.5, 0.05, dark)
    cyl(0.095, 0.1, 0.3, side * 0.12, 0.7, 0, cloth)
  }

  box(0.42, 0.18, 0.24, 0, 0.9, 0, cloth)
  box(0.46, 0.09, 0.27, 0, 1.0, 0.01, 0x241f1b)
  box(0.1, 0.08, 0.08, 0, 1.0, 0.15, 0xd7b15a)

  for (const i of [-1.5, -0.5, 0.5, 1.5]) {
    box(0.16, 0.1, 0.2, i * 0.1, 0.84, 0.08, i % 1 === 0 ? armor : dark, 0.35, 0, 0)
  }
  box(0.34, 0.12, 0.22, 0, 0.78, 0.02, dark, 0.15, 0, 0)

  box(0.44, 0.38, 0.26, 0, 1.26, 0, armor)
  box(0.34, 0.3, 0.08, 0, 1.26, 0.15, dark)
  for (const x of [-0.1, -0.03, 0.04, 0.11]) {
    box(0.02, 0.26, 0.02, x, 1.26, 0.2, 0x1a1614)
  }

  for (const side of [-1, 1]) {
    box(0.28, 0.18, 0.3, side * 0.34, 1.4, 0, armor, 0, 0, side * -0.35)
    ico(0.11, side * 0.36, 1.46, 0, dark, 1)
    cyl(0.07, 0.075, 0.28, side * 0.46, 1.22, 0.04, cloth, 0, 0, side * 0.25)
    box(0.12, 0.2, 0.14, side * 0.5, 1.08, 0.08, armor, 0, 0, side * 0.2)
    box(0.1, 0.1, 0.12, side * 0.48, 0.96, 0.16, glove)
  }

  cyl(0.08, 0.1, 0.1, 0, 1.5, 0, cloth, 0, 0, 0, 8)
  box(0.2, 0.18, 0.16, 0, 1.6, 0.06, armor)
  box(0.16, 0.05, 0.06, 0, 1.6, 0.15, eye)
  box(0.1, 0.035, 0.03, 0, 1.54, 0.15, eye)
  box(0.05, 0.1, 0.04, 0, 1.58, 0.16, dark)

  const helm = new THREE.SphereGeometry(0.17, 8, 6)
  helm.scale(1.05, 0.92, 1.08)
  parts.push(paint(bake(helm, 0, 1.7, 0), armor))
  cyl(0.16, 0.24, 0.1, 0, 1.56, 0, dark, 0, 0, 0, 8)
  box(0.12, 0.16, 0.16, -0.16, 1.64, 0.02, armor, 0, 0, 0.45)
  box(0.12, 0.16, 0.16, 0.16, 1.64, 0.02, armor, 0, 0, -0.45)

  box(0.07, 0.08, 0.62, -0.2, 0.78, 0.1, scabbard, 0.55, 0.15, 0.65)
  box(0.14, 0.07, 0.06, -0.3, 0.98, 0.02, 0xe2b84a, 0.55, 0.15, 0.65)
  box(0.05, 0.06, 0.42, -0.12, 0.7, 0.18, scabbard, 0.7, 0.1, 0.4)
  box(0.1, 0.05, 0.05, -0.18, 0.86, 0.08, 0xe2b84a, 0.7, 0.1, 0.4)

  if (hero) {
    box(0.045, 0.22, 0.14, 0, 1.78, -0.16, el.accent)
  }

  const flat = parts.map((geo) => {
    if (!geo.index) return geo
    const non = geo.toNonIndexed()
    geo.dispose()
    return non
  })
  const merged = mergeGeometries(flat, false)
  for (const part of flat) part.dispose()
  if (!merged) throw new Error('Could not assemble the captain mesh')
  merged.computeBoundingSphere()
  geoCache.set(key, merged)
  return merged
}

function crescentGeometry(): THREE.BufferGeometry {
  const cached = geoCache.get('crescent')
  if (cached) return cached
  const arc = Math.PI * 1.28
  const geo = new THREE.TorusGeometry(0.4, 0.038, 6, 18, arc)
  geo.rotateZ(-Math.PI / 2 - arc / 2)
  geo.translate(0, 1.78, 0.08)
  geoCache.set('crescent', geo)
  return geo
}

export function makeFigure(id: ElementId, hero: boolean): Figure {
  const el = ELEMENTS[id]
  const root = new THREE.Group()
  const twist = new THREE.Group()
  root.add(twist)

  const bodyMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.56,
    metalness: 0.24,
    flatShading: true,
    emissive: new THREE.Color(0x000000),
  })
  const body = new THREE.Mesh(bodyGeometry(id, hero), bodyMat)
  body.castShadow = true
  body.receiveShadow = true
  body.name = 'body'
  twist.add(body)

  const gold = new THREE.Group()
  gold.name = 'gold'
  const crest = new THREE.Mesh(crescentGeometry(), goldMat)
  crest.castShadow = true
  const emblem = new THREE.Mesh(sharedGeo('emblem', () => new THREE.OctahedronGeometry(0.07, 0)), goldMat)
  emblem.position.set(0, 1.5, 0.2)
  emblem.scale.set(1, 0.7, 0.45)
  gold.add(crest, emblem)
  twist.add(gold)

  const sword = new THREE.Group()
  sword.name = 'sword'
  sword.position.set(0.42, 1.02, 0.18)
  const blade = new THREE.Mesh(sharedGeo('blade', () => new THREE.BoxGeometry(0.055, 0.9, 0.02)), bladeMat)
  blade.position.y = -0.42
  blade.castShadow = true
  const guard = new THREE.Mesh(sharedGeo('guard', () => new THREE.BoxGeometry(0.22, 0.045, 0.08)), goldMat)
  guard.position.y = 0.02
  const handle = new THREE.Mesh(sharedGeo('handle', () => new THREE.CylinderGeometry(0.028, 0.032, 0.2, 6)), handleMat)
  handle.position.y = 0.14
  sword.add(blade, guard, handle)
  twist.add(sword)
  // bare-handed bending (MASTER_PLAN 8.1): soldiers carry no sword either
  sword.visible = false

  const ribbons: THREE.Object3D[] = []
  for (const x of [-0.08, 0.1]) {
    const pivot = new THREE.Group()
    pivot.position.set(x, 1.62, -0.12)
    const cloth = new THREE.Mesh(sharedGeo('ribbon', () => new THREE.BoxGeometry(0.07, 0.52, 0.016)), ribbonMat)
    cloth.position.y = -0.26
    pivot.add(cloth)
    twist.add(pivot)
    ribbons.push(pivot)
  }

  const owned: THREE.Material[] = [bodyMat]
  const barGroup = new THREE.Group()
  barGroup.position.y = 2.48
  barGroup.name = 'keep'
  const bgMat = new THREE.MeshBasicMaterial({ color: 0x1a120e })
  const fillMat = new THREE.MeshBasicMaterial({ color: el.accent })
  owned.push(bgMat, fillMat)
  const bg = new THREE.Mesh(sharedGeo('barBg', () => new THREE.PlaneGeometry(0.84, 0.1)), bgMat)
  const bar = new THREE.Mesh(sharedGeo('barFill', () => new THREE.PlaneGeometry(0.8, 0.062)), fillMat)
  bar.position.z = 0.01
  barGroup.add(bg, bar)
  twist.add(barGroup)

  let ring: THREE.Mesh | null = null
  if (hero) {
    const ringMat = new THREE.MeshBasicMaterial({
      color: el.accent,
      transparent: true,
      opacity: 0.8,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
    owned.push(ringMat)
    ring = new THREE.Mesh(sharedGeo('heroRing', () => new THREE.RingGeometry(0.74, 0.92, 28)), ringMat)
    ring.rotation.x = -Math.PI / 2
    ring.position.y = 0.06
    ring.name = 'ring'
    root.add(ring)
  }

  if (!hero) root.scale.setScalar(0.96)

  return { root, twist, sword, ribbons, body, gold, bodyMat, bar, barGroup, ring, owned, hasGlb: false, rig: null, anim: null, crowd: false }
}

export function poseFigure(
  fig: Figure,
  time: number,
  moving: number,
  bob: number,
  lean: number,
  swing: number,
  deadT: number,
  motion: MotionPose | null = null,
  roll: FigureRoll | null = null,
): void {
  if (fig.crowd && !fig.anim) {
    // drawn by the crowd: nothing of this figure shows
    fig.root.rotation.x = 0
    fig.barGroup.visible = false
    return
  }
  if (fig.anim) {
    // Motion-captured captain: the animator drives the whole body (including death and rolls).
    fig.root.rotation.x = 0
    fig.twist.position.set(0, 0, 0)
    fig.twist.rotation.set(0, 0, 0)
    fig.barGroup.visible = deadT <= 0
    return
  }
  const swing01 = swing < 0 ? 0 : Math.min(1, swing / 0.46)
  if (deadT > 0) {
    fig.root.rotation.x = Math.min(1.2, deadT * 2)
    fig.twist.position.set(0, 0, 0)
    fig.twist.rotation.set(0, 0, 0)
    fig.barGroup.visible = false
    return
  }
  fig.root.rotation.x = 0
  fig.barGroup.visible = true
  const stride = Math.min(1, moving)
  if (fig.rig) {
    // A rigged captain runs on its own legs, so the body only gets a light lean and a small twist.
    const { bones, pose } = fig.rig
    walkPose(bob, stride, swing01, pose)
    if (motion) applyMotion(motion, pose, strikeBody)
    else strikeBody.twist = strikeBody.spin = strikeBody.lean = 0
    for (let i = 1; i < bones.length; i++) bones[i].rotation.x = pose.rot[i]
    bones[ARM_P].rotation.z = pose.armPZ
    bones[HIPS].position.y = JOINTS[HIPS].pos[1] - pose.dip
    fig.twist.position.y = Math.sin(time * 1.6) * 0.012
    fig.twist.rotation.x = stride * 0.08
    fig.twist.rotation.z = lean * -0.07
    fig.twist.rotation.y = Math.sin(swing01 * Math.PI) * 0.3
    fig.twist.position.x = 0
    fig.twist.position.z = 0
    applyRoll(fig, motion, roll)
    return
  }
  fig.twist.position.y = Math.sin(bob) * 0.055 * stride + Math.sin(time * 1.6) * 0.012
  fig.twist.rotation.x = stride * 0.08
  fig.twist.rotation.z = lean * -0.07
  fig.twist.rotation.y = Math.sin(swing01 * Math.PI) * 0.5

  let ang = -0.45
  if (swing01 > 0 && swing01 < 0.22) ang = -0.45 + (-1.15 * swing01) / 0.22
  else if (swing01 >= 0.22 && swing01 < 0.58) ang = -1.6 + (3.25 * (swing01 - 0.22)) / 0.36
  else if (swing01 >= 0.58) ang = 1.65 + (-2.1 * (swing01 - 0.58)) / 0.42
  fig.sword.rotation.x = 0.5
  fig.sword.rotation.z = ang

  fig.ribbons.forEach((ribbon, i) => {
    ribbon.rotation.x = 0.4 + Math.sin(time * 3 + i) * 0.18 + stride * 0.3
    ribbon.rotation.z = Math.sin(time * 2.2 + i * 2) * 0.14
  })
  if (motion && motion.strike) {
    walkPose(0, 0, 0, scratchPose)
    applyMotion(motion, scratchPose, strikeBody)
    // No arm to swing: the blade follows the arm the rig would have used.
    fig.sword.rotation.z = -scratchPose.armPZ * 1.2 + scratchPose.rot[ARM_P] * 0.6
  } else strikeBody.twist = strikeBody.spin = strikeBody.lean = 0
  fig.twist.position.x = 0
  fig.twist.position.z = 0
  applyRoll(fig, motion, roll)
}

// Body-level motion on top of the limb pose: a dash lean, and a full-body roll or flip.
function applyRoll(fig: Figure, motion: MotionPose | null, roll: FigureRoll | null): void {
  if (roll) {
    rollOffset(roll.dirX, roll.dirZ, roll.angle, ROLL_PIVOT, rollOut)
    rollAxis.set(rollOut.axisX, 0, rollOut.axisZ)
    fig.twist.quaternion.setFromAxisAngle(rollAxis, roll.angle)
    fig.twist.position.set(rollOut.x, rollOut.y, rollOut.z)
    return
  }
  // Combo strike: shoulders turn into the cut, a spin turns the whole body, thrusts lean in.
  fig.twist.rotation.y += strikeBody.twist + strikeBody.spin
  fig.twist.rotation.x += strikeBody.lean
  // Leaning tips the body about the feet, which would push the toes into the ground: lift by that.
  fig.twist.position.y += Math.abs(Math.sin(strikeBody.lean)) * TOE_REACH
  if (motion && motion.dash > 0) fig.twist.rotation.x += 0.45 * motion.dash
  // Tailored soldiers have no legs to bend, so a landing just sinks the body a touch.
  if (motion && motion.land > 0 && !fig.rig) fig.twist.position.y -= 0.12 * motion.land
}

/** A soldier the crowd draws (8.3): the light figure hides for good; a pooled captain may be lent. */
export function makeCrowd(fig: Figure): void {
  hideTailored(fig)
  fig.crowd = true
  fig.barGroup.visible = false
  // nothing of the light figure is drawn any more: skip its ~17 objects in three.js's per-frame matrix update
  // (game.ts turns it back on while the soldier wears a lent captain; see crowdFigureLive)
  crowdFigureLive(fig, false)
}

/** Whether a crowd soldier's figure takes part in the scene's per-frame matrix update (only while it wears a lent captain). */
export function crowdFigureLive(fig: Figure, live: boolean): void {
  fig.root.matrixWorldAutoUpdate = live
  // the matrices are stale from the time it joined the crowd: a lent captain's springs read them before the next render
  if (live) fig.root.updateMatrixWorld(true)
}

export function disposeFigure(fig: Figure): void {
  for (const mat of fig.owned) mat.dispose()
  // each skinned figure has its own skeleton, and three.js gives it a bone texture on the GPU (Step 97: 16 a
  // match were never freed). Lent captains are returned before this, so only the figure's own are freed.
  fig.root.traverse((o) => {
    const sk = o as THREE.SkinnedMesh
    if (sk.isSkinnedMesh) sk.skeleton.dispose()
  })
  fig.root.removeFromParent()
}

function hideTailored(fig: Figure): void {
  fig.body.visible = false
  fig.gold.visible = false
  fig.sword.visible = false
  for (const ribbon of fig.ribbons) ribbon.visible = false
}

async function loadGlb(id: ElementId): Promise<GlbProto | null> {
  const cached = glbCache.get(id)
  if (cached) return cached
  const res = await fetch(`./models/${GLB_FILE[id]}`)
  if (!res.ok) return null
  const buf = await res.arrayBuffer()
  if (buf.byteLength < 12) return null
  const magic = new TextDecoder().decode(new Uint8Array(buf, 0, 4))
  if (magic !== 'glTF') return null
  const loader = new GLTFLoader()
  const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
    loader.parse(buf, '', resolve, reject)
  })
  const found: THREE.Mesh[] = []
  gltf.scene.updateMatrixWorld(true)
  gltf.scene.traverse((obj: THREE.Object3D) => {
    const m = obj as THREE.Mesh
    if (m.isMesh) found.push(m)
  })
  const mesh = found[0]
  if (!mesh) return null
  // Bake any node transform into the vertices so the rig sees the model's own space.
  const geometry = mesh.geometry.clone()
  geometry.applyMatrix4(mesh.matrixWorld)
  geometry.computeBoundingBox()
  const box = geometry.boundingBox as THREE.Box3
  const height = box.max.y - box.min.y || 1
  const skin = computeSkin(geometry.getAttribute('position').array)
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skin.indices, 4))
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skin.weights, 4))
  const base = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material
  const material = (base as THREE.MeshStandardMaterial).clone()
  const scale = 1.85 / height
  const proto: GlbProto = { geometry, material, scale, footY: -box.min.y * scale }
  glbCache.set(id, proto)
  return proto
}

function buildRig(): FigureRig {
  const bones = JOINTS.map((j) => {
    const bone = new THREE.Bone()
    bone.name = j.name
    return bone
  })
  JOINTS.forEach((j, i) => {
    if (j.parent < 0) {
      bones[i].position.set(j.pos[0], j.pos[1], j.pos[2])
    } else {
      const pp = JOINTS[j.parent].pos
      bones[i].position.set(j.pos[0] - pp[0], j.pos[1] - pp[1], j.pos[2] - pp[2])
      bones[j.parent].add(bones[i])
    }
  })
  return { bones, pose: makePose() }
}

/** Captains being put on fighters right now (the loading screen waits for none: game.ts `captainsPending`). */
let wearingN = 0
export function wearing(): number {
  return wearingN
}

export async function tryWearGlb(fig: Figure, id: ElementId): Promise<boolean> {
  wearingN++
  try {
    return await wearGlb(fig, id)
  } finally {
    wearingN--
  }
}

/** The figure is drawn as this captain from now on (Trial 2 puts the character dropped into the game on the player). */
export function wearCaptain(fig: Figure, cap: Captain): void {
  fig.twist.add(cap.root)
  fig.owned.push(cap.material)
  fig.bodyMat = cap.material
  fig.anim = cap
  fig.hasGlb = true
  hideTailored(fig)
}

async function wearGlb(fig: Figure, id: ElementId): Promise<boolean> {
  // Prefer the rigged, animated captain; fall back to the static GLB with the invented rig.
  try {
    const cap = await loadCaptain(id)
    if (cap && fig.root.parent) {
      wearCaptain(fig, cap)
      return true
    }
  } catch {
    // fall through to the static model
  }
  try {
    const proto = await loadGlb(id)
    if (!proto) return false
    // Each figure gets its own material (so hit and burn flashes only touch this captain) and its
    // own skeleton; the geometry and textures are shared.
    const material = proto.material.clone()
    material.emissive = new THREE.Color(0x000000)
    const rig = buildRig()
    const skinned = new THREE.SkinnedMesh(proto.geometry, material)
    skinned.castShadow = true
    skinned.receiveShadow = true
    skinned.frustumCulled = false
    skinned.add(rig.bones[HIPS])
    const holder = new THREE.Group()
    holder.scale.setScalar(proto.scale)
    holder.position.y = proto.footY
    holder.add(skinned)
    fig.twist.add(holder)
    // Bind with everything in place, so the rest pose is exactly what the mesh was authored as.
    fig.root.updateMatrixWorld(true)
    skinned.bind(new THREE.Skeleton(rig.bones), skinned.matrixWorld)
    fig.owned.push(material)
    fig.bodyMat = material
    fig.rig = rig
    hideTailored(fig)
    fig.hasGlb = true
    return true
  } catch {
    return false
  }
}

export function preloadFigures(): void {
  for (const id of ['earth', 'fire', 'air', 'water'] as ElementId[]) {
    bodyGeometry(id, true)
    bodyGeometry(id, false)
  }
  crescentGeometry()
}
