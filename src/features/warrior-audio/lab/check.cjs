// The warrior score in the running game (`npm run dev` first), on a phone's screen with touch: PASS / FAIL.
// env: PORT (47321)
const { chromium } = require('playwright')
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', what, typeof more === 'string' ? more : JSON.stringify(more)) }
const wait = (ms) => new Promise((go) => setTimeout(go, ms))

;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 0.5 })
  page.setDefaultTimeout(120000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)) })
  await page.addInitScript(() => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', reduceMotion: true }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: 'gale', resources: { gold: 250, essence: 50 } }))
  })
  await page.goto(`http://127.0.0.1:${process.env.PORT || 47321}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  await page.evaluate(async () => {
    window.info = (await import('/src/features/warrior-audio/register.ts')).warriorAudioInfo
    window.b = window.__bastions
  })
  const info = () => page.evaluate(() => window.info())
  const until = (fn, ms = 20000) => page.waitForFunction(fn, null, { polling: 100, timeout: ms }).then(() => true, () => false)

  say('silent before a touch', (await info()).open === false)
  await page.touchscreen.tap(4, 200)
  say('the first touch opens it', await until(() => window.info().state === 'running'))
  say('every cue is made', await until(() => window.info().made.length >= 12), (await info()).made)
  say('a bed in the menu, no pulse', await until(() => window.info().bed) && !(await info()).pulse, (await info()).bed)

  // each sound by itself through the game's own mixer, sliders at full
  const loud = await page.evaluate(async () => {
    const at = '/src/features/warrior-audio/'
    const [{ VOICE_IDS, VOICES, makeVoice }, { TRIM }, { Mixer }] = await Promise.all([import(at + 'voices.ts'), import(at + 'band.ts'), import('/src/game/mixer.ts')])
    const out = {}
    for (const id of VOICE_IDS) {
      const off = new OfflineAudioContext(1, 44100 * 4, 44100)
      const mixer = new Mixer(off)
      mixer.setLevels({ masterVolume: 1, musicVolume: 1, sfxVolume: 1, ambienceVolume: 1, voiceVolume: 1 }, false)
      const d = makeVoice(id)
      const buffer = off.createBuffer(1, d.length, 32000)
      buffer.getChannelData(0).set(d)
      const src = off.createBufferSource()
      src.buffer = buffer
      const amp = off.createGain()
      const [kind, el] = id.split('-')
      amp.gain.value = kind === 'accent' ? TRIM.accent[el] : TRIM[id === 'low-drum' ? 'low' : id === 'frame-drum' ? 'frame' : kind]
      src.connect(amp)
      amp.connect(mixer.input(/drum|accent|bed/.test(id) ? 'music' : 'effects'))
      src.start(0.5)
      const x = (await off.startRendering()).getChannelData(0)
      let peak = 0
      for (const v of x) peak = Math.max(peak, Math.abs(v))
      out[id] = +peak.toFixed(3)
    }
    return out
  })
  say('no sound is lost or clips', Object.values(loud).every((p) => p > 0.008 && p < 0.6), loud)

  const buttons = () => page.evaluate(() => document.querySelectorAll('button').length)
  await page.evaluate(() => window.b.startMode('air', { mode: 'duel' }))
  await page.evaluate(() => window.b.skipIntro())
  await page.waitForFunction(() => window.b.state === 'play', null, { polling: 100 })
  say('the pulse and the faction in a duel', await until(() => { const p = window.info().played; return p['low-drum'] > 1 && p['accent-gale'] > 0 }, 40000), (await info()).played)
  say('the horn at the start', (await info()).played.horn === 1)
  const was = await buttons()

  const mute = await page.evaluate(async () => {
    document.getElementById('mute').click()
    await new Promise((go) => setTimeout(go, 400))
    const a = { ...window.info().played }
    await new Promise((go) => setTimeout(go, 3000))
    const b = { ...window.info().played }
    document.getElementById('mute').click()
    return JSON.stringify(a) === JSON.stringify(b)
  })
  say('the mute button: nothing is even started', mute)
  const back = (await info()).played['low-drum']
  say('and it comes back', await page.waitForFunction((n) => window.info().played['low-drum'] > n, back, { polling: 100, timeout: 20000 }).then(() => true, () => false))
  await page.evaluate(() => window.b.pause(true))
  say('a pause closes the pulse', await until(() => !window.info().pulse, 5000))
  await page.evaluate(() => window.b.pause(false))
  await page.evaluate(() => window.b.forceEnd('win'))
  say('the win', await until(() => window.info().played.victory === 1, 30000), (await info()).played)
  say('no button of ours', (await page.evaluate(() => document.querySelectorAll('[class*=warrior], [id*=warrior]').length)) === 0, `${was} buttons in all`)
  say('still switched on', await page.evaluate(async () => !window.info().broken && (await import('/src/features/registry.ts')).features.running.includes('warrior-audio')))
  say('no errors', !errors.length, errors)
  await browser.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
