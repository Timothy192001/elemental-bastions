// Duel stand voices in the built game (npm run build first): PASS / FAIL, numbers and pictures. The page's own Web Audio graph
// is tapped (every crowd voice the game starts, with its gain and pan as they were set), and the crowd's shader uniforms are
// read every frame, so what is heard is set against what is seen: when the winning rows rise, when the roar starts.
// env: PHONE=1 (844x390), UPRIGHT=1 (390x844), OUT=<folder> for pictures, QUALITY (low), ELEMENT (fire), FOE (water)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const env = process.env
const root = path.resolve(__dirname, '../../../..', env.ROOT || 'dist')
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.mp3': 'audio/mpeg' }
const server = http.createServer((req, res) => {
  let f = path.join(root, decodeURIComponent(req.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(res)
})
const size = env.UPRIGHT ? { width: 390, height: 844 } : { width: 844, height: 390 }
const tag = env.UPRIGHT ? 'portrait' : 'landscape'
const quality = env.QUALITY || 'low'
const PACE = 1 / 30
const SIDES = ['stone', 'tide', 'flame', 'gale']
const FACTION = { earth: 'stone', water: 'tide', fire: 'flame', air: 'gale' }
const element = env.ELEMENT || 'fire'
const foeEl = env.FOE || 'water'
const mine = SIDES.indexOf(FACTION[element])
const theirs = SIDES.indexOf(FACTION[foeEl])
let bad = 0
const t0 = Date.now()
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(((Date.now() - t0) / 1000).toFixed(0).padStart(3), ok ? 'PASS' : 'FAIL', what, more) }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({
    executablePath: env.CHROME_PATH || undefined,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'],
  })
  const ctx = await browser.newContext({ viewport: size, serviceWorkers: 'block', isMobile: true, hasTouch: true })
  const page = await ctx.newPage()
  page.setDefaultTimeout(240000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 600)) })
  await page.addInitScript(([q]) => {
    // our own clock: frames as long as we say
    const raf = window.requestAnimationFrame.bind(window)
    let [t, was] = [0, 0]
    window.pace = null
    window.frame = 0
    window.requestAnimationFrame = (go) => raf((now) => {
      if (now !== was) {
        t = window.pace === null ? now : t + window.pace
        window.frame++
      }
      was = now
      go(t)
    })
    // the sound graph: who is connected to whom, and every value set on a param
    const next = new WeakMap()
    const set = new WeakMap()
    const connect = AudioNode.prototype.connect
    AudioNode.prototype.connect = function (to, ...a) {
      if (to instanceof AudioNode) next.set(this, to)
      return connect.call(this, to, ...a)
    }
    const setAt = AudioParam.prototype.setValueAtTime
    AudioParam.prototype.setValueAtTime = function (v, t) {
      set.set(this, v)
      return setAt.call(this, v, t)
    }
    window.heard = []
    const start = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function (...a) {
      const d = this.buffer ? this.buffer.duration : 0
      const row = { frame: window.frame, d: +d.toFixed(2), rate: this.playbackRate.value, gain: null, pan: 0, lowpass: 0 }
      for (let n = next.get(this), i = 0; n && i < 8; n = next.get(n), i++) {
        if (n instanceof BiquadFilterNode && n.type === 'lowpass') row.lowpass = Math.max(row.lowpass, set.get(n.frequency) ?? n.frequency.value)
        else if (n instanceof GainNode && row.gain === null) row.gain = set.get(n.gain) ?? n.gain.value
        else if (n instanceof StereoPannerNode) row.pan = set.get(n.pan) ?? n.pan.value
      }
      window.heard.push(row)
      return start.apply(this, a)
    }
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: q }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: 'flame', resources: { gold: 250, essence: 50 } }))
  }, [quality])
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  // a tap: the game's sound wakes and loads its recordings
  await page.mouse.click(size.width / 2, size.height / 2)
  await page.waitForFunction(() => { const m = window.__bastions.mixInfo(); const a = window.__bastions.audioDebug(); return a.ctxState === 'running' && m.recorded.wanted > 0 && m.recorded.loaded + m.recorded.failed >= m.recorded.wanted }, null, { polling: 500, timeout: 120000 })
  say('the sound runs and the recordings are in', true, JSON.stringify(await page.evaluate(() => window.__bastions.mixInfo().recorded)))

  await page.evaluate(([e, foe]) => { void window.__bastions.startMode(e, { mode: 'duel', map: 'ruined-plain', duel: { foe, rounds: 3, standoff: false, dojo: null } }) }, [element, foeEl])
  await page.waitForFunction(() => { const i = window.__bastions.loadInfo(); return !i.up && !i.hold && window.__bastions.duelInfo().active }, null, { polling: 300 })
  await page.evaluate(() => window.__bastions.skipIntro())
  await page.waitForFunction(() => window.__bastions.state === 'play', null, { polling: 100 })
  await page.evaluate(() => {
    const h = window.__bastions
    h.skipIntro(); h.stillFoes(999); h.freezeSim(true)
    for (let i = 0; i < 40 && h.duelInfo().phase !== 'fight'; i++) h.advanceSim(0.25)
  })

  /** `n` frames of PACE s; each: the crowd's cheer and groan as the shader has them, and the frame number */
  const frames = (n, s = PACE) => page.evaluate(([k, s]) => new Promise((go) => {
    const h = window.__bastions
    const { scene, renderer } = h.debug()
    const crowd = scene.getObjectByName('arena-crowd')
    const rows = []
    window.pace = s * 1000
    const f = () => {
      const u = crowd && renderer.properties.get(crowd.material).uniforms
      rows.push({ frame: window.frame, cheer: u ? u.uCheer.value.toArray() : null, groan: u ? u.uGroan.value.toArray() : null })
      if (k-- > 0) requestAnimationFrame(f)
      else go(rows)
    }
    requestAnimationFrame(f)
  }), [n, s])
  const shot = async (n) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.screenshot({ path: path.join(env.OUT, `${tag}-${n}.jpg`), type: 'jpeg', quality: 86 })
  }
  const crowdVoices = (from) => page.evaluate((f) => window.heard.filter((r) => r.frame >= f && r.d > 6.5 && r.d < 7.5), from)
  const othersAt = (from, to) => page.evaluate(([f, t]) => window.heard.filter((r) => r.frame >= f && r.frame <= t && !(r.d > 6.5 && r.d < 7.5)), [from, to])
  /** where the foe stands round the player, and the camera has turned after it (it holds the foe in view) */
  const placeFoe = async (bearing) => {
    await page.evaluate((b) => {
      const h = window.__bastions
      const p = h.duelInfo().player
      h.warpFoe(p.x + Math.sin(b) * 2.4, p.z + Math.cos(b) * 2.4)
    }, bearing)
    await frames(45)
    return page.evaluate(() => window.__bastions.camYaw())
  }
  /** where a stand's middle shows on the screen: x (-1 left, 1 right), and whether it is in front of the camera */
  const standOnScreen = (side) => page.evaluate((i) => {
    const h = window.__bastions
    const a = Math.PI / 4 + (i * Math.PI) / 2
    const [x, z] = [Math.sin(a) * 36, Math.cos(a) * 36]
    const cam = h.debug().camera
    cam.updateMatrixWorld()
    const e = cam.matrixWorldInverse.elements
    const front = e[2] * x + e[6] * 4 + e[10] * z + e[14] < 0
    return { x: h.screenX(x, z), front }
  }, side)
  const hit = (k) => page.evaluate((k) => { const h = window.__bastions; const { id, maxHp } = h.duelInfo().foe; h.labStrike(id, null, false, maxHp * k) }, k)

  const exchanges = []
  // three exchanges, the camera turned between them by where the foe stands
  for (const [n, bearing] of [[1, 0.4], [2, 2.3], [3, -1.9]]) {
    const yaw = await placeFoe(bearing)
    await frames(4)
    const from = await page.evaluate(() => window.frame)
    await hit(0.2)
    const rows = await frames(14)
    await shot(`exchange-${n}`)
    const rise = rows.find((r) => r.cheer && r.cheer[mine] * 1.4 > 0.08)
    const sinks = rows.find((r) => r.groan && r.groan[theirs] * 1.25 > 0.08)
    const voices = await crowdVoices(from)
    const roar = voices.find((v) => v.rate > 0.92)
    const groan = voices.find((v) => v.rate < 0.92)
    const strikes = await othersAt(from, from + 3)
    const where = await standOnScreen(mine)
    const ex = { n, yaw: +yaw.toFixed(2), rise: rise ? rise.frame - from : null, sinks: sinks ? sinks.frame - from : null, roar, groan, strikes: strikes.length, strikeGain: Math.max(0, ...strikes.map((s) => s.gain || 0)), stand: where, voices: voices.length }
    exchanges.push(ex)
    console.log(JSON.stringify(ex))
    say(`exchange ${n}: the winners' rows rise`, !!rise)
    say(`exchange ${n}: the roar starts within 150 ms of the rows rising`, !!(roar && rise && (roar.frame - rise.frame) * PACE <= 0.15), roar && rise ? `${((roar.frame - rise.frame) * PACE * 1000).toFixed(0)} ms (roar frame ${roar.frame - from}, rise frame ${rise.frame - from})` : '')
    say(`exchange ${n}: the losing section answers, quieter`, !!(groan && roar && groan.gain < roar.gain && groan.frame > roar.frame), groan && roar ? `groan ${groan.gain.toFixed(4)} vs roar ${roar.gain.toFixed(4)}, ${((groan.frame - roar.frame) * PACE * 1000).toFixed(0)} ms later` : '')
    say(`exchange ${n}: the strike is heard, well over the crowd`, strikes.length > 0 && roar && ex.strikeGain > roar.gain * 3, `${strikes.length} strike sounds, loudest ${ex.strikeGain.toFixed(3)}`)
    if (roar && where.front && Math.abs(where.x) > 0.15 && Math.abs(roar.pan) > 0.02) say(`exchange ${n}: heard on the side its stand is seen`, Math.sign(roar.pan) === Math.sign(where.x), `pan ${roar.pan.toFixed(2)}, stand at screen x ${where.x.toFixed(2)}`)
    else console.log(`    (exchange ${n}: stand ${where.front ? 'ahead, near the middle' : 'behind the camera'}, pan ${roar ? roar.pan.toFixed(2) : '-'}; screen x ${where.x.toFixed(2)})`)
    // the crowd sits down again before the next
    await frames(60, 0.1)
    await page.evaluate(() => { const h = window.__bastions; h.duelHeal() })
    await frames(10, 0.1)
  }
  const pans = exchanges.map((e) => (e.roar ? Math.sign(e.roar.pan) : 0))
  say('turning the camera moves the roar from one side to the other', new Set(pans.filter((p) => p)).size === 2, JSON.stringify(exchanges.map((e) => [e.yaw, e.roar && +e.roar.pan.toFixed(2)])))

  // a knockout: one roar from two ends of the stand and one answer, then nothing for as long as the wave runs
  const fromKo = await page.evaluate(() => window.frame)
  for (let i = 0; i < 8 && (await page.evaluate(() => window.__bastions.duelInfo().foe.alive)); i++) await hit(0.5)
  await page.evaluate(() => { const h = window.__bastions; for (let i = 0; i < 10 && h.duelInfo().phase === 'fight'; i++) h.advanceSim(0.05) })
  await frames(10)
  await shot('knockout')
  const koRows = await frames(90, 0.1)
  const wave = koRows.length
  const ko = await crowdVoices(fromKo)
  console.log(JSON.stringify(ko))
  say('a knockout: two roars and one answer, and no more while the wave runs (9 s)', ko.filter((v) => v.rate > 0.92).length === 2 && ko.filter((v) => v.rate < 0.92).length === 1, `${ko.length} crowd voices in ${wave} frames`)
  const mix = await page.evaluate(() => window.__bastions.mixInfo())
  say('the limiter is not overdriven', mix.peak <= 1.05, `peak ${mix.peak.toFixed(3)}, reduction ${mix.reduction.toFixed(1)} dB, events ${JSON.stringify(Object.fromEntries(Object.entries(mix.sounds).filter(([k]) => k.startsWith('event:'))))}`)
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 5).join('\n'))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
