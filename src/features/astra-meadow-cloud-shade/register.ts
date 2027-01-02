import { InstancedMesh, Mesh, MeshStandardMaterial, type Object3D, type WebGLProgramParametersWithUniforms } from 'three'
import { BLADE_GLOW, CLOUD_SHADOW, GROUND_DETAIL, rockDetail } from '../../game/nature.ts'
import type { FeaturePlugin } from '../types.ts'

// Keep the two noise samples in lockstep with detailGround. The field can
// change strength just for a draw, so share its uniforms even on Low.
const { drift, scale, cover } = CLOUD_SHADOW
const cloud = `
  uniform sampler2D tPatch;
  uniform float uCloud;
  uniform float uCloudT;
  float meadowLight(vec2 w) {
    if (uCloud > 0.0) {
      vec2 cw = (w - vec2(${drift[0].toFixed(2)}, ${drift[1].toFixed(2)}) * uCloudT) * ${scale.toFixed(4)};
      float cs = smoothstep(${cover[0].toFixed(2)}, ${cover[1].toFixed(2)},
        texture2D(tPatch, cw + 0.29).r * 0.65 + texture2D(tPatch, cw * 2.3 + 0.71).r * 0.35);
      return 1.0 - uCloud * cs;
    }
    return 1.0;
  }
`

function shade(shader: WebGLProgramParametersWithUniforms, cards: boolean): void {
  shader.uniforms.tPatch = rockDetail().tPatch
  shader.uniforms.uCloud = GROUND_DETAIL.cloud
  shader.uniforms.uCloudT = GROUND_DETAIL.cloudT

  // Crossed cards share one root through gusts, foot pressure and waves.
  // Static turf spans metres, so sample it continuously like the soil below.
  const vertex = cards ? 'flat out float vMeadowLight;' + cloud : 'varying vec2 vMeadowXZ;'
  const root = cards
    ? 'vMeadowLight = meadowLight((modelMatrix * instanceMatrix[3]).xz);'
    : 'vMeadowXZ = (modelMatrix * vec4(position, 1.0)).xz;'
  shader.vertexShader = vertex + '\n' + shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n${root}`)

  // After flower head selection and the gust highlight, before blade glow.
  const fragment = cards ? 'flat in float vMeadowLight;' : 'varying vec2 vMeadowXZ;' + cloud
  const light = cards ? 'vMeadowLight' : 'meadowLight(vMeadowXZ)'
  shader.fragmentShader = fragment + '\n' + shader.fragmentShader.replace('#include <alphatest_fragment>',
    `#include <alphatest_fragment>\ndiffuseColor.rgb *= ${light};`)
}

const plugin: FeaturePlugin = {
  id: 'astra-meadow-cloud-shade',
  label: 'Cloud shadows on meadows and reeds',
  mount({ scene }) {
    const materials = new Map<MeshStandardMaterial, () => void>()
    function inspect(o: Object3D): void {
      if (!(o instanceof Mesh)) return
      const m = o.material
      if (!(m instanceof MeshStandardMaterial) || materials.has(m)) return
      const cards = o instanceof InstancedMesh && o.userData.onTerrain === true && m.alphaTest === 0.35 && !!m.map
      if (!cards && m.name !== 'vibrant-turf') return

      const prior = m.onBeforeCompile
      const priorKey = m.customProgramCacheKey
      // Three's default key reads onBeforeCompile, so take it before wrapping.
      const key = m.customProgramCacheKey() + (cards ? '|meadow-cards' : '|meadow-turf')
      const cacheKey = () => key
      const compile: typeof prior = (shader, renderer) => {
        prior.call(m, shader, renderer)
        // Confirm the nature shader before adding an instance attribute read.
        // Other cutouts can use the same alpha threshold.
        if (materials.get(m) !== remove || (cards && shader.uniforms.uBladeGlow !== BLADE_GLOW)) return
        shade(shader, cards)
      }
      const remove = () => {
        m.removeEventListener('dispose', remove)
        materials.delete(m)
        if (m.onBeforeCompile === compile) m.onBeforeCompile = prior
        if (m.customProgramCacheKey === cacheKey) m.customProgramCacheKey = priorKey
        m.needsUpdate = true
      }
      materials.set(m, remove)
      m.addEventListener('dispose', remove)
      m.onBeforeCompile = compile
      m.customProgramCacheKey = cacheKey
      m.needsUpdate = true
    }

    // Nature adds cells directly to the match scene on each world build.
    const added = (event: { child: Object3D }) => inspect(event.child)
    for (const child of scene.children) inspect(child)
    scene.addEventListener('childadded', added)
    return () => {
      scene.removeEventListener('childadded', added)
      for (const remove of materials.values()) remove()
    }
  },
}

export default plugin
