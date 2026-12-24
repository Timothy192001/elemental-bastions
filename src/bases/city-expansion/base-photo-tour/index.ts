// The city's photo mode and tour. `createPhotoTour({ camera, canvas, render, site })`, `enter()`, `update(dt)` once a
// frame; README.md has the wiring. Import from here, never from a file inside.
export { createPhotoTour, type PhotoState, type PhotoTour, type PhotoTourOptions } from './photoTour.ts'
export { TOUR, fitDistance, makeShot, planTour, type Shot, type TourOptions, type TourPath, type TourStop } from './tourCameraPath.ts'
export { ceilingOf, layoutTourSite, matchCityTourSite, turnedBlock, type TourBlock, type TourSite } from './tourSite.ts'
export { createHudToggle, type HudToggle } from './showcaseHudToggle.ts'
export { captureSnapshot, deliverSnapshot, snapshotName, type SnapshotEnd, type SnapshotOptions } from './snapshotCapture.ts'
