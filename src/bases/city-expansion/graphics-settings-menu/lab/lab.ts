// Dev page: the drawer over an empty page. ?tab=sound&place=match&note=...&more=1
import { baseSettings, settingsDrawer, type DrawerOpen } from '../index.ts'

const q = new URLSearchParams(location.search)
const lab = { store: baseSettings, drawer: settingsDrawer, changes: [] as string[][], closed: 0, more: 0, leaked: 0, open }
baseSettings.onChange((_, changed) => lab.changes.push([...changed]))
for (const name of ['keydown', 'pointerdown', 'click', 'wheel']) window.addEventListener(name, () => settingsDrawer.isOpen && lab.leaked++)

function open(): boolean {
  return settingsDrawer.open({
    tab: (q.get('tab') as DrawerOpen['tab']) ?? undefined,
    place: (q.get('place') as DrawerOpen['place']) ?? undefined,
    note: q.get('note') ?? undefined,
    onMore: q.has('more') ? () => lab.more++ : undefined,
    onClose: () => lab.closed++,
  })
}
const opener = document.getElementById('opener')!
opener.addEventListener('click', open)
opener.focus()
open()
Object.assign(window, { settingsLab: lab })
