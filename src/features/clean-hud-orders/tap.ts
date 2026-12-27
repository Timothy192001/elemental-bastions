// A tap by any finger. The Orders tray swallows the clicks of a touch, and a phone sends none for a second finger while the
// left thumb walks: so a tap is a finger that comes down and goes up in the same place.
import { HUD } from './rules.ts'

export function onTap(b: HTMLElement, act: () => void): void {
  let id = -1
  let x = 0
  let y = 0
  b.addEventListener('pointerdown', (e) => {
    if (id >= 0 || e.button > 0) return
    id = e.pointerId
    x = e.clientX
    y = e.clientY
  })
  b.addEventListener('pointercancel', (e) => {
    if (e.pointerId === id) id = -1
  })
  b.addEventListener('pointerup', (e) => {
    if (e.pointerId !== id) return
    id = -1
    const [dx, dy] = [e.clientX - x, e.clientY - y]
    if (dx * dx + dy * dy <= HUD.slip * HUD.slip) act()
  })
  // Enter, Space and screen readers click without a pointer
  b.addEventListener('click', (e) => {
    if (e.detail === 0) act()
  })
}
