import * as T from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { moves, escapeMove, type CastClock } from './v68-moves.ts'

const upper = 'Bend_E04_RockGauntlets_Uppercut_v01'
const hammer = 'Bend_E04_RockGauntlets_Hammer_v01'
export function validateClips(clips: T.AnimationClip[]) {
  for (const m of moves) {
    const found = clips.filter((c) => c.name === m.clip)
    if (
      found.length !== 1 ||
      !found[0].tracks.length ||
      Math.abs(found[0].duration * 30 - m.frames + 1) > 0.51
    )
      throw Error('Missing, duplicate or mistimed ' + m.clip)
  }
}
export class Avatar {
  root = new T.Group()
  actions = new Map<string, T.AnimationAction>()
  mixer: T.AnimationMixer
  current?: T.AnimationAction
  constructor(model: T.Group, clips: T.AnimationClip[]) {
    validateClips(clips)
    let skinned = false
    model.traverse((o) => {
      if (o instanceof T.SkinnedMesh) {
        skinned = true
        o.frustumCulled = false
        o.castShadow = true
      }
    })
    if (!skinned) throw Error('Expected a skinned V68')
    // Blender -Y exports as +Z, already aligned with the game.
    this.root.add(model)
    this.mixer = new T.AnimationMixer(model)
    for (const clip of clips) {
      // Gameplay owns displacement, including the platform. Keep pelvis and joint rotations.
      clip.tracks = clip.tracks.filter((t) => t.name !== 'root.position')
      const a = this.mixer.clipAction(clip)
      a.setLoop(T.LoopOnce, 1)
      a.clampWhenFinished = true
      this.actions.set(clip.name, a)
    }
  }
  private source?: T.Object3D
  private legs: [T.Object3D, T.Object3D, T.Quaternion][] = []
  // Trial and V68 share leg joint axes. Keep the V68 guard above the hips.
  stride(source: T.Object3D) {
    if (this.source !== source) {
      this.source = source
      this.legs = []
      source.traverse((joint) => {
        if (!/^(thigh|calf|foot|ball)_[lr]$/.test(joint.name)) return
        const target = this.root.getObjectByName(joint.name)
        if (target) this.legs.push([joint, target, target.quaternion.clone()])
      })
    }
    for (const [joint, target] of this.legs) target.quaternion.copy(joint.quaternion)
  }
  sample(clock: CastClock) {
    if (!this.current || this.current.getClip().name === moves[0].clip) {
      for (const [, target, guard] of this.legs) target.quaternion.copy(guard)
    }
    const m = clock.active
    let name = m?.clip ?? moves[0].clip
    let time = m ? clock.time : 0
    // Both variants have their primary contact at 25. Align the second one with 41.
    if (m === moves[3] && this.actions.has(upper) && this.actions.has(hammer)) {
      name = clock.frame < 31 ? upper : hammer
      if (name === hammer) time -= 16 / 30
    }
    if (m === escapeMove && !this.actions.has(name)) {
      name = moves[0].clip
      time = 0
    }
    const action = this.actions.get(name)!
    if (action !== this.current) {
      this.current?.stop()
      this.current = action.reset().play()
    }
    action.time = Math.min(time, action.getClip().duration)
    this.mixer.update(0)
  }
}
let cached: Promise<{ avatar: Avatar; label: string }> | undefined
export function loadAvatar() {
  return (cached ??= (async () => {
    for (const file of ['V68', 'V68-preview']) {
      try {
        const glb = await new GLTFLoader().loadAsync('models/' + file + '.glb')
        return { avatar: new Avatar(glb.scene, glb.animations), label: file }
      } catch (err) {
        console.warn('Unable to use ' + file, err)
      }
    }
    throw Error('Using Trial fighter')
  })())
}
