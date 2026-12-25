import assert from 'node:assert/strict'
import type { FeatureContext } from '../types.ts'
import plugin from './register.ts'

const image = { src: './previous.jpg', getAttribute: () => image.src }
let mounted = false
const style = { textContent: '', remove() { mounted = false } }
const prior = Object.getOwnPropertyDescriptor(globalThis, 'document')
Object.defineProperty(globalThis, 'document', { configurable: true, value: {
  querySelector: () => image,
  createElement: () => style,
  head: { append() { mounted = true } },
} })
try {
  const dispose = plugin.mount!({} as FeatureContext)
  assert.equal(mounted, true)
  assert.ok(style.textContent.includes('art/menu-base-vista-v2.webp'))
  assert.equal(image.src, './art/loading-soldiers-clash-v2.jpg')
  if (dispose) dispose()
  assert.equal(mounted, false)
  assert.equal(image.src, './previous.jpg')
} finally {
  if (prior) Object.defineProperty(globalThis, 'document', prior)
  else Reflect.deleteProperty(globalThis, 'document')
}
