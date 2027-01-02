import * as T from 'three'
import { noiseUniform } from '../../game/element-glsl.ts'

// On the stock map the playable square ends abruptly behind the city.
// A single distant impostor behind the keep, shaded by height and by
// slope, fades into the sky above the map's dark perimeter.
export function foothills(seed: number) {
  const geometry = new T.PlaneGeometry(800, 180, 80, 1)
  const material = new T.ShaderMaterial({
    name: 'flyover-horizon', transparent: true, depthWrite: false,
    uniforms: { cloud: noiseUniform(), shift: { value: seed % 97 / 97 } },
    vertexShader: `
      varying vec2 at;
      void main() {
        vec4 point = modelMatrix * vec4(position,1.);
        at = point.xy;
        // Wrap the ends past the two outer roads, beyond the field.
        float wing = max(abs(point.x) - 86., 0.);
        point.x -= sign(point.x) * wing * 0.86;
        point.z -= wing;
        gl_Position = projectionMatrix * viewMatrix * point;
      }`,
    fragmentShader: `
      uniform sampler2D cloud;
      uniform float shift;
      varying vec2 at;
      void main() {
        vec2 p = vec2(at.x * 0.0018 + shift, 0.34);
        vec3 wave = texture2D(cloud,p).rga * 0.69 + texture2D(cloud,p*2.9).gar * 0.23
                  + texture2D(cloud,p*8.3).arg * 0.08;
        float trees = texture2D(cloud,vec2(at.x*0.116,0.32)).r;
        vec3 edge = vec3(5.,11.,22.) + wave*vec3(13.,25.,32.) + trees * vec3(1.28,0.7,0.45);
        vec3 feet = smoothstep(vec3(0.),vec3(12.,19.,28.),vec3(12.,25.,38.)-at.y);
        float grain = texture2D(cloud,at*vec2(0.014,0.006)).r;
        vec3 veil = vec3(0.98,0.69,0.41);
        vec3 col = mix(veil, vec3(0.64,0.70,0.77), smoothstep(31.,94.,at.y));
        vec3 farHill = mix(vec3(0.47,0.42,0.38),veil,feet.z*0.82);
        vec3 midHill = mix(vec3(0.215,0.214,0.201),veil,feet.y*0.57);
        vec3 nearHill = mix(vec3(0.086,0.094,0.072),veil,feet.x*0.39);
        vec3 cover = smoothstep(vec3(-0.35),vec3(0.35),edge-at.y);
        col = mix(col,farHill,cover.z*0.52);
        col = mix(col,midHill,cover.y*0.74);
        col = mix(col,nearHill,cover.x*0.96);
        col *= 1. + (grain-0.5)*0.15*cover.z;
        // A broken, dark tree line sits in front of the foot of the hills.
        float canopy = 3.2 + wave.y*6. + trees*2.;
        col = mix(vec3(0.078,0.072,0.042) + 0.083*grain,col,smoothstep(0.,1.,at.y/canopy));
        float edgeMist = smoothstep(-0.2,3.2,at.y+grain*0.5);
        gl_FragColor = vec4(col,edgeMist*(1.-smoothstep(42.,88.,at.y)));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
  const mesh = new T.Mesh(geometry, material)
  mesh.position.set(0, 70, 58)
  mesh.rotation.y = Math.PI
  mesh.renderOrder = -10
  mesh.name = 'flyover-hills'
  return mesh
}
