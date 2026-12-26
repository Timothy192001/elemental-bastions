// Puts sun-shadow.ts's `softenShadows` into three.js's shader pieces: once, as the game's files load, so every material
// (the field's, the cities', a character's) is compiled with it from the start.
import * as THREE from 'three'
import { softenShadows } from './sun-shadow.ts'

const chunk = THREE.ShaderChunk as unknown as Record<string, string>
const now = softenShadows(chunk.shadowmap_vertex, chunk.shadowmap_pars_fragment)
chunk.shadowmap_vertex = now.vertex
chunk.shadowmap_pars_fragment = now.fragment
