// What a phone keeps when a new build ships: the real public/sw.js, run on a small stand-in for the browser's caches and
// network. The old build's files must go, the 16 MB of models and what the player picked on this device must stay, and
// nothing stale may get into the new cache. In a real browser: tools/shots/model-cache.cjs.
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { beforeEach, describe, expect, it } from 'vitest'

const read = (path: string): string => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const source = read('public/sw.js')
const VERSION = /^const VERSION = '([^']+)'$/m.exec(source)?.[1] ?? ''
const SITE = 'https://example.test/elemental-bastions/'
const MODELS = 'bastions-models'
const DROPIN = 'bastions-dropin'

interface Req {
  url: string
  method: string
  mode: string
  cache: string
}
const ask = (path: string, mode = 'no-cors'): Req => ({ url: SITE + path, method: 'GET', mode, cache: 'default' })
const urlOf = (req: Req | string): string => (typeof req === 'string' ? req : req.url)

class Shelf {
  readonly kept = new Map<string, Response>()
  broken = false
  async keys(): Promise<Req[]> {
    if (this.broken) throw new Error('storage')
    return [...this.kept.keys()].map((url) => ({ ...ask(''), url }))
  }
  async match(req: Req | string): Promise<Response | undefined> {
    return this.kept.get(urlOf(req))?.clone()
  }
  async put(req: Req | string, res: Response): Promise<void> {
    this.kept.set(urlOf(req), res)
  }
  async delete(req: Req | string): Promise<boolean> {
    return this.kept.delete(urlOf(req))
  }
}

let shelves: Map<string, Shelf>
/** what the page's own cache would answer with, and what the server has now */
let browserCopy: Map<string, string>
let server: Map<string, string>
let online: boolean
let asked: { url: string; cache: string }[]
let claimed: number
let skipped: number
let heard: Map<string, (event: unknown) => void>

const shelf = (name: string, files: Record<string, string> = {}): Shelf => {
  const s = shelves.get(name) ?? new Shelf()
  shelves.set(name, s)
  for (const [path, text] of Object.entries(files)) s.kept.set(SITE + path, new Response(text))
  return s
}

beforeEach(() => {
  shelves = new Map()
  browserCopy = new Map()
  server = new Map()
  online = true
  asked = []
  claimed = skipped = 0
  heard = new Map()
  const fetch = async (req: Req | string, init: { cache?: string } = {}): Promise<Response> => {
    const url = urlOf(req)
    const cache = init.cache ?? (typeof req === 'string' ? 'default' : req.cache)
    asked.push({ url, cache })
    if (!online) throw new TypeError('offline')
    const old = cache === 'default' ? browserCopy.get(url) : undefined
    const text = old ?? server.get(url)
    return text === undefined ? new Response('', { status: 404 }) : new Response(text)
  }
  const caches = {
    keys: async () => [...shelves.keys()],
    open: async (name: string) => shelf(name),
    delete: async (name: string) => shelves.delete(name),
  }
  const self = {
    addEventListener: (type: string, fn: (event: unknown) => void) => heard.set(type, fn),
    skipWaiting: async () => void skipped++,
    clients: { claim: async () => void claimed++ },
  }
  runInNewContext(source, { self, caches, fetch, location: new URL(SITE), URL, Headers, Response, Set })
})

/** Tells the worker of something, waits for all it holds on to, and gives its answer. */
async function tell(type: string, more: object = {}): Promise<Response | undefined> {
  const waits: Promise<unknown>[] = []
  let answer: Promise<Response> | undefined
  heard.get(type)!({ ...more, waitUntil: (p: Promise<unknown>) => waits.push(p), respondWith: (p: Promise<Response>) => (answer = p) })
  const res = await answer
  await Promise.all(waits)
  return res
}
const get = async (path: string, mode?: string): Promise<string | undefined> => (await tell('fetch', { request: ask(path, mode) }))?.text()

describe('a new build on a phone that has the old one', () => {
  it('has a VERSION of its own, by the usual pattern', () => {
    expect(VERSION).toMatch(/^elemental-bases-[a-z0-9-]+-v\d+$/)
    // (the one that was live while #394 to #434 were merged)
    expect(VERSION).not.toBe('elemental-bases-trial2-walk-v1')
  })

  it('takes over at once: no waiting, and the open pages are its own', async () => {
    await tell('install')
    await tell('activate')
    expect([skipped, claimed]).toEqual([1, 1])
  })

  it('throws away every older cache, and keeps the models and the files picked on the device', async () => {
    shelf('bastions-2026-12-23-hit-feel-arenas', { 'sfx/step.mp3': 'older' })
    shelf('elemental-bases-trial2-walk-v1', { 'assets/index-old.js': 'old', 'models/rigged/Fire.glb': 'from the old cache', 'models/rigged/Air.glb': 'old' })
    shelf(MODELS, { 'models/rigged/Air.glb': 'kept' })
    shelf(DROPIN, { 'picked.glb': 'mine' })
    shelf(VERSION)
    await tell('activate')
    expect([...shelves.keys()].sort()).toEqual([DROPIN, MODELS, VERSION].sort())
    const models = shelves.get(MODELS)!.kept
    expect([...models.keys()].sort()).toEqual([`${SITE}models/rigged/Air.glb`, `${SITE}models/rigged/Fire.glb`])
    expect(await models.get(`${SITE}models/rigged/Fire.glb`)!.text()).toBe('from the old cache')
    expect(await models.get(`${SITE}models/rigged/Air.glb`)!.text()).toBe('kept')
    expect(shelves.get(DROPIN)!.kept.size).toBe(1)
  })

  it('one cache that cannot be read keeps neither itself nor the others, and the pages are still taken over', async () => {
    shelf('elemental-bases-natural-walk-v1').broken = true
    shelf('elemental-bases-trial2-walk-v1', { 'assets/index-old.js': 'old' })
    await tell('activate')
    expect([...shelves.keys()]).toEqual([MODELS])
    expect(claimed).toBe(1)
  })
})

describe('what the new cache is filled with', () => {
  it('the page comes from the server, not from the copy the browser holds for ten minutes', async () => {
    browserCopy.set(SITE, 'old page')
    server.set(SITE, 'new page')
    shelf(VERSION, { '': 'older page' })
    expect(await get('', 'navigate')).toBe('new page')
    expect(await shelves.get(VERSION)!.kept.get(SITE)!.text()).toBe('new page')
  })

  it('a file without a hash in its name is checked with the server once, then kept', async () => {
    const path = 'textures/ground.jpg'
    browserCopy.set(SITE + path, 'old')
    server.set(SITE + path, 'new')
    expect(await get(path)).toBe('new')
    expect(await get(path)).toBe('new')
    expect(asked).toEqual([{ url: SITE + path, cache: 'no-cache' }])
  })

  it('a hashed file needs no such question', async () => {
    server.set(`${SITE}assets/index-abc123.js`, 'code')
    expect(await get('assets/index-abc123.js')).toBe('code')
    expect(asked[0].cache).toBe('default')
  })

  it('a missing file is not kept, and without a network the kept page and files still open', async () => {
    server.set(SITE, 'page')
    server.set(`${SITE}sfx/horn.mp3`, 'horn')
    await get('', 'navigate')
    await get('sfx/horn.mp3')
    await get('gone.png')
    expect(shelves.get(VERSION)!.kept.size).toBe(2)
    online = false
    expect(await get('', 'navigate')).toBe('page')
    expect(await get('sfx/horn.mp3')).toBe('horn')
  })
})

describe('how the page asks for the worker', () => {
  it('from the site\'s own folder, in the built game only, and never from a kept copy of sw.js', () => {
    const main = read('src/main.ts')
    expect(main).toContain('!import.meta.env.DEV')
    expect(main).toContain('.register(`${base}sw.js`, { scope: base })')
    // (left out, the browser asks the server for sw.js itself; 'all' would let its ten-minute copy answer)
    expect(main).not.toMatch(/updateViaCache:\s*['"]all/)
    // one place registers it: index.html does not do it a second time
    expect(read('index.html')).not.toContain('serviceWorker')
  })
})
