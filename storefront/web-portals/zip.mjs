// A .zip of a folder with nothing installed: the plain format (deflate, no zip64), the same bytes for the same files.
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { crc32, deflateRawSync } from 'node:zlib'

const DATE = ((2026 - 1980) << 9) | (1 << 5) | 1 // 1 January 2026, so that nothing but the files changes the zip

export function zipFolder(dir, files, out) {
  if (files.length > 65535) throw new Error('Too many files for a plain zip.')
  const parts = []
  const list = []
  let at = 0
  for (const f of files) {
    const raw = readFileSync(join(dir, f))
    const packed = deflateRawSync(raw, { level: 9 })
    const small = packed.length < raw.length
    const body = small ? packed : raw
    const name = Buffer.from(f, 'utf8')
    const head = Buffer.alloc(26) // what the local and the central header share
    head.writeUInt16LE(20, 0)
    head.writeUInt16LE(0x0800, 2) // names are UTF-8
    head.writeUInt16LE(small ? 8 : 0, 4)
    head.writeUInt16LE(DATE, 8)
    head.writeUInt32LE(crc32(raw), 10)
    head.writeUInt32LE(body.length, 14)
    head.writeUInt32LE(raw.length, 18)
    head.writeUInt16LE(name.length, 22)
    parts.push(Buffer.from('PK\x03\x04', 'latin1'), head, name, body)
    const tail = Buffer.alloc(14)
    tail.writeUInt32LE((0o100644 << 16) >>> 0, 6)
    tail.writeUInt32LE(at, 10)
    list.push(Buffer.from('PK\x01\x02', 'latin1'), Buffer.from([20, 3]), head, tail, name)
    at += 4 + head.length + name.length + body.length
  }
  const central = Buffer.concat(list)
  const end = Buffer.alloc(22)
  end.write('PK\x05\x06', 0, 'latin1')
  end.writeUInt16LE(files.length, 8)
  end.writeUInt16LE(files.length, 10)
  end.writeUInt32LE(central.length, 12)
  end.writeUInt32LE(at, 16)
  if (at + central.length > 0xffffffff) throw new Error('Too big for a plain zip.')
  const zip = Buffer.concat([...parts, central, end])
  writeFileSync(out, zip)
  return zip.length
}
