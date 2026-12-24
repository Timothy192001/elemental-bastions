// The main menu, its four modes and the shop (src/hub, src/shop) in the built game, with real clicks or taps.
//   PART=menu    the fighter stands there, turns, every button can be reached, elements, modes, setup and back, designer
//   PART=classic the title shortcuts, through setup and into each playable mode
//   PART=shop    try, buy, wear and take off; still there after a reload
//   PART=match   what was bought is on the fighter in a match, the trail shows, a win pays and strikes the stance
// env: PORT, ROOT (dist), SIZE (1280x800; 844x390 and 390x844 are touch phones), SHOTS=<folder>, EL (fire)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const env = process.env
const root = path.resolve(__dirname, '../..', env.ROOT || 'dist')
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.glb': 'model/gltf-binary', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg', '.webmanifest': 'application/manifest+json' }
const [width, height] = (env.SIZE || '1280x800').split('x').map(Number)
const phone = Math.min(width, height) < 500
const PART = env.PART || 'menu'
const EL = env.EL || 'fire'
const PRE = { fire: 'flame', water: 'tide', earth: 'stone', air: 'gale' }[EL]
let bad = 0
const say = (ok, what, more = '') => {
  if (!ok) bad++
  console.log(`${ok ? 'PASS' : 'FAIL'} ${width}x${height} ${PART}: ${what} ${typeof more === 'string' ? more : JSON.stringify(more)}`)
}

;(async () => {
  const server = http.createServer((req, res) => {
    let file = path.join(root, decodeURIComponent(req.url.split('?')[0]))
    if (file.endsWith('/')) file += 'index.html'
    if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end() }
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Content-Length': fs.statSync(file).size })
    fs.createReadStream(file).pipe(res)
  })
  await new Promise((r) => server.listen(Number(env.PORT || 0), '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const ctx = await browser.newContext({ viewport: { width, height }, ...(phone ? { isMobile: true, hasTouch: true } : {}), serviceWorkers: 'block' })
  const page = await ctx.newPage()
  page.setDefaultTimeout(60000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error' && !/404/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  await page.addInitScript(([el, part]) => {
    if (localStorage.getItem('eb_tutorial_seen')) return
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('elemental-bases-save-v1', '{"faction":"stone"}')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', version: 2 }))
    localStorage.setItem('eb_hub', JSON.stringify({ mode: 'arena1', way: 'ai', el }))
    if (part !== 'menu') localStorage.setItem('eb_shop_v1', JSON.stringify({ coins: 700, shards: 30 }))
  }, [EL, PART])
  const B = (f, a) => page.evaluate(f, a)
  const info = () => B(() => window.__bastions.hubInfo())
  const up = async () => {
    await page.goto(`http://127.0.0.1:${server.address().port}/`)
    await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
    if (PART !== 'classic') await B(() => document.querySelector('[data-act="modes"]').click()) // (from the title screen)
  }
  const ready = (el = EL) => page.waitForFunction((e) => { const f = window.__bastions.hubInfo().fighter; return f?.ready && f.el === e && f.drawn > 3 && !document.querySelector('.ebhub-wait').textContent }, el, { polling: 150 })
  if (env.SHOTS) fs.mkdirSync(env.SHOTS, { recursive: true })
  const shot = async (name) => env.SHOTS && page.screenshot({ path: path.join(env.SHOTS, `${name}-${width}x${height}.jpg`), quality: 86, type: 'jpeg' })
  /** a click or tap where the button is, if it is what a finger there would meet */
  const press = async (css) => {
    const at = await B((s) => {
      const b = document.querySelector(s)
      if (!b) return s + ': none'
      b.scrollIntoView({ block: 'nearest' })
      const r = b.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2
      const hit = document.elementFromPoint(x, y)
      return hit && b.contains(hit) ? { x, y } : `${s}: under ${hit?.className || hit?.id}`
    }, css)
    if (typeof at === 'string') return say(false, at)
    if (phone) await page.touchscreen.tap(at.x, at.y)
    else await page.mouse.click(at.x, at.y)
  }
  /** buttons of the hub that cannot be reached, are too small or stick out */
  const lost = () => B(() => [...document.querySelectorAll('.ebhub button')].filter((b) => b.getClientRects().length && !b.closest('.ebshop-list')).flatMap((b) => {
    const r = b.getBoundingClientRect()
    const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
    const ok = hit && b.contains(hit) && r.height >= 43.5 && r.width >= 43.5 && r.x >= 0 && r.y >= 0 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5 && b.scrollWidth <= b.clientWidth + 1 && b.scrollHeight <= b.clientHeight + 1
    return ok ? [] : [`${b.textContent.slice(0, 24)} ${Math.round(r.x)},${Math.round(r.y)} ${Math.round(r.width)}x${Math.round(r.height)} (${b.scrollWidth}x${b.scrollHeight}) hit ${hit?.className || hit?.id}`]
  }))

  try {
    await up()
    await ready()
    const first = await info()
    say(first.up && first.draws, 'the hub is up and the fighter stands there', first.fighter)
    say(/idle|stance|guard/i.test(first.fighter.clip || ''), 'in their stance', first.fighter.clip)
    if (PART === 'classic') {
      await shot('title')
      const ids = await B(() => [...document.querySelectorAll('#choices [data-mode]')].map(b => b.dataset.mode))
      say(ids.length > 0, 'classic modes registered')
      for (const el of ['earth', 'water', 'air', 'fire']) {
        await press(`[data-act="hero-${{ earth: 'stone', water: 'tide', air: 'gale', fire: 'flame' }[el]}"]`)
        await ready(el)
        say((await info()).fighter.clip === 'Standing idle', `${el} stands at rest`)
        await shot(`title-${el}`)
      }
      for (const id of ids) {
        await press(`[data-act="classic-${id}"]`)
        await press('.ebq-start')
        await page.waitForFunction(() => ['play', 'intro'].includes(window.__bastions.state) && !window.__bastions.loadInfo().up, null, { polling: 200 })
        const mode = await B(() => window.__bastions.snapshot().mode)
        say(mode === id, `${id} started`, mode)
        if (id !== ids.at(-1)) await up()
      }
    } else say((await lost()).length === 0, 'every button can be reached', await lost())

    if (PART === 'menu') {
      await shot('hub')
      const s = await B(() => { const r = document.querySelector('.ebhub-stage').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })
      if (!phone) {
        await page.mouse.move(...s)
        await page.mouse.down()
        await page.mouse.move(s[0] + 80, s[1], { steps: 4 })
        await page.mouse.up()
        const y = (await info()).fighter.yaw
        say(y - first.fighter.yaw > 0.4, 'dragging turns the fighter', String(y))
        await page.keyboard.press('Digit3')
        say(await B(() => document.querySelector('[data-mode="battle3"]').getAttribute('aria-checked')) === 'true' && !(await B(() => document.querySelector('#menu').classList.contains('ebq-open'))), 'key 3 picks the third mode')
      }
      const other = EL === 'water' ? 'air' : 'water'
      await press(`.ebhub [data-el="${other}"]`)
      await ready(other)
      say(true, `the ${other} fighter comes`)
      await shot('hub-other')
      for (const [m, title] of [['arena1', /Duel/], ['arena3', /Conquest/], ['battle3', /Conquest/], ['city', /Last Stand/]]) {
        await press(`.ebhub [data-mode="${m}"]`)
        const l = await lost()
        if (l.length) say(false, `${m}: every button can be reached`, l)
        if (m === 'arena3') await shot('hub-preview')
        await press('.ebhub-play')
        const got = await B(() => ({ open: document.querySelector('#menu').classList.contains('ebq-open'), hub: window.__bastions.hubInfo().up, title: document.querySelector('.ebq-for')?.textContent, side: document.querySelector('[data-key^="side:"].on')?.dataset.key, army: document.querySelector('[data-key^="army:"].on')?.dataset.key }))
        say(got.open && !got.hub && title.test(got.title) && got.side === `side:${other}` && (m !== 'battle3' || got.army === 'army:50'), `${m} opens its setup`, got)
        await page.keyboard.press('Escape')
        await page.waitForFunction(() => window.__bastions.hubInfo().up)
      }
      await press('.ebhub [data-do="design"]')
      say(await B(() => !!document.querySelector('#ebcd-overlay')), 'the character designer opens')
      await press('#ebcd-overlay [data-do="done"]')
      await ready(other)
      await press('.ebhub [data-do="all"]')
      say(await B(() => !window.__bastions.hubInfo().up && document.querySelector('#choices').getClientRects().length > 0), 'All modes shows the classic menu')
      await press('.ebhub-back')
      say((await info()).up, 'and back again')
    }

    if (PART === 'shop') {
      const state = () => B(() => JSON.parse(localStorage.getItem('eb_shop_v1')))
      await press('.ebhub [data-do="shop"]')
      say(await B(() => !document.querySelector('.ebshop [data-do="video"]').getClientRects().length && !document.querySelector('.ebshop [data-key^="product:"]')), 'no videos and no packs in a plain web build')
      for (const what of ['dawn|moon|storm|canyon', 'plate', 'wake', 'stance']) {
        const id = await B(([w, p]) => [...document.querySelectorAll('.ebshop-item')].map((b) => b.dataset.key).find((k) => k.startsWith(p) && new RegExp(w).test(k)), [what, PRE])
        await press(`.ebshop [data-key="${id}"]`)
        await ready()
        say((await info()).fighter.tried === id && !(await state()).owned?.includes(id), `${id} is tried on, not bought`)
        if (what === 'plate' || what === 'wake') await page.waitForTimeout(700)
        await shot(`shop-${what.split('|')[0]}`)
        const l = await lost()
        if (l.length) say(false, 'every button can be reached', l)
        await press('.ebshop [data-do="main"]')
        const s = await state()
        say(s.owned.includes(id) && Object.values(s.worn[EL]).includes(id), `${id} is bought and worn`, `${await B(() => document.querySelector('[data-coins]').textContent)} Coins, ${s.shards} Shards`)
      }
      const had = await state()
      await up()
      await ready()
      say(JSON.stringify((await state()).worn) === JSON.stringify(had.worn), 'all still there after a reload')
      await shot('hub-dressed')
    }

    if (PART === 'match') {
      const ids = await B((p) => {
        const s = { v: 1, coins: 0, shards: 0, owned: [`${p}-${{ flame: 'dawn', tide: 'moon', stone: 'canyon', gale: 'storm' }[p]}`, `${p}-steps`, `${p}-stance`], worn: {} }
        s.worn[{ flame: 'fire', tide: 'water', stone: 'earth', gale: 'air' }[p]] = { outfit: s.owned[0], trail: s.owned[1], stance: s.owned[2] }
        localStorage.setItem('eb_shop_v1', JSON.stringify(s))
        return s.owned
      }, PRE)
      await up()
      const had = await B(() => Number(document.querySelector('[data-coins]').textContent)) // (moved over from the shop's old purse)
      await press('.ebhub-play')
      await press('.ebq-start')
      await page.waitForFunction(() => window.__bastions.state === 'play' || window.__bastions.state === 'intro', null, { polling: 200 })
      await page.waitForFunction(() => !window.__bastions.loadInfo().up, null, { polling: 200 })
      say(!(await info()).draws && !(await info()).fighter, 'the hub gave its picture back', ids)
      await B(() => { window.__bastions.skipIntro(); window.__bastions.hold({ forward: 1, sprint: true }) })
      await page.waitForTimeout(6000)
      await shot('match-trail')
      await B(() => { window.__bastions.release(); window.__bastions.advanceSim(22); window.__bastions.forceEnd('win') })
      await page.waitForFunction(() => window.__bastions.state === 'ended', null, { polling: 200 })
      const line = await B(() => document.querySelector('#ebshop-end')?.textContent)
      say(/^Shop: \+3 Shards/.test(line || ''), 'the win pays Shards', line)
      const paid = await B(() => window.__bastions.progressionInfo().last.coins)
      const kept = () => B(() => [JSON.parse(localStorage.getItem('eb_progression_v1')).coins, JSON.parse(localStorage.getItem('eb_shop_v1')).coins])
      say(paid >= 60 && String(await kept()) === `${had + paid},0`, 'its Coins are paid once, into the one wallet', `${had} + ${paid}, kept ${await kept()}`)
      await page.waitForTimeout(1500)
      await shot('match-end')
      await press('#rechoose')
      await ready()
      say((await B(() => document.querySelector('[data-coins]').textContent)) === String(had + paid), 'the menu is back with the new Coins')
    }
  } catch (e) {
    say(false, 'the script ran to its end', String(e).slice(0, 400))
    await shot('stuck').catch?.(() => {})
  }
  say(errors.length === 0, 'no errors', errors.slice(0, 5))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})()
