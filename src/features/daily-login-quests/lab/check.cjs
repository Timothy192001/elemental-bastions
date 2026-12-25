// The daily quests in the running game (`npm run dev` first, freshly started): each quest really done, the pill, its note
// and the sheet on both phone screens, and nothing lying over anything. PASS / FAIL.
// env: PORT (47321), SIZE (844x390), PART (place, station, forge, medal, wave; all), FACTION (tide), OUT=<folder>
// (pictures). One size and one or two parts take about a minute; several can run side by side.
const { chromium } = require('playwright')
const fs = require('fs')
const env = process.env
const size = env.SIZE || '844x390'
const [width, height] = size.split('x').map(Number)
const part = (p) => !env.PART || env.PART.split(',').includes(p)
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${size}: ${what}`, more) }
const FEATURE = '.ebdq-pill,.ebdq-note'
const OTHERS = '.ebct-root button,.ebcx-strip,.ebcx-disc,.ebnv-goal,.ebgd-hint,.ebwk-prompt,.ebcs-near,.ebct-hint:not(.gone),.ebtt-card,.ebcs-say,.ebfm-say,.ebtl-toast.on'

;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const phone = Math.min(width, height) < 500
  const page = await (await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', reducedMotion: 'reduce', ...(phone ? { isMobile: true, hasTouch: true } : {}) })).newPage()
  page.setDefaultTimeout(90000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error' || /switched off/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  await page.addInitScript(([f, guide]) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', reduceMotion: true }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 900, essence: 200 } }))
    localStorage.setItem('elemental-bases-onboarding-v1', guide)
  }, [env.FACTION || 'tide', env.GUIDE ? '{"over":false,"done":["walk"]}' : '{"over":true,"done":[]}'])
  await page.goto(`http://127.0.0.1:${env.PORT || 47321}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  await page.evaluate(() => window.__bastions.openCity(undefined, { quality: 'low' }))
  await page.waitForSelector('.ebdq-pill:visible')
  const shot = async (n) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.screenshot({ path: `${env.OUT}/${size}-${n}.jpg`, type: 'jpeg', quality: 85 })
  }
  /** The feature's own pieces against everything else of the city's page. */
  const clean = async (state, wants = true) => {
    // (two looks of the feature's; a software renderer takes a while for a frame)
    await page.waitForTimeout(1800)
    const r = await page.evaluate(([own, others]) => {
      const seen = (e) => e.getClientRects().length && e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && !e.closest('.ebct-veil')
      const box = (e) => e.getBoundingClientRect()
      const mine = [...document.querySelectorAll(own)].filter(seen)
      const out = []
      for (const a of mine) {
        const p = box(a)
        if (p.x < 0 || p.y < 0 || p.right > innerWidth || p.bottom > innerHeight) out.push(`${a.className} off the page`)
        if (a.tagName === 'BUTTON' && (p.width < 43.5 || p.height < 43.5 || !a.contains(document.elementFromPoint(p.x + p.width / 2, p.y + p.height / 2)))) out.push(`${a.className} small or covered`)
        for (const b of new Set([...document.querySelectorAll(`${others},${own}`)].filter(seen))) {
          const q = box(b)
          if (b !== a && p.x < q.right - 0.5 && q.x < p.right - 0.5 && p.y < q.bottom - 0.5 && q.y < p.bottom - 0.5) out.push(`${a.className} x ${b.className || b.textContent}`)
        }
      }
      const pill = mine.find((e) => e.classList.contains('ebdq-pill'))
      return { out, pill: pill ? ['x', 'y', 'width', 'height'].map((k) => Math.round(box(pill)[k])) : null }
    }, [FEATURE, OTHERS])
    say(`${state}: clear of everything`, !r.out.length && !!r.pill === wants, r.out.join('; ') || `pill ${r.pill}`)
    await shot(state.replace(/\W+/g, '-'))
  }
  const book = () => page.evaluate(() => JSON.parse(localStorage.getItem('eb_daily_quests_v1') || '{"done":[]}'))
  const coins = () => page.evaluate(() => JSON.parse(localStorage.getItem('eb_progression_v1') || '{"coins":0}').coins)
  const done = async (id, pay, had) => {
    await page.waitForFunction((q) => JSON.parse(localStorage.getItem('eb_daily_quests_v1') || '{"done":[]}').done.includes(q), id, { polling: 100, timeout: 30000 }).catch(() => {})
    say(`${id} is done and paid`, (await book()).done.includes(id) && await coins() >= had + pay, `${had} -> ${await coins()}`)
  }
  const press = (s) => (phone ? page.tap(s) : page.click(s))
  const points = await page.evaluate(() => window.__bastions.cityPoints())
  const warp = (label) => { const [, x, z] = points.find(([l]) => l === label); return page.evaluate(([x, z]) => window.__bastions.cityWarp(x, z, 0), [x, z]) }

  if (part('place')) {
    await clean('walk')
    if (!env.GUIDE) {
      await press('.ebcx-strip [data-mark="blacksmith"]')
      await clean('waypoint')
    }
    // the sheet
    await press('.ebdq-pill')
    await page.waitForSelector('.ebdq-sheet')
    const w = await page.evaluate(() => {
      const s = document.querySelector('.ebdq-sheet section')
      const out = s.scrollHeight > s.clientHeight + 1 ? ['scrolls'] : []
      const all = [...s.querySelectorAll('h2,button,li,footer>*')].map((e) => [e, e.getBoundingClientRect()])
      all.forEach(([e, r], i) => {
        if (r.x < 0 || r.y < 0 || r.right > innerWidth || r.bottom > innerHeight || (e.tagName === 'BUTTON' && (r.width < 43.5 || r.height < 43.5))) out.push(e.textContent)
        for (const [f, q] of all.slice(i + 1)) if (r.x < q.right - 0.5 && q.x < r.right - 0.5 && r.y < q.bottom - 0.5 && q.y < r.bottom - 0.5) out.push(`${e.textContent} x ${f.textContent}`)
      })
      return out.join('; ')
    })
    say('the sheet', !w && await page.locator('.ebdq-sheet li').count() === 4, w)
    await shot('sheet')
    await page.keyboard.press('Escape')
    say('Escape closes the sheet, not the city', await page.evaluate(() => !document.querySelector('.ebdq-sheet') && !!window.__bastions.cityInfo()))
    const was = await page.evaluate(() => window.__bastions.cityInfo().at)
    await page.keyboard.down('w')
    say('and the walk goes on', await page.waitForFunction((a) => { const b = window.__bastions.cityInfo().at; return Math.hypot(a.x - b.x, a.z - b.z) > 0.2 }, was, { timeout: 40000 }).then(() => true, () => false))
    await page.keyboard.up('w')
    await page.evaluate(() => document.querySelector('.ebct-top [data-do="build"]').click())
    await page.waitForTimeout(1000)
    say('away while building', !(await page.locator('.ebdq-pill:visible').count()))
    await page.evaluate(() => document.querySelector('.ebct-top [data-do="build"]').click())
    await page.evaluate(() => document.querySelector('.ebct-top [data-do="city"]').click())
    await page.waitForSelector('.ebdq-pill:visible')
    await clean('giant city')
  }
  if (part('station')) {
    const had = await coins()
    const label = await page.evaluate(async () => {
      const { stationOf } = await import('/src/features/daily-login-quests/rules.ts')
      const d = new Date()
      const two = (n) => String(n).padStart(2, '0')
      return stationOf(`${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`).label
    })
    await warp(label)
    await done('station', 10, had)
    await page.waitForSelector('.ebdq-note.on')
    await clean(`note at ${label}`)
    for (const l of new Set(points.map(([p]) => p).filter((p) => p !== label))) {
      await warp(l)
      await clean(`at ${l}`)
    }
  }
  if (part('forge')) {
    const had = await coins()
    await page.evaluate(() => window.__bastions.openBase('blacksmith'))
    await page.waitForSelector('.ebbs-forge')
    await page.evaluate(() => document.querySelector('.ebbs-forge').click())
    await done('forge', 20, had)
    say('away under a screen', !(await page.locator('.ebdq-pill:visible').count()))
    await page.evaluate(() => window.__bastions.closeBase())
    await page.waitForSelector('.ebdq-note.on')
    await clean('note after the forge')
  }
  if (part('medal')) {
    const had = await coins()
    await page.evaluate(async () => { window.plug = (await import('/src/features/training-combos-dojo/register.ts')).default })
    await warp('Train Army')
    await page.waitForSelector('.ebdt-near:visible')
    await clean('at the dojo')
    await press('.ebdt-near')
    await page.waitForSelector('.ebdt-card:not(:disabled)')
    await page.evaluate(() => {
      // (its own clock: a software renderer takes a second a frame)
      const d = window.plug.dojo
      const step = d.update.bind(d)
      d.update = () => {}
      d.stage.draw = () => {}
      document.querySelector('[data-trial="parry"]').click()
      for (let n = 0; n < 6000 && d.info().trial; n++) {
        const i = d.info()
        if (i.next && i.t >= i.next.at) { d.seen = 0; d.press(i.next.act) } else step(1 / 120)
      }
    })
    await done('medal', 30, had)
    await page.evaluate(() => window.plug.dojo.close())
    await page.waitForSelector('.ebdq-note.on')
    await clean('note after the dojo')
  }
  if (part('wave')) {
    const had = await coins()
    await page.evaluate(async () => {
      const b = window.__bastions
      await b.cityDefend(true)
      b.cityHold(true)
      const { raid } = b.cityRaid()
      for (let i = 0; i < 2000 && !(raid.wave === 1 && raid.phase === 'rest'); i++) {
        if (raid.phase === 'muster') raid.sound()
        for (const r of raid.living) raid.hurt(r.id, { damage: 1e5 })
        b.cityRun(0.1, false)
        if (i % 20 === 19) await new Promise((r) => setTimeout(r))
      }
      b.cityHold(false)
    })
    say('away on the walls', !(await page.locator('.ebdq-pill:visible').count()))
    await done('wave', 30, had)
    await page.evaluate(() => window.__bastions.cityDefend(false))
    await page.waitForSelector('.ebdq-note.on')
    await clean('note after the raid')
  }
  await page.evaluate(() => window.__bastions.closeCity())
  await page.waitForTimeout(500)
  say('it goes with the city', !(await page.locator(FEATURE).count()))
  say('no errors', !errors.length, [...new Set(errors)].join(' | '))
  await browser.close()
  console.log(bad ? `${bad} failed` : 'all passed')
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
