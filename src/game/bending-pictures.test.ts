import assert from 'node:assert/strict'
import { PICTURES, fitPictures, pictureMegabytes, pictureSize } from './bending-pictures.ts'

// a computer keeps what the forge painted
assert.deepEqual(pictureSize(2048, 2048, false), [2048, 2048])
// a phone keeps half of it: its shape stays, small ones are left alone, nothing over the limit is left
assert.deepEqual(pictureSize(2048, 2048, true), [1024, 1024])
assert.deepEqual(pictureSize(1024, 1024, true), [512, 512])
assert.deepEqual(pictureSize(512, 512, true), [256, 256])
assert.deepEqual(pictureSize(256, 256, true), [256, 256])
assert.deepEqual(pictureSize(1024, 256, true), [1024, 256])
assert.deepEqual(pictureSize(4096, 4096, true), [1024, 1024])
assert.deepEqual(pictureSize(8192, 1024, true), [1024, 128])
assert.deepEqual(pictureSize(1, 1, true), [1, 1])

// V68 as character-forge exports it: 3 pictures of 2048, 12 of 1024, 9 of 512
const v68 = [...Array<number>(3).fill(2048), ...Array<number>(12).fill(1024), ...Array<number>(9).fill(512)]
const total = (touch: boolean): number => v68.reduce((a, s) => a + pictureMegabytes(...pictureSize(s, s, touch)), 0)
assert.ok(total(false) > 140 && total(false) < 160, `${total(false)} MB`)
assert.ok(total(true) < 40, `V68 takes ${total(true)} MB of a phone's memory`)
assert.ok(PICTURES.least <= 256)

// each picture is made smaller once, however many materials share it, and the big one is let go
let made = 0
let closed = 0
const bitmap = (width: number, height: number) => ({ width, height, close: () => void closed++ })
const g = globalThis as unknown as { createImageBitmap: unknown }
g.createImageBitmap = async (_from: unknown, o: { resizeWidth: number; resizeHeight: number }) => (made++, bitmap(o.resizeWidth, o.resizeHeight))
const source = { data: bitmap(2048, 2048) }
const texture = () => ({ isTexture: true, source, needsUpdate: false })
const [a, b] = [texture(), texture()]
const small = { isTexture: true, source: { data: bitmap(64, 64) }, needsUpdate: false }
const root = { traverse: (f: (o: unknown) => void) => void [{ material: { map: a, normalMap: small, alphaTest: 0 } }, { material: [{ aoMap: b, map: null }] }, {}].forEach(f) }
const after = await fitPictures(root as never, true)
assert.deepEqual([made, closed, source.data.width], [1, 1, 1024])
assert.deepEqual([a.needsUpdate, b.needsUpdate, small.needsUpdate], [true, true, false])
assert.ok(after.now < after.was / 3.9)
// a computer: nothing is touched
source.data = bitmap(2048, 2048)
await fitPictures(root as never, false)
assert.deepEqual([made, closed, source.data.width], [1, 1, 2048])
// a browser that will not resize: a picture with see-through parts stays as it is (a canvas would blacken what is under them)
g.createImageBitmap = async () => Promise.reject(new Error('no'))
await fitPictures({ traverse: (f: (o: unknown) => void) => f({ material: { map: a, alphaTest: 0.5 } }) } as never, true)
assert.equal(source.data.width, 2048)

console.log('bending pictures: ok')
