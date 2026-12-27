import { SiegeBossModel } from '../../bases/city-expansion/faction-siege-bosses/index.ts'
import type { AudioBus } from '../../game/audio.ts'
import { getSettings, onSettingsChange } from '../../game/settings.ts'
import { Regalia } from './effects.ts'

// All three hosts pose the same model, including a zero-time pose before
// shader warm-up. Follow that clock so pause, leaps and cancelled blows agree.
export function install(audio: Pick<AudioBus, 'element'> | null): () => void {
  const suits = new Map<SiegeBossModel, Regalia>()
  let still = getSettings().reduceMotion
  const unsubscribe = onSettingsChange(s => { still = s.reduceMotion })
  const proto = SiegeBossModel.prototype
  const { pose, dispose } = proto
  let active = true
  const dressed = proto.pose = function (dt, x, ground, z, yaw, view) {
    pose.call(this, dt, x, ground, z, yaw, view)
    if (!active) return
    let suit = suits.get(this)
    try {
      if (!suit) {
        suit = new Regalia(this, audio)
        suits.set(this, suit)
      }
      if (dt > 0) suit.update(dt, view, still)
    } catch (error) {
      remove()
      console.error('Siege champion armor disabled', error)
    }
  }
  const release = proto.dispose = function () {
    suits.get(this)?.dispose()
    suits.delete(this)
    dispose.call(this)
  }
  function remove(): void {
    active = false
    unsubscribe()
    if (proto.pose === dressed) proto.pose = pose
    if (proto.dispose === release) proto.dispose = dispose
    for (const suit of suits.values()) suit.dispose()
    suits.clear()
  }
  return remove
}
