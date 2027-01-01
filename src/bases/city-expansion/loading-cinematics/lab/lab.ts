// Looks at the cinematics without the game. `?faction=tide`, `&hold=0.6` stays at 60 %, `&at=4.4` holds the scene at that
// second, `&worker=0` draws on the page's thread, `&calm=1`.
import { FACTION_IDS } from '../../../core/index.ts'
import { playLoadingCinematic, type LoadingCinematic, type LoadingCinematicOptions } from '../index.ts'

const q = new URLSearchParams(location.search)
const log = document.getElementById('log')!
const lab = {
  now: null as LoadingCinematic | null,
  events: [] as string[],
  play(name: string, more: Partial<LoadingCinematicOptions> = {}): LoadingCinematic {
    const faction = FACTION_IDS.find((f) => f === name) ?? 'flame'
    return (lab.now = playLoadingCinematic({
      faction,
      worker: q.get('worker') !== '0',
      at: q.has('at') ? Number(q.get('at')) : undefined,
      reduceMotion: q.get('calm') === '1',
      onReveal: () => lab.events.push('reveal'),
      onComplete: (r) => {
        lab.events.push('complete')
        log.textContent = `${r.faction} complete after ${r.seconds.toFixed(1)} s`
      },
      ...more,
    }))
  },
}
;(window as unknown as { lab: typeof lab }).lab = lab

function run(name: string): void {
  const c = lab.play(name)
  const hold = Number(q.get('hold') ?? 1)
  let share = 0
  const more = () => {
    if (lab.now !== c) return
    share = Math.min(hold, share + 0.03 + Math.random() * 0.12)
    c.setProgress(share)
    if (share < hold) setTimeout(more, 250 + Math.random() * 700)
  }
  more()
}
for (const b of document.querySelectorAll('button')) b.addEventListener('click', () => run(b.textContent!))
if (q.get('faction')) run(q.get('faction')!)
