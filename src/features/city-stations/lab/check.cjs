// The stations in the running game (`npm run dev` first). PASS / FAIL for each: it opens in the walkable city, is
// updated, closes with Escape without leaving the city, and leaves nothing on the page; then the keys at a door, the
// tour, a campaign siege with its plan, and unmounting. The game's own registry (src/features/registry.ts) has mounted the plugin.
// env: PORT (47321), FACTION (tide), PHONE=1 (844x390 touch; PORTRAIT=1 upright), OUT=<folder> (pictures),
// PART=doors / screens / walk / siege (all; they can run side by side), ONLY=a,b (only these of the screens)
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')
const env = process.env
const faction = env.FACTION || 'tide'
const ids = ['wardrobe', 'market', 'bounties', 'drills', 'war-room', 'bases', 'campaign', 'planning', 'settings'].filter((s) => !env.ONLY || env.ONLY.split(',').includes(s))
const part = (p) => !env.PART || env.PART === p
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', what, more) }

;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const phone = !!env.PHONE
  const size = phone ? (env.PORTRAIT ? { width: 390, height: 844 } : { width: 844, height: 390 }) : { width: 1280, height: 800 }
  const ctx = await browser.newContext({ viewport: size, serviceWorkers: 'block', ...(phone ? { isMobile: true, hasTouch: true } : {}) })
  const page = await ctx.newPage()
  page.setDefaultTimeout(90000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 400)) })
  await page.addInitScript((f) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    if (!localStorage.getItem('eb_settings')) localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', reduceMotion: true }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 900, essence: 200 } }))
  }, faction)
  await page.goto(`http://127.0.0.1:${env.PORT || 47321}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  const shot = async (n) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.screenshot({ path: path.join(env.OUT, `${n}${phone ? (env.PORTRAIT ? '-upright' : '-phone') : ''}.jpg`), type: 'jpeg', quality: 82 })
  }
  await page.evaluate(async () => {
    window.st = (await import('/src/features/city-stations/register.ts')).default
    window.off = () => window.st.mount({})() // (mounted twice is once: this is the unmount of the game's own)
  })
  await page.waitForFunction(() => window.st.live)
  // soldiers for a siege
  await page.evaluate(async (f) => {
    const { loadProfile, saveProfile } = await import('/src/bases/integration/stage2/profile.ts')
    const { newRoster, addTroops } = await import('/src/bases/army/roster/index.ts')
    let r = newRoster(24)
    for (const role of ['vanguard', 'ranged', 'shieldbearer', 'breacher']) r = addTroops(r, { role, tier: 2, count: 5 }).roster
    const p = loadProfile(Date.now())
    saveProfile({ ...p, rosters: { ...p.rosters, [f]: r } })
  }, faction)
  const live = () => page.evaluate(() => window.st.live.info())
  /** Everything on the page that a station could forget. */
  const page0 = () => page.evaluate(() => [...document.body.children].map((e) => e.className || e.id || e.tagName).join('|'))

  if (env.PART !== 'siege') {
    await page.evaluate(() => window.__bastions.openCity(undefined, { quality: 'low' }))
    await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
    await page.waitForSelector('.ebcs-open:visible')
    await page.waitForTimeout(400)
    const fits = () => page.evaluate(() => [...document.querySelectorAll('.ebcs-open,.ebcs-near button,.ebcs-drawer button')].filter((b) => b.getClientRects().length).filter((b) => {
      const r = b.getBoundingClientRect()
      const at = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
      // (the guide's card lets a finger through, but not an eye)
      const under = b.closest('.ebct-root') && [...document.querySelectorAll('.ebgd-hint,.ebnv-hud,.ebwk-prompt,.ebct-top>*,.ebtt-card')].filter((e) => e.getClientRects().length).some((e) => {
        const q = e.getBoundingClientRect()
        return q.x < r.right && q.right > r.x && q.y < r.bottom && q.bottom > r.y
      })
      return under || r.x < 0 || r.right > innerWidth || r.y < 0 || r.height < 43 || (r.bottom <= innerHeight && !b.contains(at))
    }).map((b) => b.textContent).join('; '))
    const doors = await page.evaluate(() => window.__bastions.cityPoints())
    doors.push(...await page.evaluate(async (f) => {
      const { starterBaseLayout } = await import('/src/bases/layout/index.ts')
      return starterBaseLayout(f, 1).interactions.filter((p) => p.zone === 'marketplace').slice(0, 1).map((p) => ['Marketplace', p.x, p.z])
    }, faction))
    const before = await page0()
    let over = await fits()
    if (part('doors')) {
    say('the button is free', !over, over)
    await shot('city')

    for (const [label, x, z] of doors) {
      await page.evaluate(([x, z]) => window.__bastions.cityWarp(x, z, 0), [x, z])
      if (label === 'Enter Arena') await page.waitForTimeout(1200)
      else await page.waitForSelector(`.ebcs-near button:has-text("${{ Blacksmith: 'Wardrobe', 'Train Army': 'Drills', 'War Gate': 'Campaign', Marketplace: 'Bounty' }[label] || 'War Room'}")`, { timeout: 8000 }).catch(() => {})
      const near = await page.evaluate(() => [...document.querySelectorAll('.ebcs-near button')].map((b) => b.lastChild.textContent).join(' + '))
      over = await fits()
      say(`at "${label}"`, label === 'Enter Arena' ? !near : !!near && !over, `${near} ${over}`)
      await shot(`near-${label.replace(/\W+/g, '-').toLowerCase()}`)
    }

    // the drawer
    await page.click('.ebcs-open')
    await page.waitForSelector('.ebcs-drawer')
    over = await fits()
    say('the drawer', !over && await page.locator('.ebcs-list button').count() === 11, over)
    await shot('drawer')
    await page.keyboard.press('Escape')
    say('Escape closes only the drawer', await page.evaluate(() => !document.querySelector('.ebcs-drawer') && !!window.__bastions.cityInfo()))
    await page.waitForTimeout(300)
    }

    if (part('screens')) for (const id of ids) {
      const t = Date.now()
      if (id === ids[0]) {
        await page.click('.ebcs-open')
        await page.click(`.ebcs-drawer [data-station="${id}"]`)
      } else await page.evaluate((s) => window.st.live.open(s), id)
      const ok = await page.waitForFunction((s) => window.st.live.info().station === s && [...document.body.children].some((e) => /^eb(wo|ms|db|dr|wr|sl|sc|ap|gq)-|ebcs-studio/.test(e.className) && e.getClientRects().length), id, { polling: 100, timeout: 45000 }).then(() => true, () => false)
      await page.waitForTimeout(id === 'wardrobe' || id === 'drills' ? 1500 : 500)
      say(`${id} opens`, ok, `${((Date.now() - t) / 1000).toFixed(1)} s`)
      await shot(id)
      if (id === 'settings') {
        const v = await page.evaluate(() => {
          const s = document.querySelector('.ebgq-root')
          s.querySelector('[data-tab="sound"]')?.click()
          const i = s.querySelector('[data-key="music"]')
          i.value = '0.35'
          i.dispatchEvent(new Event('input', { bubbles: true }))
          i.dispatchEvent(new Event('change', { bubbles: true }))
          return JSON.parse(localStorage.getItem('eb_settings')).musicVolume
        })
        say('  it writes the game\'s own settings', v === 0.35, String(v))
        await page.evaluate(() => document.querySelector('.ebgq-root [data-do="more"]').click())
        await page.waitForTimeout(200)
        say('  All settings lie over the city', await page.evaluate(() => !!document.elementFromPoint(innerWidth / 2, innerHeight / 2).closest('#ebs-settings-overlay')))
        await shot('settings-all')
      }
      // Escape as often as the station has something of its own to put down first
      for (let k = 0; k < 3 && (await live()).busy; k++) {
        await page.keyboard.press('Escape')
        await page.waitForTimeout(250)
      }
      const left = await page0()
      const i = await live()
      say(`${id} closes, and the city stays`, !i.busy && left === before && await page.evaluate(() => !!window.__bastions.cityInfo()), left === before ? '' : left)
      if (!(await page.evaluate(() => !!window.__bastions.cityInfo()))) break
    }

    if (part('walk')) {
    // called off while it loads, and pressed over and over
    await page.evaluate(async () => {
      for (let i = 0; i < 12; i++) {
        window.st.live.open(['wardrobe', 'market', 'drills', 'settings'][i % 4])
        await new Promise((go) => setTimeout(go, i * 20))
        window.st.live.close()
      }
    })
    await page.waitForTimeout(4000)
    say('twelve hasty visits leave nothing', await page0() === before, await page0())

    await page.evaluate(() => window.st.live.open('tour'))
    await page.waitForSelector('.ebtt-card')
    await page.waitForTimeout(600)
    await shot('tour')
    say('the tour card has room', await page.evaluate(() => {
      const r = document.querySelector('.ebtt-card').getBoundingClientRect()
      return r.bottom < innerHeight && ![...document.querySelectorAll('.ebcs-open,.ebnv-hud,.ebct-top>*')].some((e) => { const q = e.getBoundingClientRect(); return q.width && q.x < r.right && q.right > r.x && q.y < r.bottom && q.bottom > r.y })
    }))
    say('the tour goes along', (await live()).ambient === 'tour' && !(await live()).busy)
    // a key at a door, and the walk after it
    const forge = doors.find(([l]) => /Blacksmith/.test(l))
    await page.evaluate(([, x, z]) => window.__bastions.cityWarp(x, z, 0), forge)
    await page.waitForSelector('.ebcs-near button:has-text("Wardrobe")')
    await page.keyboard.press('f')
    await page.waitForSelector('.ebwo-root:visible')
    await page.waitForTimeout(400)
    await page.keyboard.press('Escape')
    await page.waitForTimeout(400)
    say('F opens the wardrobe at the Blacksmith; Escape goes back to the walk', await page.evaluate(() => !!window.__bastions.cityInfo() && !window.st.live.info().busy))
    const z0 = await page.evaluate(() => { window.__bastions.cityWarp(0, 17, Math.PI); return window.__bastions.cityInfo().at.z })
    await page.keyboard.down('w')
    await page.waitForTimeout(1500)
    await page.keyboard.up('w')
    const z1 = await page.evaluate(() => window.__bastions.cityInfo().at.z)
    say('the hero walks again', Math.abs(z1 - z0) > 0.5, `${z0.toFixed(1)} to ${z1.toFixed(1)}`)
    await page.evaluate(() => window.st.live.open('blacksmith'))
    await page.waitForTimeout(900)
    say('the Blacksmith is the base\'s own', await page.evaluate(() => !!document.querySelector('.ebbs-root,[class^="ebbs-"]') && !window.st.live.info().busy))
    await shot('blacksmith')
    await page.keyboard.press('Escape')
    // leaving the city with a station open
    await page.waitForTimeout(500)
    await page.evaluate(() => window.st.live.open('market'))
    await page.waitForSelector('.ebms-root:visible')
    await page.evaluate(() => window.__bastions.closeCity())
    await page.waitForTimeout(500)
    say('a city that is left takes its station and its tour along', await page.evaluate(() => { const i = window.st.live.info(); return !i.busy && !i.ambient && !document.querySelector('[class^="ebcs-"]:not(.ebcs-say)') }))
    }
  }

  if (part('siege')) {
    const was = await page.evaluate(() => localStorage.getItem('eb_match'))
    await page.evaluate(() => window.st.live.open('planning'))
    await page.waitForSelector('.ebap-root:visible')
    await page.waitForTimeout(300)
    await page.evaluate(() => [...document.querySelectorAll('.ebap-root button')].find((b) => /attack/i.test(b.textContent) && !b.disabled).click())
    await page.waitForFunction(() => window.__bastions.siegeMatch(), null, { polling: 300, timeout: 90000 })
    await page.waitForTimeout(500)
    say('a planned campaign siege starts, and is watched', (await live()).siege)
    // (the walk-up is skipped as a player skips it; nothing is drawn while the clock runs)
    await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 300, timeout: 60000 })
    const r = await page.evaluate(async () => {
      const m = window.__bastions.siegeMatch()
      const b = window.__bastions
      b.filmLook(true)
      for (let i = 0; i < 40; i++) b.advanceSim(0.5)
      const phase = m.phase
      const orders = m.told.size // (squads that were sent somewhere)
      const { loadProfile } = await import('/src/bases/integration/stage2/profile.ts')
      const p = loadProfile(Date.now())
      const { loadCampaign } = await import('/src/bases/city-expansion/single-player-campaign/index.ts')
      m.end('attacker', 'core-destroyed')
      await new Promise((go) => setTimeout(go, 400))
      const q = loadProfile(Date.now())
      return { phase, orders, gold: [p.wallet.gold, q.wallet.gold], trophies: [p.rating.rating, q.rating.rating], stars: loadCampaign().stars, say: document.querySelector('.ebcs-say').textContent, daily: localStorage.getItem('elemental-bases-bounties-v1') }
    })
    say('the plan gives its orders', r.orders > 0, `${r.orders} squads in ${r.phase}`)
    say('it is paid once, without trophies, with its stars', r.gold[1] > r.gold[0] && r.trophies[0] === r.trophies[1] && Object.keys(r.stars).length === 1, JSON.stringify(r))
    await page.waitForTimeout(800)
    await shot('siege-end')
    say('the menu\'s last match is as it was', await page.evaluate((w) => localStorage.getItem('eb_match') === w, was), await page.evaluate(() => localStorage.getItem('eb_match')))
  }

  await page.evaluate(() => window.off())
  say('unmounted: nothing left', await page.evaluate(() => !document.querySelector('[class*="ebcs-"],#ebcs-css') && !window.st.live))
  say('no errors', !errors.length, [...new Set(errors)].join('\n'))
  await browser.close()
  process.exit(bad ? 1 : 0)
})()
