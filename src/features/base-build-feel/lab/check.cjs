// Building in the walkable base, in the built game (npm run build first): a ghost on a plot, placed, raised, refused, taken
// away, in all of the base's views. Pictures and PASS / FAIL.
// env: FACTION (flame), PHONE=1 (844x390) or PORTRAIT=1 (390x844), QUALITY (low, a phone's), TIME (goldenHour), CALM=1
// (Reduce Motion), KIND (tower), ROOT (dist), OUT=<folder> (pictures, at DPR 2)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const env = process.env
const root = path.resolve(__dirname, '../../../..', env.ROOT || 'dist')
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.mp4': 'video/mp4' }
const server = http.createServer((req, res) => {
  let f = path.join(root, decodeURIComponent(req.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(res)
})
const faction = env.FACTION || 'flame'
const phone = !!(env.PHONE || env.PORTRAIT)
const size = env.PORTRAIT ? { width: 390, height: 844 } : phone ? { width: 844, height: 390 } : { width: 1100, height: 620 }
const tag = `${faction} ${size.width}x${size.height}`
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${tag}: ${what}`, more) }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await (await browser.newContext({ viewport: size, deviceScaleFactor: env.OUT ? 2 : 1, serviceWorkers: 'block', ...(phone && { isMobile: true, hasTouch: true }) })).newPage()
  page.setDefaultTimeout(120000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error' || /WebGLProgram|base build feel/.test(m.text())) errors.push(m.text().slice(0, 900)) })
  await page.addInitScript(([who, calm]) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', reduceMotion: calm }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: who, resources: { gold: 250, essence: 50 } }))
    // the city hands out no scene: ours is met as it is hung into it
    const { push } = Array.prototype
    Array.prototype.push = function (...a) {
      if (a.length === 1 && a[0]?.isObject3D && a[0].name === 'base-build-feel') window.__feel = a[0]
      return push.apply(this, a)
    }
    // every shader that is compiled, by its text (other features bring theirs whenever they like: only ours count here)
    window.__shaders = []
    const { shaderSource } = WebGL2RenderingContext.prototype
    WebGL2RenderingContext.prototype.shaderSource = function (shader, text) {
      window.__shaders.push(text)
      shaderSource.call(this, shader, text)
    }
    window.__buzz = []
    navigator.vibrate = (p) => (window.__buzz.push([].concat(p).join('-')), true)
  }, [faction, !!env.CALM])
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  await page.evaluate(() => document.querySelector('[data-act="modes"]').click())
  await page.evaluate(([q, t]) => window.__bastions.openCity(undefined, { quality: q, time: t }), [env.QUALITY || 'low', env.TIME || 'goldenHour'])
  await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
  await page.evaluate(() => { window.__bastions.cityHold(true); for (const e of document.querySelectorAll('.ebct-hint, .ebct-veil, [class*="ebgd"]')) e.style.display = 'none' })

  const run = (seconds) => page.evaluate((t) => window.__bastions.cityRun(t, true), seconds)
  /** What of ours is drawn, how the ghost looks, and how the building on a plot stands. */
  const look = (plot = 0) => page.evaluate((i) => {
    const g = window.__feel
    const ghost = g.children.find((c) => c.name === 'build-ghost')
    const root = g.parent?.getObjectByName(`outpost-plot-${i}`)
    return {
      drawn: g.children.filter((c) => c.visible).map((c) => c.name), ghost: ghost.visible, at: ghost.position.toArray(), red: ghost.children[1].material.uniforms.uBad.value,
      root: root ? [...root.position.toArray(), ...root.scale.toArray()] : null, said: document.querySelector('.ebct-builder small').textContent,
    }
  }, plot)
  /** Pressed as a finger does, where it is on the screen; `words`: the one that says so. */
  const press = async (sel, words) => {
    // (found, measured and tried in one go: the base's menu fills its rows anew while it opens)
    const at = await page.waitForFunction(([s, w]) => {
      const e = [...document.querySelectorAll(s)].find((b) => !w || new RegExp(w).test(b.textContent))
      const r = e?.getBoundingClientRect()
      if (!r?.width) return null
      const [x, y] = [r.x + r.width / 2, r.y + r.height / 2]
      return e.contains(document.elementFromPoint(x, y)) && { x, y }
    }, [sel, words?.source], { polling: 50, timeout: 5000 }).then((h) => h.jsonValue()).catch(() => null)
    if (!at) return say(`${words ?? sel} can be pressed`, false)
    await (phone ? page.touchscreen.tap(at.x, at.y) : page.mouse.click(at.x, at.y))
  }
  let n = 0
  const shot = async (name) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.evaluate(() => new Promise((go) => requestAnimationFrame(() => requestAnimationFrame(go))))
    await page.screenshot({ path: path.join(env.OUT, `${tag.replace(' ', '-')}-${n++}-${name}.jpg`), type: 'jpeg', quality: 88 })
  }
  const calm = !!env.CALM
  const still = (r) => r && r.join() === '0,0,0,1,1,1'

  const ours = () => page.evaluate(() => window.__shaders.filter((t) => /uOnce|bfPole|uFill|uGrow/.test(t)).length)
  await run(0.5)
  let l = await look()
  say('an empty base draws none of it', !l.drawn.length, l.drawn.join())
  const before = await ours()
  say('its shaders are ready', before >= 8, before)

  // ---- the ghost (Build is in the base's menu)
  if (!(await page.locator('.ebct-top [data-do="build"]').isVisible())) {
    await page.waitForSelector('.eb-hud-menu-btn', { state: 'visible' })
    await press('.eb-hud-menu-btn')
    await page.waitForSelector('.ebhc-drawer', { state: 'visible' })
    await page.waitForTimeout(250)
    await press('.ebhc-drawer button', /^\W*Build\W*$/)
  } else await press('.ebct-top [data-do="build"]')
  await run(0.05)
  l = await look()
  say('a ghost comes with the panel', l.ghost && (calm || l.at[1] > 0), l.at.map((v) => v.toFixed(2)).join())
  await run(0.6)
  l = await look()
  const plot = await page.evaluate(() => Number(document.querySelector('.ebct-plots [aria-pressed="true"]').dataset.index))
  say('it is in its place', l.at[1] === 0 && l.red < 0.01, `plot ${plot + 1}, ${l.at.join()}`)
  if (env.KIND) await page.selectOption('.ebct-builder select', env.KIND)
  await run(0.5)
  await shot('ghost')
  const kinds = await page.evaluate(() => [...document.querySelectorAll('.ebct-builder select option')].map((o) => o.value))
  for (const k of env.KIND ? [] : [...kinds.slice(1), kinds[0]]) {
    await page.selectOption('.ebct-builder select', k)
    await run(0.1)
    if (!(await look()).ghost) say(`a ghost of the ${k}`, false)
  }
  await run(0.4)

  // ---- it comes up, and up again
  for (const level of [1, 2, 3]) {
    await press('.ebct-builder [data-do="place"]')
    await run(0.12)
    l = await look(plot)
    say(`level ${level} comes up`, calm ? still(l.root) : l.root && (l.root[1] < -0.05 || l.root[4] < 0.99), l.root?.map((v) => v.toFixed(2)).join())
    say(`and says so`, l.said === (level === 1 ? 'Built' : 'Upgraded'), l.said)
    await shot(`rise-${level}`)
    await run(1.1)
    l = await look(plot)
    say(`level ${level} stands where the city put it`, still(l.root), l.root?.join())
    await run(1)
    l = await look(plot)
    say(level < 3 ? 'the next level can be seen' : 'there is no more to come', l.ghost === level < 3)
    await shot(`level-${level}`)
  }
  say('flags and air about it', l.drawn.includes('build-pennants') && l.drawn.includes('city-motes'), l.drawn.join())

  // ---- somebody stands in the way
  await press('.ebct-builder [data-do="remove"]')
  await run(0.4)
  l = await look(plot)
  say('taken away', l.root === null && l.said === 'Plot cleared', l.said)
  await page.evaluate((i) => { const { x, z } = [[-12, 19], [12, 19], [-26, 30], [26, 30], [-18, -33], [18, -33]].map(([x, z]) => ({ x, z }))[i]; window.__bastions.cityWarp(x, z, 0) }, plot)
  await run(0.6)
  l = await look(plot)
  say('red where one stands', l.red > 0.9, l.red.toFixed(2))
  await press('.ebct-builder [data-do="place"]')
  await run(0.1)
  l = await look(plot)
  say('refused, in words too', l.root === null && /clear/i.test(l.said), l.said)
  await shot('refused')
  if (phone) say('the phone shook', (await page.evaluate(() => window.__buzz.join(' '))).includes('24-50-24'), await page.evaluate(() => window.__buzz.join(' ')))
  await page.evaluate(() => window.__bastions.cityWarp(0, 15, Math.PI))

  // ---- all six plots, the panel shut
  for (const [i, k] of kinds.entries()) {
    await page.evaluate((j) => document.querySelector(`.ebct-plots [data-index="${j}"]`).click(), i)
    await page.selectOption('.ebct-builder select', k)
    for (let level = 0; level < 3; level++) await page.evaluate(() => document.querySelector('.ebct-root [data-do="place"]').click())
  }
  await run(1.5)
  await press('.ebct-builder [data-do="build"]')
  await run(2)
  l = await look()
  say('a full base: pennants and air only', l.drawn.join() === 'city-motes,build-pennants', l.drawn.join())
  // (people walk in and out of the picture meanwhile: the usual difference counts)
  const calls = await page.evaluate(() => {
    const b = window.__bastions
    const count = (on) => { window.__feel.visible = on; b.cityRun(0.001, true); return b.cityInfo().calls }
    return Array.from({ length: 5 }, () => -count(false) + count(true)).sort((x, y) => x - y)
  })
  say('two draw calls for it', calls[2] <= 2, calls.join(' '))
  await shot('base')
  await page.evaluate(() => { document.querySelector('.ebct-root [data-do="city"]').click(); window.__bastions.cityRun(0.2, true) })
  say('nothing of it in the Giant City', !(await look()).drawn.length)
  await page.evaluate(() => { document.querySelector('.ebct-root [data-do="outpost"]').click(); window.__bastions.cityRun(0.2, true) })
  say('and back', (await look()).drawn.length === 2)
  say('nothing on the page', !(await page.locator('[class*="build-feel"], [id*="build-feel"], [data-do*="feel"]').count()))
  await page.evaluate(() => window.__bastions.closeCity())
  say('gone with the base', await page.evaluate(() => !window.__feel.parent))
  say('nothing of it was compiled on the way', (await ours()) === before, `${before}, ${await ours()}`)
  say('no errors', !errors.length, errors.join('\n').slice(0, 2500))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})()
