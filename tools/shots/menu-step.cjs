// Dev-only: the menu picks the mode first, then the bastion (Tim, 11 Dec). Scripts written for the old menu call
// `await toBastions(p)` before they click a bastion card: it waits for the menu and, while the mode cards show, picks
// the mode the script stored in eb_match (Bastion Siege when none), so the bastion cards and the setup behave as before.
// `want` picks that mode instead (the setup panel has no mode buttons since 11 Dec: the mode cards choose it).
// It also hides the Controls card at match start (eb_controls_hide).
async function toBastions(p, want) {
  await p.waitForFunction(() => window.__bastions && !document.getElementById('menu').hidden, null, { timeout: 600000 })
  await p.evaluate((want) => {
    // the Controls card shows at every match start since 11 Dec; the old scripts only knew eb_tutorial_seen
    try { localStorage.setItem('eb_controls_hide', '1') } catch {}
    const menu = document.getElementById('menu')
    if (menu.dataset.step !== 'mode') return
    let mode = want || 'siege'
    if (!want) try { mode = JSON.parse(localStorage.getItem('eb_match') || '{}').mode || 'siege' } catch {}
    const card = document.querySelector(`#modes .choice[data-mode="${mode}"]`) || document.querySelector('#modes .choice')
    card.click()
  }, want || null)
}
module.exports = { toBastions }
