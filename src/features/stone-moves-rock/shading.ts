// What is changed in the shader of the stones that are raised and thrown. Pure: text in, text out, so nothing here needs a
// graphics card. The text is the game's own (`src/game/stone-shade.ts` and those who use it); a piece that is no longer
// found is left out, and tests/stone-moves-rock.vitest.ts says which.
import { STONE_SHADE } from '../../game/stone-shade.ts'

/** Every number of the feature. */
export const ROCK = {
  /** The seams and hairlines are one to two centimetres wide. Their relief goes as a pixel grows from `from` to `to` metres
   *  of stone, before it is as wide as they are (their dark stays: colour does not glitter). It stayed until 3 to 13 cm. */
  fade: { from: 0.003, to: 0.012 },
  /** the steepest the relief may tilt a facing (rise over run) */
  steep: 0.5,
  /** the seams between beds pinch out where a noise this many times a metre is below / above */
  broken: { size: 2.3, from: 0.42, to: 0.66 },
  /** quartz and mica in the sun, beside what they were; and how white a vein of quartz is */
  shine: 0.25,
  mica: 0.18,
  vein: 0.2,
  /** the light round a fresh split; it falls on the stone instead of glowing by itself */
  rim: 0.9,
  /** how dark a seam is, how much lighter or darker one bed is than the next, how much of the rust and the cold between
   *  them is left */
  seam: 0.42,
  bed: 0.55,
  iron: 0.5,
} as const

const fixed = (v: number): string => v.toFixed(4)
const three = (v: number): string => v.toFixed(3)
const S = STONE_SHADE

export interface Change { name: string; from: string; to: string }

/** In the functions that all these stones share. */
export const SHARED: readonly Change[] = [
  {
    // the relief takes its slope from what the next pixel holds. For the scan's grain, finer than a pixel, that is noise
    name: 'grain',
    from: ` + ${fixed(S.grain)} * (lum - 0.4)`,
    to: '',
  },
  {
    name: 'steep',
    from: 'vec3 o = abs(det) * n - grad;',
    to: `grad *= min(1.0, ${three(ROCK.steep)} * abs(det) / max(length(grad), 1e-12));
  grad *= 1.0 - smoothstep(${fixed(ROCK.fade.from)}, ${fixed(ROCK.fade.to)}, max(length(sx), length(sy)));
  vec3 o = abs(det) * n - grad;`,
  },
  {
    name: 'broken',
    from: 'float seam = smoothstep(0.84, 0.97, abs(at * 2.0 - 1.0)) * side;',
    to: `float seam = smoothstep(0.84, 0.97, abs(at * 2.0 - 1.0)) * side * smoothstep(${three(ROCK.broken.from)}, ${three(ROCK.broken.to)}, ebNoise3(p * ${three(ROCK.broken.size)} + 19.0));`,
  },
  { name: 'shine', from: `* a * ${fixed(S.shine)};`, to: `* a * ${fixed(S.shine * ROCK.shine)};` },
  { name: 'mica', from: `90.0) * ${fixed(S.mica)};`, to: `90.0) * ${fixed(S.mica * ROCK.mica)};` },
]

/** In the game's rock (`patchRock`): the guard's slabs, boulders, chunks, spikes. */
export const ROCKS: readonly Change[] = [
  { name: 'seam', from: '1.0 - 0.62 * ebSt.z * ebNear', to: `1.0 - ${three(ROCK.seam)} * ebSt.z * ebNear` },
  { name: 'bed', from: `1.0 + ${three(S.bedTone)} * ebSt.w`, to: `1.0 + ${three(S.bedTone * ROCK.bed)} * ebSt.w` },
  {
    name: 'iron',
    from: 'mix(vec3(0.88, 0.94, 1.0), vec3(1.3, 0.98, 0.7), smoothstep(-0.2, 0.9, ebSt.w + tone * 0.6))',
    to: `mix(vec3(1.0), mix(vec3(0.88, 0.94, 1.0), vec3(1.3, 0.98, 0.7), smoothstep(-0.2, 0.9, ebSt.w + tone * 0.6)), ${three(ROCK.iron)})`,
  },
  { name: 'vein', from: 'ebSt.y * 0.6 * ebNear);', to: `ebSt.y * ${three(ROCK.vein)} * ebNear);` },
  {
    // (a glow of its own colour shone most on the darkest stone: gold stripes)
    name: 'rim',
    from: 'reflectedLight.indirectSpecular += vec3(0.54, 0.31, 0.105) * splitRim * split * ebNear;',
    to: `reflectedLight.indirectDiffuse *= 1.0 + ${three(ROCK.rim)} * splitRim * split;`,
  },
]

/** In the stones of the moves (`stoneLook`): Stone Wall, Splitstone. Their beds are as they were. */
export const MOVES: readonly Change[] = [
  { name: 'vein of a move', from: 'ebSt.y * 0.55 * ebNear);', to: `ebSt.y * ${three(ROCK.vein)} * ebNear);` },
]

/** In the corners of the game's rock: a stone that is stretched does not stretch the scan on it. */
export const CORNERS: Change = {
  name: 'even',
  from: 'vRockM = position * ebS;',
  to: `vRockM = position * ebS;
        vRockP = vRockM / max(ebS.x, max(ebS.y, ebS.z));`,
}

/** Whether a shader draws one of these stones. */
export const isStone = (fragment: string): boolean => fragment.includes('vec4 ebStone(')

const DONE = '// stone-moves-rock\n'

/** The shader with the changes laid in; any other shader as it is. Twice is the same as once. */
export function settle(sh: { vertexShader: string; fragmentShader: string }): void {
  if (!isStone(sh.fragmentShader) || sh.fragmentShader.startsWith(DONE)) return
  let out = sh.fragmentShader
  // (some lines are the same in both, and the moves keep their beds: `vRockM` is the game's rock alone)
  for (const c of [...SHARED, ...(out.includes('varying vec3 vRockM;') ? ROCKS : MOVES)]) out = out.replace(c.from, c.to)
  sh.fragmentShader = DONE + out
  // (the pillar measures its foot by the same place)
  if (!sh.vertexShader.includes('vGround')) sh.vertexShader = sh.vertexShader.replace(CORNERS.from, CORNERS.to)
}
