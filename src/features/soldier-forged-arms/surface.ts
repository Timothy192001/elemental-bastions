// One surface for everything the soldiers carry: grain and wear are worked out from the place on the thing itself, so there is
// no texture to load and nothing to send in a frame. Far off the fine part fades, which would only glitter there.
import * as THREE from 'three'

const HEAD = /* glsl */ `
varying vec3 vArmAt;
varying float vArmStuff;
float armHash(vec3 p) {
  p = fract(p * 0.3183099 + vec3(0.11, 0.17, 0.13));
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float armNoise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(armHash(i), armHash(i + vec3(1, 0, 0)), f.x), mix(armHash(i + vec3(0, 1, 0)), armHash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(armHash(i + vec3(0, 0, 1)), armHash(i + vec3(1, 0, 1)), f.x), mix(armHash(i + vec3(0, 1, 1)), armHash(i + vec3(1, 1, 1)), f.x), f.y),
    f.z);
}
`

// colour, then `armRough` and `armMetal` for the two lines further down
const LOOK = /* glsl */ `
float armRough = 0.8;
float armMetal = 0.0;
{
  vec3 p = vArmAt;
  float fine = 1.0 - smoothstep(7.0, 16.0, length(vViewPosition));
  float broad = armNoise(p * 11.0 + 3.7);
  if (vArmStuff > 0.5 && vArmStuff < 1.5) {
    // iron: hammer marks, and rust in the hollows
    float mark = mix(0.5, armNoise(p * 70.0), fine);
    float rust = smoothstep(0.56, 0.82, broad * 0.75 + mark * 0.25);
    diffuseColor.rgb *= 0.72 + 0.56 * mark;
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.115, 0.05, 0.026), rust * 0.6);
    armRough = 0.44 + 0.2 * mark + 0.3 * rust;
    armMetal = 0.55 * (1.0 - rust);
  } else if (vArmStuff > 2.5 && vArmStuff < 3.5) {
    // paint on planks: two tones of the side's colour, worn to the wood towards the edges and along the seams
    float seam = abs(fract(p.x / 0.098 + 0.5) - 0.5) * 0.098;
    float gap = (1.0 - smoothstep(0.0012, 0.0042, seam)) * fine;
    float grain = mix(0.5, armNoise(vec3(p.x * 150.0, p.y * 7.0, 2.0)), fine);
    float edge = smoothstep(0.13, 0.3, abs(p.x)) + smoothstep(0.1, 0.5, -p.y) * 0.6;
    float worn = smoothstep(0.7, 0.86, broad * 0.62 + grain * 0.3 + edge * 0.16 + gap * 0.1);
    vec3 paint = diffuseColor.rgb * (p.x > 0.0 ? 0.52 : 0.28) * (0.8 + 0.4 * broad);
    diffuseColor.rgb = mix(paint, vec3(0.15, 0.088, 0.048) * (0.6 + 0.8 * grain), worn) * (1.0 - 0.7 * gap);
    armRough = 0.62 + 0.25 * worn;
  } else if (vArmStuff < 0.5 || vArmStuff > 5.5) {
    vec3 q = vArmStuff > 5.5 ? p.xzy : p;
    float grain = mix(0.5, armNoise(vec3(q.x * 130.0, q.y * 6.0, q.z * 130.0)), fine);
    diffuseColor.rgb *= (0.62 + 0.76 * grain) * (0.8 + 0.4 * broad);
  } else if (vArmStuff < 2.5) {
    // hide wound round a grip
    float turn = mix(0.5, abs(fract(p.y * 42.0 + atan(p.z, p.x) * 0.159) - 0.5) * 2.0, fine);
    diffuseColor.rgb *= 0.55 + 0.8 * turn;
    armRough = 0.7;
  } else if (vArmStuff < 4.5) {
    diffuseColor.rgb *= 0.5 + 0.4 * broad;
    armRough = 0.92;
  }
}
`

/** `text` with `from` followed by `more`; a three.js that no longer has that line is told, not passed over. */
function after(text: string, from: string, more: string): string {
  if (!text.includes(from)) throw new Error(`soldier-forged-arms: no ${from} in the shader`)
  return text.replace(from, `${from}\n${more}`)
}

export function weave(s: { vertexShader: string; fragmentShader: string }): void {
  s.vertexShader = after(s.vertexShader, '#include <common>', 'attribute float aDye;\nattribute float aStuff;\nvarying vec3 vArmAt;\nvarying float vArmStuff;')
  s.vertexShader = s.vertexShader.replace('#include <color_vertex>', 'vColor = color * mix(vec3(1.0), instanceColor, aDye);\nvArmAt = position;\nvArmStuff = aStuff;')
  s.fragmentShader = after(s.fragmentShader, '#include <common>', HEAD)
  s.fragmentShader = after(s.fragmentShader, '#include <color_fragment>', LOOK)
  s.fragmentShader = after(s.fragmentShader, '#include <roughnessmap_fragment>', 'roughnessFactor = armRough;')
  s.fragmentShader = after(s.fragmentShader, '#include <metalnessmap_fragment>', 'metalnessFactor = armMetal;')
}

export function surface(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true })
  m.name = 'soldier-forged-arms'
  m.onBeforeCompile = weave
  m.customProgramCacheKey = () => 'eb-forged-arms'
  return m
}
