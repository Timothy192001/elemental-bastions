// The skill tree in the built game (`npm run build` first): the menu's button and the page, a duel won without and with
// its skills, a raid held. PASS / FAIL. The parts run side by side.
// env: PORT (47650), SIZES (844x390,390x844), PART (page,duel,skills,raid), OUT=<folder> (pictures)
const { chromium } = require('playwright')
const { execFileSync } = require('child_process')
const fs = require('fs')
const path = require('path')
const { serve } = require('../../../../tools/shots/phone-common.cjs')
const env = process.env
const PORT = Number(env.PORT || 47650)
const KEY = 'elemental-bases-city-slots-v1'
/** A device's save slots as the game first writes them. */
const SLOTS = execFileSync('node', ['--experimental-strip-types', '--disable-warning=ExperimentalWarning', '--input-type=module', '-e',
  `import { newBaseSlots } from ${JSON.stringify(path.resolve(__dirname, '../../../bases/city-expansion/base-save-slots/index.ts'))}; console.log(JSON.stringify(newBaseSlots('flame')))`], { encoding: 'utf8' })
let bad = 0

const duels = {}

async function check(browser, part, size) {
  const [width, height] = size.split('x').map(Number)
  const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${size} ${part}: ${what}`, more) }
  const page = await (await browser.newContext({ viewport: { width, height }, deviceScaleFactor: env.OUT ? 2 : 1, isMobile: true, hasTouch: true, serviceWorkers: 'block' })).newPage()
  page.setDefaultTimeout(60000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)) })
  const cdp = await page.context().newCDPSession(page)
  const side = width > height
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: side ? { top: 0, left: 47, right: 47, bottom: 21 } : { top: 47, left: 0, right: 0, bottom: 34 } }).catch(() => {})
  await page.addInitScript(() => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', reduceMotion: true, version: 2 }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: 'flame', resources: { gold: 250, essence: 50 } }))
  })
  await page.goto(`http://127.0.0.1:${PORT}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  const shot = async (n) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.screenshot({ path: `${env.OUT}/${size}-${n}.png` })
  }
  /** What overlaps, is under 44 px, sticks out, is cut off or cannot be reached. */
  const wrong = (sel) => page.evaluate((s) => {
    const all = [...document.querySelectorAll(s)].filter((e) => e.checkVisibility({ visibilityProperty: true }))
    const box = all.map((e) => e.getBoundingClientRect())
    const out = all.length ? [] : ['nothing there']
    all.forEach((e, i) => {
      const r = box[i]
      const name = e.textContent.trim().slice(0, 24)
      const press = e.tagName === 'BUTTON'
      if (press && (r.width < 43.5 || r.height < 43.5)) out.push(`${name} is ${Math.round(r.width)}x${Math.round(r.height)}`)
      if (r.x < 0 || r.y < 0 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5) out.push(`${name} sticks out`)
      if (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1) out.push(`${name} is cut off`)
      // (the hub lies over the trophy button: so it was before this feature)
      if (press && e.id !== 'btn-stats' && !e.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))) out.push(`${name} cannot be reached`)
      box.forEach((q, j) => { if (j > i && q.x < r.right - 0.5 && q.right > r.x + 0.5 && q.y < r.bottom - 0.5 && q.bottom > r.y + 0.5) out.push(`${name} x ${all[j].textContent.trim().slice(0, 24)}`) })
    })
    return out.join('; ')
  }, sel)
  const saved = () => page.evaluate((k) => {
    const s = JSON.parse(localStorage.getItem(k))
    return s?.bases.find((b) => b.id === s.active)?.extras['hero-skill-tree'] ?? null
  }, KEY)
  const MENU = '.ebhub button, #btn-stats, #ebs-settings-button'
  const PAGE = '.ebsk h2, .ebsk button, .ebsk h3, .ebsk-foot p'
  /** A duel won by blows: what one blow of 10 did, and the hero's health. */
  const duel = () => page.evaluate(async () => {
    const b = window.__bastions
    await b.startMode('fire', { mode: 'duel', duel: { foe: 'water', rounds: 1, standoff: false, dojo: null } })
    b.skipIntro()
    let blow = 0
    const hp = b.duelInfo().player?.hp
    for (let i = 0; i < 400 && b.snapshot().state !== 'ended'; i++) {
      b.advanceSim(0.25)
      const d = b.duelInfo()
      if (d.active && d.phase === 'fight' && d.foe.alive) {
        const was = b.duelInfo().foe.hp
        b.labStrike(d.foe.id, 'fire', false, blow ? 60 : 10)
        blow ||= was - b.duelInfo().foe.hp
      }
      if (i % 10 === 9) await new Promise((r) => setTimeout(r))
    }
    return { blow, hp, status: b.duelInfo().status }
  })

  /** This many points won, and these skills unlocked, in the save slot in use. */
  const seed = (m) => page.evaluate(({ k, m, fresh }) => {
    const s = JSON.parse(localStorage.getItem(k) ?? fresh)
    s.bases[0].extras['hero-skill-tree'] = m
    localStorage.setItem(k, JSON.stringify(s))
  }, { k: KEY, m, fresh: SLOTS })
  // (pressed through the page: a finger waits for a frame, and a software-drawn menu has few; it is reached for in `wrong`)
  const press = (sel, n = 0) => page.evaluate(({ sel, n }) => document.querySelectorAll(sel)[n].click(), { sel, n })
  const go = async () => {
    await page.evaluate(() => document.querySelector('[data-act="modes"]')?.click())
    await page.waitForSelector('.ebsk-open:visible')
  }

  if (part === 'page') {
    await go()
    let w = await wrong(MENU)
    say('the menu with its button', !w, w)
    await page.tap('.ebsk-open')
    w = await wrong(PAGE)
    say('the page, no points', !w, w)
    say('nothing is unlocked without points', await page.locator('.ebsk-go').isDisabled() && (await saved()) === null)
    await shot('empty')
    await page.keyboard.press('Escape')
    say('Escape closes it', await page.locator('.ebsk').count() === 0)
    await seed({ earned: 30 })
    await press('.ebsk-open')
    say('it opens on the faction chosen in the menu', (await page.locator('.ebsk-tabs [aria-selected=true]').textContent()) === 'Flame')
    for (let i = 0; i < 10; i++) { // Offense and Bastion to the top, two of Mobility
      await press('.ebsk-skill', i)
      await press('.ebsk-go')
    }
    const s = await saved()
    say('skills unlocked and kept', JSON.stringify(s?.trees.flame) === '{"offense":4,"bastion":4,"mobility":2}', JSON.stringify(s?.trees.flame))
    for (const f of [0, 1, 2, 3]) {
      await press('.ebsk-tabs button', f)
      let all = ''
      for (let i = 0; i < 12; i++) { // every skill's words have room
        await press('.ebsk-skill', i)
        all += await wrong(PAGE)
      }
      say(`the page, faction ${f + 1}`, !all, all)
      await press('.ebsk-skill', f === 0 ? 10 : 3)
      await shot(`tree-${f + 1}`)
    }
    await page.locator('.ebsk-skill').nth(0).focus()
    for (const k of ['ArrowRight', 'ArrowDown', 'Enter']) await page.keyboard.press(k)
    say('the arrows and Enter', (await page.locator('.ebsk-skill[aria-pressed=true]').evaluate((e) => [...document.querySelectorAll('.ebsk-skill')].indexOf(e))) === 5)
    await press('.ebsk-tabs button', 0)
    await press('.ebsk-reset')
    say('taken back', JSON.stringify((await saved()).trees.flame) === '{"offense":0,"bastion":0,"mobility":0}')
    await page.tap('.ebsk-close')
    say('the button tells of the points', (await page.locator('.ebsk-open small').textContent()) === '30 points')
    w = await wrong(MENU)
    say('the menu with points', !w, w)
    await shot('menu')
  }
  if (part === 'duel' || part === 'skills') {
    // 'duel': as nobody has skills yet. 'skills': Offense and Bastion to the top. Compared at the end
    if (part === 'skills') await seed({ earned: 30, trees: { flame: { offense: 4, bastion: 4, mobility: 2 } } })
    const was = (await saved())?.earned ?? 0
    const d = (duels[part] = await duel())
    await page.waitForFunction(({ k, n }) => { const s = JSON.parse(localStorage.getItem(k)); return s?.bases[0].extras['hero-skill-tree']?.earned === n }, { k: KEY, n: was + 1 }, { polling: 100, timeout: 15000 }).catch(() => {})
    say(`a duel won pays 1 point (${part})`, d.status === 'won' && (await saved())?.earned === was + 1, JSON.stringify(d))
  }
  if (part === 'raid') {
    const was = (await saved())?.earned ?? 0
    await page.evaluate(() => window.__bastions.openCity('tide', { quality: 'low' }))
    await page.waitForFunction(() => window.__bastions.cityInfo()?.ready, null, { polling: 200 })
    const held = await page.evaluate(async () => {
      const b = window.__bastions
      await b.cityDefend(true)
      b.cityHold(true)
      const { raid } = b.cityRaid()
      // (a frame, for the feature to meet this raid)
      await new Promise((r) => setTimeout(r, 500))
      for (let i = 0; i < 4000 && !raid.over; i++) {
        raid.sound()
        for (const r of raid.living) raid.hurt(r.id, { damage: 1e5 })
        b.cityRun(0.1, false)
        if (i % 20 === 19) await new Promise((r) => setTimeout(r))
      }
      b.cityHold(false)
      return raid.phase
    })
    await page.waitForFunction(({ k, n }) => {
      const s = JSON.parse(localStorage.getItem(k))
      return s?.bases[0].extras['hero-skill-tree']?.earned === n
    }, { k: KEY, n: was + 2 }, { timeout: 30000, polling: 200 }).catch(() => {})
    say('a raid held pays 2 points', held === 'held' && (await saved())?.earned === was + 2, `${held} ${was} -> ${(await saved())?.earned}`)
  }
  say('no errors', !errors.length, errors.join(' | '))
  await page.close()
}

;(async () => {
  const server = await serve(PORT)
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const sizes = (env.SIZES || '844x390,390x844').split(',')
  const parts = (env.PART || 'page,duel,skills,raid').split(',')
  // (the page on every screen; what a fight pays and feels does not depend on it)
  const jobs = parts.flatMap((p, i) => (p === 'page' ? sizes : [sizes[i % sizes.length]]).map((size) => [p, size]))
  const work = async () => {
    for (let job; (job = jobs.shift()); ) await check(browser, ...job).catch((e) => { bad++; console.log('FAIL', ...job, e.message) })
  }
  await Promise.all([work(), work(), work()])
  if (duels.duel && duels.skills) {
    const k = { blow: duels.skills.blow / duels.duel.blow, hp: duels.skills.hp / duels.duel.hp }
    const ok = Math.abs(k.blow - 1.09) < 0.005 && Math.abs(k.hp - 1.03) < 0.005
    if (!ok) bad++
    console.log(ok ? 'PASS' : 'FAIL', 'the skills work in a duel: 9% more damage, 3% more health', JSON.stringify(k))
  }
  await browser.close()
  server.close()
  console.log(bad ? `${bad} failed` : 'all passed')
  process.exit(bad ? 1 : 0)
})()
