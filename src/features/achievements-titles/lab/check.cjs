// Achievements and titles in the running game (`npm run dev` first): the menu's button and page, a duel really won, a raid
// really held, a medal and a building, and that no toast lies over a button or text. PASS / FAIL.
// env: PORT (47321), SIZES (844x390,390x844), PART (menu,duel,raid), OUT=<folder> (pictures)
const { chromium } = require('playwright')
const fs = require('fs')
const env = process.env
const part = (p) => !env.PART || env.PART.split(',').includes(p)
let bad = 0

async function check(browser, size) {
  const [width, height] = size.split('x').map(Number)
  const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${size}: ${what}`, more) }
  const page = await (await browser.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true, serviceWorkers: 'block' })).newPage()
  page.setDefaultTimeout(150000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)) })
  await page.addInitScript(() => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', reduceMotion: true }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: 'tide', resources: { gold: 250, essence: 50 } }))
    // every toast that comes: its words, and what it lay over then
    window.toasts = []
    addEventListener('DOMContentLoaded', () => setInterval(() => {
      const t = document.querySelector('.ebtl-toast.on')
      if (t) {
        const r = t.getBoundingClientRect()
        const over = [...document.querySelectorAll('button,a,h1,h2,h3,p,span,small,b,dt,dd,label')].filter((e) => {
          if (t.contains(e) || !e.textContent.trim() || !e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false
          const q = e.getBoundingClientRect()
          return q.width && q.x < r.right && q.right > r.x && q.y < r.bottom && q.bottom > r.y
        }).map((e) => e.textContent.trim().slice(0, 30))
        const off = r.x < 0 || r.y < 0 || r.right > innerWidth || r.bottom > innerHeight
        window.toasts.push({ text: t.textContent, over, off, state: document.body.dataset.state, box: [r.x, r.y, r.width, r.height].map(Math.round) })
      }
    }, 100))
  })
  await page.goto(`http://127.0.0.1:${env.PORT || 47321}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  const shot = async (n) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.screenshot({ path: `${env.OUT}/${size}-${n}.png` })
  }
  const toast = async (what, n) => {
    await page.waitForFunction((w) => window.toasts.some((t) => t.text.includes(w)), what, { polling: 100, timeout: 60000 }).catch(() => {})
    const t = await page.evaluate((w) => window.toasts.find((t) => t.text.includes(w)), what)
    say(`toast "${what}"`, !!t && !t.over.length && !t.off, t ? `${t.state} ${t.box} ${t.over.join(' / ')}` : 'never came')
    await shot(n)
  }
  /** Buttons that overlap, are too small, or stick out. */
  const wrong = (sel) => page.evaluate((s) => {
    const all = [...document.querySelectorAll(s)].filter((e) => e.checkVisibility({ visibilityProperty: true }))
    const box = all.map((e) => e.getBoundingClientRect())
    const out = []
    all.forEach((e, i) => {
      const r = box[i]
      if (r.width < 43.5 || r.height < 43.5 || r.x < 0 || r.right > innerWidth || (!e.closest('.ebtl-body') && (r.y < 0 || r.bottom > innerHeight))) out.push(e.textContent)
      box.forEach((q, j) => { if (j > i && !(all[j].closest('.ebtl-body') || e.closest('.ebtl-body')) && q.x < r.right - 1 && q.right > r.x + 1 && q.y < r.bottom - 1 && q.bottom > r.y + 1) out.push(`${e.textContent} x ${all[j].textContent}`) })
    })
    return out.join('; ')
  }, sel)

  if (part('menu')) {
    // the main menu under the title screen
    await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Modes').click())
    await page.waitForSelector('.ebtl-open:visible')
    let w = await wrong('.ebhub button, #btn-stats, #ebs-settings-button')
    say('the menu with its button', !w, w)
    await page.waitForTimeout(500)
    await shot('menu')

    // a medal and buildings, stored as the dojo and the city store them
    await page.evaluate(() => localStorage.setItem('eb_dojo_trials_v1', JSON.stringify({ parry: { best: 700, medal: 'silver' } })))
    await toast('First Medal', 'toast-menu')
    await page.evaluate(() => localStorage.setItem('eb.outpost.1.tide', JSON.stringify([{ kind: 'tower', level: 1 }])))
    await toast('Ground Broken', 'toast-city')

    await page.tap('.ebtl-open')
    await page.waitForSelector('.ebtl-page')
    w = await wrong('.ebtl-page button')
    say('the page: titles', !w, w)
    await page.evaluate(() => [...document.querySelectorAll('.ebtl-list button')].find((b) => b.textContent.startsWith('Builder')).click())
    say('a title worn', await page.evaluate(() => JSON.parse(localStorage.getItem('eb_titles_v1')).worn) === 'Builder' && await page.locator('.ebtl-open small').textContent() === 'Builder')
    await shot('titles')
    await page.tap('.ebtl-tabs button:nth-child(2)')
    say('the page: achievements', await page.locator('.ebtl-list li').count() === 24 && !(await wrong('.ebtl-page button')))
    await shot('achievements')
    await page.keyboard.press('Escape')
    say('Escape closes it', await page.locator('.ebtl-page').count() === 0)
    w = await wrong('.ebhub button, #btn-stats, #ebs-settings-button')
    say('the menu with a title worn', !w, w)
    await shot('menu-worn')
  }
  if (part('duel')) {
    // a duel, won by blows
    await page.evaluate(() => window.__bastions.startMode('fire', { mode: 'duel', duel: { foe: 'water', rounds: 1, standoff: false, dojo: null } }))
    const end = await page.evaluate(async () => {
      const b = window.__bastions
      b.skipIntro()
      for (let i = 0; i < 400 && b.snapshot().state !== 'ended'; i++) {
        b.advanceSim(0.25)
        const d = b.duelInfo()
        if (d.active && d.phase === 'fight' && d.foe.alive) b.labStrike(d.foe.id, 'fire', false, 60)
        if (i % 10 === 9) await new Promise((r) => setTimeout(r))
      }
      return { state: b.snapshot().state, status: b.duelInfo().status }
    })
    say('a duel is won', end.status === 'won', JSON.stringify(end))
    // (held sideways, the end screen has no room for it: then it waits for the menu)
    await page.waitForTimeout(5000)
    await shot('end')
    await page.evaluate(() => document.getElementById('rechoose').click())
    await page.waitForFunction(() => document.body.dataset.state === 'menu')
    await toast('First Bow', 'toast-duel')
  }
  if (part('raid')) {

    // a raid on the city's walls, held: every raider falls as he comes
    await page.evaluate(() => window.__bastions.openCity('tide', { quality: 'low' }))
    await page.waitForFunction(() => window.__bastions.cityInfo()?.ready, null, { polling: 200 })
    const held = await page.evaluate(async () => {
      const b = window.__bastions
      await b.cityDefend(true)
      b.cityHold(true)
      const { raid } = b.cityRaid()
      for (let i = 0; i < 4000 && !raid.over; i++) {
        raid.sound()
        for (const r of raid.living) raid.hurt(r.id, { damage: 1e5 })
        b.cityRun(0.1, false)
        if (i % 20 === 19) await new Promise((r) => setTimeout(r))
      }
      b.cityHold(false)
      return { phase: raid.phase, felled: raid.felled }
    })
    say('a raid is held', held.phase === 'held', JSON.stringify(held))
    await toast('The Line Holds', 'toast-raid')
  }
  const book = await page.evaluate(() => JSON.parse(localStorage.getItem('eb_titles_v1')))
  say('kept', book.counts.duelWins === +part('duel') && book.counts.defenses === +part('raid') && book.counts.raidsBy.tide === +part('raid'), JSON.stringify(Object.keys(book.unlocked)))
  const over = await page.evaluate(() => window.toasts.filter((t) => t.over.length || t.off))
  say('no toast over anything', !over.length, JSON.stringify(over))
  say('no errors', !errors.length, errors.join(' | '))
  await page.close()
}

;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  for (const size of (env.SIZES || '844x390,390x844').split(',')) await check(browser, size)
  await browser.close()
  console.log(bad ? `${bad} failed` : 'all passed')
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
