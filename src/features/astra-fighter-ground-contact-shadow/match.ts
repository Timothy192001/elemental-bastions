// The field: the game's own contact pass (src/game/contact-shadow.ts, from game.ts `contactFor`) already measures every
// full captain near the camera after its final pose: `near(x, z)` for the fighter, `slope` for the ground under them, and
// `boot(ankle, ball, groundA, groundB, fade, size)` for each boot, with the drawn ground's height under both joints. Those
// calls are read as they pass, also for a boot too high for the game to draw anything (a jump, a flight), so no ground is
// looked up again and no bone is read twice.
import type * as THREE from 'three'
import { ContactShadows } from '../../game/contact-shadow.ts'
import { around } from '../combat-impact-polish/wrap.ts'
import { FIELD, Field, SOLE_IN } from './field.ts'
import { heelLift, toeLift } from './rules.ts'

export function watchField(scene: THREE.Scene, field: Field, quality: () => string): () => void {
  const contacts = ContactShadows.prototype
  /** a body is open in `field.next` */
  let open = false
  const mine = (c: ContactShadows): boolean => c.mesh.parent === scene

  const close = (): void => {
    if (open) field.take()
    open = false
  }

  const undo = [
    around(contacts, 'begin', (own, on) => function (this: ContactShadows, camera, sun, off) {
      own.call(this, camera, sun, off)
      if (!on() || !mine(this)) return
      const e = camera.matrixWorld.elements
      field.look(e[12], e[14])
      open = false
      // no shadow map drawn (Low, or Auto at its lowest): the game's blob is the full one there
      field.budget(quality(), off > 0)
    }),
    around(contacts, 'near', (own, on) => function (this: ContactShadows, x, z) {
      const fade = own.call(this, x, z)
      if (on() && mine(this)) {
        close()
        if (fade > 0) {
          field.next.open(x, z, 1, FIELD, true)
          open = true
        }
      }
      return fade
    }),
    around(contacts, 'slope', (own, on) => function (this: ContactShadows, dx, dz) {
      own.call(this, dx, dz)
      if (open && on() && mine(this)) field.next.slope(dx, dz)
    }),
    around(contacts, 'boot', (own, on) => function (this: ContactShadows, a, b, ga, gb, fade, size = 1) {
      own.call(this, a, b, ga, gb, fade, size)
      if (!open || !on() || !mine(this)) return
      const p = field.next
      const s = p.sole()
      if (!s) return
      p.size = size
      const I = SOLE_IN
      I[0] = a.x
      I[1] = a.z
      I[2] = b.x
      I[3] = b.z
      I[4] = ga
      I[5] = gb
      I[6] = heelLift(a.y - ga, size)
      I[7] = toeLift(b.y - gb, size)
      I[8] = size
      s.read()
    }),
    around(contacts, 'end', (own, on) => function (this: ContactShadows) {
      own.call(this)
      if (!on() || !mine(this)) return
      close()
      field.finish()
    }),
    around(contacts, 'clear', (own, on) => function (this: ContactShadows) {
      own.call(this)
      if (!on() || !mine(this)) return
      open = false
      field.clear()
    }),
  ]
  return () => {
    for (let i = undo.length - 1; i >= 0; i--) undo[i]()
  }
}
