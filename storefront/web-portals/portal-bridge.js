// Between the game and a portal's SDK, outside the game's own code (package-web-portal.mjs puts it in front of the game
// and fills in the name). It starts the SDK and tells it what the page shows anyway: loading done, playing, not playing.
// Advertising is not its business: src/shop/adapters.ts (PR #51) gets the SDK from `window.EB_PORTAL.ready`.
// If the SDK does not come or fails, the game plays on without it.
;(function () {
  var name = '__PORTAL__'
  var sdk = null
  var loaded = false
  var playing = false
  var told = { loaded: false, playing: false }

  function call(fn) {
    try {
      var r = fn()
      if (r && r.catch) r.catch(function () {})
    } catch (e) {
      /* the portal's trouble, not the player's */
    }
  }
  function tell() {
    if (!sdk) return
    var game = name === 'crazygames' ? sdk.game : sdk
    if (loaded && !told.loaded) {
      told.loaded = true
      call(function () { return name === 'crazygames' ? game.loadingStop() : game.gameLoadingFinished() })
    }
    if (told.loaded && playing !== told.playing) {
      told.playing = playing
      call(function () { return playing ? game.gameplayStart() : game.gameplayStop() })
    }
  }
  function look() {
    var boot = document.getElementById('boot')
    var up = !!boot && !boot.hidden
    if (boot && !up) loaded = true // (it comes up again for every match)
    playing = document.body.dataset.state === 'play' && !document.body.classList.contains('ebf-paused') && !up
    tell()
  }

  var ready = Promise.resolve()
    .then(function () {
      if (name === 'crazygames') return window.CrazyGames.SDK.init().then(function () { return window.CrazyGames.SDK })
      return window.PokiSDK.init().then(function () { return window.PokiSDK }, function () { return window.PokiSDK }) // (an ad blocker)
    })
    .then(function (s) {
      sdk = s
      if (name === 'crazygames' && !loaded) call(function () { return s.game.loadingStart() })
      tell()
      return s
    })
  ready.catch(function () {})
  window.EB_PORTAL = { name: name, ready: ready }

  document.addEventListener('DOMContentLoaded', function () {
    var watch = new MutationObserver(look)
    watch.observe(document.body, { attributes: true, attributeFilter: ['data-state', 'class'] })
    var boot = document.getElementById('boot')
    if (boot) watch.observe(boot, { attributes: true, attributeFilter: ['hidden'] })
    look()
  })
  // the arrow keys and Space must not scroll the portal's page around the game
  window.addEventListener('keydown', function (e) {
    var t = e.target
    if (/^(Arrow|Space$)/.test(e.code) && !(t && /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(t.tagName))) e.preventDefault()
  })
})()
