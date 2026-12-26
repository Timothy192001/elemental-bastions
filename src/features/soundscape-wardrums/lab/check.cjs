// The plugin in the running game (`npm run dev` first): PASS / FAIL, about a minute. One part a run, so that several can
// go side by side: PART=match (a siege: drums on the music's beat, a cast, a parry, mute, Settings), city (the street,
// then the raid), render (each sound by itself through the engine, measured; needs no match).
// env: PORT (47321), PART (render)
const { chromium } = require('playwright')
const env = process.env
const part = env.PART || 'render'
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${part}: ${what}`, typeof more === 'string' ? more : JSON.stringify(more)) }
const STREET = ['cart', 'broom', 'bucket', 'shutter', 'cloth', 'latch']
const wait = (ms) => new Promise((go) => setTimeout(go, ms))

;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width: 480, height: 270 } })
  page.setDefaultTimeout(150000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)) })
  await page.addInitScript(() => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', reduceMotion: true }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: 'gale', resources: { gold: 250, essence: 50 } }))
    window.contexts = []
    const Real = window.AudioContext
    window.AudioContext = class extends Real { constructor(...a) { super(...a); window.contexts.push(this) } }
  })
  await page.goto(`http://127.0.0.1:${env.PORT || 47321}/`)

  if (part === 'render') {
    const got = await page.evaluate(async () => {
      const at = '/src/features/soundscape-wardrums/'
      const { DrumEngine } = await import(at + 'engine.ts')
      const R = await import(at + 'recipes.ts')
      const { Mixer } = await import('/src/game/mixer.ts')
      const all = { ...R.DRUMS, ...Object.fromEntries(Object.entries(R.WHOOSH).map(([k, r]) => ['cast-' + k, r])), parry: R.RING, ...R.FOLEY }
      const out = {}
      for (const [id, r] of Object.entries(all)) {
        const off = new OfflineAudioContext(1, 44100 * 4, 44100)
        // (the engine asks whether it runs; an offline context says so only while it renders)
        const ctx = new Proxy(off, { get: (o, k) => (k === 'state' ? 'running' : typeof o[k] === 'function' ? o[k].bind(o) : o[k]) })
        const mixer = new Mixer(ctx)
        const engine = new DrumEngine({ getContext: () => ctx, getMixer: () => mixer })
        engine.setLevels({ masterVolume: 1, musicVolume: 1, sfxVolume: 1, ambienceVolume: 1, voiceVolume: 1 }, false)
        void engine.running // (it takes its place in the mixer)
        engine.play(id, r, R.DRUMS[id] ? 'music' : R.FOLEY[id] ? 'ambience' : 'effects', { at: 0.5 }) // (the limiter needs a moment to settle)
        const d = (await off.startRendering()).getChannelData(0).subarray(22050)
        let peak = 0, sum = 0, cross = 0, last = 0
        for (let i = 0; i < d.length; i++) {
          peak = Math.max(peak, Math.abs(d[i]))
          sum += d[i] * d[i]
          if (i && d[i] * d[i - 1] < 0 && Math.abs(d[i]) > 1e-5) cross++
          if (Math.abs(d[i]) > 0.0005) last = i
        }
        out[id] = { peak: +peak.toFixed(3), rms: +Math.sqrt(sum / Math.max(1, last)).toFixed(4), hz: Math.round((cross / 2 / Math.max(1, last)) * 44100), s: +(last / 44100).toFixed(2), tail: Math.abs(d[d.length - 1]) }
      }
      return out
    })
    for (const [id, m] of Object.entries(got)) say(id, m.peak > 0.004 && m.peak < 0.5 && m.tail < 1e-4, m)
  } else {
    await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
    await page.evaluate(async () => {
      window.info = (await import('/src/features/soundscape-wardrums/register.ts')).soundscapeInfo
      window.b = window.__bastions
    })
    const info = () => page.evaluate(() => window.info())
    const during = async (ms) => {
      const was = (await info()).played
      await wait(ms)
      const now = (await info()).played
      return Object.fromEntries(Object.entries(now).map(([k, n]) => [k, n - (was[k] || 0)]).filter(([, n]) => n))
    }
    say('no AudioContext before a tap', (await info()).state === 'none')
    await page.mouse.click(3, 140)
    await wait(500)
    say('the first tap opens it', (await info()).state === 'running', await page.evaluate(() => window.contexts.map((c) => c.state)))

    if (part === 'match') {
      await page.evaluate(() => window.b.startMode('earth', { mode: 'siege' }))
      await page.evaluate(() => window.b.skipIntro())
      await page.waitForFunction(() => window.b.state === 'play' && !window.b.flow().countdown, null, { polling: 200 })
      let i
      for (let n = 0; n < 30 && !(i = await info()).following; n++) await wait(500)
      say('the drums follow the music', i.following && i.intensity > 0, { intensity: i.intensity, music: await page.evaluate(() => window.b.musicInfo().mood) })
      const calm = await during(5000)
      say('they are struck', calm.great > 0, calm)
      const cast = await page.evaluate(async () => {
        const n = () => window.info().played['cast-earth'] || 0
        const was = n()
        window.b.trial2Force('me', 'slab-shot')
        for (let t = 0; t < 40 && n() === was; t++) await new Promise((go) => setTimeout(go, 50))
        return n() - was
      })
      say('a move brings its element', cast >= 1, String(cast))
      say('one AudioContext in all: the game\'s', (await page.evaluate(() => window.contexts.filter((c) => c.state !== 'closed').length)) === 1)
      const asked = await page.evaluate(async () => {
        const { b } = window
        const own = b.trial2Info
        let n = 0
        b.trial2Info = () => (n++, own.call(b))
        let frames = 0
        const end = performance.now() + 3000
        await new Promise((go) => { const f = () => (frames++, performance.now() < end ? requestAnimationFrame(f) : go()); f() })
        b.trial2Info = own
        return { n, frames }
      })
      say('the large hook is not asked while nobody does anything', asked.n <= 6, asked)
      await page.evaluate(() => window.b.pause(true))
      await wait(500)
      const held = await during(2000)
      say('a pause is quiet', !held.great && !held.frame, held)
      await page.evaluate(() => window.b.pause(false))
      // (a frame can take a second here: what is waited for is the change, not a time)
      const levels = async (is) => (await page.waitForFunction(`(${is})(window.info().levels)`, null, { polling: 50, timeout: 8000 }).catch(() => {}), (await info()).levels)
      await page.evaluate(() => document.getElementById('mute').click())
      const muted = await levels((l) => l.music === 0)
      say('the mute button', !muted.music && !muted.effects && !muted.ambience, muted)
      await page.evaluate(() => document.getElementById('mute').click())
      say('and back', (await levels((l) => l.music > 0)).music > 0)
      await page.evaluate(() => {
        window.b.openSettings()
        const i = document.querySelector('[data-setting="musicVolume"] input[type="range"]')
        i.value = '0'
        i.dispatchEvent(new Event('input'))
      })
      const quiet = await levels((l) => l.music === 0)
      say('Settings: Music at nothing', quiet.music === 0 && quiet.effects > 0, quiet)
    } else {
      await page.evaluate(() => window.b.openCity('gale', { quality: 'low' }))
      await page.waitForFunction(() => { const c = window.b.cityInfo(); return c && (c.ready || c.failed) }, null, { polling: 200 })
      await page.waitForFunction((ids) => ids.some((k) => window.info().played[k]), STREET, { polling: 200, timeout: 60000 }).catch(() => {})
      const street = (await info()).played
      say('the street', STREET.some((k) => street[k]) && !street.great, street)
      await page.evaluate(() => window.b.cityDefend(true))
      await page.waitForFunction(() => window.b.cityRaid(), null, { polling: 200 })
      await page.evaluate(() => window.b.cityRaid().raid.sound())
      await wait(4000)
      const war = await during(6000)
      say('a wave brings the drums', war.great > 0, { ...war, ...(await page.evaluate(() => { const { intensity, following } = window.info(); return { intensity, following } })) })
      await page.evaluate(() => window.b.closeCity())
      await wait(500)
      const after = await during(2500)
      say('all quiet after leaving', Object.keys(after).length === 0, after)
    }
    say('still switched on', await page.evaluate(async () => (await import('/src/features/registry.ts')).features.running.includes('soundscape-wardrums')))
  }
  say('no errors', !errors.length, errors)
  await browser.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
