// Who a player is to other players (pure). A page keeps a secret nobody else sees; its public id is the secret's hash.
// The server works the same hash out, so an id is proven without any account being kept there.

const K = new Uint32Array(64)
const START = new Uint32Array(8)
{
  // (SHA-256's constants: the first bits of the cube and square roots of the first primes)
  const bits = (x: number): number => ((x - Math.floor(x)) * 2 ** 32) >>> 0
  let n = 0
  for (let p = 2; n < 64; p++) {
    let prime = true
    for (let d = 2; d * d <= p; d++) if (p % d === 0) prime = false
    if (!prime) continue
    if (n < 8) START[n] = bits(Math.sqrt(p))
    K[n++] = bits(Math.cbrt(p))
  }
}

/** SHA-256 of a text, in hex. (`crypto.subtle` is not there on a page without https, and cannot answer at once.) */
export function sha256(text: string): string {
  const bytes = new TextEncoder().encode(text)
  const block = new Uint8Array(((bytes.length + 8) >> 6 << 6) + 64)
  block.set(bytes)
  block[bytes.length] = 0x80
  const view = new DataView(block.buffer)
  view.setUint32(block.length - 4, bytes.length * 8)
  const h = START.slice()
  const w = new Uint32Array(64)
  const turn = (x: number, by: number): number => (x >>> by) | (x << (32 - by))
  for (let at = 0; at < block.length; at += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(at + i * 4)
    for (let i = 16; i < 64; i++) {
      const a = w[i - 15]
      const b = w[i - 2]
      w[i] = w[i - 16] + (turn(a, 7) ^ turn(a, 18) ^ (a >>> 3)) + w[i - 7] + (turn(b, 17) ^ turn(b, 19) ^ (b >>> 10))
    }
    const s = h.slice()
    for (let i = 0; i < 64; i++) {
      const e = s[4]
      const a = s[0]
      const t = (s[7] + (turn(e, 6) ^ turn(e, 11) ^ turn(e, 25)) + ((e & s[5]) ^ (~e & s[6])) + K[i] + w[i]) | 0
      const u = ((turn(a, 2) ^ turn(a, 13) ^ turn(a, 22)) + ((a & s[1]) ^ (a & s[2]) ^ (s[1] & s[2]))) | 0
      s.copyWithin(1, 0, 7)
      s[4] += t
      s[0] = t + u
    }
    for (let i = 0; i < 8; i++) h[i] += s[i]
  }
  return Array.from(h, (x) => x.toString(16).padStart(8, '0')).join('')
}

export const isSecret = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{64}$/.test(v)
export const isPublicId = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{32}$/.test(v)

export function makeSecret(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, '0')).join('')
}

/** 32 letters and digits: also the id of the player's base (visits), and the name of its rooms (presence, voice). */
export const publicId = (secret: string): string => sha256(`elemental-bases:${secret}`).slice(0, 32)

/** Is this the secret behind that id? For a server's `owns` and `allow`. */
export const proves = (secret: unknown, id: string): boolean => isSecret(secret) && publicId(secret) === id.toLowerCase()
