// Makes the city's sounds off the main thread, so that no frame waits for them (maker.ts talks to it).
import { makeWhole, type CitySound } from './sounds.ts'

const self_ = self as unknown as {
  onmessage: ((e: MessageEvent<{ id: CitySound; take: number; seed: number }>) => void) | null
  postMessage(m: unknown, transfer: Transferable[]): void
}

self_.onmessage = (e) => {
  const { id, take, seed } = e.data
  const data = makeWhole(id, take, seed)
  self_.postMessage({ id, take, data }, [data.buffer as ArrayBuffer])
}
