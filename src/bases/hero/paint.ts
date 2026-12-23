// A hero's own colours on the fighter's scanned materials. The pictures, normal maps, roughness and sheen all stay: skin
// and hair are tinted over them, the accent cloth is dyed under its weave. Everything can be changed again while it is shown.

import * as THREE from 'three'
import type { HeroLook, Rgb } from './starter.ts'

const set = (c: THREE.Color, [r, g, b]: Rgb): THREE.Color => c.setRGB(r, g, b, THREE.LinearSRGBColorSpace)

interface Skin {
  skin: { value: THREE.Color }
  hair: { value: THREE.Color }
  /** painted hair is never made lighter than this */
  most: { value: THREE.Color }
  mid: { value: number }
}

/** The skin's picture also has the scalp, brows and beard painted on: those take the hair's colour. */
function patchSkin(mat: THREE.Material, u: Skin): void {
  const before = mat.onBeforeCompile
  const key = mat.customProgramCacheKey()
  mat.onBeforeCompile = (sh, r) => {
    before.call(mat, sh, r)
    sh.uniforms.uHeroSkin = u.skin
    sh.uniforms.uHeroHair = u.hair
    sh.uniforms.uHeroMost = u.most
    sh.uniforms.uHeroMid = u.mid
    // (dark and hardly red is hair; lips, nostrils and shadows are red. What is paler than the rest, a palm, takes less
    // of a lighter tone: it would burn out)
    sh.fragmentShader = 'uniform vec3 uHeroSkin;\nuniform vec3 uHeroHair;\nuniform vec3 uHeroMost;\nuniform float uHeroMid;\n' + sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
{
  vec3 heroC = diffuseColor.rgb;
  float heroK = dot(heroC, vec3(0.2126, 0.7152, 0.0722)) / uHeroMid;
  float heroHair = (1.0 - smoothstep(0.3, 0.65, heroK)) * (1.0 - smoothstep(1.7, 2.3, heroC.r / max(heroC.g, 0.001)));
  vec3 heroSkin = heroC * (1.0 + min(uHeroSkin - 1.0, 0.0) + max(uHeroSkin - 1.0, 0.0) / max(heroK, 1.0));
  diffuseColor.rgb = mix(heroSkin, min(heroC * uHeroHair, max(heroC, uHeroMost)), heroHair);
}`)
  }
  mat.customProgramCacheKey = () => key + '|hero-skin'
  mat.needsUpdate = true
}

export class HeroPaint {
  readonly materials: readonly THREE.MeshPhysicalMaterial[]
  private readonly u: Skin = { skin: { value: new THREE.Color(1, 1, 1) }, hair: { value: new THREE.Color(1, 1, 1) }, most: { value: new THREE.Color(1, 1, 1) }, mid: { value: 1 } }
  private readonly own = new Map<THREE.Material, { color: THREE.Color; sheen: THREE.Color | null }>()

  /** `root`: a body whose materials are nobody else's (`freshBody` sees to that). */
  constructor(root: THREE.Object3D) {
    const mats = new Set<THREE.MeshPhysicalMaterial>()
    root.traverse((o) => {
      const m = o as THREE.Mesh
      if (m.isMesh) for (const x of [m.material].flat() as THREE.MeshPhysicalMaterial[]) if (x.isMeshStandardMaterial) mats.add(x)
    })
    this.materials = [...mats]
    for (const m of mats) {
      this.own.set(m, { color: m.color.clone(), sheen: m.sheenColor?.clone() ?? null })
      if (m.name === 'skin') patchSkin(m, this.u)
    }
  }

  apply(look: HeroLook): void {
    set(this.u.skin.value, look.skinTint)
    set(this.u.hair.value, look.hairTint)
    set(this.u.most.value, look.hair ?? [1, 1, 1])
    this.u.mid.value = look.skinMid
    for (const m of this.materials) {
      const was = this.own.get(m)!
      m.color.copy(was.color)
      if (was.sheen) m.sheenColor.copy(was.sheen)
      if (m.name === 'hair') m.color.multiply(set(new THREE.Color(), look.hairTint))
      else if (look.accent && look.outfit.accentCloth.includes(m.name)) {
        set(m.color, look.accent)
        // (the fuzz of the cloth is a paler breath of its dye, as on the export's own cloth)
        if (was.sheen) set(m.sheenColor, look.accent).multiplyScalar(0.25).addScalar(0.02)
      }
    }
  }
}
