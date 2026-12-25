// One player's evening on a phone, in the built game (`npm run build` first), PASS / FAIL: the walkable base and its
// controls, out through the War Gate and the Arena doors, a match, its end, and back to the base. On every screen: no
// error, no plugin switched off, no button nobody allowed, nobody else's words, draw calls within the budget; after each
// lap: no listener, picture or memory left behind. The numbers it judges by are in ../rules.ts.
//
//   node src/features/mobile-playtest-smoke/lab/playtest.cjs            all parts, JOBS at a time
//   PART=base,gate,arena,plugins   only these     SIZE=844x390|390x844   JOBS=2   ROOT=dist   OUT=<folder> (pictures)
//   LIST=1   also print the buttons, draw calls and memory it found (to set rules.ts by)
const { chromium } = require('playwright')
const fs = require('fs')
const http = require('http')
const path = require('path')
const { SIZE = '844x390', PART = 'base,gate,arena,plugins', JOBS = '2', LIST, OUT } = process.env
const [width, height] = SIZE.split('x').map(Number)
const HERE = path.resolve(__dirname, '../../../..')
const root = path.resolve(HERE, process.env.ROOT || 'dist')
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.glb': 'model/gltf-binary', '.mp3': 'audio/mpeg', '.mp4': 'video/mp4' }
const server = http.createServer((req, res) => {
  let f = path.join(root, decodeURIComponent(req.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(res)
})

let bad = 0
const t0 = Date.now()

/** Before anything of the game runs: count what outlives a screen (listeners, pictures) and what each picture costs. */
function watch() {
  const outlive = (t) => (t === window ? 'window' : t === document ? 'document' : t === document.body ? 'body' : '')
  const on = new Map()
  const key = (t, type, o) => `${outlive(t)} ${type}${(typeof o === 'object' && o ? o.capture : o) ? '!' : ''}`
  const { addEventListener: add, removeEventListener: remove } = EventTarget.prototype
  EventTarget.prototype.addEventListener = function (type, fn, o) {
    const t = this ?? window
    if (fn && outlive(t) && !(o && o.once)) {
      const k = key(t, type, o)
      const set = on.get(k) ?? on.set(k, new Set()).get(k)
      set.add(fn)
      if (o && o.signal) add.call(o.signal, 'abort', () => set.delete(fn))
    }
    return add.call(t, type, fn, o)
  }
  EventTarget.prototype.removeEventListener = function (type, fn, o) {
    const t = this ?? window
    if (outlive(t)) on.get(key(t, type, o))?.delete(fn)
    return remove.call(t, type, fn, o)
  }
  const pictures = new Set()
  const { getContext } = HTMLCanvasElement.prototype
  HTMLCanvasElement.prototype.getContext = function (kind, ...a) {
    const gl = getContext.call(this, kind, ...a)
    if (gl && /webgl/.test(kind) && ![...pictures].some((r) => r.deref() === gl)) pictures.add(new WeakRef(gl))
    return gl
  }
  let n = 0
  let frames = []
  for (const k of ['drawArrays', 'drawElements', 'drawRangeElements', 'drawArraysInstanced', 'drawElementsInstanced']) {
    const was = WebGL2RenderingContext.prototype[k]
    WebGL2RenderingContext.prototype[k] = function (...a) { n++; return was.apply(this, a) }
  }
  const tick = () => { if (n) frames.push(n); n = 0; requestAnimationFrame(tick) }
  requestAnimationFrame(tick)
  window.__watch = {
    listeners: () => [...on].flatMap(([k, set]) => Array(set.size).fill(k)).sort(),
    pictures: () => [...pictures].filter((r) => { const gl = r.deref(); return gl && !gl.isContextLost() }).length,
    /** draw calls of each of the next `k` pictures */
    draws: async (k) => {
      frames = []
      const until = performance.now() + 20000
      while (frames.length < k + 1 && performance.now() < until) await new Promise((go) => setTimeout(go, 50))
      return frames.slice(1)
    },
  }
}

async function play(browser, part) {
  const ctx = await browser.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true, serviceWorkers: 'block' })
  const page = await ctx.newPage()
  page.setDefaultTimeout(150000)
  const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${((Date.now() - t0) / 1000).toFixed(0).padStart(3)}s ${part}: ${what}`, ok && !LIST ? '' : more) }
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  // (a file that is not there is asked for on purpose here and there, and said so by the browser)
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|ERR_/.test(m.text())) errors.push(m.text().slice(0, 400)) })
  await page.addInitScript(watch)
  await page.addInitScript(() => {
    if (localStorage.getItem('elemental-bases-save-v1')) return
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', reduceMotion: true }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: 'flame', resources: { gold: 250, essence: 50 } }))
    localStorage.setItem('elemental-bases-progress-v1', JSON.stringify({
      version: 1, wallet: { gold: 420, essence: 80, shards: 0 }, levels: {}, mastery: { level: 9, xp: 120, insight: 0, spent: 0 },
      rosters: { flame: { capacity: 30, troops: { vanguard: { 1: 4 }, shieldbearer: { 1: 3 }, ranged: { 1: 3 } }, fallen: {} } }, rating: { rating: 460, lossStreak: 0 }, at: Date.now(),
    }))
  })
  await page.goto(`http://127.0.0.1:${server.address().port}/?smoke=1`)
  await page.waitForFunction(() => window.__smoke && window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  const { LIMITS, BUTTONS, TRIPS } = await page.evaluate(() => JSON.parse(JSON.stringify(window.__smoke.rules)))
  const cdp = await ctx.newCDPSession(page)
  const { BANNED } = await import(`file://${HERE}/docs/elemental-bases/ip-audit/safe.mjs`)

  const plugins = await page.evaluate(() => window.__smoke.running())
  const folders = fs.readdirSync(path.join(HERE, 'src/features')).filter((f) => fs.existsSync(path.join(HERE, 'src/features', f, 'register.ts')))
  say(`all ${folders.length} plugins run`, plugins.length === folders.length, folders.filter((f) => !plugins.includes(f)).join(', '))

  const b = (name, ...a) => page.evaluate(([n, a]) => window.__bastions[n](...a), [name, a])
  const until = (f, arg) => page.waitForFunction(f, arg ?? null, { polling: 100 })
  const press = async (sel) => {
    // a finger, not a script: what is covered or too far out cannot be pressed
    await page.locator(sel).first().tap({ timeout: 60000 })
  }
  const shot = async (n) => { if (OUT) { fs.mkdirSync(OUT, { recursive: true }); await page.screenshot({ path: path.join(OUT, `${part}-${n}-${SIZE}.jpg`), type: 'jpeg', quality: 80 }) } }

  /** What every screen is looked at for. `kind`: whose buttons and draw calls count here. */
  const look = async (name, kind, cost = kind) => {
    const seen = await page.evaluate(() => {
      const shown = (e) => e.checkVisibility({ opacityProperty: true, visibilityProperty: true })
      const box = (e) => { const r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1 && r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight }
      // (what lies under another screen cannot be pressed, and is not on this one)
      const free = (e) => { const r = e.getBoundingClientRect(); const top = document.elementFromPoint(Math.min(innerWidth - 1, Math.max(0, r.x + r.width / 2)), Math.min(innerHeight - 1, Math.max(0, r.y + r.height / 2))); return !!top && (e.contains(top) || top.contains(e)) }
      const id = (e) => (e.id ? `#${e.id}` : e.dataset.do ? `[data-do=${e.dataset.do}]` : e.classList.length ? `.${e.classList[0]}` : `${id(e.parentElement)}>button`)
      return {
        words: [document.body.innerText, document.title, ...[...document.querySelectorAll('[title],[aria-label],[placeholder],[alt]')].filter(shown).flatMap((e) => [e.title, e.ariaLabel, e.placeholder, e.alt])].filter(Boolean).join('\n').split('\n'),
        buttons: [...new Set([...document.querySelectorAll('button, [role="button"]')].filter((e) => shown(e) && box(e) && free(e)).map(id))].sort(),
      }
    })
    const words = seen.words.filter((w) => BANNED.test(w))
    say(`${name}: nobody else's words`, !words.length, words.join(' | '))
    if (kind) {
      const extra = seen.buttons.filter((x) => !BUTTONS[kind].includes(x))
      say(`${name}: no new button`, !extra.length, LIST ? JSON.stringify(seen.buttons) : extra.join(', '))
      const draws = (await page.evaluate(() => window.__watch.draws(6))).sort((x, y) => x - y)
      const usual = draws[draws.length >> 1]
      say(`${name}: ${usual} draw calls of ${LIMITS.draws[cost]}`, usual > 0 && usual <= LIMITS.draws[cost], draws.join(' '))
    }
    const running = await page.evaluate(() => window.__smoke.running())
    say(`${name}: every plugin still runs`, running.length === plugins.length, plugins.filter((p) => !running.includes(p)).join(', '))
    say(`${name}: no error`, !errors.length, errors.splice(0).slice(0, 4).join(' | '))
    await shot(name)
  }

  /** At rest in the base's screen: what is there now. */
  const rest = async () => {
    await until(() => window.__bastions.state === 'menu')
    await page.waitForTimeout(400)
    for (let i = 0; i < 2; i++) await cdp.send('HeapProfiler.collectGarbage')
    // (geometry and textures are buffers beside the heap: they are most of it)
    const { usedSize, backingStorageSize = 0 } = await cdp.send('Runtime.getHeapUsage')
    return { heap: (usedSize + backingStorageSize) / 1048576, ...(await page.evaluate(() => ({ listeners: window.__watch.listeners(), pictures: window.__watch.pictures(), nodes: document.querySelectorAll('*').length }))) }
  }
  const same = (what, was, now, known = 0) => {
    const left = [...now.listeners]
    for (const l of was.listeners) if (left.includes(l)) left.splice(left.indexOf(l), 1)
    say(`${what}: no listener left`, !left.length, left.join(', '))
    say(`${what}: no picture left`, now.pictures <= was.pictures && now.pictures <= LIMITS.contexts, `${was.pictures} -> ${now.pictures}`)
    const kept = now.heap - was.heap
    const told = `${was.heap.toFixed(0)} -> ${now.heap.toFixed(0)} MB, ${was.nodes} -> ${now.nodes} elements`
    if (known && kept > LIMITS.lapMemory && kept <= known) console.log('KNOWN', `${part}: ${what}: ${kept.toFixed(0)} MB stay (up to ${known} are allowed until that is mended, see README.md)`, told)
    else say(`${what}: ${kept.toFixed(0)} MB stay of ${known || LIMITS.lapMemory}`, kept <= LIMITS.lapMemory, told)
    if (known && kept <= LIMITS.lapMemory) console.log('      that leak is gone: take its exception out of rules.ts')
  }

  const openCity = async () => {
    await b('openCity', 'flame')
    await until(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) })
    const i = await b('cityInfo')
    say('the base opens', i.ready && i.hero, i.failed)
    // (a software renderer takes most of a second a picture: time is passed by hand)
    await b('cityHold', true)
  }
  const finger = (type, ...at) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: at.map(([x, y]) => ({ x, y })) })
  const at = async () => (await b('cityInfo')).at
  /** Up to a door, by its label, and in. */
  const door = async (label) => {
    const [, x, z] = (await b('cityPoints')).find(([l]) => l.toLowerCase().includes(label))
    await b('cityWarp', x, z, 0)
    await b('cityRun', 0.2)
    await press('.ebwk-prompt')
    await b('cityRun', 0.1) // (the walker takes the press in its next step)
  }

  const running = () => until(() => ['intro', 'play'].includes(window.__bastions.state) && !window.__bastions.loadInfo().up)
  const trip = async (t, enter, through = t.through) => {
    const from = await page.evaluate(() => window.__smoke.trail.length)
    await enter()
    if (t.door === 'war-gate') {
      const go = t.pick === 'attacker' ? '.ebwg-attack .ebwg-go' : '.ebwg-defend .ebwg-go'
      await press(go)
      const shown = (sel) => page.locator(sel).first().isVisible()
      while (!(await shown('.ebqs-ai')) && !(await shown('.ebgd-play'))) await page.waitForTimeout(100)
      // (a new player's first attack out of the city is the practice siege: skipped, the gate is asked again)
      if (await shown('.ebgd-play')) {
        await press('.ebgd-play .ebgd-head button')
        await until(() => document.querySelector('.ebgd-play').hidden)
        say('the practice siege can be skipped', !(await b('baseInfo')).fight)
        await enter()
        await press(go)
      }
      await press('.ebqs-ai')
      await running()
      await until(() => { window.__bastions.siegeSkip(); return window.__bastions.state === 'play' })
      say(`${t.id}: the siege runs`, (await b('siegeInfo'))?.side === t.pick)
      await b('advanceSim', 1)
      await look(t.id, 'siege')
      await page.evaluate((side) => window.__bastions.siegeMatch().end(side, side === 'attacker' ? 'citadel-captured' : 'time-up'), t.pick)
    } else {
      await press(`.ebag-door:nth-child(${['1v1', '2v2', '3v3'].indexOf(t.pick) + 1})`)
      await press('.ebag-enter')
      await running()
      const { fight } = await b('baseInfo')
      say(`${t.id}: the match runs`, fight?.state === 'running' && fight.what.config.mode === t.pick, JSON.stringify(fight?.what))
      await b('skipIntro')
      await b('advanceSim', 1)
      await look(t.id, 'duel', t.pick === '1v1' ? 'duel' : 'team')
      await b('forceEnd', 'win')
    }
    await until(() => window.__bastions.state === 'ended')
    say(`${t.id}: the end pays`, /Your base: ./.test(await page.evaluate(() => document.querySelector('#ebst-end')?.textContent ?? '')))
    await look(`${t.id} end`)
    await page.waitForTimeout(700) // (the end screen takes no press while it comes in)
    await press('#rechoose')
    await until(() => window.__bastions.baseInfo().open)
    const { fight } = await b('baseInfo')
    // (a plugin is told in the next frame)
    await until((n) => window.__smoke.trail.length > n + 1 && window.__smoke.trail.at(-1) === 'base', from)
    const went = await page.evaluate(([n, through]) => { const { trail, rules } = window.__smoke; return { trail: trail.slice(Math.max(0, n - 1)), ok: rules.passes(trail.slice(Math.max(0, n - 1)), through) } }, [from, through])
    say(`${t.id}: back in the base`, !fight && went.ok, went.trail.join(' > '))
  }
  const place = (id) => async () => { await page.locator(`[data-act="enter:${id}"]`).first().scrollIntoViewIfNeeded(); await press(`[data-act="enter:${id}"]`) }

  const parts = {
    async base() {
      let was
      for (const lap of [1, 2]) {
        await openCity()
        if (lap === 1) {
          // the left thumb walks, the right one looks, both let go
          await b('cityWarp', 0, 25, 0)
          const from = await at()
          await finger('touchStart', [width * 0.2, height * 0.72])
          await finger('touchMove', [width * 0.2, height * 0.72 - 75])
          await b('cityRun', 2)
          const walked = await at()
          say('the left thumb walks', walked.z - from.z > 4, `${from.z.toFixed(1)} -> ${walked.z.toFixed(1)}`)
          await finger('touchEnd')
          await b('cityRun', 1)
          const stood = await at()
          await b('cityRun', 1)
          say('let go, the hero stands', Math.hypot((await at()).x - stood.x, (await at()).z - stood.z) < 0.05)
          await finger('touchStart', [width * 0.7, height * 0.5])
          await finger('touchMove', [width * 0.85, height * 0.5])
          await b('cityRun', 0.2)
          await finger('touchEnd')
          await finger('touchStart', [width * 0.2, height * 0.72])
          await finger('touchMove', [width * 0.2, height * 0.72 - 75])
          await b('cityRun', 1)
          await finger('touchEnd')
          const turned = await at()
          say('the right thumb looks: ahead is another way now', Math.abs(turned.x - stood.x) > 0.5, `${(turned.x - stood.x).toFixed(1)}`)
          await b('cityHold', false)
          await b('cityWarp', 0, 17, Math.PI)
          await look('city', 'city')
          await b('cityHold', true)
          // a screen over the walk takes the hands, and gives them back
          await door('war gate')
          say('the War Gate asks: attack or defend', await page.evaluate(() => document.querySelectorAll('.ebga-gate .ebga-way').length === 2))
          await look('gate')
          await press('.ebga-x')
          await until(() => !document.querySelector('.ebga-gate:not([hidden])'))
          await b('cityHold', false)
          await page.waitForTimeout(1500)
          await b('cityHold', true)
          const before = await at()
          await finger('touchStart', [width * 0.2, height * 0.72])
          await finger('touchMove', [width * 0.2, height * 0.72 - 75])
          await b('cityRun', 1.5)
          await finger('touchEnd')
          const after = await at()
          say('closed again, the thumb walks on', Math.hypot(after.x - before.x, after.z - before.z) > 1.5, JSON.stringify([before, after]))
        }
        await press('.ebct-top [data-do="leave"]')
        await until(() => !window.__bastions.cityInfo())
        const now = await rest()
        if (was) same('in and out of the city', was, now, LIMITS.cityLapKnown)
        was = now
      }
    },
    async gate() {
      const [attack, defend] = TRIPS.filter((t) => t.door === 'war-gate')
      await openCity()
      await trip(attack, async () => {
        await door('war gate')
        await press('.ebga-all')
      }, ['city', ...attack.through.slice(1)])
      const was = await rest()
      await trip(defend, place('war-gate'))
      same('one more siege', was, await rest())
    },
    async arena() {
      await b('openBase', 'base')
      let was
      for (const t of TRIPS.filter((t) => t.door === 'arena')) {
        await trip(t, place('arena'))
        const now = await rest()
        if (t.pick === '3v3') same('one more arena match', was, now)
        was = now
      }
    },
    async plugins() {
      const home = await page.evaluate(() => { const all = () => [...document.querySelectorAll('*')].length; return { n: all(), l: window.__watch.listeners() } })
      await page.evaluate(() => window.__smoke.takeAway())
      const bare = await page.evaluate(() => ({ n: document.querySelectorAll('*').length, l: window.__watch.listeners() }))
      say('taken off the page', !(await page.evaluate(() => window.__smoke.running())).length && bare.n <= home.n, `${home.n} -> ${bare.n} elements, ${home.l.length} -> ${bare.l.length} listeners`)
      for (let i = 0; i < 2; i++) {
        await page.evaluate(() => window.__smoke.back())
        const on = await page.evaluate(() => window.__smoke.running())
        say('all back on', on.length === plugins.length, plugins.filter((p) => !on.includes(p)).join(', '))
        await page.waitForTimeout(1200)
        await page.evaluate(() => window.__smoke.takeAway())
        const now = await page.evaluate(() => ({ n: document.querySelectorAll('*').length, l: window.__watch.listeners() }))
        const left = [...now.l]
        for (const l of bare.l) if (left.includes(l)) left.splice(left.indexOf(l), 1)
        say('and off again, nothing left', now.n <= bare.n && !left.length, `${bare.n} -> ${now.n} elements; ${left.join(', ')}`)
      }
      await page.evaluate(() => window.__smoke.back())
      // (put back, they still do their work)
      await openCity()
      await look('city after it', null)
      await b('closeCity')
    },
  }
  try {
    await parts[part]()
  } catch (e) {
    say('it can be played to the end', false, `${e.message.split('\n').slice(0, 6).join(' ')} ${errors.join(' | ')}`)
    await shot('stuck')
  }
  say('no error at all', !errors.length, errors.join(' | '))
  await ctx.close()
}

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const todo = PART.split(',')
  // (a browser each: pages of one share its picture process)
  const worker = async () => {
    for (let part = todo.shift(); part; part = todo.shift()) {
      const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
      await play(browser, part).catch((e) => { bad++; console.log('FAIL', part, e.message) })
      await browser.close()
    }
  }
  await Promise.all(Array.from({ length: Math.max(1, Number(JOBS)) }, worker))
  server.close()
  console.log(bad ? `${bad} FAILED` : 'the playtest passes', `${((Date.now() - t0) / 1000).toFixed(0)} s`)
  process.exit(bad ? 1 : 0)
})()
