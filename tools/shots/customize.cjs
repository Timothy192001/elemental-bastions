// The character designer and the move pages in the built game, with a real mouse and keyboard or real touches.
//   PART=menu    the menu's designer (choices, turning, zooming, a move, saved and there after a reload), the Moves tab
//   PART=fight   a match: the fighter wears it, five buttons are the page's five, Switch Set goes round, moves go off,
//                the designer from the pause menu changes the fighter at once
//   PART=modes   every mode: the fighter wears the design and the first page is on the buttons (MODES=siege,duel,...)
// env: MODE (siege; the mode of PART=fight), PORT, ROOT (dist), PHONE=1 (844x390 touch), EL (fire), SHOTS=<folder>, BENDER=harmonist
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const env = process.env
const root = path.resolve(__dirname, '../..', env.ROOT || 'dist')
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.glb': 'model/gltf-binary', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg', '.webmanifest': 'application/manifest+json' }
const MAPS = { siege: 'bastions', conquest: 'bastions', depth: 'bastions', stand: 'ruined-plain', assault: 'hollow-citadel', duel: 'ruined-plain', trial: 'drowned-field', trial2: 'tide-meadow' }
const MODES = (env.MODES || Object.keys(MAPS).join(',')).split(',')
const EL = env.EL || 'fire'
const phone = !!env.PHONE
const DESIGN = { outfit: 'samurai', gauntlets: 'kote', extras: ['mask', 'cloak'] }
let bad = 0
const say = (ok, what, more = '') => {
  if (!ok) bad++
  console.log(`${ok ? 'PASS' : 'FAIL'} ${phone ? 'phone' : 'desktop'} ${env.PART}: ${what} ${typeof more === 'string' ? more : JSON.stringify(more)}`)
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)

;(async () => {
  const server = http.createServer((req, res) => {
    let file = path.join(root, decodeURIComponent(req.url.split('?')[0]))
    if (file.endsWith('/')) file += 'index.html'
    if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end() }
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Content-Length': fs.statSync(file).size })
    fs.createReadStream(file).pipe(res)
  })
  await new Promise((r) => server.listen(Number(env.PORT || 47700), '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const [width, height] = phone ? [844, 390] : [1280, 800]
  const ctx = await browser.newContext(phone ? { viewport: { width, height }, isMobile: true, hasTouch: true } : { viewport: { width, height } })
  const page = await ctx.newPage()
  page.setDefaultTimeout(240000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error' && !/404/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  await page.addInitScript(([el, d, part]) => {
    if (localStorage.getItem('eb_tutorial_seen')) return
    localStorage.setItem('eb_tutorial_seen', '1'); localStorage.setItem('elemental-bases-save-v1', '{"faction":"stone"}')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', version: 2 }))
    if (part !== 'menu') localStorage.setItem('eb_character', JSON.stringify({ [el]: d }))
  }, [EL, DESIGN, env.PART])
  const up = async () => {
    await page.goto(`http://127.0.0.1:${server.address().port}/`)
    await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  }
  await up()
  const B = (f, a) => page.evaluate(f, a)
  if (env.SHOTS) fs.mkdirSync(env.SHOTS, { recursive: true })
  const shot = async (name) => env.SHOTS && page.screenshot({ path: path.join(env.SHOTS, `${name}-${phone ? 'phone' : 'desk'}.jpg`), quality: 85, type: 'jpeg', timeout: 180000 })
  // where the button is, if it is what a finger there would meet (Playwright's own wait for a still page never ends in a match)
  const press = async (sel) => {
    const [css, nth] = sel.split(' >> nth=')
    const text = css.match(/^(.*):has-text\("(.*)"\)$/)
    const at = await B(([css, text, nth]) => {
      const el = [...document.querySelectorAll(css)].filter((e) => e.getClientRects().length && (!text || e.textContent.includes(text)))[nth]
      if (!el) return 'not on the screen'
      el.scrollIntoView({ block: 'nearest' })
      const r = el.getBoundingClientRect()
      const [x, y] = [r.x + r.width / 2, r.y + r.height / 2]
      const top = document.elementFromPoint(x, y)
      return el.contains(top) ? [x, y] : `under ${top?.id || top?.className}`
    }, [text ? text[1] : css, text?.[2] ?? null, Number(nth || 0)])
    if (typeof at === 'string') throw new Error(`${sel}: ${at}`)
    await (phone ? page.touchscreen.tap(...at) : page.mouse.click(...at))
  }
  const info = () => B(() => window.__bastions.designInfo())
  const dressed = () => page.waitForFunction(() => window.__bastions.designInfo().open?.ready, null, { polling: 150 })
  const frames = (n) => B((n) => new Promise((r) => { const f = () => (n-- > 0 ? requestAnimationFrame(f) : r()); f() }), n)
  // every button of an open card can be reached: inside the screen, or inside something that scrolls
  const reach = (card) => B((card) => [...document.querySelectorAll(`${card} button`)].filter((b) => {
    const r = b.getBoundingClientRect()
    if (!r.width || b.closest('[hidden]')) return false
    const s = b.closest('.ebcd-body, .ebs-page, .ebl5-pool, .ebs-panel')
    const sideways = r.left < -1 || r.right > innerWidth + 1
    return sideways || ((r.top < -1 || r.bottom > innerHeight + 1) && !(s && s.scrollHeight > s.clientHeight + 1)) || r.height < 33.5
  }).map((b) => b.textContent.trim().slice(0, 20)), card)
  const five = () => B((phone) => {
    const list = [...document.querySelectorAll(phone ? '#touch .ebe-mv[data-move]' : '.ebe-cell[data-move]')].filter((e) => e.offsetParent && !e.classList.contains('ebe-dodge') && e.dataset.move !== 'stone-kick')
    return { moves: list.slice(0, 5).map((e) => e.dataset.move), page: [...document.querySelectorAll('.ebe-page')].filter((e) => e.offsetParent).map((e) => e.textContent.trim())[0] ?? '' }
  }, phone)
  const start = async (mode) => {
    await B(([mode, map, el, bender]) => window.__bastions.startMode(el, { mode, map, bender, teams: 'duo', difficulty: 'recruit', fighterClass: 'samurai', weather: 'clear', army: 'standard', duel: { foe: el === 'water' ? 'earth' : 'water', rounds: 3, standoff: false, dojo: mode === 'duel' ? 'stand' : null } }), [mode, MAPS[mode], EL, env.BENDER || 'element'])
    await page.waitForFunction((mode) => ['play', 'intro'].includes(window.__bastions.snapshot().state) && window.__bastions.snapshot().mode === mode && !window.__bastions.loadInfo().up, mode, { polling: 200 })
    await B(() => { const H = window.__bastions; H.skipIntro(); H.freezeSim(true) })
    await frames(3)
    await B(() => { const H = window.__bastions; H.skipIntro(); H.stillFoes(60); for (let i = 0; i < 40 && (i < 8 || (H.duelInfo().active && H.duelInfo().phase !== 'fight')); i++) { H.setHealth(1); H.advanceSim(0.25) } })
    await page.waitForFunction(() => window.__bastions.designInfo().worn, null, { polling: 200, timeout: 30000 }).catch(() => {})
    await frames(3)
  }

  if (env.PART === 'menu') {
    await shot('menu')
    await press('#ebcd-card')
    await dressed()
    say((await reach('.ebcd-overlay')).length === 0, 'the designer fits: every button can be reached', await reach('.ebcd-overlay'))
    await press(`[data-el="${EL}"]`)
    await dressed()
    const plain = await info()
    say(plain.open.el === EL && !plain.open.gear, 'starts in the plain robes')
    for (const s of ['[data-outfit="battlegear"]', '[data-outfit="samurai"]', '[data-gauntlets="wraps"]', '[data-gauntlets="kote"]', '[data-extra="mask"]', '[data-extra="cloak"]']) await press(s)
    await dressed()
    const on = await info()
    say(same(on.open.design, DESIGN) && on.open.gear?.meshes <= 5 && on.open.gear.triangles > 5000 && same(on.open.gear.forge, ['kote', 'menpo', 'cape']), 'outfit, gauntlets and accessories go on', on.open.gear)
    const box = await page.locator('.ebcd-stage').boundingBox()
    const [cx, cy] = [box.x + box.width / 2, box.y + box.height * 0.4]
    if (phone) {
      const cdp = await ctx.newCDPSession(page)
      const t = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) })
      await t('touchStart', [[cx - 40, cy]])
      for (let i = 1; i <= 6; i++) await t('touchMove', [[cx - 40 + i * 14, cy]])
      await t('touchEnd', [])
      const turned = await info()
      say(Math.abs(turned.open.yaw - on.open.yaw) > 0.4, 'a finger turns the fighter', [on.open.yaw, turned.open.yaw])
      await t('touchStart', [[cx - 30, cy], [cx + 30, cy]])
      for (let i = 1; i <= 6; i++) await t('touchMove', [[cx - 30 - i * 8, cy], [cx + 30 + i * 8, cy]])
      await t('touchEnd', [])
      const near = await info()
      say(near.open.zoom < turned.open.zoom * 0.75, 'two fingers zoom', [turned.open.zoom, near.open.zoom])
    } else {
      await page.mouse.move(cx, cy)
      await page.mouse.down()
      await page.mouse.move(cx + 90, cy, { steps: 5 })
      await page.mouse.up()
      const turned = await info()
      say(Math.abs(turned.open.yaw - on.open.yaw) > 0.4, 'dragging turns the fighter', [on.open.yaw, turned.open.yaw])
      for (let i = 0; i < 4; i++) await page.mouse.wheel(0, -120)
      await frames(2)
      const near = await info()
      say(near.open.zoom < turned.open.zoom * 0.75, 'the wheel zooms', [turned.open.zoom, near.open.zoom])
    }
    await frames(4)
    await shot('designer-near')
    for (let i = 0; i < 4; i++) await press('[data-do="out"]')
    const idle = (await info()).open.clip
    await press('[data-do="move"]')
    await frames(12)
    const moved = (await info()).open.clip
    say(moved !== idle, 'strikes a move', [idle, moved])
    await shot('designer')
    await press('[data-do="done"]')
    say(!(await info()).open && (await B(() => document.activeElement?.id)) === 'ebcd-card', 'Done closes it and the menu has the focus again')
    await up()
    await press('#ebcd-card')
    await press(`[data-el="${EL}"]`)
    await dressed()
    say(same((await info()).open.design, DESIGN), 'still there after a reload')
    await press('[data-do="reset"]')
    await dressed()
    const bare = await info()
    say(bare.open.design.outfit === 'robes' && !bare.open.gear, 'Reset takes it all off')
    await page.keyboard.press('Escape')
    say(!(await info()).open, 'Escape closes it')

    // ---- the Moves tab
    await press('#ebs-settings-button')
    await press('.ebs-tab:has-text("Moves")')
    say((await reach('#ebs-settings-overlay')).length === 0, 'the Moves tab fits', await reach('#ebs-settings-overlay'))
    const kit = page.locator('.ebl5 button', { hasText: new RegExp(`^${EL}$`, 'i') }).first()
    if (await kit.count()) await kit.click()
    const slots = () => B(() => [...document.querySelectorAll('.ebl5-slot')].map((e) => e.dataset.move))
    const before = await slots()
    const other = await B(() => [...document.querySelectorAll('.ebl5-move[aria-pressed="false"]')].pop().dataset.act)
    await press('.ebl5-slot >> nth=0')
    await press(`[data-act="${other}"]`)
    const after = await slots()
    say(after[0] === other.split(':')[1] && same(after.slice(1), before.slice(1)), 'a move of your choice on button 1', [before[0], after[0]])
    await shot('moves')
    say((await B(() => localStorage.getItem('eb_loadouts') || '')).includes(after[0]), 'saved on this device')
    await press('.ebs-action:has-text("Reset to Default")')
    say(same(await slots(), before), 'Reset to Default')
    await press('.ebs-action-primary')
  }

  if (env.PART === 'fight') {
    // pages of one's own: the default ones, the first turned round
    await start(env.MODE || 'siege')
    const first = await five()
    say(first.moves.length === 5 && /^1\/\d$/.test(first.page), 'five moves and the page on the buttons', first)
    const worn = (await info()).worn
    say(!!worn && worn.key.startsWith('samurai|kote|mask+cloak') && worn.forge.length === 3 && (await info()).file === 'samurai', 'the fighter wears the design, in the outfit and gear files', worn)
    await shot('fight')
    const step = async (sel, key) => { phone ? await press(sel) : await page.keyboard.press(key); await B(() => window.__bastions.advanceSim(1 / 30)); await frames(2) }
    const total = Number(first.page.split('/')[1])
    const seen = [first]
    for (let i = 1; i < total; i++) { await step('.ebe-turn', 'Tab'); seen.push(await five()) }
    say(seen.every((s, i) => s.page === `${i + 1}/${total}`) && new Set(seen.map((s) => s.moves.join())).size === total, 'Switch Set goes from page to page', seen.map((s) => s.page))
    await shot('fight-last-set')
    await step('.ebe-turn', 'Tab')
    say(same(await five(), first), 'and round to the first')
    // each of the page's five goes off by its button
    const cast = []
    for (let i = 0; i < 5; i++) {
      await B(() => { const H = window.__bastions; H.hold({}); H.stillFoes(30); H.setHealth(1); H.advanceSim(6) })
      // (the clock stands still meanwhile: the game forgets a press that a slow picture kept waiting)
      await B(() => { const t = performance.now(); performance.now = () => t })
      await (phone ? press(`#touch .ebe-mv[data-move="${first.moves[i]}"]`) : page.keyboard.press(String(i + 1)))
      const id = await B(() => {
        const H = window.__bastions
        let id = null
        for (let k = 0; k < 6 && !id; k++) { H.advanceSim(1 / 30); id = H.trial2Info().me?.move ?? null }
        delete performance.now
        return id
      })
      cast.push(id)
    }
    say(same(cast, first.moves), 'each of the five buttons casts its own move', cast)
    // the pause menu's designer
    await B(() => { window.__bastions.advanceSim(3); window.__bastions.pause(true) })
    await shot('pause')
    await press('[data-pause="character"]')
    await dressed()
    await press('[data-outfit="battlegear"]')
    await press('[data-extra="cloak"]')
    await press('[data-extra="pauldrons"]')
    await shot('designer-in-match')
    await press('[data-do="done"]')
    await page.waitForFunction(() => window.__bastions.designInfo().file === 'battlegear', null, { polling: 150, timeout: 60000 }).catch(() => {})
    const now = await info()
    say(now.worn?.key.startsWith('battlegear|kote|mask+pauldrons') && now.file === 'battlegear' && now.worn.forge.includes('pauldrons'), 'the pause menu\'s designer changes the fighter at once, body and all', now.worn)
    say(await B(() => window.__bastions.flow().paused), 'and the match is still paused')
    await press('[data-pause="resume"]')
    await B(() => window.__bastions.advanceSim(1))
    await frames(3)
    await shot('fight-battlegear')
  }

  if (env.PART === 'modes')
    for (const mode of MODES) {
      // (a match does not start over a running one)
      if (mode !== MODES[0]) await up()
      await start(mode)
      const [i, f] = [await info(), await five()]
      say(!!i.worn && i.worn.key.startsWith("samurai|kote|mask+cloak") && (await B(() => window.__bastions.snapshot().mode)) === mode && i.worn.forge.length === 3 && i.file === 'samurai' && f.moves.length === 5 && f.page.startsWith('1/'), mode, { worn: i.worn?.key, file: i.file, page: f.page, moves: f.moves.join(' ') })
      await shot(`mode-${mode}`)
    }
  say(errors.length === 0, 'no errors', errors.slice(0, 3))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.log('FAIL', env.PART, e.message.slice(0, 600)); process.exit(1) })
