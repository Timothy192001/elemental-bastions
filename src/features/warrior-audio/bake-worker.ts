// Makes the sounds away from the page (bake.ts talks to it).
import { makeVoice, type Voice } from './voices.ts'

const me = self as unknown as { onmessage: ((e: MessageEvent<Voice>) => void) | null; postMessage(m: unknown, transfer: Transferable[]): void }

me.onmessage = (e) => {
  const data = makeVoice(e.data)
  me.postMessage({ id: e.data, data }, [data.buffer as ArrayBuffer])
}
