import { Mesh, SkinnedMesh, type MeshStandardMaterial } from 'three'
import type { Finish } from './layers.ts'

// Distances in millimetres relative to the eye line. Work in the rest pose
// so the masks follow the face through animation, including head turns.
const skin = (citizen: boolean) => /* glsl */ `
  vec3 p = vPolishAt * 1000.0;
  float x = abs(p.x);
  float y = p.y - uPolishEye;
  float shade = 0.0, flush = 0.0;
  if (x < 105.0 && y > -210.0 && y < 80.0) {
    float front = smoothstep(19.0, 61.0, p.z);
    vec2 brow = vec2((x-30.0)/21.0, (y-5.0)/8.0);
    vec2 hollow = vec2((x-49.0)/18.0, (y+44.0-0.48*(x-49.0))/13.0);
    vec2 jaw = vec2((x-39.0)/35.0, (y+99.0-0.5*x)/13.0);
    shade = front * (0.13*exp(-dot(brow,brow)) + 0.085*exp(-dot(hollow,hollow)))
          + 0.09*exp(-dot(jaw,jaw)) + 0.07*smoothstep(95.0,140.0,-y);
    vec2 cheek = vec2((x-42.0)/23.0, (y+23.0)/16.0);
    flush = front * (0.29 + 0.67*exp(-dot(cheek,cheek))) + 0.23*smoothstep(70.0,105.0,-y);
  }
  if (${citizen ? 'x > 140.0 && p.y < 915.0' : 'x > 700.0'}) {
    float row = ${citizen ? 'p.y-815.0+0.14*p.z' : 'x-820.0+0.14*(p.z+40.0)'};
    float palm = ${citizen ? '1.0-smoothstep(178.0,201.0,x)' : '1.0-smoothstep(1436.0,1460.0,p.y)'};
    float joint = 1.0 - smoothstep(1.0, 7.0, abs(row));
    shade = 0.11 * palm * (1.0 - smoothstep(0.5,3.8,abs(row+16.0))) + 0.05 * joint;
    flush = 0.36 + 0.49*joint + 0.18*palm;
  }
  float rim = 1.0 - clamp(dot(normal, normalize(vViewPosition)),0.0,1.0);
  diffuseColor.rgb *= (1.0-shade) * (1.0 + vec3(0.047,-0.009,-0.036)*flush);
  polishBounce = flush * (0.31+rim*rim);
`

const eyes = (citizen: boolean, moving = false) => /* glsl */ `
  vec2 iris = ${citizen
    ? '(vec2(abs(vPolishAt.x), vPolishAt.y) - vec2(0.030,1.6505))/0.0054'
    : moving ? 'astraIris' : '(vPolishUv-0.5)*4.74'};
  float radius = length(iris);
  float aa = clamp(fwidth(radius)*0.5,0.025,0.35);
  float white = smoothstep(1.0-aa,1.0+aa,radius);
  float ring = smoothstep(0.78-aa,0.94,radius)*(1.0-white);
  ${citizen ? `
    float pupil = smoothstep(0.38-aa,0.44+aa,radius);
    vec3 amber = mix(vec3(0.012,0.008,0.006),vec3(0.21,0.103,0.042),pupil);
    diffuseColor.rgb = mix(amber,vec3(0.65,0.619,0.55),white);
  ` : ''}
  diffuseColor.rgb *= (1.0-0.32*ring) * mix(vec3(1.0), vec3(1.0,0.974,0.966),white);
  ${moving ? '' : `
  float spot = length(iris+vec2(0.29,${citizen ? '-0.20' : '0.10'}));
  totalEmissiveRadiance += vec3(0.52,0.62,0.70) * (1.0-smoothstep(0.035,0.13+aa,spot)) * (1.0-aa*2.6);`}
  roughnessFactor = mix(0.18,0.31,white);
`

const cloth = (citizen: boolean, hide: boolean) => /* glsl */ `
  float hem = 1.0-smoothstep(0.012,0.104,abs(vPolishAt.y-${citizen ? '0.57' : '0.475'}));
  float dirt = max(hem, 1.0-smoothstep(0.07,0.28,vPolishAt.y)) * (0.57+0.43*polishTex.b);
  diffuseColor.rgb *= (1.035-0.33*(1.0-polishTex.a)) * (1.0-dirt*vec3(0.11,0.17,0.24));
  roughnessFactor = mix(roughnessFactor,polishTex.b,${hide ? '0.38' : '0.48'});
  roughnessFactor = min(1.0,roughnessFactor+0.09*dirt);
  normal = normalize(normal+polishTilt*${hide ? '0.38' : '0.32'});
`

// Keep the established pigments and edge wear. Restrict bluing to neutral
// plate so a brass clasp or a coloured shield keeps its original finish.
const plate = /* glsl */ `
  float oxide = smoothstep(0.55,0.91,polishTex.b);
  diffuseColor.rgb *= mix(vec3(0.67,0.73,0.79),vec3(0.77,0.56,0.43),oxide);
  roughnessFactor = clamp(roughnessFactor*0.73+polishTex.b*0.17,0.28,0.69);
  metalnessFactor = max(metalnessFactor,0.78-0.24*oxide);
  normal = normalize(normal+polishTilt*0.22);
`

function eyeLine(mesh: Mesh): number {
  const eyes = mesh.parent?.getObjectByName('Eyes')
  const box = eyes instanceof Mesh && eyes.geometry.boundingBox
  return box ? (box.min.y + box.max.y)*500 : 1651
}

export function character(mesh: Mesh, m: MeshStandardMaterial): Finish | undefined {
  if (m.name === 'eb-citizen' && /^citizens-(merchant|smith|guard|recruit|villager)(-far)?$/.test(mesh.name)
      && mesh.geometry.hasAttribute('aSurf')) {
    // The citizen builder packs surface type in aSurf.z and roughness in
    // aSurf.x. Use the original values before any of the weathering passes.
    return {
      kind: 'citizen', tile: 'weave', uv: 'uv*5.5', eye: 1650.5,
      code: `
        if (vSurf.z > 2.5 && vSurf.z < 3.5) {
          if (vSurf.x < 0.3) { ${eyes(true)} }
          else { ${skin(true)} }
        } else if (vSurf.z < 2.5) {
          ${cloth(true, false)}
        } else if (vSurf.z < 4.5 && abs(vDye.r-vDye.b)<0.09) {
          ${plate}
        }`,
    }
  }
  if (mesh.parent?.name === 'wall-defense-garrison' && m.vertexColors) {
    // The garrison shares one material between limbs, weapons and bodies.
    return {
      kind: 'garrison', tile: 'hide', uv: '(position.xy+position.zy*0.53)*4.0',
      code: `
        if (distance(vColor.rgb,vec3(0.2,0.21,0.22))<0.004) { ${plate} }
        else if (distance(vColor.rgb,vec3(0.42,0.25,0.17))<0.004) {
          diffuseColor.rgb *= vec3(1.05,0.97,0.93)*(0.84+0.16*smoothstep(1.54,1.66,vPolishAt.y));
        }`,
    }
  }
  if (!(mesh instanceof SkinnedMesh) || !mesh.geometry.hasAttribute('uv')) return
  if (m.userData.heroSkin) return { kind: 'skin', code: skin(false), eye: eyeLine(mesh) }
  if (m.userData.heroEyes && m.map) return { kind: 'eyes', code: eyes(false), movingEye: eyes(false,true) }
  if (!m.map) return
  if (/^(coat|under|wrap|robe|hood|tunic)$/.test(m.name))
    return { kind: 'cloth', tile: 'weave', uv: 'uv*8.0', code: cloth(false,false) }
  if (/^(leather|guard)$/.test(m.name))
    return { kind: 'leather', tile: 'hide', uv: 'uv*6.0', code: cloth(false,true) }
}
