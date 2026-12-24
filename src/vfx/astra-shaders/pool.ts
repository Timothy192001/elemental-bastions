import type { ElementalMaterial } from './material.ts'

interface Slot {
  material: ElementalMaterial | null
  age: number
  duration: number
  intensity: number
}

/** A borrowed slot is valid until release or expiry. It may then be reused. */
export type EffectSlot = Readonly<Slot>

function clear(slot: Slot): void {
  const material = slot.material
  if (!material) return
  material.uniforms.uIntensity.value = 0
  material.visible = false
  slot.material = null
}

/** Borrows materials. The caller retains ownership and controls their colors. */
export function createUniformPool(capacity = 32) {
  if (!Number.isSafeInteger(capacity) || capacity < 1) throw new RangeError('Invalid pool capacity')
  const slots: Slot[] = Array.from({ length: capacity }, () => ({
    material: null, age: 0, duration: 0, intensity: 0,
  }))
  let disposed = false

  /** Start or restart a material, returning null on exhaustion. Duration is in seconds.
   * Infinite effects loop. Finite effects fade out and hide their material on expiry.
   */
  function acquire(material: ElementalMaterial, duration = Infinity, intensity = 1): EffectSlot | null {
    if (disposed || !(duration > 0) || !Number.isFinite(intensity) || intensity < 0) return null
    let slot: Slot | undefined
    for (let i = 0; i < capacity; i++) {
      const candidate = slots[i]
      if (candidate.material === material) {
        slot = candidate
        break
      }
      if (!slot && !candidate.material) slot = candidate
    }
    if (!slot) return null
    slot.material = material
    slot.age = 0
    slot.duration = duration
    slot.intensity = intensity
    material.visible = true
    const u = material.uniforms
    u.uTime.value = 0
    u.uProgress.value = duration === Infinity ? -1 : 0
    u.uIntensity.value = intensity
    return slot
  }

  function release(slot: EffectSlot): void {
    const index = slots.indexOf(slot)
    if (index >= 0) clear(slots[index])
  }

  function tick(dt: number): void {
    if (disposed || !Number.isFinite(dt) || dt <= 0) return
    for (let i = 0; i < capacity; i++) {
      const slot = slots[i]
      const material = slot.material
      if (!material) continue
      const u = material.uniforms
      slot.age = Math.min(slot.age + dt, slot.duration)
      u.uTime.value = slot.age
      if (slot.duration === Infinity) continue
      const progress = slot.age / slot.duration
      u.uProgress.value = progress
      u.uIntensity.value = slot.intensity * (1 - progress)
      if (slot.age >= slot.duration) clear(slot)
    }
  }

  function dispose(): void {
    if (disposed) return
    disposed = true
    for (let i = 0; i < capacity; i++) clear(slots[i])
  }

  return { acquire, release, tick, dispose }
}

export type UniformPool = ReturnType<typeof createUniformPool>
