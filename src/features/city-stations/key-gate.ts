// Whose keys they are while a station is open. The walkable city listens on the window in the capture phase and was there
// first, so Escape in a station would leave the city, and digits would never arrive. This listener is on the window
// before the city opens. While a station holds the gate, a key goes to that station's own listeners and to nobody else.

type KeyHandler = (e: KeyboardEvent) => void

export interface HeldKeys {
  readonly handlers: readonly KeyHandler[]
}

type Target = Pick<EventTarget, 'addEventListener' | 'removeEventListener'>

/** A listener of one kind or the other, as a function. */
const asHandler = (l: EventListenerOrEventListenerObject): KeyHandler =>
  typeof l === 'function' ? (l as unknown as KeyHandler) : (e) => l.handleEvent(e)

export class KeyGate {
  private readonly targets: readonly Target[]
  private held: HeldKeys | null = null
  private into: KeyHandler[] | null = null
  /** Keys while nobody holds the gate; true if it was used. */
  private readonly free: (e: KeyboardEvent) => boolean

  /** `targets`: the window first, then the document: the places screens listen on. */
  constructor(targets: readonly Target[], free: (e: KeyboardEvent) => boolean) {
    this.targets = targets
    this.free = free
    targets[0].addEventListener('keydown', this.onKey as EventListener, true)
  }

  /** Runs `open` and takes down every key listener it puts up. They stay where they are, and are heard through the gate.
   *  One inside another keeps its own: the outer one does not hear of those. */
  collect<T>(open: () => T): { result: T; keys: HeldKeys } {
    const handlers: KeyHandler[] = []
    const outer = this.into
    this.into = handlers
    const undo = outer ? [] : this.targets.map((t) => this.listenIn(t))
    try {
      return { result: open(), keys: { handlers } }
    } finally {
      for (const back of undo) back()
      this.into = outer
    }
  }

  private listenIn(t: Target): () => void {
    const own = Object.getOwnPropertyDescriptor(t, 'addEventListener')
    const add = t.addEventListener
    t.addEventListener = ((type: string, l: EventListenerOrEventListenerObject | null, o?: boolean | AddEventListenerOptions): void => {
      if (type === 'keydown' && l) this.into?.push(asHandler(l))
      add.call(t, type, l, o)
    }) as typeof t.addEventListener
    return () => {
      if (own) Object.defineProperty(t, 'addEventListener', own)
      else delete (t as Partial<Target>).addEventListener
    }
  }

  /** From now on keys are only for these; null opens the gate again. */
  hold(keys: HeldKeys | null): void {
    this.held = keys
  }

  get holding(): boolean {
    return this.held !== null
  }

  dispose(): void {
    this.held = null
    this.targets[0].removeEventListener('keydown', this.onKey as EventListener, true)
  }

  private readonly onKey = (e: KeyboardEvent): void => {
    const { held } = this
    if (held) {
      e.stopImmediatePropagation()
      for (const h of held.handlers) h(e)
    } else if (this.free(e)) {
      e.preventDefault()
      e.stopImmediatePropagation()
    }
  }
}
