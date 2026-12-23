// Makes the combat sounds off the main thread, so that no frame waits for them (baker.ts talks to it).
import { bakeSound, type CombatSound } from './combat-sounds.ts'

const self_ = self as unknown as { onmessage: ((e: MessageEvent<{ id: CombatSound; take: number }>) => void) | null; postMessage(m: unknown, transfer: Transferable[]): void }

self_.onmessage = (e) => {
  const { id, take } = e.data
  const data = bakeSound(id, take)
  self_.postMessage({ id, take, data }, [data.buffer as ArrayBuffer])
}
