// Thins the bodies beside the page, so that walking about does not stop for it (bodies.ts).
import { collapse, type Mesh } from './collapse.ts'

const port = self as unknown as { onmessage: ((e: MessageEvent<{ id: number; mesh: Mesh; targets: number[] }>) => void) | null; postMessage(data: unknown, move: Transferable[]): void }
port.onmessage = ({ data }) => {
  const made = collapse(data.mesh, data.targets)
  port.postMessage({ id: data.id, made }, made.map((m) => m.buffer as ArrayBuffer))
}
