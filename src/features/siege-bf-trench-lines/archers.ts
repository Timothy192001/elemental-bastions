import * as THREE from 'three'
import { PropMesh, type Paint, type Vec } from '../../bases/city-details/street-props/mesh-kit.ts'

/** Both levels use the same stance, nock point, bow and release clock.
 * The prop kit's spare scalar tags dyed cloth, string, drawing arm and arrow. */
export function archer(far: boolean): THREE.BufferGeometry {
  const g = new PropMesh(3751, far)
  const cloth: Paint = { tile: 'cloth', color: 0xffffff, glow: 1 }
  const iron: Paint = { tile: 'iron', color: 0x34404b }
  const steel: Paint = { tile: 'steel', color: 0x75828b }
  const brass: Paint = { tile: 'steel', color: 0xf2bc61 }
  const hide: Paint = { tile: 'leather', color: 0x472b20 }
  const skin: Paint = { tile: 'clay', color: 0xba8057 }
  if (!far) for (const s of [-1, 1]) {
    const x = s * 0.16, z = s * 0.18
    g.at(x, 0.074, z + 0.05, () => g.box(0.15, 0.14, 0.26, hide))
    g.tube([[x, 0.08, z], [x, 0.44, z + 0.06], [x * 0.65, 0.85, z * 0.3]], [0.074, 0.118], 7, iron)
  }
  g.lathe([[0.28, 0.56], [0.18, 0.99], [0.26, 1.35], [0.11, 1.46]], 10, cloth, { deep: 0.72 })
  g.lathe([[0.215, 1.04], [0.246, 1.27], [0.23, 1.36]], 10, iron, { deep: 0.8 })
  g.fine(() => {
    g.lathe([[0.196, 0.96], [0.2, 1.06]], 12, hide, { deep: 0.8 })
    for (const y of [1.07, 1.16, 1.25]) {
      const r = 0.225 + (y - 1.07) * 0.15
      g.lathe([[r, y], [r, y + 0.018]], 12, steel, { deep: 0.8 })
    }
    g.at(-0.12, 1.18, -0.19, () => {
      g.lathe([[0.075, -0.35], [0.096, 0.26], [0, 0.26]], 8, hide)
      g.lathe([[0.1, 0.21], [0.1, 0.25]], 8, brass)
      for (let i = -2; i <= 2; i++) {
        g.beam([0, 0.24, 0], [i * 0.044, 0.48, 0], 0.014, 0.014, hide, 0)
        g.beam([i * 0.03, 0.39, 0], [i * 0.044, 0.48, 0], 0.034, 0.021, brass, 0)
      }
    }, 0, -0.24, 0.32)
  })
  // Neck guard, cheek plates, flared helm, coloured band and swept plume.
  g.lathe([[0.15, 1.4], [0.105, 1.54], [0.12, 1.66]], 9, cloth)
  g.at(0, 0, 0.034, () => {
    g.lathe([[0.07, 1.48], [0.119, 1.58], [0.122, 1.7]], 10, skin)
    g.lathe([[0.193, 1.63], [0.146, 1.69], [0.122, 1.759], [0, 1.806]], 12, steel)
    g.lathe([[0.198, 1.617], [0.196, 1.638]], 12, brass)
    g.lathe([[0.16, 1.671], [0.142, 1.712]], 12, cloth)
    g.tube([[0, 1.78, 0], [0, 1.86, -0.075], [0, 1.81, -0.21], [0, 1.72, -0.28]], [0.052, 0.015], 6, cloth)
    g.fine(() => {
      g.beam([-0.092, 1.59, 0.097], [0.092, 1.59, 0.097], 0.035, 0.03, iron, 0)
      for (const s of [-1, 1]) g.at(s * 0.112, 1.55, 0, () => g.box(0.048, 0.156, 0.172, iron))
      g.at(0, 1.61, 0.132, () => g.box(0.027, 0.131, 0.022, brass))
    })
  })
  for (const s of [-1, 1]) {
    const shoulder: Vec = [s * 0.218, 1.337, 0]
    const elbow: Vec = s < 0 ? [-0.22, 1.415, 0.304] : [0.407, 1.421, -0.133]
    const hand: Vec = s < 0 ? [-0.123, 1.536, 0.619] : [0.115, 1.503, 0.062]
    const arm = s > 0 ? 3 : 0
    g.tube([shoulder, elbow], [0.104, 0.069], 7, cloth)
    g.tube([elbow, hand], [0.078, 0.048], 7, { ...hide, glow: arm })
    g.at(...hand, () => g.lump(0.064, { ...skin, glow: arm }, 1.1))
    g.at(...shoulder, () => {
      g.lathe([[0.14, -0.048], [0.129, 0.048], [0.071, 0.1], [0, 0.102]], 8, cloth)
      g.fine(() => g.lathe([[0.145, -0.058], [0.139, -0.032]], 8, brass))
    })
  }
  const top: Vec = [-0.12, 2.186, 0.378], bottom: Vec = [-0.12, 0.92, 0.485]
  g.tube([bottom, [-0.12, 1.21, 0.639], [-0.12, 1.56, 0.616], [-0.12, 1.9, 0.569], top], 0.024, 6, brass)
  g.tube([bottom, [0.067, 1.52, 0.064], top], 0.006, 4, { ...hide, glow: 2 })
  g.beam([0.067, 1.52, 0.064], [-0.172, 1.62, 0.888], 0.024, 0.024, { ...brass, glow: 4 }, 0)
  g.beam([0.067, 1.52, 0.064], [0.023, 1.54, 0.216], 0.049, 0.03, { ...cloth, glow: 4 }, 0)
  const geo = g.geometry()
  geo.deleteAttribute('aHang')
  return geo
}

export function uniforms(clock: { value: number }): THREE.MeshLambertMaterial {
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true })
  mat.customProgramCacheKey = () => 'eb-trench-volley'
  mat.onBeforeCompile = shader => {
    shader.uniforms.uVolley = clock
    shader.vertexShader = `attribute float aGlow;
      uniform float uVolley;
      ` + shader.vertexShader.replace('#include <color_vertex>',
        'vColor = color * (aGlow == 1.0 ? instanceColor : vec3(1.0));')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float seed = fract(instanceMatrix[3].x * .319 + instanceMatrix[3].z * .617);
        float t = uVolley < 0.0 ? 3.6 : fract(uVolley * .00025 + seed) * 4.0;
        float pull = smoothstep(0., .09, t) - smoothstep(2.6, 3.45, t);
        if (aGlow == 4.0 && t < 2.6) {
          // A flight of about 34 m, with the shaft following the tangent.
          float f = min(1.0, t / 1.56);
          transformed.z += 34.0 * f;
          transformed.y += f * (10.8 - 12.3 * f) - .72 * f * (position.z - .4);
        } else {
          if (aGlow == 2.0) transformed.xz += vec2(-.17,.44) * pull * max(0., 1. - abs(position.y-1.52)*1.68);
          if (aGlow == 3.0) transformed.z -= pull * .096 * smoothstep(-.13,.08,position.z);
          float duck = (smoothstep(.16,1.,t) - smoothstep(2.4,3.54,t)) * (.23 + seed*.19);
          transformed.y -= duck * smoothstep(.08,.93,position.y);
          transformed.z += duck * .26 * smoothstep(.82,1.44,position.y);
        }`)
  }
  return mat
}
