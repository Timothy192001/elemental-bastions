// The save slots in the built game: Menu drawer, create, rename, export, delete, import, load, undo, on one phone size.
// `npm run build` and `npm run preview` first. env: PORT (47321), SIZE (844x390 or 390x844), OUT=<folder> (pictures). PASS / FAIL.
const { chromium } = require('playwright')
const fs = require('fs')
const env = process.env
const size = env.SIZE || '844x390'
const [width, height] = size.split('x').map(Number)
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${size}: ${what}`, more) }
const SMALL = 'elemental-bases-save-v1'
const PROFILE = 'elemental-bases-progress-v1'

;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const context = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', reducedMotion: 'reduce', isMobile: true, hasTouch: true, acceptDownloads: true })
  const page = await context.newPage()
  page.setDefaultTimeout(90000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (/switched off/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  await page.addInitScript((small) => {
    if (localStorage.getItem(small)) return
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', reduceMotion: true }))
    localStorage.setItem(small, JSON.stringify({ version: 1, faction: 'tide', resources: { gold: 900, essence: 200 } }))
    localStorage.setItem('elemental-bases-onboarding-v1', '{"over":true,"done":[]}')
  }, SMALL)
  const ready = async () => {
    await page.waitForFunction(() => window.__bastions && document.getElementById('boot')?.hidden, null, { polling: 200 })
    await page.evaluate(() => window.__bastions.openCity(undefined, { quality: 'low' }))
    await page.waitForFunction(() => window.__bastions.cityInfo()?.ready && document.querySelector('.ebmv-open'), null, { polling: 200 })
  }
  const press = (text) => page.evaluate((t) => {
    const b = [...document.querySelectorAll('.ebmv-sheet button')].find((e) => e.textContent === t)
    if (!b) throw new Error(`no button "${t}"`)
    b.click()
  }, text)
  /** (a button that has just come up takes no press for 0.45 s) */
  const then = async (...texts) => { for (const t of texts) { await page.waitForTimeout(520); await press(t) } }
  const said = () => page.textContent('.ebmv-say')
  const slots = () => page.evaluate(() => (JSON.parse(localStorage.getItem('elemental-bases-save-slots-v1') || '{"slots":[]}').slots).map((s) => s && s.name))
  const openSheet = async () => {
    await page.evaluate(() => document.querySelector('.eb-hud-menu-btn').click())
    await page.evaluate(() => [...document.querySelectorAll('.ebhc-tile')].find((t) => /Save slots/.test(t.textContent)).click())
  }
  const clean = async (state) => {
    const out = await page.evaluate(() => {
      const s = document.querySelector('.ebmv-sheet section')
      const q = s.getBoundingClientRect()
      const out = []
      if (q.x < 0 || q.y < 0 || q.right > innerWidth || q.bottom > innerHeight || s.scrollWidth > s.clientWidth + 1) out.push('sheet off the page')
      const all = [...s.querySelectorAll('h2,button,input:not([hidden]),textarea,.ebmv-words,.ebmv-say:not(:empty),footer small')].map((e) => [e.textContent || e.tagName, e.getBoundingClientRect(), e.tagName])
      all.forEach(([n, r, tag], i) => {
        if (r.x < q.x || r.right > q.right || (tag === 'BUTTON' && (r.width < 43.5 || r.height < 43.5))) out.push(n)
        for (const [m, p] of all.slice(i + 1)) if (r.x < p.right - 0.5 && p.x < r.right - 0.5 && r.y < p.bottom - 0.5 && p.y < r.bottom - 0.5) out.push(`${n} x ${m}`)
      })
      return out
    })
    say(`${state}: nothing overlaps, sticks out or is too small`, !out.length, out.join('; '))
    if (env.OUT) { fs.mkdirSync(env.OUT, { recursive: true }); await page.screenshot({ path: `${env.OUT}/${size}-${state.replace(/\W+/g, '-')}.jpg`, type: 'jpeg', quality: 85 }) }
  }

  await page.goto(`http://127.0.0.1:${env.PORT || 47321}/`)
  await ready()
  say('no button on the HUD', await page.evaluate(() => !document.querySelector('.ebmv-open').getClientRects().length))
  await openSheet()
  await clean('empty')
  await press('Save this base')
  say('a double tap does not answer', !(await slots())[0])
  await clean('name')
  await page.fill('.ebmv-ask input', 'Wave Hold')
  await page.keyboard.type('wm')
  say('letters typed stay in the field', await page.inputValue('.ebmv-ask input') === 'Wave Holdwm' && await page.evaluate(() => !!document.querySelector('.ebct-root')))
  await page.fill('.ebmv-ask input', 'Wave Hold')
  await page.waitForTimeout(520)
  await page.keyboard.press('Enter')
  say('created, by Enter', (await slots())[0] === 'Wave Hold', await said())
  await then('Rename')
  await page.fill('.ebmv-ask input', 'Tide Harbour of the North')
  await then('Save')
  say('renamed', (await slots())[0].startsWith('Tide Harbour'), String((await slots())[0]))

  await then('Export')
  await clean('export')
  const json = await page.inputValue('.ebmv-ask textarea')
  await page.waitForTimeout(520)
  const [file] = await Promise.all([page.waitForEvent('download'), press('Download file')])
  const path = await file.path()
  say('exported as a file', /^elemental-base-.*\.json$/.test(file.suggestedFilename()) && fs.readFileSync(path, 'utf8') === json, file.suggestedFilename())
  await then('Back', 'Delete')
  await clean('delete')
  await then('Delete')
  say('deleted', !(await slots())[0])
  await then('Import')
  await clean('import')
  await page.fill('.ebmv-ask textarea', '{"nope":1}')
  await then('Import text')
  say('a wrong text is refused', /not a saved base/.test(await said()) && !(await slots())[0], await said())
  await page.setInputFiles('.ebmv-ask input[type=file]', { name: 'a.json', mimeType: 'application/json', buffer: Buffer.from(json) })
  await page.waitForFunction(() => /Imported/.test(document.querySelector('.ebmv-say').textContent))
  say('imported from a file', (await slots())[0].startsWith('Tide Harbour'))

  // another base is played now, as if a new game had been begun
  await page.evaluate(([small, profile]) => {
    localStorage.setItem(small, JSON.stringify({ version: 1, faction: 'flame', resources: { gold: 77, essence: 1 } }))
    localStorage.setItem(profile, '{}')
  }, [SMALL, PROFILE])
  await then('Load')
  await clean('load')
  await page.waitForTimeout(520)
  await Promise.all([page.waitForEvent('load'), press('Load')])
  await ready()
  const now = () => page.evaluate(([s, p]) => [JSON.parse(localStorage.getItem(s)).faction, JSON.parse(localStorage.getItem(p) || '{}').wallet?.gold ?? JSON.parse(localStorage.getItem(s)).resources.gold, window.__bastions.cityInfo().faction], [SMALL, PROFILE])
  say('loaded: the city of the saved base', String(await now()) === 'tide,900,tide', String(await now()))
  await openSheet()
  await then('Save this base', 'Save', 'Save this base', 'Save')
  await clean('full')
  await page.waitForTimeout(520)
  await Promise.all([page.waitForEvent('load'), press('Undo last load')])
  await ready()
  say('undone: the base from before', String(await now()) === 'flame,77,flame', String(await now()))
  await openSheet()
  await page.waitForSelector('.ebmv-sheet')
  await page.keyboard.press('Escape')
  say('Escape closes the sheet, not the city', await page.evaluate(() => !document.querySelector('.ebmv-sheet') && !!document.querySelector('.ebct-root')))
  say('no errors', !errors.length, errors.join(' | '))
  await browser.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
