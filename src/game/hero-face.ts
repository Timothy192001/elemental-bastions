// Character Forge's five heads share an atlas and a metre-scale bind pose, but
// have different proportions. Work before the meshes merge and LODs are built.
import * as THREE from 'three'
import { drape } from '../art/astra-3d/portrait.ts'
import { partName } from './body-parts.ts'
import { finishEyes, finishSkin } from './hero-skin.ts'

const { smoothstep, lerp } = THREE.MathUtils
const bell = (d: number, width: number) => Math.exp(-((d / width) ** 2))

export function sculptHero(scene: THREE.Group): void {
  const fighter = /^(earth|stone|air|water|fire)(?:_samurai|_battlegear)?$/.exec(scene.name)?.[1]
  if (!fighter) return
  const skin = scene.getObjectByName('Skin') as THREE.SkinnedMesh
  const eyes = scene.getObjectByName('Eyes') as THREE.SkinnedMesh
  if (!skin?.isSkinnedMesh || !eyes?.isSkinnedMesh) return
  if (!(skin.material instanceof THREE.MeshPhysicalMaterial) || !(eyes.material instanceof THREE.MeshPhysicalMaterial)) return
  eyes.geometry.computeBoundingBox()
  const bounds = eyes.geometry.boundingBox!
  const eye = (bounds.max.y + bounds.min.y) / 2
  const pupil = bounds.max.x * 1000 - 13
  const hood = scene.getObjectByName('Hood') as THREE.SkinnedMesh | undefined
  hood?.geometry.computeBoundingBox()
  const raised = hood?.isSkinnedMesh && hood.geometry.boundingBox!.max.y > eye
  const fold = new Float32Array(4)
  const longFace = fighter === 'earth' || fighter === 'stone'

  const skinMat = skin.material
  scene.traverse(o => {
    const m = o as THREE.SkinnedMesh
    if (!m.isSkinnedMesh) return
    const part = partName(m.name)
    if (!/^(Skin|Hair|Brows|Lashes|Eyes|Hood|HoodTrim)$/.test(part)) return
    const g = m.geometry
    const { position, uv } = g.attributes
    if (m === skin && !g.attributes.color) {
      g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(position.count * 3).fill(1), 3))
      skinMat.vertexColors = true
    }
    const { color } = g.attributes
    const cloth = part.startsWith('Hood')
    if (cloth && !raised) return
    // The skin also contains the hands and the hood extends to the shoulders.
    // Preserve the exported split normals outside the sculpt.
    const original = part === 'Hair' || part === 'Eyes' ? null : g.attributes.normal.clone()
    for (let i = 0; i < position.count; i++) {
      // Millimetres from the midline and eye line, +Z forward.
      const sx = position.getX(i) * 1000
      const x = Math.abs(sx), y = (position.getY(i) - eye) * 1000, z = position.getZ(i) * 1000
      if (x > 190 || y < -195) continue

      if (cloth) {
        drape(fold, fighter, sx, y, z)
        position.setXYZ(i, fold[0] / 1000, eye + fold[1] / 1000, fold[2] / 1000)
        if (color) {
          // Air has a single shell. Shade its inward-facing folds as well
          // as the separately lined cowls without darkening the piping.
          const inward = -(sx * original!.getX(i) + (y + 12) * original!.getY(i) + z * original!.getZ(i))
          const lining = part !== 'Hood' ? 0 : m !== hood ? 1 : smoothstep(inward, 15, 85)
          const shade = fold[3] * (1 - 0.12 * lining)
          color.setXYZ(i, color.getX(i) * shade, color.getY(i) * shade, color.getZ(i) * shade)
        }
        continue
      }

      // The export multiplies the face by a second, static hood shadow
      // (as little as 3% blue). Retain contact at the temples and hairline.
      const front = smoothstep(z, 20, 64)
      const face = front * smoothstep(y, -153, -100) * (1 - smoothstep(y, 40, 95))
      const lift = part === 'Eyes' ? 1 : 0.31 + face * 0.47
      if (color) color.setXYZ(i, lerp(color.getX(i), 1, lift), lerp(color.getY(i), 1, lift), lerp(color.getZ(i), 1, lift))
      if (part === 'Hair' || part === 'Eyes') continue

      const spot = (cx: number, cy: number, w: number, h: number) => bell(x - cx, w) * bell(y - cy, h)
      const socket = spot(pupil, 1, 19, 10)
      const brow = spot(24, 16, 26, 10)
      const cheek = spot(46, -24, 20, 15)
      const tip = spot(0, -40, 12, 10)
      const nostril = spot(11, -46, 5, 4)
      const mouth = longFace ? -75 : -67
      const lip = spot(0, mouth, 22, 8)
      const jaw = spot(51, mouth - 9, 18, 24)
      const chin = spot(0, mouth - 29, 25, 16)
      const ear = smoothstep(x, 65, 82) * bell(y + 18, 41)
      // Open the upper lid and its lashes together, leaving the eyeball seated.
      const lid = spot(pupil, 1, 15, 6)
      const dy = -0.45 * brow + lid * (0.032 * (x - pupil) + 2.3 * Math.tanh((y + 2) / 2))
        + 1.2 * spot(23, mouth, 6, 6) - 1.6 * chin
      const ridge = 2.4 * brow - 1.6 * socket + 1.85 * spot(0, -18, 8, 24)
      const nose = (longFace ? 1.6 : 0.55) * tip - 0.85 * nostril + 0.8 * spot(15, -43, 5, 7)
      const lips = 1.4 * lip - 1.8 * spot(0, mouth, 19, 2.5) - 1.1 * spot(0, mouth - 13, 15, 5)
      const hollow = spot(44, -53, 14, 19)
      // Sternocleidomastoid running down and in from behind the ear.
      const neck = bell(x - (47 + (y + 90) * 0.31), 8) * bell(y + 135, 37)
        * smoothstep(z, -22, 13) * (1 - smoothstep(z, 34, 58))
      // On the robes the exported neck stops just above the cowl when
      // the head turns. Continue its taper inside the cloth.
      const collar = raised && part === 'Skin' && y < -90
        ? smoothstep(uv.getY(i), 0.715, 0.735) * smoothstep(z, -35, 2) * (1 - smoothstep(z, 34, 58)) * smoothstep(-y, 105, 147) : 0
      const dx = 3.3 * jaw + 2 * cheek - 0.65 * hollow - 1.5 * ear + 1.4 * neck + collar * x * 0.08
      const dz = front * (ridge + nose + lips + 2.25 * chin + 2.1 * cheek - 0.85 * hollow) + 2.8 * neck
      position.setXYZ(i, (sx + Math.sign(sx) * dx) / 1000, position.getY(i) + (front * dy - 32 * collar) / 1000, (z + dz) / 1000)

      if (part !== 'Skin') continue
      // Bring the short, textured widow's peak just inside the hood.
      if (raised && fighter !== 'air') uv.setY(i, uv.getY(i) - (longFace ? 0.038 : 0.018) * front * smoothstep(y, 22, 58))
      const warm = front * (cheek + tip + lip) + ear
      const cool = jaw + spot(62, 15, 14, 22)
      const shade = 1 - front * (0.20 * socket + 0.33 * nostril + 0.14 * hollow
        + 0.12 * jaw + 0.22 * spot(pupil, 6, 18, 4) + 0.12 * spot(9, -18, 5, 18))
      color.setXYZ(i, color.getX(i) * shade * (1 - 0.09 * cool),
        color.getY(i) * shade * (1 - 0.13 * warm), color.getZ(i) * shade * (1 - 0.09 * warm))
    }
    if (original) {
      g.computeVertexNormals()
      const normal = g.attributes.normal
      for (let i = 0; i < position.count; i++) {
        if (Math.abs(position.getX(i)) > 0.19 || position.getY(i) < eye - 0.195)
          normal.setXYZ(i, original.getX(i), original.getY(i), original.getZ(i))
      }
      g.computeBoundingBox()
      g.computeBoundingSphere()
    }
  })
  finishSkin(skinMat)
  finishEyes(eyes.material, fighter)
}
