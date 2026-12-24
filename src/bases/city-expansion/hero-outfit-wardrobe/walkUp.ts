// The whole wardrobe for one hero who stands in the scene: the panel, the dresser, the view and the save joined. The host
// only says who the hero is and when to open it.
import { HeroDresser, type Dressable } from './heroDresser.ts'
import type { Outfit } from './outfitCatalog.ts'
import { loadOutfit, saveOutfit } from './outfitPersistence.ts'
import { PreviewView, type WardrobeStage } from './previewView.ts'
import { createWardrobePanel, type WardrobePanel } from './wardrobePreviewModal.ts'

export interface HeroWardrobeProps {
  /** The camera and the hero while the panel is open. Without it both stay the host's. */
  stage?: WardrobeStage
  /** Every change as it is put on. */
  onApply?: (outfit: Outfit) => void
  onSave?: (outfit: Outfit) => void
  onClose?: () => void
  parent?: HTMLElement
}

export interface HeroWardrobe {
  open(): void
  close(): void
  /** Every frame while open, in place of whatever else moves the hero and the camera. */
  update(dt: number): void
  readonly isOpen: boolean
  readonly panel: WardrobePanel
  readonly dresser: HeroDresser
  /** Resolves once the saved outfit is on, cape and all (false: its file did not come). */
  readonly dressed: Promise<boolean>
  /** Before the hero's own `dispose`. */
  dispose(): void
}

/** Puts the saved outfit on at once; `open` shows the panel. */
export function createHeroWardrobe(hero: Dressable, props: HeroWardrobeProps = {}): HeroWardrobe {
  const { faction } = hero.look
  const dresser = new HeroDresser(hero)
  const view = props.stage ? new PreviewView(props.stage) : null
  const panel = createWardrobePanel({
    parent: props.parent,
    onApply(outfit) {
      props.onApply?.(outfit)
      return dresser.apply(outfit)
    },
    onSave(outfit) {
      const kept = saveOutfit(faction, outfit)
      props.onSave?.(outfit)
      return kept
    },
    onTurn: view ? () => view.turnRound() : undefined,
    onClose() {
      view?.end()
      props.onClose?.()
    },
  })
  return {
    open() {
      if (panel.isOpen) return
      panel.open(faction, loadOutfit(faction))
      view?.begin(innerWidth, innerHeight, panel.bounds())
    },
    close: () => panel.close(),
    update(dt) {
      if (panel.isOpen) view?.update(dt, innerWidth, innerHeight, panel.bounds())
    },
    get isOpen() { return panel.isOpen },
    panel,
    dresser,
    dressed: dresser.apply(loadOutfit(faction)),
    dispose() {
      panel.destroy()
      dresser.dispose()
    },
  }
}
