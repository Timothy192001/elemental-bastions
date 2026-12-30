// The blow that decides a round or a match is seen: the buttons that do nothing any more go out of the picture, and the "K.O."
// stands under the fighters in one line. Looks only, in every match mode; nothing runs per frame. See README.md.
import { DuelHud } from '../../game/duel-hud.ts'
import type { FeaturePlugin } from '../types.ts'
import { CSS, DECIDED, endsRound } from './rules.ts'

const plugin: FeaturePlugin = {
  id: 'deciding-blow-view',
  label: 'A clear view of the deciding blow',

  mount() {
    const sheet = document.createElement('style')
    sheet.textContent = CSS
    document.head.append(sheet)

    let live = true
    const mark = (on: boolean): void => {
      if (live) document.body.classList.toggle(DECIDED, on)
    }
    const hud = DuelHud.prototype
    const { say, hide } = hud
    const said: DuelHud['say'] = function (this: DuelHud, text) {
      say.call(this, text)
      mark(endsRound(text))
    }
    const gone: DuelHud['hide'] = function (this: DuelHud) {
      hide.call(this)
      mark(false)
    }
    hud.say = said
    hud.hide = gone
    return () => {
      mark(false)
      live = false
      sheet.remove()
      if (hud.say === said) hud.say = say
      if (hud.hide === gone) hud.hide = hide
    }
  },
}

export default plugin
