import type { Mesh } from 'three'
import type { Muster } from '../realistic-ai-characters/muster.ts'
import type { Surfaces } from './materials.ts'

// The two ranks and all roles share a single material. Far meshes omit
// eyes entirely. Stable crew rows keep the near rank out of lockstep.
export function soldiers(proto: Muster, surfaces: Surfaces): () => void {
  const clothe = proto.clothe
  let live = true
  const dress = proto.clothe = function (this: Muster, hero, home, store, roles, most) {
    if (live && !this.ready) {
      const mesh = this.group.children[0] as Mesh | undefined
      if (mesh && !Array.isArray(mesh.material)) surfaces.patch(mesh.material, 'rank', sh => {
        sh.uniforms.uRankTime = surfaces.time
        sh.vertexShader = 'varying float vFaceRow;\n' + sh.vertexShader
          .replace('#include <project_vertex>', 'vFaceRow = aRow;\n#include <project_vertex>')
        sh.fragmentShader = 'varying float vFaceRow; uniform float uRankTime;\n' + sh.fragmentShader
          .replace('#include <lights_physical_fragment>', `
            if (heroKind == 2) {
              float seed = fract((vFaceRow+1.0)*0.618034);
              float t = mod(uRankTime*0.0001+seed*11.0, 3.0+3.0*seed);
              float shut = smoothstep(0.0,0.045,t)*(1.0-smoothstep(0.079,0.14,t));
              vec2 eye = (vHeroUv-0.5)*4.74;
              float r = length(eye);
              float ring = smoothstep(0.77,0.95,r)*(1.0-smoothstep(0.95,1.1,r));
              diffuseColor.rgb *= (0.62+0.32*smoothstep(-0.7,0.22,eye.y))*(1.0-0.52*ring);
              diffuseColor.rgb = mix(diffuseColor.rgb,vDye.rgb*0.32,shut);
              roughnessFactor += 0.39*shut;
            } else if (heroKind == 1 && vHero.z > 1.53) {
              vec2 f = vec2(abs(vHeroUv.x-0.482), vHeroUv.y);
              float flush = 1.0-smoothstep(0.01,0.11,length(f-vec2(0.08,0.37)));
              diffuseColor.rgb *= 1.0+vec3(0.08,-0.05,-0.04)*flush;
            }
            #include <lights_physical_fragment>`)
      })
    }
    return clothe.call(this, hero, home, store, roles, most)
  }
  return () => {
    live = false
    if (proto.clothe === dress) proto.clothe = clothe
  }
}
