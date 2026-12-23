// The two doors to the outside: rewarded videos and store purchases. Both are shut until a build opens them with
// `setAds` / `setStore`; shut, there is nothing to tap, nothing is loaded and nothing is ever paid out. No script of
// any network is loaded from here: a portal's or an app's own build brings its SDK. README.md says how.

export type AdResult = 'watched' | 'skipped' | 'failed'
export interface AdsAdapter {
  name: string
  /** is there a video to offer now? */
  ready(): boolean
  /** Show one. Only 'watched' pays. */
  rewarded(): Promise<AdResult>
}

export interface StoreProduct {
  id: string
  /** as the store writes it, in the player's own money */
  price: string
}
export interface Purchase {
  id: string
  /** the store's own number for this purchase */
  receipt: string
}
export interface StoreAdapter {
  name: string
  products(): Promise<readonly StoreProduct[]>
  /** null: the player thought better of it */
  buy(id: string): Promise<Purchase | null>
  /** everything this player bought before (a new phone) */
  restore(): Promise<readonly Purchase[]>
}

export const NO_ADS: AdsAdapter = { name: 'none', ready: () => false, rewarded: async () => 'failed' }
export const NO_STORE: StoreAdapter = { name: 'none', products: async () => [], buy: async () => null, restore: async () => [] }

let ads = NO_ADS
let store = NO_STORE
export const getAds = (): AdsAdapter => ads
export const getStore = (): StoreAdapter => store
export function setAds(a: AdsAdapter | null): void {
  ads = a ?? NO_ADS
}
export function setStore(s: StoreAdapter | null): void {
  store = s ?? NO_STORE
}

// ---- the networks' own calls in our words ---------------------------------------------------------------------------

/** Anything that plays a video and says whether it was watched (AdMob through a native bridge, for one). */
export function bridgeAds(name: string, show: () => Promise<boolean>, ready: () => boolean = () => true): AdsAdapter {
  return { name, ready, rewarded: () => show().then((ok): AdResult => (ok ? 'watched' : 'skipped'), (): AdResult => 'failed') }
}

export interface PokiSdk {
  rewardedBreak(): Promise<boolean>
}
export const pokiAds = (sdk: PokiSdk): AdsAdapter => bridgeAds('poki', () => sdk.rewardedBreak())

export interface CrazySdk {
  ad: { requestAd(type: 'rewarded', calls: { adStarted?(): void; adFinished(): void; adError(e: unknown): void }): unknown }
}
export const crazyAds = (sdk: CrazySdk): AdsAdapter => ({
  name: 'crazygames',
  ready: () => true,
  rewarded: () =>
    new Promise((done) => {
      try {
        sdk.ad.requestAd('rewarded', { adFinished: () => done('watched'), adError: () => done('failed') })
      } catch {
        done('failed')
      }
    }),
})

// ---- for tests and for trying the shop out --------------------------------------------------------------------------

export const mockAds = (result: AdResult = 'watched'): AdsAdapter => ({ name: 'mock', ready: () => true, rewarded: async () => result })
export function mockStore(ids: readonly string[], bought: Purchase[] = []): StoreAdapter {
  return {
    name: 'mock',
    products: async () => ids.map((id) => ({ id, price: 'TEST' })),
    async buy(id) {
      if (!ids.includes(id)) return null
      const p = { id, receipt: `mock-${bought.length + 1}` }
      bought.push(p)
      return p
    },
    restore: async () => [...bought],
  }
}
