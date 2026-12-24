// #menu is its own stacking context. Keep both the interactive UI and
// the transparent showcase canvas above the photograph.
export function menuBackdrop() {
  const menu = document.getElementById('menu')
  const style = document.createElement('style')
  style.textContent = `
    #menu.ebav-open .ebhub { background: transparent }
    .ebav-fortress {
      position:absolute; inset:0; pointer-events:none; z-index:-1;
      background:
        linear-gradient(90deg,#070d1833 22%,#080e1aaa 63%,#060a12db),
        radial-gradient(ellipse at 34% 42%,transparent 12%,#070d1952 57%,#05080fde),
        linear-gradient(#06091066,transparent 30% 54%,#080910cc),
        var(--ebav-city) center 48% / cover no-repeat, #111823;
    }
    @media (orientation:portrait) {
      .ebav-fortress {
        background: linear-gradient(#060b17cc,transparent 35%,#080e1abe 63%,#070b13f5),
          var(--ebav-city) center / cover no-repeat, #111823;
      }
    }`
  const layer = document.createElement('div')
  layer.className = 'ebav-fortress'
  layer.setAttribute('aria-hidden', 'true')
  const base = import.meta.env?.BASE_URL ?? './'
  layer.style.setProperty('--ebav-city', `url("${base}art/bg-base-wide-realistic.jpg")`)
  layer.hidden = true
  document.head.append(style)
  menu?.prepend(layer)
  return {
    show(on: boolean) {
      layer.hidden = !on
      menu?.classList.toggle('ebav-open', on)
    },
    dispose() {
      menu?.classList.remove('ebav-open')
      layer.remove()
      style.remove()
    },
  }
}
