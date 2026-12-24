// The factions' emblems as `city-details/banners-emblems-water` draws them, read as a distance (under 0: inside).
import { hemAt, emblemShapes } from '../../bases/city-details/banners-emblems-water/index.ts'
import { shapesDistance, type EmblemShape } from '../../bases/city-details/banners-emblems-water/emblems.ts'

export { emblemShapes, hemAt }

export type ShapesField = (x: number, y: number) => number

export function shapesField(shapes: readonly EmblemShape[]): ShapesField {
  return (x, y) => (Math.abs(x) > 1.1 || Math.abs(y) > 1.1 ? 1 : shapesDistance(shapes, x, y))
}
