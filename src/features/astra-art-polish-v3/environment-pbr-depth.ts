import type { Mesh, MeshStandardMaterial } from 'three'
import type { Finish } from './layers.ts'

// The old yard has paired ruts in its vertex tint. Follow the same curve
// with narrow polished centres and loose, rough gravel on their shoulders.
const earth = /* glsl */ `
  float track = abs(abs(vPolishAt.x+0.42*sin(vPolishAt.z*0.3))-1.12);
  float wear = (1.0-smoothstep(0.065,0.31,track))*smoothstep(3.0,10.0,vPolishAt.z);
  float grit = 1.0-polishTex.a;
  float loose = 1.0-0.74*wear;
  diffuseColor.rgb *= 1.015 - 0.60*grit - 0.092*wear + (polishTex.b-0.85)*0.42;
  roughnessFactor = mix(roughnessFactor,polishTex.b-0.21*wear,0.56);
  normal = normalize(normal + polishTilt * loose * 0.68);
`

const masonry = /* glsl */ `
  float damp = (1.0-smoothstep(0.04,1.12+0.5*polishTex.b,vPolishAt.y));
  float cavity = 1.0-polishTex.a;
  diffuseColor.rgb *= (1.0-cavity*0.55) * (1.0-vec3(0.21,0.18,0.14)*damp);
  roughnessFactor = mix(roughnessFactor,polishTex.b,0.33) - 0.14*damp;
  normal = normalize(normal+polishTilt*0.55);
`

const timber = /* glsl */ `
  diffuseColor.rgb *= (1.015-(1.0-polishTex.a)*0.78) * vec3(1.0,0.988,0.963);
  roughnessFactor = mix(roughnessFactor,polishTex.b,0.52);
  normal = normalize(normal+polishTilt*0.5);
`

export function environment(mesh: Mesh, m: MeshStandardMaterial): Finish | undefined {
  const g = mesh.geometry
  if (g.hasAttribute('aPaved') || /^(city-ground|city-field)$/.test(m.name)) {
    return { kind: 'earth', tile: 'earth', world: true, uv: 'vPolishAt.xz*0.67', code: earth }
  }
  if (!g.hasAttribute('uv')) return
  if (/^(fort-(masonry|dressed|cap)|city-wall|eb-building-(ashlar|rubble)|(flame|tide|stone|gale)-masonry)$/.test(m.name)
      || mesh.name === 'wall-defense-stone') {
    // A second bond would cross the existing mortar. Use the slopes of
    // the carved map as a chipped-edge mask and add fine stone pores.
    const carved = !!m.normalMap
    return {
      kind: carved ? 'carved' : 'block', world: true,
      tile: carved ? 'grain' : 'block', uv: carved ? 'uv*5.0' : 'uv',
      code: masonry + (carved ? `
        #ifdef USE_NORMALMAP
          vec2 bevel = texture2D(normalMap,vNormalMapUv).rg*2.0-1.0;
          float edgeWear = smoothstep(0.12,0.65,length(bevel));
          diffuseColor.rgb *= 1.0-edgeWear*(0.17-0.16*polishTex.b);
          roughnessFactor -= edgeWear*0.08;
        #endif` : ''),
    }
  }
  if (m.name === 'street-props') {
    // Only the two wood tiles in the shared eight-column market atlas.
    return { kind: 'props', tile: 'timber', uv: 'uv*8.0',
      code: `if (vPolishUv.x<4.0 && vPolishUv.y<2.0) { ${timber} }` }
  }
  if (/^(fort-timber|eb-building-wood|city-wood|stall-solid|(flame|tide|stone|gale)-timber)$/.test(m.name))
    return { kind: 'timber', tile: 'timber', uv: 'uv*1.7', code: timber }
  if (m.name === 'stall-cloth')
    return { kind: 'canvas', tile: 'weave', uv: 'uv*4.0',
      code: `roughnessFactor = mix(roughnessFactor,polishTex.b,0.45);
             normal = normalize(normal+polishTilt*0.31);` }
}
