import type { CapacitorConfig } from '@capacitor/cli'

// The game as an app. `npm run ios` / `npm run android` here do the rest (app.mjs); storefront/README.md explains.
const config: CapacitorConfig = {
  appId: 'com.elementalbastions.app',
  appName: 'Elemental Bastions',
  // app.mjs lays the store build out here (storefront/capacitor/dist), not the repository's own dist/
  webDir: 'dist',
  backgroundColor: '#14110e',
  loggingBehavior: 'debug',
  zoomEnabled: false,
  // Portrait and landscape: Info.plist and AndroidManifest.xml say so (native.mjs); Capacitor has no setting for it.
  ios: {
    contentInset: 'never', // the page draws under the notch and keeps clear of it itself (env(safe-area-inset-*))
    scrollEnabled: false,
    allowsLinkPreview: false,
    preferredContentMode: 'mobile',
  },
  android: {
    allowMixedContent: false,
    initialFocus: true,
  },
  plugins: {
    // full screen: status bar and navigation bar away from the start
    SystemBars: {
      hidden: true,
      style: 'DARK',
      insetsHandling: 'css',
      initialViewportFitValueHint: 'cover',
    },
    // only until the page is there: the game has a loading screen of its own
    SplashScreen: {
      launchAutoHide: true,
      launchShowDuration: 700,
      launchFadeOutDuration: 250,
      backgroundColor: '#14110e',
      androidScaleType: 'CENTER_CROP',
      showSpinner: false,
      splashFullScreen: true,
      splashImmersive: true,
    },
  },
}

export default config
