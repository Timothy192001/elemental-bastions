// The one-player loop on a phone that is locked, called away and robbed of its picture at the worst moments, in the
// built game (`npm run build` first), PASS / FAIL. What it holds the game to: README.md.
//
//   node src/features/loop-qa-polish/lab/check.cjs              all parts, JOBS at a time
//   PART=load,city,raid,arena,attack,defend,retreat,stone   SIZE=390x844|844x390   JOBS=2   ROOT=dist   OUT=<folder> (pictures)
const { chromium } = require('playwright')
const fs = require('fs')
const http = require('http')
const path = require('path')
const { SIZE = '390x844', PART = 'load,city,raid,arena,attack,defend,retreat,stone', JOBS = '2', OUT } = process.env
const [width, height] = SIZE.split('x').map(Number)
const root = path.resolve(__dirname, '../../../..', process.env.ROOT || 'dist')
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

/** Before the game: a page that can be locked. Hidden, it gets no frame, as on a phone; its pictures can be taken. */
function phone() {
  let hidden = false
  const waiting = []
  const raf = window.requestAnimationFrame.bind(window)
  window.requestAnimationFrame = (fn) => (hidden ? (waiting.push(fn), 0) : raf(fn))
  Object.defineProperty(document, 'hidden', { get: () => hidden })
  Object.defineProperty(document, 'visibilityState', { get: () => (hidden ? 'hidden' : 'visible') })
  const pictures = []
  const { getContext } = HTMLCanvasElement.prototype
  HTMLCanvasElement.prototype.getContext = function (kind, ...a) {
    const gl = getContext.call(this, kind, ...a)
    if (gl && /webgl/.test(kind) && !pictures.some((p) => p.gl === gl)) pictures.push({ gl, canvas: this, ext: gl.getExtension('WEBGL_lose_context') })
    return gl
  }
  const nap = (ms) => new Promise((go) => setTimeout(go, ms))
  window.__phone = {
    lock() {
      hidden = true
      document.dispatchEvent(new Event('visibilitychange'))
      window.dispatchEvent(new Event('pagehide'))
    },
    unlock() {
      hidden = false
      document.dispatchEvent(new Event('visibilitychange'))
      window.dispatchEvent(new Event('pageshow'))
      for (const fn of waiting.splice(0)) raf(fn)
    },
    /** `which`: 'game' (its picture is given back), 'city' (gone for good) */
    async rob(which) {
      const p = pictures.filter((q) => !q.gl.isContextLost() && (q.canvas.id === 'view') === (which === 'game')).at(-1)
      if (!p) return false
      p.ext.loseContext()
      await nap(60)
      if (which === 'game') p.ext.restoreContext()
      await nap(60)
      return true
    },
    live: () => pictures.filter((p) => !p.gl.isContextLost()).length,
  }
}

const SAVE = {
  version: 1, wallet: { gold: 420, essence: 80, shards: 0 }, levels: {}, mastery: { level: 9, xp: 120, insight: 0, spent: 0 },
  rosters: { flame: { capacity: 30, troops: { vanguard: { 1: 4 }, shieldbearer: { 1: 3 }, ranged: { 1: 3 } }, fallen: {} } }, rating: { rating: 460, lossStreak: 0 },
}

async function play(browser, part) {
  const ctx = await browser.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true, serviceWorkers: 'block' })
  const page = await ctx.newPage()
  page.setDefaultTimeout(90000)
  const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${((Date.now() - t0) / 1000).toFixed(0).padStart(3)}s ${part}: ${what}`, ok ? '' : more) }
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|ERR_|Context Lost/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  await page.addInitScript(phone)
  await page.addInitScript((save) => {
    if (localStorage.getItem('elemental-bases-save-v1')) return
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', reduceMotion: true }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: 'flame', resources: { gold: 250, essence: 50 } }))
    // (the search for a rival, as this script has it; the gate's own campaign: rounds.cjs)
    localStorage.setItem('eb_siege_campaign_v1', JSON.stringify({ version: 1, pick: 'rival' }))
    localStorage.setItem('elemental-bases-progress-v1', JSON.stringify({ ...save, at: Date.now() }))
  }, SAVE)
  const start = async () => {
    await page.goto(`http://127.0.0.1:${server.address().port}/`)
    await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  }
  await start()
  const b = (name, ...a) => page.evaluate(([n, a]) => window.__bastions[n](...a), [name, a])
  const until = (f, timeout = 60000) => page.waitForFunction(f, null, { polling: 100, timeout }).then(() => true, () => false)
  const press = (sel) => page.locator(sel).first().tap({ timeout: 30000 })
  const shot = async (n) => { if (OUT) { fs.mkdirSync(OUT, { recursive: true }); await page.screenshot({ path: path.join(OUT, `${part}-${n}-${SIZE}.jpg`), type: 'jpeg', quality: 80 }) } }
  /** The phone is locked for a moment, and its pictures are taken meanwhile. */
  const lock = async (...rob) => {
    await page.evaluate(() => window.__phone.lock())
    for (const which of rob) await page.evaluate((w) => window.__phone.rob(w), which)
    await page.waitForTimeout(500)
    await page.evaluate(() => window.__phone.unlock())
  }
  const inCity = () => until(() => { const i = window.__bastions.cityInfo(); return !!i && i.ready }, 120000)
  const openCity = async () => {
    await until(() => window.__bastions.state === 'menu')
    await page.evaluate(() => window.__bastions.openCity('flame'))
    const ok = await inCity()
    if (ok) await b('cityHold', true)
    return ok
  }
  const door = async (label) => {
    const [, x, z] = (await b('cityPoints')).find(([l]) => l.toLowerCase().includes(label))
    await b('cityWarp', x, z, 0)
    await b('cityRun', 0.2)
    await press('.ebwk-prompt')
    await b('cityRun', 0.1)
  }
  const profile = async () => (await b('baseInfo')).profile
  const lifted = (t) => until(() => ['intro', 'play'].includes(window.__bastions.state) && !window.__bastions.loadInfo().up, t)
  const noErrors = (what) => say(`${what}: no error`, !errors.length, errors.splice(0).slice(0, 3).join(' | '))
  /** Out through the War Gate, to the first moment of the siege. */
  const siege = async (side, from = 'city') => {
    const go = side === 'attacker' ? '.ebwg-attack .ebwg-go' : '.ebwg-defend .ebwg-go'
    const enter = async () => {
      if (from === 'city') { await door('war gate'); await press('.ebga-all') } else await press('[data-act="enter:war-gate"]')
      await press(go)
    }
    await enter()
    const shown = (sel) => page.locator(sel).first().isVisible()
    /** The gate asks for a tactic first (war-gate-tactics). */
    const answered = async () => {
      while (!(await shown('.ebqs-ai')) && !(await shown('.ebgd-play'))) {
        if (await shown('.ebtk-way')) { await press('.ebtk-way[data-tactic]'); await page.waitForTimeout(300) } else await page.waitForTimeout(100)
      }
    }
    await answered()
    if (await shown('.ebgd-play')) {
      await press('.ebgd-play .ebgd-head button')
      await until(() => document.querySelector('.ebgd-play').hidden)
      await enter()
      await answered()
    }
    await press('.ebqs-ai')
  }
  const arena = async (n) => {
    await page.locator('[data-act="enter:arena"]').first().scrollIntoViewIfNeeded()
    await press('[data-act="enter:arena"]')
    await press(`.ebag-door:nth-child(${n})`)
    await press('.ebag-enter')
  }
  /** Everything of the fight that has to be a number is one. */
  const sound = async (what) => {
    const bad = await page.evaluate(() => {
      const out = []
      const look = (v, at, deep) => {
        if (typeof v === 'number' && Number.isNaN(v)) out.push(at)
        else if (v && typeof v === 'object' && deep) for (const k of Object.keys(v)) look(v[k], `${at}.${k}`, deep - 1)
      }
      const g = window.__bastions
      look(g.snapshot(), 'snapshot', 4)
      look(g.duelInfo(), 'duel', 4)
      look(g.siegeInfo(), 'siege', 5)
      look(g.trial2Info(), 'moves', 5)
      look(g.baseInfo().profile, 'profile', 6)
      return out
    })
    say(`${what}: every number is a number`, !bad.length, bad.slice(0, 6).join(', '))
  }

  /** From the walkable base to the War Gate, a siege, and back. */
  const trip = async (side, end) => {
    await openCity()
    const was = await profile()
    await siege(side)
    say(`${side}, ${end}: it begins`, await lifted())
    await lock('game')
    await until(() => { window.__bastions.siegeSkip(); return window.__bastions.state === 'play' })
    await b('advanceSim', 2)
    await lock()
    await page.waitForTimeout(300)
    say(`${side}, ${end}: locked, it waits`, (await b('flow')).paused)
    if (end === 'retreat') await press('[data-pause="quit"]')
    else {
      await press('[data-pause="resume"]')
      await b('advanceSim', 4)
      await sound(side)
      await page.evaluate(([side, end]) => {
        const other = side === 'attacker' ? 'defender' : 'attacker'
        window.__bastions.siegeMatch().end(end === 'win' ? side : other, side === 'attacker' ? 'citadel-captured' : 'core-destroyed')
      }, [side, end])
      await until(() => window.__bastions.state === 'ended')
      await page.waitForTimeout(700)
      await page.evaluate(() => { const r = document.querySelector('#rechoose'); r.click(); r.click() })
    }
    const home = await inCity()
    say(`${side}, ${end}: back in the walkable base`, home, JSON.stringify({ state: await page.evaluate(() => window.__bastions.state), base: (await b('baseInfo')).open }))
    await shot(`${side}-${end}`)
    await sound(`${side}, ${end}`)
    const now = await profile()
    if (end === 'win') say(`${side}, ${end}: stone and army cap`, now.stone > was.stone && now.housing.beds === was.housing.beds + 1, JSON.stringify([was.stone, now.stone, was.housing, now.housing]))
    if (end === 'retreat') say('a retreat brings no stone', now.stone === was.stone)
    noErrors(`${side}, ${end}`)
  }

  const parts = {
    async load() {
      await b('openBase', 'base')
      await arena(1)
      await until(() => window.__bastions.loadInfo().launching)
      // locked while the match loads, its picture taken and given back, in every stage of it
      let robbed = 0
      const go = Date.now()
      while (Date.now() - go < 60000 && (await b('loadInfo')).launching) {
        await lock('game')
        robbed++
        await page.waitForTimeout(150)
      }
      say(`a match loads to its end although the phone was locked ${robbed} times`, await lifted(45000), JSON.stringify(await b('loadInfo')))
      noErrors('loading')
      await shot('match')
      await b('skipIntro')
      if ((await b('flow')).paused) await press('[data-pause="resume"]')
      await b('forceEnd', 'win')
      await until(() => window.__bastions.state === 'ended')
      await page.waitForTimeout(700)
      await press('#rechoose')
      say('and leads back to the base', await until(() => window.__bastions.baseInfo().open))
    },
    async city() {
      say('the base opens', await openCity())
      await lock('city')
      say('its picture taken while locked: the base is there again', await inCity(), await page.evaluate(() => window.__bastions.state))
      await shot('again')
      noErrors('city')
      await page.evaluate(() => window.__phone.lock())
      await page.evaluate(() => window.__phone.unlock())
      say('locked and nothing taken: still in the base', !!(await b('cityInfo'))?.ready)
      await press('.ebct-top [data-do="leave"]')
      await page.waitForTimeout(2500)
      say('left by its button it stays shut', !(await b('cityInfo')))
      // a building's screen over it
      await openCity()
      await page.evaluate(() => window.__bastions.openBase('base'))
      await lock('city')
      await page.waitForTimeout(1500)
      say('taken under the base\u2019s screen: that screen still answers', (await b('baseInfo')).open || !!(await b('cityInfo')))
      await b('closeBase')
      say('and the base opens after it', await inCity() || (await openCity()))
      noErrors('city, again')
    },
    async raid() {
      await openCity()
      const was = await profile()
      await page.evaluate(() => window.__bastions.cityDefend(true))
      say('the walls are manned', await until(() => !!window.__bastions.cityRaid()))
      await b('cityHold', false)
      await lock()
      say('locked on the walls: the raid is still on', !!(await page.evaluate(() => window.__bastions.cityRaid() && !window.__bastions.cityRaid().raid.over)))
      await page.evaluate(() => { const r = window.__bastions.cityRaid().raid; r.wave = 5; r.phase = 'held' })
      say('a raid that was held pays stone', await until(() => window.__bastions.baseInfo().profile.stone > 0))
      const now = await profile()
      say('and army cap, once', now.housing.beds === was.housing.beds + 1, JSON.stringify(now.housing))
      await page.waitForTimeout(500)
      say('not again', (await profile()).stone === now.stone)
      await press('.ebcw-end button:last-child')
      say('down from the walls: the base walks on', await until(() => window.__bastions.cityInfo()?.ready && !window.__bastions.cityRaid()))
      await page.evaluate(() => window.__bastions.cityDefend(true))
      await until(() => !!window.__bastions.cityRaid())
      await lock('city')
      say('picture taken in a raid: back in the base', await inCity())
      noErrors('raid')
    },
    async arena() {
      await b('openBase', 'base')
      let stone = (await profile()).stone
      for (const [n, end] of [[1, 'win'], [2, 'lose'], [3, 'quit']]) {
        await arena(n)
        say(`${n}v${n}: it begins`, await lifted())
        await b('skipIntro')
        await b('advanceSim', 2)
        await lock('game')
        await page.waitForTimeout(400)
        say(`${n}v${n}: locked, it waits`, (await b('flow')).paused)
        await press('[data-pause="resume"]')
        await until(() => !window.__bastions.flow().paused)
        await b('advanceSim', 6)
        await sound(`${n}v${n}`)
        if (end === 'quit') {
          if (!(await b('flow')).paused) await b('pause', true)
          await press('[data-pause="quit"]')
        } else {
          await b('forceEnd', end)
          await until(() => window.__bastions.state === 'ended')
          await lock()
          await page.waitForTimeout(700)
          // an impatient thumb
          await page.evaluate(() => { const r = document.querySelector('#rechoose'); r.click(); r.click() })
        }
        say(`${n}v${n} ${end}: back in the base`, await until(() => window.__bastions.baseInfo().open && window.__bastions.state === 'menu' && !window.__bastions.baseInfo().fight))
        const now = (await profile()).stone
        say(`${n}v${n} ${end}: ${end === 'quit' ? 'nothing' : 'stone'} for it`, end === 'quit' ? now === stone : now > stone, `${stone} -> ${now}`)
        stone = now
        noErrors(`${n}v${n}`)
      }
    },
    attack: () => trip('attacker', 'win'),
    defend: () => trip('defender', 'loss'),
    retreat: () => trip('attacker', 'retreat'),
    async stone() {
      await page.evaluate(() => { const k = 'elemental-bases-progress-v1'; localStorage.setItem(k, JSON.stringify({ ...JSON.parse(localStorage.getItem(k)), version: 2, stone: 75, housing: { wings: 0, beds: 0 }, wallet: { gold: 5000, essence: 900, shards: 0 } })) })
      const cap = async () => (await b('baseInfo')).state.camp?.capacity ?? (await profile()).housing.wings
      await b('openBase', 'base')
      const before = await cap()
      await page.evaluate(() => [...document.querySelectorAll('.ebst-root [role="tab"]')].find((t) => /upgrade/i.test(t.textContent))?.click())
      await page.waitForTimeout(600)
      const wing = page.locator('.ebhr-wings button').first()
      await wing.scrollIntoViewIfNeeded()
      await wing.tap()
      // (and once more at once: the second one has nothing to pay with)
      await wing.tap({ timeout: 1500 }).catch(() => {})
      await page.waitForTimeout(300)
      const p = await profile()
      say('60 stone build one wing', p.stone === 15 && p.housing.wings === 1, JSON.stringify([p.stone, p.housing]))
      await page.evaluate(() => window.__phone.lock())
      await start()
      const q = await profile()
      say('the phone throws the page away: stone and wing are kept', q.stone === 15 && q.housing.wings === 1, JSON.stringify([q.stone, q.housing]))
      say('and hold more soldiers', (await cap()) > before, `${before} -> ${await cap()}`)
      await sound('after a reload')
      noErrors('stone')
    },
  }
  try {
    await parts[part]()
  } catch (e) {
    say('it can be played to the end', false, `${e.message.split('\n').slice(0, 5).join(' ')} ${errors.join(' | ')}`)
    await shot('stuck').catch(() => {})
  }
  await ctx.close()
}

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const todo = PART.split(',')
  const worker = async () => {
    for (let part = todo.shift(); part; part = todo.shift()) {
      const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
      await play(browser, part).catch((e) => { bad++; console.log('FAIL', part, e.message) })
      await browser.close()
    }
  }
  await Promise.all(Array.from({ length: Math.max(1, Number(JOBS)) }, worker))
  server.close()
  console.log(bad ? `${bad} FAILED` : 'the loop holds', `${((Date.now() - t0) / 1000).toFixed(0)} s`)
  process.exit(bad ? 1 : 0)
})()
