// One pixel whose light is no number (a normal of no length does it) went through the bloom, and the bloom spread it over the
// whole page: black from edge to edge for a frame. Put into three.js's shaders as the game's files load, so that every
// material and every pipeline is compiled with it from the start. README.md
import { ShaderChunk } from 'three'
import { LuminosityHighPassShader } from 'three/addons/shaders/LuminosityHighPassShader.js'
import type { FeaturePlugin } from '../types.ts'
import { guardGlow, guardLight } from './guard.ts'

const chunk = ShaderChunk as unknown as Record<string, string>
const before = { light: chunk.opaque_fragment, glow: LuminosityHighPassShader.fragmentShader }
chunk.opaque_fragment = guardLight(before.light)
LuminosityHighPassShader.fragmentShader = guardGlow(before.glow)

const plugin: FeaturePlugin = {
  id: 'no-black-frames',
  label: 'No black frames',
  // (nothing to take away again: a program made with the guard is as good as one without)
  mount() {
    if (chunk.opaque_fragment === before.light) console.warn('no-black-frames: three.js writes its colour elsewhere now; materials are not guarded')
    if (LuminosityHighPassShader.fragmentShader === before.glow) console.warn('no-black-frames: three.js reads the glow differently now; it is not guarded')
  },
}

export default plugin
