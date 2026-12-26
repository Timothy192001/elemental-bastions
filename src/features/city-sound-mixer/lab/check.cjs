// The mixer in the running game (`npm run dev` first, freshly started: an edit while it runs leaves the page with two
// copies of the plugin). On each page size: button and drawer lie on nothing while walking, in the Giant City and in a
// raid; sliders and mute reach the game's sound and are kept. PASS / FAIL for each. The way in is the one a player has: the
// city's Menu while walking (city-hud-clean), the Orders drawer in a raid on a phone (orders-drawer), else the round button.
// env: PORT (47321), FACTION (tide), OUT=<folder> (pictures), ONLY=844x390 (one size), PART=walk / kept / raid (all). The city is
// held still (a software renderer takes seconds a frame), so one part of one size takes about a minute.
const { chromium } = require('playwright')
const path = require('path')
const fs = require('fs')
const env = process.env
const sizes = [[844, 390], [390, 844], [667, 375], [1280, 800]].filter(([w, h]) => !env.ONLY || env.ONLY.split(',').includes(`${w}x${h}`))
const part = (p) => !env.PART || env.PART === p
let bad = 0

async function run(browser, [width, height]) {
  const phone = Math.min(width, height) < 500
  const name = `${width}x${height}`
  const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', name, what, ok ? '' : more) }
  const ctx = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', reducedMotion: 'reduce', ...(phone ? { isMobile: true, hasTouch: true } : {}) })
  const page = await ctx.newPage()
  page.setDefaultTimeout(90000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error' || /switched off/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  await page.addInitScript(([f, kept]) => {
    if (kept) {
      localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', reduceMotion: true, masterVolume: 0.8, voiceVolume: 0.41 }))
      localStorage.setItem('eb_muted', '1')
      localStorage.setItem('elemental-bases-sound-mixer-v1', '{"drums":0.3}')
    }
    localStorage.setItem('eb_tutorial_seen', '1')
    if (!localStorage.getItem('eb_settings')) localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', reduceMotion: true }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 900, essence: 200 } }))
    localStorage.setItem('elemental-bases-onboarding-v1', '{"over":true,"done":[]}')
  }, [env.FACTION || 'tide', env.PART === 'kept'])
  const open = async () => {
    await page.goto(`http://127.0.0.1:${env.PORT || 47321}/`)
    await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
    await page.evaluate(async () => {
      window.mx = (await import('/src/features/city-sound-mixer/register.ts')).mixerInfo
      window.wd = (await import('/src/features/soundscape-wardrums/register.ts')).soundscapeInfo
      window.seen = (e) => !!e && e.getBoundingClientRect().width > 0 && getComputedStyle(e).visibility !== 'hidden'
      // what leads to the mixer just now
      window.way = () => ['.ebmx-open', '.eb-hud-menu-btn', '.ebod-open'].map((s) => document.querySelector('.ebct-root ' + s)).find(window.seen) ?? null
      window.__bastions.openCity(undefined, { quality: 'low' })
    })
    await page.waitForFunction(() => window.__bastions.cityInfo()?.ready && document.querySelector('.ebct-veil.gone, .ebct-root:not(:has(.ebct-veil))') && document.querySelector('.ebmx-open') && window.seen(window.way()), null, { polling: 200 })
    await page.waitForTimeout(700)
    await page.evaluate(() => window.__bastions.cityHold(true))
  }
  const press = (sel) => (phone ? page.tap(sel) : page.click(sel))
  const has = (sel) => page.evaluate((s) => window.seen(document.querySelector(s)), sel)
  /** A tile of the city's Menu. */
  const menu = async (words) => {
    await press('.eb-hud-menu-btn')
    await press(`.ebhc-tile:has-text("${words}")`)
  }
  /** Opens the mixer. */
  const mixer = async (state) => {
    let by = 'its own button'
    if (await has('.ebmx-open')) await press('.ebmx-open')
    else if (await has('.eb-hud-menu-btn')) {
      by = 'the Menu'
      await menu('Sound')
    } else {
      by = 'the Orders drawer'
      await press('.ebod-open')
      const chip = await page.locator('.ebod-drawer [data-chip=sound]').boundingBox()
      say(`${state}: Sound in the Orders drawer takes a thumb`, chip.width >= 43.5 && chip.height >= 43.5 && chip.x >= 0 && chip.y >= 0 && chip.x + chip.width <= width && chip.y + chip.height <= height, JSON.stringify(chip))
      await press('.ebod-drawer [data-chip=sound]')
    }
    const now = await page.evaluate(() => ({ open: window.mx().open, others: [...document.querySelectorAll('.ebhc-backdrop,.ebod-drawer')].filter(window.seen).map((e) => e.className) }))
    say(`${state}: ${by} opens the mixer and gives way to it`, now.open && !now.others.length, JSON.stringify(now))
  }
  const info = () => page.evaluate(() => ({ ...window.mx(), mix: window.__bastions.mixInfo().levels, drumsHeard: window.wd().levels, overlay: !!document.getElementById('ebs-settings-overlay') }))
  // everything seen that can be pressed or read, against the button or the drawer
  const clean = async (state) => {
    await page.waitForTimeout(1100)
    const wrong = await page.evaluate(() => {
      const root = document.querySelector('.ebct-root')
      const box = (e) => e.getBoundingClientRect()
      const { seen } = window
      const drawer = root.querySelector('.ebmx-drawer')
      const mine = drawer.hidden ? window.way() : drawer
      if (!seen(mine)) return ['not on the page']
      const out = []
      const label = (e) => `${e.className || e.tagName} ${['x', 'y', 'right', 'bottom'].map((k) => Math.round(box(e)[k]))}`
      const m = box(mine)
      if (m.x < 0 || m.y < 0 || m.right > innerWidth || m.bottom > innerHeight) out.push(`off the page: ${label(mine)}`)
      for (const e of root.querySelectorAll('button,.ebct-hint:not(.gone),.ebwk-prompt,.ebnv-chip,.ebcx-strip,.ebcw-state,.ebtt-card')) {
        if (mine.contains(e) || !seen(e)) continue
        const b = box(e)
        if (b.x < m.right && m.x < b.right && b.y < m.bottom && m.y < b.bottom) out.push(label(e))
      }
      const own = mine === drawer ? [...drawer.querySelectorAll('button,input')] : [mine]
      own.forEach((a, i) => {
        const p = box(a)
        if (p.width < 43.5 || p.height < 43.5) out.push(`small: ${label(a)}`)
        if (!a.contains(document.elementFromPoint(p.x + p.width / 2, p.y + p.height / 2))) out.push(`covered: ${label(a)}`)
        for (const b of own.slice(i + 1)) if (p.x < box(b).right - 0.5 && box(b).x < p.right - 0.5 && p.y < box(b).bottom - 0.5 && box(b).y < p.bottom - 0.5) out.push(`${label(a)} x ${label(b)}`)
      })
      if (mine === drawer && drawer.scrollHeight > drawer.clientHeight) out.push('the drawer scrolls')
      return out
    })
    say(`${state}: no overlap`, !wrong.length, wrong.join('; '))
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.screenshot({ path: path.join(env.OUT, `${name}-${state.replace(/\W+/g, '-')}.jpg`), type: 'jpeg', quality: 82 })
  }
  const both = async (state) => {
    await clean(state)
    await mixer(state)
    await clean(`${state} drawer`)
  }
  /** A real thumb on the slider. */
  const slide = async (id, to) => {
    const b = await page.locator(`[data-channel=${id}] input`).boundingBox()
    const at = [b.x + 12 + (b.width - 24) * to, b.y + b.height / 2]
    await (phone ? page.touchscreen.tap(...at) : page.mouse.click(...at))
  }
  const near = (a, b) => Math.abs(a - b) < 0.03

  if (part('walk')) {
    await open()
    await both('walk')
    for (const [id, to] of [['master', 0.8], ['drums', 0.3], ['city', 0.5], ['combat', 0.6], ['voice', 0.4]]) await slide(id, to)
    await page.waitForTimeout(500)
    const i = await info()
    say('the sliders reach the game\'s sound', near(i.mix.masterVolume, 0.8) && near(i.mix.ambienceVolume, 0.5) && near(i.mix.sfxVolume, 0.6) && near(i.mix.voiceVolume, 0.4) && i.mix.musicVolume === 0.7, JSON.stringify(i))
    say('the drums have their own', near(i.drums, 0.3) && near(i.drumsHeard.music, 0.8 * 0.3), JSON.stringify(i))
    say('the settings panel is not left open', !i.overlay)
    await press('.ebmx-mute')
    await page.waitForTimeout(400)
    const m = await info()
    say('mute', m.muted && m.drumsHeard.music === 0 && (await page.evaluate(() => localStorage.getItem('eb_muted'))) === '1', JSON.stringify(m))
    await page.focus('[data-channel=voice] input')
    await page.keyboard.press('ArrowRight')
    say('an arrow turns the slider', near((await info()).levels.voice, 0.41))
    await page.keyboard.press('Escape')
    say('Escape shuts the drawer and not the city', await page.evaluate(() => !window.mx().open && !!window.__bastions.cityInfo()))
    // (a slider out of sight keeps the focus, and the keys with it, until the next frame is drawn)
    await page.waitForFunction(() => !document.activeElement?.closest('.ebmx-drawer'), null, { timeout: 5000 })
    const from = await page.evaluate(() => window.__bastions.cityInfo().at)
    await page.keyboard.down('KeyW')
    say('and one walks on', await page.evaluate((a) => {
      window.__bastions.cityRun(1)
      const b = window.__bastions.cityInfo().at
      return Math.hypot(b.x - a.x, b.z - a.z) > 0.5
    }, from))
    await page.keyboard.up('KeyW')

    say('it is written down', await page.evaluate(() => {
      const s = JSON.parse(localStorage.getItem('eb_settings'))
      return Math.abs(JSON.parse(localStorage.getItem('elemental-bases-sound-mixer-v1')).drums - 0.3) < 0.03 && Math.abs(s.voiceVolume - 0.41) < 0.03 && Math.abs(s.masterVolume - 0.8) < 0.03
    }))
  }
  if (part('kept')) {
    // (by itself: a page that begins with what the walk writes down; after the walk: the same page, loaded again)
    await open()
    const kept = await info()
    say('all kept for the next visit', kept.muted && near(kept.drums, 0.3) && near(kept.levels.voice, 0.41) && near(kept.levels.master, 0.8), JSON.stringify(kept))
  }
  if (part('raid')) {
    if (env.PART) await open()
    await menu('Giant City')
    await both('giant city')
    if ((await info()).muted) await press('.ebmx-mute')
    await press('.ebmx-reset')
    const r = await info()
    say('reset', !r.muted && r.drums === null && r.levels.master === 1 && r.levels.drums === 0.7 && r.levels.city === 0.8 && r.levels.combat === 1 && r.levels.voice === 1, JSON.stringify(r))
    await press('.ebmx-shut')
    await menu('Defend')
    await page.waitForFunction(() => window.__bastions.cityInfo().defense, null, { polling: 200 })
    const go = await page.waitForSelector('.ebwp-go', { timeout: 6000 }).catch(() => null)
    if (go) await press('.ebwp-go')
    await both('raid')
    await press('.ebmx-shut')
    say('what it lay on is back', await page.evaluate(() => !document.querySelector('[data-ebmx-under]')))
  }
  await page.evaluate(() => window.__bastions.closeCity())
  await page.waitForTimeout(300)
  say('it goes with the city', await page.evaluate(() => !document.querySelector('.ebmx-open,.ebmx-drawer')))
  say('no errors', !errors.length, [...new Set(errors)].join('\n'))
  await ctx.close()
}

;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  await Promise.all(sizes.map((s) => run(browser, s).catch((e) => { bad++; console.log('FAIL', s.join('x'), e.message.slice(0, 400)) })))
  await browser.close()
  process.exit(bad ? 1 : 0)
})()
