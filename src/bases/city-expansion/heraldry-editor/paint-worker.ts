// Background thread for the painting, so a tap on a colour never holds up a frame. paint-pool.ts talks to it.
import { HeraldryPainter } from './paint.ts'
import type { HeraldryDesign } from './heraldry.ts'
import type { HeraldryKind } from './shapes.ts'

export interface PaintJob { kind: HeraldryKind; width: number; design: HeraldryDesign }
export interface PaintDone { id: number; color: Uint8Array<ArrayBuffer>; normal: Uint8Array<ArrayBuffer>; orm: Uint8Array<ArrayBuffer> }

const scope = self as unknown as {
  onmessage: ((e: MessageEvent<PaintJob & { id: number }>) => void) | null
  postMessage(message: PaintDone, transfer: Transferable[]): void
}
const painters = new Map<string, HeraldryPainter>()

scope.onmessage = ({ data: { kind, width, design, id } }) => {
  const key = `${kind}-${width}`
  let painter = painters.get(key)
  if (!painter) painters.set(key, (painter = new HeraldryPainter(kind, width)))
  const p = painter.paint(design)
  const [color, normal, orm] = [p.color.slice(), p.normal.slice(), p.orm.slice()]
  scope.postMessage({ id, color, normal, orm }, [color.buffer, normal.buffer, orm.buffer])
}
