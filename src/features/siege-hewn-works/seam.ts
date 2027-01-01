// Where the siege's timber and canvas are handed over to be given a surface. Each set of looks (engines, stakes, tents, wagons)
// calls this once, when it has been built and before its shaders are; without the feature nothing happens.
import type * as THREE from 'three'

export const hewn: { dress: ((group: THREE.Object3D) => void) | null } = { dress: null }
